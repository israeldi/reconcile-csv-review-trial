/**
 * Deterministic, local-only CSV reconciliation. No network or dependencies.
 * Public monetary values are integer-cent strings; arithmetic uses BigInt.
 * IDs are compared exactly, including whitespace, case, and leading zeros.
 * Modified 2026-12-06: preserve mapping/rule context and append it to exports.
 * Version 1.1.1 adds a review bundle and detailed per-run snapshots; the 1.1.0 CSV format is retained.
 */

export const APP_VERSION = "1.1.1";

export const SUPPORTED_CURRENCIES = Object.freeze([
  "AED", "AUD", "BGN", "BRL", "CAD", "CHF", "CNY", "CZK", "DKK", "EUR",
  "GBP", "HKD", "HUF", "IDR", "ILS", "INR", "MXN", "MYR", "NOK", "NZD",
  "PHP", "PLN", "RON", "SAR", "SEK", "SGD", "THB", "TRY", "TWD", "USD", "ZAR",
]);

const CURRENCIES = new Set(SUPPORTED_CURRENCIES);
const STATUSES = [
  "matched", "amount_mismatch", "currency_mismatch", "missing_left",
  "missing_right", "ambiguous_duplicate", "invalid",
];
const REPORT_FORMAT_VERSION = "1.1.0";
const ID_MATCHING_RULE = "Exact text: case, spaces and leading zeros are preserved; no trimming, normalization or approximate matching.";
const BLANK_ID_RULE = "Empty or whitespace-only IDs are invalid and kept as separate source rows.";

function csvError(message, line) {
  const error = new Error(`${message} (line ${line}).`);
  error.name = "CsvError";
  error.line = line;
  return error;
}

/**
 * Strict RFC-style CSV, with LF, CRLF, or CR record separators.
 * Embedded quoted line endings and all field whitespace are preserved.
 * `line` is the physical start line in the input, not a renumbered row index.
 * Empty physical lines outside quotes are skipped with explicit warnings.
 */
export function parseCsv(text, { maxRows = 10000, maxColumns = 100 } = {}) {
  if (typeof text !== "string") throw new TypeError("CSV input must be text.");
  for (const [name, value] of Object.entries({ maxRows, maxColumns })) {
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new RangeError(`${name} must be a positive safe integer.`);
    }
  }
  if (text.startsWith("\uFEFF")) text = text.slice(1);
  let headers = null;
  const rows = [];
  const warnings = [];
  let fields = [];
  let value = "";
  let state = "start";
  let line = 1;
  let recordLine = 1;
  let hasContent = false;

  const finishField = () => {
    fields.push(value);
    if (fields.length > maxColumns) {
      throw csvError(`CSV exceeds the ${maxColumns}-column limit`, recordLine);
    }
    value = "";
    state = "start";
  };
  const finishRecord = () => {
    if (!hasContent) {
      warnings.push(`Skipped empty line ${recordLine}.`);
    } else {
      finishField();
      if (headers === null) {
        const seen = new Set();
        fields.forEach((header, index) => {
          const key = header.trim().toLowerCase();
          if (!key) throw csvError(`Header ${index + 1} is blank`, recordLine);
          if (seen.has(key)) throw csvError(`Duplicate header ${JSON.stringify(header)}`, recordLine);
          seen.add(key);
        });
        headers = fields;
      } else {
        if (fields.length !== headers.length) {
          throw csvError(`Expected ${headers.length} fields, received ${fields.length}`, recordLine);
        }
        if (rows.length >= maxRows) {
          throw csvError(`CSV exceeds the ${maxRows}-row limit`, recordLine);
        }
        rows.push({ line: recordLine, values: fields });
      }
    }
    fields = [];
    value = "";
    state = "start";
    hasContent = false;
  };

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === "\0") throw csvError("NUL characters are not supported", line);
    const newline = character === "\r" || character === "\n";
    const crlf = character === "\r" && text[index + 1] === "\n";
    if (state === "quoted") {
      if (character === '"') {
        if (text[index + 1] === '"') {
          value += '"';
          index += 1;
        } else {
          state = "after_quote";
        }
      } else {
        value += crlf ? "\r\n" : character;
        if (newline) {
          line += 1;
          if (crlf) index += 1;
        }
      }
      continue;
    }
    if (newline) {
      finishRecord();
      line += 1;
      if (crlf) index += 1;
      recordLine = line;
      continue;
    }
    if (character === ",") {
      hasContent = true;
      finishField();
      continue;
    }
    if (state === "after_quote") {
      throw csvError("Only a comma or line ending may follow a closing quote", line);
    }
    if (character === '"') {
      if (state !== "start") throw csvError("Unexpected quote in an unquoted field", line);
      state = "quoted";
    } else {
      value += character;
      state = "unquoted";
    }
    hasContent = true;
  }
  if (state === "quoted") throw csvError("Unterminated quoted field", recordLine);
  if (hasContent) finishRecord();
  if (headers === null) throw csvError("CSV must include a header row", 1);
  return { headers, rows, warnings };
}

/** Infer only unique, explicit aliases. Ambiguous or absent fields stay -1. */
export function inferMapping(headers) {
  if (!Array.isArray(headers) || headers.some((header) => typeof header !== "string")) {
    throw new TypeError("Headers must be an array of strings.");
  }
  const aliases = {
    id: new Set(["id", "transaction id", "transactionid", "txn id", "payment id", "invoice id", "reference id", "reference", "ref"]),
    amount: new Set(["amount", "transaction amount", "payment amount", "gross amount", "total amount"]),
    currency: new Set(["currency", "currency code", "currencycode", "iso currency"]),
  };
  const normalized = headers.map((header) => header.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " "));
  return Object.fromEntries(Object.entries(aliases).map(([field, choices]) => {
    const candidates = normalized.flatMap((header, index) => choices.has(header) ? [index] : []);
    return [field, candidates.length === 1 ? candidates[0] : -1];
  }));
}

function normalizeCurrency(raw) {
  return raw.trim().toUpperCase();
}

function parseAmount(raw, currency) {
  let value = raw.trim();
  if (!value) return { error: "Amount is blank." };
  let negative = false;
  let parentheses = false;
  if (value.startsWith("(") && value.endsWith(")")) {
    parentheses = true;
    negative = true;
    value = value.slice(1, -1).trim();
  }
  let signed = false;
  if (value.startsWith("+") || value.startsWith("-")) {
    signed = true;
    negative = value[0] === "-";
    value = value.slice(1);
  }
  if (value.startsWith("$")) {
    if (currency !== "USD") return { error: "The $ symbol is allowed only for USD amounts." };
    value = value.slice(1);
    if (!signed && (value.startsWith("+") || value.startsWith("-"))) {
      signed = true;
      negative = value[0] === "-";
      value = value.slice(1);
    }
  }
  if (parentheses && signed) return { error: "Use parentheses or an explicit sign, not both." };
  // An integer part is required; commas must separate complete groups of three.
  const match = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) {
    return { error: "Invalid amount: use digits, optional correctly grouped commas, and at most two decimal places." };
  }
  const whole = BigInt(match[1].replace(/,/g, ""));
  const fraction = BigInt((match[2] || "").padEnd(2, "0"));
  const cents = whole * 100n + fraction;
  return { cents: negative ? -cents : cents };
}

function validateSource(source, mapping, side) {
  if (!source || !Array.isArray(source.headers) || !Array.isArray(source.rows)
      || source.headers.length === 0 || source.headers.some((header) => typeof header !== "string")) {
    throw new TypeError(`${side} source must be a parsed CSV.`);
  }
  if (!mapping || typeof mapping !== "object") throw new TypeError(`${side} mapping is required.`);
  for (const field of ["id", "amount", "currency"]) {
    const index = mapping[field];
    const minimum = field === "currency" ? -1 : 0;
    if (!Number.isInteger(index) || index < minimum || index >= source.headers.length) {
      throw new RangeError(`${side} ${field} mapping must select a valid column${field === "currency" ? " or -1 for the configured default" : ""}.`);
    }
  }
  const selected = [mapping.id, mapping.amount, mapping.currency].filter((index) => index >= 0);
  if (new Set(selected).size !== selected.length) {
    throw new RangeError(`${side} mapping must use a different column for each field.`);
  }
  for (const row of source.rows) {
    if (!row || !Number.isSafeInteger(row.line) || row.line < 1
        || !Array.isArray(row.values) || row.values.length !== source.headers.length
        || row.values.some((value) => typeof value !== "string")) {
      throw new TypeError(`${side} source contains an invalid parsed row.`);
    }
  }
}

function makeEvidence(source, mapping, defaultCurrency, side) {
  let fallback = null;
  if (mapping.currency === -1) {
    if (typeof defaultCurrency !== "string") throw new TypeError(`${side} default currency must be text.`);
    fallback = normalizeCurrency(defaultCurrency);
    if (!CURRENCIES.has(fallback)) throw new RangeError(`${side} default currency is not a supported two-decimal currency.`);
  }
  return source.rows.map((row) => {
    const id = row.values[mapping.id];
    const amount = row.values[mapping.amount];
    const rawCurrency = mapping.currency === -1 ? defaultCurrency : row.values[mapping.currency];
    const currency = fallback || normalizeCurrency(rawCurrency);
    const errors = [];
    if (!id.trim()) errors.push("ID is blank.");
    if (!currency) errors.push("Currency is blank; mapped blank cells do not use the default.");
    else if (!CURRENCIES.has(currency)) errors.push(`Unsupported two-decimal currency: ${currency}.`);
    const parsed = parseAmount(amount, currency);
    if (parsed.error) errors.push(parsed.error);
    return {
      line: row.line, values: [...row.values], id, amount,
      currency: currency || null, rawCurrency,
      amountCents: parsed.cents === undefined ? null : parsed.cents.toString(), errors,
    };
  });
}

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function classify(group) {
  const record = { id: group.id, status: "invalid", left: group.left, right: group.right, currency: null, deltaCents: null };
  // Duplicate IDs remain ambiguous even if some members are otherwise invalid.
  // Their individual errors remain visible in the evidence; none are discarded.
  if (record.left.length > 1 || record.right.length > 1) {
    record.status = "ambiguous_duplicate";
  } else if ([...record.left, ...record.right].some((row) => row.errors.length)) {
    record.status = "invalid";
  } else if (!record.left.length) {
    record.status = "missing_left";
    record.currency = record.right[0].currency;
  } else if (!record.right.length) {
    record.status = "missing_right";
    record.currency = record.left[0].currency;
  } else if (record.left[0].currency !== record.right[0].currency) {
    record.status = "currency_mismatch";
  } else {
    record.currency = record.left[0].currency;
    const delta = BigInt(record.right[0].amountCents) - BigInt(record.left[0].amountCents);
    record.deltaCents = delta.toString();
    record.status = delta === 0n ? "matched" : "amount_mismatch";
  }
  return record;
}

function addMoney(totals, currency, amount) {
  totals.set(currency, (totals.get(currency) || 0n) + amount);
}

function moneyObject(totals) {
  return Object.fromEntries([...totals.entries()].sort(([a], [b]) => compareText(a, b)).map(([currency, amount]) => [currency, amount.toString()]));
}

// Snapshot the actual selections, not the header suggestions or later UI state.
function sourceReviewDetails(source, mapping, defaultCurrency, evidence) {
  const column = (index) => ({ position: index + 1, name: source.headers[index] });
  const empty = evidence.filter((row) => row.id === "").length;
  const whitespaceOnly = evidence.filter((row) => row.id !== "" && row.id.trim() === "").length;
  return {
    dataRowCount: source.rows.length,
    blankIdRows: { total: empty + whitespaceOnly, empty, whitespaceOnly },
    selectedColumns: {
      reference: column(mapping.id),
      amount: column(mapping.amount),
      currency: mapping.currency === -1
        ? { mode: "default", value: normalizeCurrency(defaultCurrency) }
        : { mode: "column", ...column(mapping.currency) },
    },
    parserWarnings: [...(source.warnings || [])],
  };
}

function reportMapping(source, mapping, defaultCurrency) {
  return {
    idColumn: source.headers[mapping.id],
    amountColumn: source.headers[mapping.amount],
    currencyColumn: mapping.currency === -1 ? "" : source.headers[mapping.currency],
    defaultCurrency: mapping.currency === -1 ? normalizeCurrency(defaultCurrency) : "",
  };
}

/**
 * Reconcile exact IDs; never infer pairs or add amounts within duplicate groups.
 * Blank IDs are individual invalid records. Other invalid rows retain their ID
 * group, preventing a valid duplicate from being silently matched instead.
 * Delta means right minus left, and exists only for valid same-currency pairs.
 */
export function reconcile(left, right, leftMap, rightMap, options = {}) {
  validateSource(left, leftMap, "Left");
  validateSource(right, rightMap, "Right");
  const leftEvidence = makeEvidence(left, leftMap, options.leftDefaultCurrency ?? "USD", "Left");
  const rightEvidence = makeEvidence(right, rightMap, options.rightDefaultCurrency ?? "USD", "Right");
  const groups = new Map();
  const blankIdGroups = [];
  for (const [side, evidence] of [["left", leftEvidence], ["right", rightEvidence]]) {
    for (const row of evidence) {
      if (!row.id.trim()) {
        blankIdGroups.push({ id: row.id, left: side === "left" ? [row] : [], right: side === "right" ? [row] : [] });
        continue;
      }
      if (!groups.has(row.id)) groups.set(row.id, { id: row.id, left: [], right: [] });
      groups.get(row.id)[side].push(row);
    }
  }
  const records = [...groups.values(), ...blankIdGroups].map(classify).sort((a, b) =>
    compareText(a.id, b.id)
    || Math.min(...a.left.map((row) => row.line), ...a.right.map((row) => row.line)) - Math.min(...b.left.map((row) => row.line), ...b.right.map((row) => row.line))
    || (a.left.length ? 0 : 1) - (b.left.length ? 0 : 1));
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  const gross = new Map();
  const net = new Map();
  const deltas = new Map();
  for (const record of records) {
    counts[record.status] += 1;
    if (record.status === "matched") {
      const cents = BigInt(record.left[0].amountCents);
      addMoney(gross, record.currency, cents < 0n ? -cents : cents);
      addMoney(net, record.currency, cents);
    } else if (record.status === "amount_mismatch") {
      addMoney(deltas, record.currency, BigInt(record.deltaCents));
    }
  }
  return {
    headers: { left: [...left.headers], right: [...right.headers] },
    reviewDetails: {
      left: sourceReviewDetails(left, leftMap, options.leftDefaultCurrency ?? "USD", leftEvidence),
      right: sourceReviewDetails(right, rightMap, options.rightDefaultCurrency ?? "USD", rightEvidence),
    },
    // Capture the confirmed mapping now, so later input changes cannot alter
    // the explanation attached to this result. Matching and totals are unchanged.
    reportContext: {
      mappings: {
        left: reportMapping(left, leftMap, options.leftDefaultCurrency ?? "USD"),
        right: reportMapping(right, rightMap, options.rightDefaultCurrency ?? "USD"),
      },
      idMatchingRule: ID_MATCHING_RULE,
      blankIdRule: BLANK_ID_RULE,
      blankIdRows: {
        left: leftEvidence.filter((row) => !row.id.trim()).length,
        right: rightEvidence.filter((row) => !row.id.trim()).length,
      },
    },
    records,
    summary: {
      sourceRows: { left: left.rows.length, right: right.rows.length },
      recordCount: records.length,
      counts,
      // Each matched pair is counted once. Gross uses absolute values; net is signed.
      matchedGrossByCurrency: moneyObject(gross),
      matchedNetByCurrency: moneyObject(net),
      amountMismatchDeltaByCurrency: moneyObject(deltas),
    },
  };
}

function reportCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  // Quoting alone does not stop spreadsheet formulas. Preserve the content as
  // text with a leading apostrophe when a formula/control prefix is present.
  if (/^[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

/**
 * One report row per source row, including every duplicate and invalid row.
 * Original columns are retained under left:/right: header prefixes.
 * Group delta is populated once per group, so summing it cannot double-count.
 * Formula-risk cells are apostrophe-prefixed; all fields use CSV quoting.
 * Context columns are appended after all original columns. Per-source blank-ID
 * totals repeat on every evidence row for portability; they must not be summed.
 */
export function buildReportCsv(result) {
  if (!result || !Array.isArray(result.records) || !Array.isArray(result.headers?.left) || !Array.isArray(result.headers?.right)) {
    throw new TypeError("Report input must be a reconciliation result.");
  }
  const headers = [
    "record", "status", "id", "side", "source_line", "source_amount",
    "normalized_currency", "amount_cents", "group_currency",
    "group_delta_cents_right_minus_left", "errors",
    ...result.headers.left.map((header) => `left:${header}`),
    ...result.headers.right.map((header) => `right:${header}`),
    "report_format_version", "mapped_id_column", "mapped_amount_column",
    "mapped_currency_column", "default_currency", "id_matching_rule",
    "blank_id_rule", "blank_id_rows_left_source", "blank_id_rows_right_source",
  ];
  const lines = [headers.map(reportCell).join(",")];
  result.records.forEach((record, index) => {
    let first = true;
    for (const side of ["left", "right"]) {
      const evidence = [...record[side]].sort((a, b) => a.line - b.line);
      for (const row of evidence) {
        const context = result.reportContext;
        const mapping = context?.mappings?.[side];
        const values = [
          index + 1, record.status, record.id, side, row.line, row.amount,
          row.currency, row.amountCents, record.currency,
          first ? record.deltaCents : "", row.errors.join("; "),
          ...(side === "left" ? row.values : result.headers.left.map(() => "")),
          ...(side === "right" ? row.values : result.headers.right.map(() => "")),
          REPORT_FORMAT_VERSION, mapping?.idColumn, mapping?.amountColumn,
          mapping?.currencyColumn, mapping?.defaultCurrency,
          context?.idMatchingRule, context?.blankIdRule,
          context?.blankIdRows?.left, context?.blankIdRows?.right,
        ];
        lines.push(values.map(reportCell).join(","));
        first = false;
      }
    }
  });
  return `${lines.join("\r\n")}\r\n`;
}

/** Human-readable per-run metadata; no dates or inferred source identities. */
export function buildReviewMetadata(result, { leftName = "", rightName = "" } = {}) {
  if (!result?.reviewDetails?.left || !result?.reviewDetails?.right) {
    throw new TypeError("Review metadata requires a reconciliation result with captured settings.");
  }
  return {
    format: "reconcile-review-details",
    formatVersion: 1,
    applicationVersion: APP_VERSION,
    evidenceReport: "reconcile-evidence-report.csv",
    sourceFiles: {
      left: { label: "A — Reference", name: String(leftName), ...result.reviewDetails.left },
      right: { label: "B — Comparison", name: String(rightName), ...result.reviewDetails.right },
    },
    matchingRules: {
      referenceComparison: "Exact string equality: case, leading zeros and all spaces are preserved. Nonblank references are never trimmed or normalized.",
      blankReferenceDefinition: "An empty string, or a nonempty string for which JavaScript String.prototype.trim() returns an empty string. This includes whitespace such as spaces, tabs and non-breaking spaces; a zero-width space (U+200B) is not removed by trim().",
      blankReferenceHandling: "Each blank-reference source row is an individual invalid record; blank references are never matched to one another.",
      duplicateReferences: "Repeated nonblank references remain ambiguous groups; records are not automatically paired, summed, netted or allocated.",
      amountComparison: "Exact signed integer cents represented as decimal strings. At most two decimal places; no rounding, tolerance or currency conversion.",
      currencyComparison: "Currency cells are trimmed and uppercased. A selected default is used only when no currency column is mapped; a blank mapped currency is invalid.",
      groupDifference: "Comparison B minus reference A, only for valid one-to-one pairs in the same currency. The report records each group difference once.",
    },
    countDefinitions: {
      dataRowCount: "Parsed data records, excluding the header and skipped empty physical lines. A quoted multiline record counts once.",
      blankIdRows: "Counts in the selected reference column: total = empty + whitespaceOnly. A nonblank ID with surrounding spaces is not blank.",
      columnPosition: "One-based position in the source CSV header; name preserves the original header text.",
      sourceLine: "Physical starting line of each original CSV record, not a renumbered data-row index.",
    },
    csvExport: {
      reportFormatVersion: REPORT_FORMAT_VERSION,
      encoding: "UTF-8 with BOM",
      formulaSensitiveText: "Formula-sensitive cells have a protective leading apostrophe in the CSV. Original source values remain in the application evidence view.",
      scope: "Every source row is exported, regardless of the current screen filter or search.",
    },
    summary: result.summary,
    limitation: "A comparison aid, not proof of payment status, source authenticity or accounting accuracy. Keep the original files and review exceptions.",
  };
}

// A minimal ZIP writer using the stored (uncompressed) method. Fixed entry names
// and timestamps keep identical runs reproducible; there are no dependencies.
function storedZip(entries) {
  const encode = (value) => new TextEncoder().encode(value);
  const crc32 = (bytes) => {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  let centralSize = 0;
  for (const [name, text] of entries) {
    const filename = encode(name);
    const data = encode(text);
    const crc = crc32(data);
    const local = new Uint8Array(30 + filename.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filenames.
    lv.setUint16(12, 0x0021, true); // 1980-01-01; fixed, not a run timestamp.
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, filename.length, true);
    local.set(filename, 30);
    localParts.push(local, data);
    const central = new Uint8Array(46 + filename.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(14, 0x0021, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, filename.length, true);
    cv.setUint32(42, offset, true);
    central.set(filename, 46);
    centralParts.push(central);
    offset += local.length + data.length;
    centralSize += central.length;
  }
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const archive = new Uint8Array(offset + centralSize + end.length);
  let position = 0;
  for (const part of [...localParts, ...centralParts, end]) {
    archive.set(part, position);
    position += part.length;
  }
  return archive;
}

/** One download keeps the unchanged CSV and its comparison details together. */
export function buildReviewBundle(result, sourceNames = {}) {
  const metadata = buildReviewMetadata(result, sourceNames);
  return storedZip([
    ["reconcile-evidence-report.csv", "\uFEFF" + buildReportCsv(result)],
    ["reconcile-review-details.json", JSON.stringify(metadata, null, 2) + "\n"],
  ]);
}
