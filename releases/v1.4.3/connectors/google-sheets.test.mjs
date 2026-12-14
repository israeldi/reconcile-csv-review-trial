import test from 'node:test';
import assert from 'node:assert/strict';
import {GoogleSheetsConnector, SHEETS_READONLY_SCOPE, parseSpreadsheetReference, normalizeGridCell} from './google-sheets.js';

const ID = 'spreadsheet_123456';
const TOKEN = 'test-only-access-token';
const fixture = {
  spreadsheetId: ID, properties: {title: 'Close review', locale: 'en_GB', timeZone: 'Europe/London'},
  sheets: [{properties: {sheetId: 7, title: "Invoices' 2026", sheetType: 'GRID', gridProperties: {rowCount: 8, columnCount: 3}}}],
};

function oauthMock({auto = true, revokeSuccess = true} = {}) {
  const configs = [], requests = [], revoked = [];
  const tokenResponse = {access_token: TOKEN, scope: SHEETS_READONLY_SCOPE, expires_in: 3600};
  return {
    configs, requests, revoked, tokenResponse,
    initTokenClient(config) {
      configs.push(config);
      return {requestAccessToken(options) { requests.push(options); if (auto) queueMicrotask(() => config.callback({...tokenResponse})); }};
    },
    revoke(token, callback) { revoked.push(token); queueMicrotask(() => callback({successful: revokeSuccess})); },
  };
}

function fakeResponse(body, status = 200) { return new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}}); }

function fixtureFetch(calls, metadata = fixture) {
  return async (url, options) => {
    calls.push({url, options}); const query = new URL(url).searchParams;
    if (!query.has('ranges')) return fakeResponse(metadata);
    const a1 = query.get('ranges');
    const [, first, last] = a1.match(/![A-Z]+(\d+):[A-Z]+(\d+)$/) || [];
    assert.ok(first && last, 'every data read has bounded A1 rows');
    const rowData = [];
    for (let row = Number(first); row <= Number(last); row++) {
      if (row === 2) rowData.push({values: [
        {userEnteredValue: {numberValue: 7}, effectiveValue: {numberValue: 7}, formattedValue: '00007', effectiveFormat: {numberFormat: {type: 'NUMBER', pattern: '00000'}}},
        {userEnteredValue: {formulaValue: '=100+2.3'}, effectiveValue: {numberValue: 102.3}, formattedValue: '$102.30', effectiveFormat: {numberFormat: {type: 'CURRENCY', pattern: '$#,##0.00'}}},
        {userEnteredValue: {stringValue: 'USD'}, effectiveValue: {stringValue: 'USD'}, formattedValue: 'USD'},
      ]});
      else if (row === 3) rowData.push({values: [{userEnteredValue: {stringValue: 'INV-3'}}, {userEnteredValue: {formulaValue: '=1/0'}, effectiveValue: {errorValue: {type: 'DIVIDE_BY_ZERO', message: 'Divide by zero'}}}]});
      else if (row === 4) rowData.push({values: [{userEnteredValue: {stringValue: 'INV-4'}}, {userEnteredValue: {formulaValue: '=SOME_FORMULA()'}}]});
      else rowData.push({values: [{userEnteredValue: {stringValue: `INV-${row}`}, effectiveValue: {stringValue: `INV-${row}`}}]});
    }
    return fakeResponse({spreadsheetId: ID, sheets: [{properties: {sheetId: 7}, data: [{startRow: Number(first) - 1, startColumn: 0, rowData}]}]});
  };
}

function makeConnector({oauth = oauthMock(), fetchImpl, now, limits, timeoutMs = 1000, authTimeoutMs = 1000} = {}) {
  const calls = [];
  return {oauth, calls, connector: new GoogleSheetsConnector({clientId: 'test-client.apps.googleusercontent.com', getOAuth2: () => oauth,
    fetchImpl: fetchImpl || fixtureFetch(calls), now, limits, timeoutMs, authTimeoutMs})};
}

test('accepts spreadsheet IDs and genuine Sheets URLs; rejects hostile or ambiguous URLs', () => {
  assert.deepEqual(parseSpreadsheetReference(ID), {spreadsheetId: ID, sheetId: null});
  assert.deepEqual(parseSpreadsheetReference(`https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing#gid=7`), {spreadsheetId: ID, sheetId: 7});
  assert.equal(parseSpreadsheetReference(`https://docs.google.com/spreadsheets/u/0/d/${ID}/edit?gid=7#gid=7`).sheetId, 7);
  for (const url of [
    `https://docs.google.com.attacker.example/spreadsheets/d/${ID}/edit`,
    `https://docs.google.com@attacker.example/spreadsheets/d/${ID}/edit`,
    `http://docs.google.com/spreadsheets/d/${ID}/edit`,
    `https://user:secret@docs.google.com/spreadsheets/d/${ID}/edit`,
    `https://docs.google.com:444/spreadsheets/d/${ID}/edit`,
    `https://docs.google.com/spreadsheets/d/${ID}/edit?gid=1#gid=2`,
    'https://docs.google.com/spreadsheets/d/e/published-token/pubhtml',
    'javascript:alert(1)', '//docs.google.com/spreadsheets/d/x/edit',
  ]) assert.throws(() => parseSpreadsheetReference(url));
});

test('unconfigured connector never opens authorization or performs a network read', async () => {
  let calls = 0;
  const connector = new GoogleSheetsConnector({fetchImpl: () => { calls++; }});
  await assert.rejects(connector.prepare(), {code: 'UNCONFIGURED'});
  await assert.rejects(connector.connect(), {code: 'UNCONFIGURED'});
  await assert.rejects(connector.getMetadata(ID), {code: 'UNCONFIGURED'});
  assert.equal(calls, 0);
});

test('requests only read-only Sheets permission and returns no token in public status', async () => {
  const {connector, oauth} = makeConnector();
  await connector.prepare(); await connector.connect();
  assert.equal(oauth.configs.at(-1).scope, SHEETS_READONLY_SCOPE);
  assert.equal(oauth.configs.at(-1).include_granted_scopes, false);
  assert.equal(connector.getStatus().connected, true);
  assert.ok(!JSON.stringify(connector.getStatus()).includes(TOKEN));
});

test('metadata first, bounded chunks, and complete cell provenance survive import', async () => {
  const {connector, calls} = makeConnector({limits: {chunkRows: 2}});
  await connector.connect();
  const result = await connector.readRanges(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=7`, {
    ranges: [{startRow: 1, endRow: 5, startColumn: 1, endColumn: 3}],
  });
  assert.equal(calls.length, 4);
  assert.ok(!new URL(calls[0].url).searchParams.has('ranges'));
  assert.ok(!new URL(calls[0].url).searchParams.get('fields').includes('rowData'));
  assert.deepEqual(calls.slice(1).map(c => new URL(c.url).searchParams.get('ranges')), ["'Invoices'' 2026'!A1:C2", "'Invoices'' 2026'!A3:C4", "'Invoices'' 2026'!A5:C5"]);
  for (const call of calls) {
    assert.equal(new URL(call.url).origin, 'https://sheets.googleapis.com');
    assert.equal(call.options.method, 'GET');
    assert.equal(call.options.credentials, 'omit');
    assert.equal(call.options.headers.Authorization, `Bearer ${TOKEN}`);
    assert.ok(!call.url.includes(TOKEN));
    const mask = new URL(call.url).searchParams.get('fields');
    let depth = 0;
    for (const char of mask) { if (char === '(') depth++; if (char === ')') depth--; assert.ok(depth >= 0); }
    assert.equal(depth, 0, 'field-mask parentheses are balanced');
  }
  assert.equal(result.metadata.locale, 'en_GB');
  assert.deepEqual(result.ranges[0].rows.map(r => r.rowNumber), [1, 2, 3, 4, 5]);
  const id = result.ranges[0].rows[1].cells[0], amount = result.ranges[0].rows[1].cells[1];
  assert.equal(id.value, 7); assert.equal(id.displayValue, '00007'); assert.equal(id.numberFormat.pattern, '00000');
  assert.equal(amount.formula, '=100+2.3'); assert.equal(amount.value, 102.3); assert.equal(amount.displayValue, '$102.30');
  assert.equal(amount.source.a1, 'B2'); assert.equal(amount.source.sheetId, 7); assert.equal(amount.numberFormat.type, 'CURRENCY');
  assert.equal(result.ranges[0].rows[2].cells[1].kind, 'error');
  assert.equal(result.ranges[0].rows[3].cells[1].formulaResultAvailable, false);
  assert.equal(result.ranges[0].rows[3].cells[1].value, null, 'missing formula result is not zero');
  assert.equal(result.ranges[0].rows[4].cells[2].kind, 'blank');
  assert.equal(result.partial, false);
});

test('unbounded, overlapping, oversized, or outside-grid ranges do not fetch grid data', async () => {
  const {connector, calls} = makeConnector({limits: {maxCells: 9}}); await connector.connect();
  for (const ranges of [
    [{sheetId: 7, startRow: 1, startColumn: 1}],
    [{sheetId: 7, startRow: 1, endRow: 4, startColumn: 1, endColumn: 3}],
    [{sheetId: 7, startRow: 1, endRow: 9, startColumn: 1, endColumn: 1}],
    [{sheetId: 7, startRow: 1, endRow: 2, startColumn: 1, endColumn: 1}, {sheetId: 7, startRow: 2, endRow: 3, startColumn: 1, endColumn: 1}],
  ]) await assert.rejects(connector.readRanges(ID, {ranges}));
  assert.ok(calls.every(c => !new URL(c.url).searchParams.has('ranges')));
});

test('preview explicitly identifies its partial scope and unscanned sheets', async () => {
  const metadata = structuredClone(fixture);
  metadata.sheets.push({properties: {sheetId: 9, title: 'Other', gridProperties: {rowCount: 8, columnCount: 3}}});
  metadata.sheets.push({properties: {sheetId: 10, title: 'Hidden helper', hidden: true, gridProperties: {rowCount: 8, columnCount: 3}}});
  const calls = [], {connector} = makeConnector({fetchImpl: fixtureFetch(calls, metadata), limits: {maxPreviewSheets: 1, previewRows: 2}});
  await connector.connect(); const result = await connector.previewSpreadsheet(ID);
  assert.equal(result.partial, true); assert.equal(result.purpose, 'preview');
  assert.deepEqual(result.unscannedSheetIds, [9]); assert.deepEqual(result.hiddenSheetIds, [10]);
  assert.equal(result.ranges[0].endRow, 2); assert.match(result.notice, /cannot establish missing records/);
});

test('expired token blocks reads without automatic refresh or additional consent', async () => {
  let clock = 0;
  const {connector, calls, oauth} = makeConnector({now: () => clock}); await connector.connect();
  clock = 3600 * 1000;
  await assert.rejects(connector.getMetadata(ID), {code: 'TOKEN_EXPIRED'});
  assert.equal(calls.length, 0); assert.equal(oauth.requests.length, 1);
});

test('HTTP authorization and permission failures are explicit and disclose no response data', async () => {
  for (const [status, code] of [[401, 'TOKEN_EXPIRED'], [403, 'PERMISSION_DENIED'], [404, 'NOT_FOUND'], [429, 'RATE_LIMITED']]) {
    const {connector} = makeConnector({fetchImpl: async () => fakeResponse({sensitive: 'never expose'}, status)});
    await connector.connect();
    await assert.rejects(connector.getMetadata(ID), error => error.code === code && !JSON.stringify(error).includes('never expose'));
    if (status === 401) assert.equal(connector.getStatus().connected, false);
  }
});

test('abort, timeout, and disconnect cancel a running read', async () => {
  const waitingFetch = (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), {once: true});
  });
  const first = makeConnector({fetchImpl: waitingFetch}); await first.connector.connect();
  const abort = new AbortController(), pending = first.connector.getMetadata(ID, {signal: abort.signal});
  abort.abort(); await assert.rejects(pending, {code: 'ABORTED'});
  const second = makeConnector({fetchImpl: waitingFetch, timeoutMs: 10}); await second.connector.connect();
  await assert.rejects(second.connector.getMetadata(ID), {code: 'REQUEST_TIMEOUT'});
  const third = makeConnector({fetchImpl: waitingFetch}); await third.connector.connect();
  const disconnected = third.connector.getMetadata(ID);
  const assertion = assert.rejects(disconnected, {code: 'ABORTED'});
  assert.equal((await third.connector.disconnect()).revoked, true); await assertion;
});

test('disconnect attempts real revocation and reports failed revocation honestly', async () => {
  for (const revokeSuccess of [true, false]) {
    const oauth = oauthMock({revokeSuccess}), {connector} = makeConnector({oauth}); await connector.connect();
    const result = await connector.disconnect();
    assert.deepEqual(oauth.revoked, [TOKEN]); assert.equal(result.localDisconnected, true);
    assert.equal(result.revoked, revokeSuccess); assert.equal(connector.getStatus().connected, false);
  }
});

test('late cancelled popup cannot satisfy a newer authorization request', async () => {
  const oauth = oauthMock({auto: false}), {connector} = makeConnector({oauth});
  const first = connector.connect(); const firstConfig = oauth.configs.at(-1);
  const cancelled = assert.rejects(first, {code: 'ABORTED'});
  await connector.disconnect(); await cancelled;
  const second = connector.connect(); const secondConfig = oauth.configs.at(-1);
  firstConfig.callback(oauth.tokenResponse); assert.equal(connector.getStatus().connected, false);
  secondConfig.callback(oauth.tokenResponse); await second;
  assert.equal(connector.getStatus().connected, true);
});

test('denied scope, popup failure, and cancelled authorization are separate errors', async () => {
  const oauth = oauthMock({auto: false}), {connector} = makeConnector({oauth});
  let pending = connector.connect(); oauth.configs.at(-1).callback({error: 'access_denied'});
  await assert.rejects(pending, {code: 'AUTH_DENIED'});
  pending = connector.connect(); oauth.configs.at(-1).callback({...oauth.tokenResponse, scope: 'unrelated'});
  await assert.rejects(pending, {code: 'SCOPE_NOT_GRANTED'});
  pending = connector.connect(); oauth.configs.at(-1).error_callback({type: 'popup_closed'});
  await assert.rejects(pending, {code: 'AUTH_POPUP_FAILED'});
});

test('oversized response is rejected before grid interpretation', async () => {
  const {connector} = makeConnector({limits: {maxResponseBytes: 10}}); await connector.connect();
  await assert.rejects(connector.getMetadata(ID), {code: 'RESPONSE_TOO_LARGE'});
});

test('cell normalization retains an unsafe numeric ID instead of inventing its lost digits', () => {
  const cell = normalizeGridCell({userEnteredValue: {numberValue: 9007199254740992}, effectiveValue: {numberValue: 9007199254740992}, formattedValue: '9007199254740992'},
    {spreadsheetId: ID, sheetId: 7, sheetTitle: 'Data', row: 2, column: 1});
  assert.equal(Number.isSafeInteger(cell.value), false);
  assert.equal(cell.userEnteredValue.numberValue, 9007199254740992);
  assert.equal(cell.displayValue, '9007199254740992');
});
