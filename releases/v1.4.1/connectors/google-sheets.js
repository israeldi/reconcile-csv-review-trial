/**
 * Reconcile Google Sheets reader. Apache-2.0.
 * Not activated in the product: requires a registered Google Web OAuth client.
 * No customer data or tokens are sent to Reconcile servers. No writes, refresh
 * tokens, persistent token storage, formula execution, or unbounded grid reads.
 */

export const SHEETS_READONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
export const GOOGLE_IDENTITY_SCRIPT = 'https://accounts.google.com/gsi/client';
export const DEFAULT_LIMITS = Object.freeze({
  maxRanges: 24, maxRowsPerRange: 12000, maxColumnsPerRange: 100,
  maxCells: 250000, chunkRows: 500, maxRequestCells: 10000,
  maxResponseBytes: 16 * 1024 * 1024, previewRows: 40,
  previewColumns: 30, maxPreviewSheets: 8,
});

const META_FIELDS = 'spreadsheetId,properties(title,locale,timeZone),sheets(properties(sheetId,title,index,sheetType,hidden,gridProperties(rowCount,columnCount)))';
const GRID_FIELDS = 'spreadsheetId,sheets(properties(sheetId),data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,formattedValue,effectiveFormat(numberFormat)))))';
const ID_PATTERN = /^[A-Za-z0-9_-]{1,256}$/;

export class SheetsConnectorError extends Error {
  constructor(code, message, details = {}) {
    super(message); this.name = 'SheetsConnectorError'; this.code = code; this.details = details;
  }
}
const fail = (code, message, details) => new SheetsConnectorError(code, message, details);
const integer = value => Number.isSafeInteger(value) && value >= 0;

/** Accept an ID or an actual docs.google.com spreadsheet URL, never a fetch URL. */
export function parseSpreadsheetReference(input) {
  if (typeof input !== 'string' || !input.trim()) throw fail('INVALID_REFERENCE', 'Paste a Google Sheets URL or spreadsheet ID.');
  const value = input.trim();
  if (ID_PATTERN.test(value)) return {spreadsheetId: value, sheetId: null};
  let url;
  try { url = new URL(value); } catch { throw fail('INVALID_REFERENCE', 'Use a Google Sheets URL or spreadsheet ID.'); }
  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com' || url.port || url.username || url.password) {
    throw fail('UNTRUSTED_URL', 'Only HTTPS docs.google.com spreadsheet links are accepted.');
  }
  const match = url.pathname.match(/^\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{1,256})(?:\/(?:edit|view|preview|copy|htmlview))?\/?$/);
  if (!match) throw fail('INVALID_REFERENCE', 'Use the editable spreadsheet URL, not a published-page or download URL.');
  const gids = [...url.searchParams.getAll('gid'), ...new URLSearchParams(url.hash.slice(1)).getAll('gid')];
  if (gids.some(g => !/^\d+$/.test(g) || !integer(Number(g))) || new Set(gids.map(Number)).size > 1) {
    throw fail('INVALID_REFERENCE', 'The spreadsheet link contains an invalid or conflicting sheet identifier.');
  }
  return {spreadsheetId: match[1], sheetId: gids.length ? Number(gids[0]) : null};
}

export function columnLetters(column) {
  if (!Number.isSafeInteger(column) || column < 1) throw fail('INVALID_RANGE', 'Column numbers must be positive integers.');
  let result = '', n = column;
  while (n) { n--; result = String.fromCharCode(65 + n % 26) + result; n = Math.floor(n / 26); }
  return result;
}

/** Load GIS before the user clicks Connect, so the popup retains user activation. */
export function loadGoogleIdentityServices({documentRef = globalThis.document, windowRef = globalThis, timeoutMs = 15000} = {}) {
  if (windowRef.google?.accounts?.oauth2) return Promise.resolve(windowRef.google.accounts.oauth2);
  if (!documentRef?.createElement || !documentRef.head) return Promise.reject(fail('GIS_UNAVAILABLE', 'Google sign-in requires a configured browser page.'));
  return new Promise((resolve, reject) => {
    const previous = documentRef.querySelector('script[data-reconcile-google-identity]');
    const script = previous || documentRef.createElement('script');
    let timer;
    const cleanup = () => { clearTimeout(timer); script.removeEventListener('load', loaded); script.removeEventListener('error', failed); };
    const loaded = () => {
      cleanup();
      const oauth2 = windowRef.google?.accounts?.oauth2;
      if (oauth2) resolve(oauth2); else reject(fail('GIS_UNAVAILABLE', 'Google sign-in did not initialize.'));
    };
    const failed = () => { cleanup(); if (!previous) script.remove(); reject(fail('GIS_UNAVAILABLE', 'Google sign-in could not load. Check the connection and site security policy.')); };
    script.addEventListener('load', loaded, {once: true});
    script.addEventListener('error', failed, {once: true});
    timer = setTimeout(() => { cleanup(); if (!previous) script.remove(); reject(fail('GIS_TIMEOUT', 'Google sign-in did not load in time.')); }, timeoutMs);
    if (!previous) {
      script.src = GOOGLE_IDENTITY_SCRIPT; script.async = true;
      script.setAttribute('data-reconcile-google-identity', 'true'); documentRef.head.appendChild(script);
    }
  });
}

function copyExtendedValue(value) {
  if (!value || typeof value !== 'object') return null;
  const result = {};
  for (const key of ['stringValue', 'numberValue', 'boolValue', 'formulaValue']) {
    if (Object.hasOwn(value, key)) result[key] = value[key];
  }
  if (value.errorValue) result.errorValue = {type: value.errorValue.type ?? '', message: value.errorValue.message ?? ''};
  return result;
}

/** Keep provider values and display text distinct; never evaluate a formula. */
export function normalizeGridCell(cell = {}, {spreadsheetId, sheetId, sheetTitle, row, column}) {
  const userEnteredValue = copyExtendedValue(cell.userEnteredValue);
  const effectiveValue = copyExtendedValue(cell.effectiveValue);
  const formula = userEnteredValue?.formulaValue ?? null;
  const chosen = effectiveValue || (formula ? null : userEnteredValue);
  let kind = 'blank', value = null;
  for (const [key, type] of [['numberValue', 'number'], ['stringValue', 'string'], ['boolValue', 'boolean'], ['errorValue', 'error']]) {
    if (chosen && Object.hasOwn(chosen, key)) { kind = type; value = chosen[key]; break; }
  }
  const format = cell.effectiveFormat?.numberFormat;
  return {
    kind, value, displayValue: typeof cell.formattedValue === 'string' ? cell.formattedValue : null,
    formula, formulaResultAvailable: formula ? Boolean(effectiveValue) : null,
    userEnteredValue, effectiveValue,
    numberFormat: format ? {type: format.type ?? null, pattern: format.pattern ?? null} : null,
    source: {provider: 'google-sheets', spreadsheetId, sheetId, sheetTitle, row, column, a1: `${columnLetters(column)}${row}`},
  };
}

async function boundedText(response, maxBytes) {
  const stated = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(stated) && stated > maxBytes) throw fail('RESPONSE_TOO_LARGE', 'The Google response exceeds the import size limit.');
  if (!response.body?.getReader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).length > maxBytes) throw fail('RESPONSE_TOO_LARGE', 'The Google response exceeds the import size limit.');
    return text;
  }
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let size = 0, text = '';
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw fail('RESPONSE_TOO_LARGE', 'The Google response exceeds the import size limit.'); }
      text += decoder.decode(value, {stream: true});
    }
    return text + decoder.decode();
  } finally { reader.releaseLock(); }
}

export class GoogleSheetsConnector {
  #clientId; #fetch; #now; #getOAuth2; #oauth2; #client; #token = null;
  #pending = null; #requests = new Set(); #onAuthStatus; #timeoutMs; #authTimeoutMs; #generation = 0;

  constructor({clientId, fetchImpl = globalThis.fetch, now = Date.now,
    getOAuth2 = () => globalThis.google?.accounts?.oauth2, onAuthStatus = () => {},
    timeoutMs = 15000, authTimeoutMs = 120000, limits = {}} = {}) {
    this.#clientId = typeof clientId === 'string' ? clientId.trim() : '';
    this.#fetch = fetchImpl; this.#now = now; this.#getOAuth2 = getOAuth2;
    this.#onAuthStatus = onAuthStatus; this.#timeoutMs = timeoutMs; this.#authTimeoutMs = authTimeoutMs;
    this.limits = Object.freeze({...DEFAULT_LIMITS, ...limits});
    for (const [key, value] of Object.entries(this.limits)) {
      if (!Number.isSafeInteger(value) || value <= 0) throw fail('INVALID_LIMIT', `Invalid connector limit: ${key}.`);
    }
    if (!(timeoutMs > 0) || !(authTimeoutMs > 0)) throw fail('INVALID_LIMIT', 'Timeouts must be positive.');
  }

  #configured() {
    if (!this.#clientId) throw fail('UNCONFIGURED', 'Google Sheets is not activated. Register an OAuth Web client and configure this site origin first.');
    if (typeof this.#fetch !== 'function') throw fail('FETCH_UNAVAILABLE', 'This browser does not support the required network API.');
  }

  #emit(status) { try { this.#onAuthStatus(status); } catch { /* A UI callback must not interrupt cleanup. */ } }

  #initialize(oauth2) {
    this.#configured();
    if (!oauth2?.initTokenClient || !oauth2?.revoke) throw fail('GIS_NOT_READY', 'Prepare Google sign-in before clicking Connect.');
    this.#oauth2 = oauth2;
    const generation = ++this.#generation;
    this.#client = oauth2.initTokenClient({
      client_id: this.#clientId, scope: SHEETS_READONLY_SCOPE, include_granted_scopes: false,
      callback: response => {
        const pending = this.#pending;
        if (!pending || generation !== this.#generation) return; // Ignore an older cancelled popup.
        this.#pending = null; pending.cleanup();
        if (response?.error) { pending.reject(fail('AUTH_DENIED', 'Google authorization was not granted.', {providerCode: response.error})); return; }
        if (!response?.access_token || !String(response.scope || '').split(/\s+/).includes(SHEETS_READONLY_SCOPE)) {
          pending.reject(fail('SCOPE_NOT_GRANTED', 'Read-only Google Sheets permission was not granted.')); return;
        }
        const lifetime = Number(response.expires_in);
        if (!Number.isFinite(lifetime) || lifetime <= 5) { pending.reject(fail('INVALID_TOKEN', 'Google returned an invalid or expired authorization.')); return; }
        this.#token = {value: response.access_token, expiresAt: this.#now() + lifetime * 1000};
        this.#emit(this.getStatus()); pending.resolve(this.getStatus());
      },
      error_callback: event => {
        const pending = this.#pending;
        if (!pending || generation !== this.#generation) return;
        this.#pending = null; pending.cleanup();
        pending.reject(fail('AUTH_POPUP_FAILED', 'Google sign-in was closed or could not open.', {providerCode: event?.type ?? 'unknown'}));
      },
    });
  }

  async prepare() {
    this.#configured();
    if (!this.#client) this.#initialize(this.#getOAuth2() || await loadGoogleIdentityServices({timeoutMs: this.#timeoutMs}));
    return {configured: true, ready: true, scope: SHEETS_READONLY_SCOPE};
  }

  /** Call directly inside the user's click handler, after prepare() has completed. */
  async connect({signal, selectAccount = false} = {}) {
    this.#configured();
    if (signal?.aborted) throw fail('ABORTED', 'Connection was cancelled.');
    if (this.#pending) throw fail('AUTH_IN_PROGRESS', 'A Google authorization request is already open.');
    if (!selectAccount && this.getStatus().connected) return this.getStatus();
    this.#initialize(this.#getOAuth2() || this.#oauth2);
    return new Promise((resolve, reject) => {
      let timer;
      const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', aborted); };
      const stop = error => { if (this.#pending?.cleanup === cleanup) { this.#pending = null; cleanup(); reject(error); } };
      const aborted = () => stop(fail('ABORTED', 'Connection was cancelled.'));
      timer = setTimeout(() => stop(fail('AUTH_TIMEOUT', 'Google authorization was not completed in time.')), this.#authTimeoutMs);
      this.#pending = {resolve, reject, cleanup};
      signal?.addEventListener('abort', aborted, {once: true});
      try { this.#client.requestAccessToken({prompt: selectAccount ? 'select_account' : ''}); }
      catch { stop(fail('AUTH_POPUP_FAILED', 'Google sign-in could not start.')); }
    });
  }

  getStatus() {
    return {configured: Boolean(this.#clientId), connected: Boolean(this.#token && this.#now() < this.#token.expiresAt - 5000),
      expiresAt: this.#token?.expiresAt ?? null, scope: SHEETS_READONLY_SCOPE};
  }

  #accessToken() {
    if (!this.#token) throw fail('NOT_CONNECTED', 'Connect Google Sheets before reading a spreadsheet.');
    if (!this.getStatus().connected) {
      this.#emit({ ...this.getStatus(), reason: 'expired' });
      throw fail('TOKEN_EXPIRED', 'Google authorization expired. Click Connect again to continue.');
    }
    return this.#token.value;
  }

  /** Always clears local state. Reports whether Google also confirmed revocation. */
  async disconnect({revoke = true} = {}) {
    const token = this.#token?.value; this.#token = null; this.#generation++;
    if (this.#pending) { const p = this.#pending; this.#pending = null; p.cleanup(); p.reject(fail('ABORTED', 'Connection was cancelled.')); }
    for (const request of this.#requests) request.abort(fail('ABORTED', 'Connection was disconnected.'));
    this.#emit({...this.getStatus(), reason: 'disconnected'});
    if (!token || !revoke) return {localDisconnected: true, revoked: false, reason: token ? 'not_requested' : 'no_token'};
    return new Promise(resolve => {
      let done = false;
      const finish = result => { if (!done) { done = true; clearTimeout(timer); resolve({localDisconnected: true, ...result}); } };
      const timer = setTimeout(() => finish({revoked: false, reason: 'revocation_timeout'}), this.#timeoutMs);
      try { this.#oauth2.revoke(token, response => finish(response?.successful ? {revoked: true} : {revoked: false, reason: 'revocation_failed'})); }
      catch { finish({revoked: false, reason: 'revocation_failed'}); }
    });
  }

  async #request(spreadsheetId, {fields, ranges = [], signal} = {}) {
    this.#configured();
    if (signal?.aborted) throw fail('ABORTED', 'Import was cancelled.');
    const token = this.#accessToken();
    const url = new URL(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`);
    url.searchParams.set('fields', fields);
    for (const range of ranges) url.searchParams.append('ranges', range);
    const controller = new AbortController(); this.#requests.add(controller);
    const cancelled = () => controller.abort(fail('ABORTED', 'Import was cancelled.'));
    signal?.addEventListener('abort', cancelled, {once: true});
    const timer = setTimeout(() => controller.abort(fail('REQUEST_TIMEOUT', 'Google did not respond in time.')), this.#timeoutMs);
    try {
      const response = await this.#fetch(url.toString(), {method: 'GET', headers: {Authorization: `Bearer ${token}`},
        credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: controller.signal});
      if (!response.ok) {
        if (response.status === 401) { this.#token = null; this.#emit({...this.getStatus(), reason: 'expired'}); throw fail('TOKEN_EXPIRED', 'Google authorization expired. Click Connect again to continue.'); }
        const errors = {403: ['PERMISSION_DENIED', 'This account cannot read that spreadsheet, or its administrator restricted access.'],
          404: ['NOT_FOUND', 'The spreadsheet was not found or is not available to this account.'],
          429: ['RATE_LIMITED', 'Google temporarily limited requests. Try again later.']};
        const [code, message] = errors[response.status] || ['PROVIDER_ERROR', 'Google could not complete the spreadsheet request.'];
        throw fail(code, message, {status: response.status});
      }
      const body = await boundedText(response, this.limits.maxResponseBytes);
      if (controller.signal.aborted) throw controller.signal.reason;
      let data;
      try { data = JSON.parse(body); } catch { throw fail('INVALID_RESPONSE', 'Google returned an unreadable response.'); }
      if (!data || data.spreadsheetId !== spreadsheetId) throw fail('INVALID_RESPONSE', 'The response does not match the requested spreadsheet.');
      return data;
    } catch (error) {
      if (controller.signal.aborted) throw controller.signal.reason || fail('ABORTED', 'Import was cancelled.');
      if (error instanceof SheetsConnectorError) throw error;
      throw fail('NETWORK_ERROR', 'The spreadsheet could not be read. Check the connection and try again.');
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancelled); this.#requests.delete(controller); }
  }

  async getMetadata(reference, {signal} = {}) {
    const ref = parseSpreadsheetReference(reference);
    const data = await this.#request(ref.spreadsheetId, {fields: META_FIELDS, signal});
    const sheets = (data.sheets || []).map(sheet => {
      const p = sheet.properties || {}, grid = p.gridProperties || {};
      if (!integer(p.sheetId) || typeof p.title !== 'string') throw fail('INVALID_RESPONSE', 'Google returned invalid worksheet metadata.');
      return {sheetId: p.sheetId, title: p.title, index: p.index ?? 0, type: p.sheetType || 'GRID', hidden: Boolean(p.hidden),
        rowCount: integer(grid.rowCount) ? grid.rowCount : 0, columnCount: integer(grid.columnCount) ? grid.columnCount : 0};
    });
    if (ref.sheetId !== null && !sheets.some(sheet => sheet.sheetId === ref.sheetId)) throw fail('SHEET_NOT_FOUND', 'The selected worksheet no longer exists.');
    return {provider: 'google-sheets', spreadsheetId: ref.spreadsheetId, title: data.properties?.title ?? '',
      locale: data.properties?.locale ?? null, timeZone: data.properties?.timeZone ?? null,
      selectedSheetId: ref.sheetId, sheets, fetchedAt: new Date(this.#now()).toISOString()};
  }

  #validateRanges(metadata, ranges) {
    if (!Array.isArray(ranges) || !ranges.length || ranges.length > this.limits.maxRanges) throw fail('INVALID_RANGE', 'Provide a bounded set of worksheet ranges.');
    let totalCells = 0;
    const normalized = ranges.map(range => {
      const sheetId = range.sheetId ?? metadata.selectedSheetId ?? (metadata.sheets.filter(s => s.type === 'GRID').length === 1 ? metadata.sheets.find(s => s.type === 'GRID').sheetId : null);
      const sheet = metadata.sheets.find(s => s.sheetId === sheetId);
      if (!sheet || sheet.type !== 'GRID') throw fail('INVALID_RANGE', 'Choose a regular worksheet from this spreadsheet.');
      const {startRow = 1, endRow, startColumn = 1, endColumn} = range;
      if (![startRow, endRow, startColumn, endColumn].every(n => integer(n) && n >= 1) || endRow < startRow || endColumn < startColumn) {
        throw fail('INVALID_RANGE', 'Every range needs explicit, positive row and column bounds.');
      }
      const rows = endRow - startRow + 1, columns = endColumn - startColumn + 1;
      if (endRow > sheet.rowCount || endColumn > sheet.columnCount) throw fail('INVALID_RANGE', 'The range is outside the worksheet grid.');
      if (rows > this.limits.maxRowsPerRange || columns > this.limits.maxColumnsPerRange || columns > this.limits.maxRequestCells) throw fail('IMPORT_LIMIT', 'The selected range exceeds the connector row or column limit.');
      totalCells += rows * columns;
      return {sheetId, sheetTitle: sheet.title, startRow, endRow, startColumn, endColumn};
    });
    if (totalCells > this.limits.maxCells) throw fail('IMPORT_LIMIT', 'The selected ranges exceed the connector cell limit.');
    for (let i = 0; i < normalized.length; i++) for (let j = i + 1; j < normalized.length; j++) {
      const a = normalized[i], b = normalized[j];
      if (a.sheetId === b.sheetId && a.startRow <= b.endRow && b.startRow <= a.endRow && a.startColumn <= b.endColumn && b.startColumn <= a.endColumn) {
        throw fail('OVERLAPPING_RANGES', 'Selected ranges overlap. Each source cell must be imported once.');
      }
    }
    return normalized;
  }

  async #readRanges(metadata, ranges, signal) {
    const result = [];
    for (const range of this.#validateRanges(metadata, ranges)) {
      const columns = range.endColumn - range.startColumn + 1;
      const chunkRows = Math.min(this.limits.chunkRows, Math.floor(this.limits.maxRequestCells / columns));
      const output = {...range, rows: []};
      for (let first = range.startRow; first <= range.endRow; first += chunkRows) {
        const last = Math.min(range.endRow, first + chunkRows - 1);
        const a1 = `'${range.sheetTitle.replace(/'/g, "''")}'!${columnLetters(range.startColumn)}${first}:${columnLetters(range.endColumn)}${last}`;
        const data = await this.#request(metadata.spreadsheetId, {fields: GRID_FIELDS, ranges: [a1], signal});
        const sheet = data.sheets?.find(s => s.properties?.sheetId === range.sheetId);
        if (!sheet) throw fail('INVALID_RESPONSE', 'The requested worksheet is missing from the response.');
        const cells = new Map();
        for (const grid of sheet.data || []) {
          const rowStart = grid.startRow ?? 0, colStart = grid.startColumn ?? 0;
          if (!integer(rowStart) || !integer(colStart)) throw fail('INVALID_RESPONSE', 'Google returned invalid cell coordinates.');
          (grid.rowData || []).forEach((row, r) => (row.values || []).forEach((cell, c) => {
            const rowNumber = rowStart + r + 1, colNumber = colStart + c + 1;
            if (rowNumber >= first && rowNumber <= last && colNumber >= range.startColumn && colNumber <= range.endColumn) cells.set(`${rowNumber}:${colNumber}`, cell);
          }));
        }
        for (let row = first; row <= last; row++) {
          const values = [];
          for (let column = range.startColumn; column <= range.endColumn; column++) values.push(normalizeGridCell(cells.get(`${row}:${column}`), {
            spreadsheetId: metadata.spreadsheetId, sheetId: range.sheetId, sheetTitle: range.sheetTitle, row, column,
          }));
          output.rows.push({rowNumber: row, cells: values});
        }
      }
      result.push(output);
    }
    return {metadata, ranges: result, partial: false, readAt: new Date(this.#now()).toISOString()};
  }

  /** Ranges are 1-based inclusive numbers. No omitted endpoints or whole-column reads. */
  async readRanges(reference, {ranges, signal} = {}) {
    const metadata = await this.getMetadata(reference, {signal});
    return this.#readRanges(metadata, ranges, signal);
  }

  /** Automatic candidate-sheet sampling; explicitly reports unscanned/hidden sheets. */
  async previewSpreadsheet(reference, {signal} = {}) {
    const metadata = await this.getMetadata(reference, {signal});
    const candidates = metadata.sheets.filter(s => s.type === 'GRID' && s.rowCount > 0 && s.columnCount > 0 &&
      (metadata.selectedSheetId !== null ? s.sheetId === metadata.selectedSheetId : !s.hidden));
    const selected = candidates.slice(0, this.limits.maxPreviewSheets);
    const ranges = selected.map(s => ({sheetId: s.sheetId, startRow: 1, endRow: Math.min(s.rowCount, this.limits.previewRows),
      startColumn: 1, endColumn: Math.min(s.columnCount, this.limits.previewColumns, this.limits.maxColumnsPerRange)}));
    const read = ranges.length ? await this.#readRanges(metadata, ranges, signal) : {metadata, ranges: [], readAt: new Date(this.#now()).toISOString()};
    const unscannedSheetIds = candidates.slice(selected.length).map(s => s.sheetId);
    return {...read, purpose: 'preview', partial: true, unscannedSheetIds,
      hiddenSheetIds: metadata.sheets.filter(s => s.hidden && s.sheetId !== metadata.selectedSheetId).map(s => s.sheetId),
      notice: 'Preview ranges are samples. Read the complete selected table before comparing; a preview cannot establish missing records.'};
  }
}
