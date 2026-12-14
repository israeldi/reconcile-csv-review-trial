import test from "node:test";
import assert from "node:assert/strict";
import { parseCsv, inferMapping, reconcile, buildReportCsv, SUPPORTED_CURRENCIES } from "../source/engine.js";

const csv = (rows, headers = ["id", "amount", "currency"]) => parseCsv([
  headers,
  ...rows,
].map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\n"));
const map = { id: 0, amount: 1, currency: 2 };
const compare = (leftRows, rightRows, options) => reconcile(csv(leftRows), csv(rightRows), map, map, options);
const status = (result, id) => result.records.find((record) => record.id === id);
const money = (amount, currency = "USD") => compare([["x", amount, currency]], [["x", "0", currency]]).records[0].left[0];

function assertConserved(result, left, right) {
  for (const side of ["left", "right"]) {
    const original = side === "left" ? left : right;
    const evidence = result.records.flatMap((record) => record[side]);
    assert.equal(evidence.length, original.rows.length, `${side}: all source rows retained`);
    assert.equal(new Set(evidence.map((row) => row.line)).size, evidence.length, `${side}: no source row repeated`);
    assert.deepEqual(evidence.map(({ line, values }) => ({ line, values })).sort((a, b) => a.line - b.line), original.rows);
  }
}

test("CSV preserves BOM-safe headers, quoted commas, doubled quotes, CRLF, and physical line numbers", () => {
  const parsed = parseCsv('\uFEFFid,note,amount\r\n001,"hello, ""world""\r\nnext line",12.34\r\n\r\n002,plain,0\r\n');
  assert.deepEqual(parsed.headers, ["id", "note", "amount"]);
  assert.deepEqual(parsed.rows, [
    { line: 2, values: ["001", 'hello, "world"\r\nnext line', "12.34"] },
    { line: 5, values: ["002", "plain", "0"] },
  ]);
  assert.deepEqual(parsed.warnings, ["Skipped empty line 4."]);
});

test("CSV preserves whitespace, empty quoted fields, trailing empty cells, and final unterminated line", () => {
  assert.deepEqual(parseCsv('id,a,b\n 001 ,"",\n002, x ,z').rows, [
    { line: 2, values: [" 001 ", "", ""] },
    { line: 3, values: ["002", " x ", "z"] },
  ]);
  assert.deepEqual(parseCsv("id,amount\ra,1\rb,2").rows.map((row) => row.line), [2, 3]);
  assert.deepEqual(parseCsv("\nid,amount\n").warnings, ["Skipped empty line 1."]);
  assert.deepEqual(parseCsv("id,amount").rows, []);
});

test("CSV rejects malformed syntax, malformed headers, and inconsistent field counts", () => {
  const examples = [
    ["", /header row/], ["\n\n", /header row/],
    ["id,\na,1", /blank/], ["id, ID\na,1", /Duplicate header/],
    ['id,amount\na,"1', /Unterminated/], ['id,amount\na,1"2', /Unexpected quote/],
    ['id,amount\na,"1" garbage', /closing quote/], ['id,amount\na,"1" ', /closing quote/],
    ["id,amount\na", /Expected 2 fields/], ["id,amount\na,1,USD", /Expected 2 fields/],
    ["id,amount\na,\0", /NUL/],
  ];
  for (const [input, expected] of examples) {
    assert.throws(() => parseCsv(input), expected, JSON.stringify(input));
  }
  assert.throws(() => parseCsv('id,amount\n"a\nb",1\nc'), (error) => error.name === "CsvError" && error.line === 4);
});

test("CSV enforces configurable limits and checks limit configuration", () => {
  assert.equal(parseCsv("id,amount\na,1", { maxRows: 1, maxColumns: 2 }).rows.length, 1);
  assert.throws(() => parseCsv("id,amount\na,1\nb,2", { maxRows: 1 }), /row limit/);
  assert.throws(() => parseCsv("id,amount", { maxColumns: 1 }), /column limit/);
  assert.throws(() => parseCsv("id,amount", { maxRows: 0 }), /positive safe integer/);
  assert.throws(() => parseCsv("id,amount", { maxColumns: 1.5 }), /positive safe integer/);
  assert.throws(() => parseCsv(null), /must be text/);
});

test("mapping inference uses unique conservative aliases only", () => {
  assert.deepEqual(inferMapping(["Transaction_ID", "Payment Amount", "Currency-Code", "notes"]), map);
  assert.deepEqual(inferMapping(["customer", "balance", "country"]), { id: -1, amount: -1, currency: -1 });
  assert.deepEqual(inferMapping(["id", "payment id", "amount", "currency"]), { id: -1, amount: 2, currency: 3 });
  assert.deepEqual(inferMapping(["id", "amount", "gross_amount", "currency", "currency_code"]), { id: 0, amount: -1, currency: -1 });
});

test("money accepts exact cents, common USD signs, valid grouping, and negative parentheses", () => {
  for (const [input, expected] of [
    ["0", "0"], ["12", "1200"], ["12.3", "1230"], ["12.34", "1234"],
    ["+12.34", "1234"], ["-12.34", "-1234"], ["$1,234.56", "123456"],
    ["-$1,234.56", "-123456"], ["$-1,234.56", "-123456"], ["($1,234.56)", "-123456"],
    ["(12.34)", "-1234"], [" 12.34 ", "1234"], ["-0.00", "0"], ["0001.01", "101"],
  ]) {
    const evidence = money(input);
    assert.equal(evidence.amountCents, expected, input);
    assert.deepEqual(evidence.errors, [], input);
    assert.equal(evidence.amount, input, "source amount remains unchanged");
  }
});

test("money rejects malformed grouping, excess precision, exponent syntax, ambiguous locale formats, and conflicting signs", () => {
  for (const input of ["", " ", "NaN", "Infinity", "1e3", "1.001", "12,34", "1,23,456", "1,2345", "1.234,56", "1 234.56", ".50", "1.", "--1", "++1", "($-1)", "(-1)", "1USD", "$", "$$1", "−1.00"]) {
    const evidence = money(input);
    assert.equal(evidence.amountCents, null, input);
    assert.ok(evidence.errors.length, input);
  }
  assert.ok(money("$1.00", "EUR").errors.some((error) => error.includes("only for USD")));
});

test("arithmetic stays exact beyond Number.MAX_SAFE_INTEGER and JSON serialization remains valid", () => {
  const result = compare([["huge", "900719925474099312345.67", "USD"]], [["huge", "900719925474099312345.68", "USD"]]);
  assert.equal(result.records[0].left[0].amountCents, "90071992547409931234567");
  assert.equal(result.records[0].deltaCents, "1");
  assert.deepEqual(result.summary.amountMismatchDeltaByCurrency, { USD: "1" });
  assert.doesNotThrow(() => JSON.stringify(result));
});

test("currency is explicit, case-normalized, limited to supported two-decimal codes, and never inferred from dollars", () => {
  assert.ok(SUPPORTED_CURRENCIES.includes("USD"));
  assert.equal(compare([["x", "1", " eur "]], [["x", "1.00", "EUR"]]).records[0].status, "matched");
  for (const code of ["", " ", "XYZ", "US", "JPY", "KWD", "$", "__proto__"]) {
    assert.equal(compare([["x", "1", code]], [["x", "1", "USD"]]).records[0].status, "invalid", code);
  }
  const left = csv([["x", "1"]], ["id", "amount"]);
  const right = csv([["x", "1"]], ["id", "amount"]);
  const noCurrency = { id: 0, amount: 1, currency: -1 };
  assert.equal(reconcile(left, right, noCurrency, noCurrency).records[0].currency, "USD");
  assert.equal(reconcile(left, right, noCurrency, noCurrency, { leftDefaultCurrency: "EUR", rightDefaultCurrency: "EUR" }).records[0].currency, "EUR");
  assert.equal(reconcile(left, right, noCurrency, noCurrency, { leftDefaultCurrency: "USD", rightDefaultCurrency: "EUR" }).records[0].status, "currency_mismatch");
  assert.throws(() => reconcile(left, right, noCurrency, noCurrency, { leftDefaultCurrency: "JPY" }), /default currency/);
  const mappedBlank = compare([["x", "1", ""]], [["x", "1", "USD"]], { leftDefaultCurrency: "USD" });
  assert.equal(mappedBlank.records[0].status, "invalid");
});

test("IDs remain exact, preserving leading zeros, case, whitespace, and Unicode distinctions", () => {
  const left = [["001", "1", "USD"], ["a", "1", "USD"], [" x", "1", "USD"], ["é", "1", "USD"], ["__proto__", "1", "USD"]];
  const right = [["1", "1", "USD"], ["A", "1", "USD"], ["x", "1", "USD"], ["e\u0301", "1", "USD"], ["__proto__", "1", "USD"]];
  const result = compare(left, right);
  assert.equal(result.summary.counts.matched, 1);
  assert.equal(result.summary.counts.missing_left, 4);
  assert.equal(result.summary.counts.missing_right, 4);
  assert.equal(status(result, "001").left[0].id, "001");
});

test("synthetic demo covers every status with transparent evidence and no cross-currency arithmetic", () => {
  const left = csv([
    ["001", "100.00", "USD"], ["delta", "10", "USD"], ["currency", "20", "USD"],
    ["left-only", "3", "USD"], ["duplicate", "4", "USD"], ["duplicate", "5", "USD"],
    ["invalid", "1.001", "USD"], ["euro", "7", "EUR"], ["refund", "(2.00)", "USD"],
  ]);
  const right = csv([
    ["001", "$100", "USD"], ["delta", "10.01", "USD"], ["currency", "20", "EUR"],
    ["right-only", "8", "USD"], ["duplicate", "9", "USD"], ["invalid", "1", "USD"],
    ["euro", "7.00", "EUR"], ["refund", "-2", "USD"],
  ]);
  const originalLeft = JSON.stringify(left);
  const originalRight = JSON.stringify(right);
  const result = reconcile(left, right, map, map);
  assert.deepEqual(result.summary.counts, {
    matched: 3, amount_mismatch: 1, currency_mismatch: 1,
    missing_left: 1, missing_right: 1, ambiguous_duplicate: 1, invalid: 1,
  });
  assert.deepEqual(result.summary.sourceRows, { left: 9, right: 8 });
  assert.equal(result.summary.recordCount, 9);
  assert.deepEqual(result.summary.matchedGrossByCurrency, { EUR: "700", USD: "10200" });
  assert.deepEqual(result.summary.matchedNetByCurrency, { EUR: "700", USD: "9800" });
  assert.deepEqual(result.summary.amountMismatchDeltaByCurrency, { USD: "1" });
  assert.equal(status(result, "currency").deltaCents, null);
  assert.equal(status(result, "duplicate").deltaCents, null);
  assert.equal(status(result, "duplicate").left.length, 2);
  assert.equal(status(result, "invalid").left[0].amount, "1.001");
  assertConserved(result, left, right);
  assert.equal(JSON.stringify(left), originalLeft);
  assert.equal(JSON.stringify(right), originalRight);
});

test("duplicates are never auto-paired or netted, including identical amounts and invalid members", () => {
  for (const [left, right] of [
    [[["x", "1", "USD"], ["x", "1", "USD"]], [["x", "1", "USD"], ["x", "1", "USD"]]],
    [[["x", "1", "USD"], ["x", "2", "USD"]], [["x", "3", "USD"]]],
    [[["x", "1", "USD"], ["x", "bad", "USD"]], [["x", "1", "USD"]]],
    [[], [["x", "1", "USD"], ["x", "1", "USD"]]],
  ]) {
    const a = csv(left);
    const b = csv(right);
    const result = reconcile(a, b, map, map);
    assert.equal(result.records.length, 1);
    assert.equal(result.records[0].status, "ambiguous_duplicate");
    assert.equal(result.records[0].deltaCents, null);
    assert.deepEqual(result.summary.matchedGrossByCurrency, {});
    assert.deepEqual(result.summary.amountMismatchDeltaByCurrency, {});
    assertConserved(result, a, b);
  }
});

test("blank IDs are separate invalid rows; other invalid rows remain visible even when unpaired", () => {
  const left = csv([["", "1", "USD"], ["", "2", "USD"], [" ", "3", "USD"], ["bad", "bad", "USD"]]);
  const right = csv([["", "1", "USD"]]);
  const result = reconcile(left, right, map, map);
  assert.equal(result.summary.counts.invalid, 5);
  assert.equal(result.summary.counts.matched, 0);
  assert.equal(result.summary.counts.ambiguous_duplicate, 0);
  assertConserved(result, left, right);
});

test("delta is right minus left, summarized by currency only for valid unique pairs", () => {
  const result = compare(
    [["usd-down", "10", "USD"], ["usd-up", "1", "USD"], ["eur", "2", "EUR"], ["cross", "1000", "USD"]],
    [["usd-down", "9", "USD"], ["usd-up", "1.01", "USD"], ["eur", "3", "EUR"], ["cross", "1", "EUR"]],
  );
  assert.equal(status(result, "usd-down").deltaCents, "-100");
  assert.deepEqual(result.summary.amountMismatchDeltaByCurrency, { EUR: "100", USD: "-99" });
});

test("invalid mappings and forged parsed rows are rejected before reconciliation", () => {
  const source = csv([["x", "1", "USD"]]);
  assert.throws(() => reconcile(source, source, null, map), /mapping is required/);
  assert.throws(() => reconcile(source, source, { ...map, id: -1 }, map), /id mapping/);
  assert.throws(() => reconcile(source, source, { ...map, currency: 3 }, map), /currency mapping/);
  assert.throws(() => reconcile(source, source, { ...map, amount: 0 }, map), /different column/);
  assert.throws(() => reconcile({ ...source, rows: [{ line: 2, values: ["x"] }] }, source, map, map), /invalid parsed row/);
});

test("empty sources produce an empty, serializable summary and a header-only report", () => {
  const result = compare([], []);
  assert.equal(result.summary.recordCount, 0);
  assert.equal(Object.values(result.summary.counts).reduce((sum, count) => sum + count, 0), 0);
  assert.deepEqual(result.summary.matchedGrossByCurrency, {});
  assert.equal(parseCsv(buildReportCsv(result)).rows.length, 0);
});

test("CSV evidence export contains every source value and only one delta per group", () => {
  const left = csv([["001", "1", "USD", 'note, with "quotes"\nand newline'], ["dup", "2", "EUR", "a"], ["dup", "3", "EUR", "b"]], ["id", "amount", "currency", "notes"]);
  const right = csv([["001", "1.01", "USD"], ["dup", "5", "EUR"]]);
  const result = reconcile(left, right, map, map);
  const output = buildReportCsv(result);
  const report = parseCsv(output);
  assert.equal(report.rows.length, 5);
  const column = (name) => report.headers.indexOf(name);
  assert.equal(report.rows.find((row) => row.values[column("side")] === "left" && row.values[column("id")] === "001").values[column("left:notes")], left.rows[0].values[3]);
  assert.equal(report.rows.filter((row) => row.values[column("group_delta_cents_right_minus_left")] !== "").length, 1);
  assert.equal(report.rows.find((row) => row.values[column("group_delta_cents_right_minus_left")] !== "").values[column("group_delta_cents_right_minus_left")], "1");
  assert.equal(output, buildReportCsv(result), "export is deterministic");
});

test("CSV export neutralizes spreadsheet formulas including whitespace, Unicode/control prefixes, and quoted attacks", () => {
  const dangerous = ['=HYPERLINK("https://example.invalid")', "+SUM(1,1)", "-1+2", "@SUM(1)", "  =1+1", "\t=1+1", "\r=1+1", "\n=1+1", "\uFEFF=1+1", "\u200b=1+1"];
  const left = csv(dangerous.map((value, index) => [`safe-${index}`, "1", "USD", value]), ["id", "amount", "currency", "note"]);
  const right = csv([]);
  const report = parseCsv(buildReportCsv(reconcile(left, right, map, map)));
  const noteIndex = report.headers.indexOf("left:note");
  for (let index = 0; index < report.rows.length; index += 1) {
    assert.equal(report.rows[index].values[noteIndex], `'${dangerous[index]}`);
  }
  const attackId = compare([["=1+1", "1", "USD"]], []);
  const attackReport = parseCsv(buildReportCsv(attackId));
  assert.equal(attackReport.rows[0].values[attackReport.headers.indexOf("id")], "'=1+1");
});

test("conservation holds across deterministic mixed groups and both sides of duplicates", () => {
  const leftRows = [];
  const rightRows = [];
  for (let index = 0; index < 200; index += 1) {
    const id = String(index).padStart(4, "0");
    leftRows.push([id, `${index}.01`, index % 3 ? "USD" : "EUR"]);
    if (index % 5) rightRows.push([id, `${index}.${index % 7 ? "01" : "02"}`, index % 3 ? "USD" : "EUR"]);
    if (index % 11 === 0) leftRows.push([id, "bad", "USD"]);
    if (index % 13 === 0) rightRows.push([id, "0", "USD"]);
  }
  const left = csv(leftRows);
  const right = csv(rightRows);
  const result = reconcile(left, right, map, map);
  assertConserved(result, left, right);
  assert.equal(parseCsv(buildReportCsv(result)).rows.length, left.rows.length + right.rows.length);
  assert.equal(Object.values(result.summary.counts).reduce((sum, count) => sum + count, 0), result.records.length);
});
