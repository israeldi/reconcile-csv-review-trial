import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {openImport, materializeImport, validateMappedImport} from '../source/importer.js';
import {planCompleteReferenceSample} from '../source/reference-sample.js';
import {reconcile} from '../source/engine.js';

const encoder = new TextEncoder();
const mapping = {id: 0, amount: 1, currency: 2};
const errorCode = code => error => error?.code === code;
const csvField = value => /[",\r\n]/.test(String(value)) ? '"' + String(value).replaceAll('"', '""') + '"' : String(value);
async function csvSource(rows, name = 'source.csv', headers = ['Invoice ID', 'Amount', 'Currency']) {
  const text = [headers, ...rows].map(row => row.map(csvField).join(',')).join('\n') + '\n';
  const doc = await openImport({name, bytes: encoder.encode(text)});
  return {doc, selection: {...doc.suggestedSelection}, referenceColumn: 0, settings: {referenceRule: 'exact', referenceFormat: 'raw'}};
}
const moneyRows = references => references.map(reference => [reference, '10.00', 'USD']);

const context = {setTimeout, clearTimeout, setImmediate, Uint8Array, ArrayBuffer, DataView, TextDecoder, TextEncoder, Buffer};
context.globalThis = context;
vm.runInNewContext(readFileSync(new URL('../vendor/exceljs-4.4.0.min.js', import.meta.url), 'utf8'), context);
globalThis.ExcelJS = context.ExcelJS;
async function workbookSource(rows, change = () => {}) {
  const workbook = new globalThis.ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Invoices');
  // The vendor runs in a separate VM realm; set cells directly rather than
  // passing host-realm arrays to ExcelJS's row.values instanceof checks.
  ['Invoice ID', 'Amount', 'Currency'].forEach((value, column) => {sheet.getCell(1, column + 1).value = value;});
  rows.forEach((row, index) => row.forEach((value, column) => {sheet.getCell(index + 2, column + 1).value = value;}));
  change(sheet);
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
  const doc = await openImport({name: 'source.xlsx', bytes});
  return {doc, selection: {...doc.suggestedSelection}, referenceColumn: 0, settings: {referenceRule: 'exact', referenceFormat: 'displayed'}};
}

test('sample retains distant duplicate payments: 30 invoices and 60 payments yield 12 complete ambiguous groups', async () => {
  const ids = Array.from({length: 30}, (_, index) => `INV-${String(index + 1).padStart(2, '0')}`);
  const left = await csvSource(moneyRows(ids), 'invoices.csv');
  const right = await csvSource(moneyRows([...ids, ...ids]), 'payments.csv');
  const plan = planCompleteReferenceSample({left, right});
  assert.deepEqual(plan.references, ids.slice(0, 12).map(reference => ({reference, leftRows: 1, rightRows: 2})));
  assert.deepEqual(plan.summary.selectedRows, {left: 12, right: 24});
  assert.deepEqual(plan.summary.tableRows, {left: 30, right: 60});
  assert.equal(plan.summary.totalReferenceCount, 30);
  assert.equal(plan.summary.excludedReferenceCount, 18);
  assert.deepEqual(plan.selections.right.sourceRows, [
    ...Array.from({length: 12}, (_, index) => index + 2),
    ...Array.from({length: 12}, (_, index) => index + 32),
  ]);
  const a = materializeImport(left.doc, plan.selections.left, {maxRows: 25});
  const b = materializeImport(right.doc, plan.selections.right, {maxRows: 25});
  const result = reconcile(a, b, mapping, mapping);
  assert.equal(result.records.length, 12);
  assert.ok(result.records.every(record => record.status === 'ambiguous_duplicate'));
  assert.equal(result.records.filter(record => record.status === 'matched').length, 0);
  assert.deepEqual(result.summary.sourceRows, {left: 12, right: 24});
});

test('sample interleaves both sources, retains one-sided references, and never selects by amount or currency', async () => {
  const left = await csvSource([['A-only', 'broken amount', 'XXX'], ['SHARED', '99', 'USD'], ['A-tail', '1', 'USD']]);
  const right = await csvSource([['B-only', '1', 'EUR'], ['SHARED', '1', 'EUR'], ['B-tail', '1', 'USD']]);
  const plan = planCompleteReferenceSample({left, right}, {maxRows: 2});
  assert.deepEqual(plan.references, [
    {reference: 'A-only', leftRows: 1, rightRows: 0},
    {reference: 'B-only', leftRows: 0, rightRows: 1},
    {reference: 'SHARED', leftRows: 1, rightRows: 1},
  ]);
  assert.deepEqual(plan.summary.selectedRows, {left: 2, right: 2});
  const changedLeft = await csvSource(moneyRows(['A-only', 'SHARED', 'A-tail']));
  const changedRight = await csvSource(moneyRows(['B-only', 'SHARED', 'B-tail']));
  assert.deepEqual(plan, planCompleteReferenceSample({left: changedLeft, right: changedRight}, {maxRows: 2}));
});

test('sample skips whole oversized and capacity-limited groups and reports why they were excluded', async () => {
  const left = await csvSource(moneyRows([...Array(26).fill('BIG'), 'A', 'B', 'B', 'C']));
  const right = await csvSource(moneyRows(['BIG', 'A', 'B', 'B', 'C']));
  const plan = planCompleteReferenceSample({left, right}, {maxRows: 3});
  assert.deepEqual(plan.references.map(group => group.reference), ['A', 'B']);
  assert.equal(plan.summary.oversizedReferenceCount, 1);
  assert.equal(plan.summary.capacityExcludedReferenceCount, 1);
  assert.equal(plan.summary.excludedReferenceCount, 2);
  assert.deepEqual(plan.summary.selectedRows, {left: 3, right: 3});
});

test('sample errors instead of returning a one-source or empty selection', async () => {
  const left = await csvSource(moneyRows(Array(26).fill('BIG')));
  const right = await csvSource(moneyRows(['BIG', 'RIGHT-ONLY']));
  assert.throws(() => planCompleteReferenceSample({left, right}), error => {
    assert.equal(error.code, 'SAMPLE_EMPTY');
    assert.equal(error.summary.oversizedReferenceCount, 1);
    assert.deepEqual(error.summary.selectedRows, {left: 0, right: 1});
    return true;
  });
});

test('sample discloses blank-reference exclusions and re-expands a prior sample to its full base range without mutation', async () => {
  const left = await csvSource(moneyRows(['', 'A', ' \t ', 'A']));
  const right = await csvSource(moneyRows(['A']));
  left.selection.sourceRows = Object.freeze([3]);
  Object.freeze(left.selection);
  const before = JSON.stringify({left, right});
  const plan = planCompleteReferenceSample({left, right});
  assert.deepEqual(plan.summary.blankReferenceRows, {left: 2, right: 0});
  assert.deepEqual(plan.selections.left.sourceRows, [3, 5]);
  assert.deepEqual(plan.references, [{reference: 'A', leftRows: 2, rightRows: 1}]);
  assert.equal(plan.summary.tableRows.left, 4);
  assert.equal(JSON.stringify({left, right}), before);
  assert.match(plan.summary.scope, /Blank-reference rows are excluded, not reviewed/);
});

test('sample preserves exact case, surrounding spaces and leading zeros; normalization requires a new supported plan', async () => {
  const left = await csvSource(moneyRows(['A', ' a ', '001']));
  const right = await csvSource(moneyRows(['a', ' a ', '1']));
  const plan = planCompleteReferenceSample({left, right});
  assert.deepEqual(plan.references.map(group => group.reference), ['A', 'a', ' a ', '001', '1']);
  for (const referenceRule of ['trim', 'trim-case']) {
    assert.throws(() => planCompleteReferenceSample({left: {...left, settings: {...left.settings, referenceRule}}, right}), errorCode('SAMPLE_REFERENCE_RULE'));
  }
});

test('sample uses the mapped reference column, not the first column or an amount-shaped identifier', async () => {
  const headers = ['Amount', 'Reference', 'Currency'];
  const left = await csvSource([['10', 'A', 'USD'], ['10', 'B', 'USD']], 'left.csv', headers);
  const right = await csvSource([['999', 'A', 'USD'], ['-4', 'B', 'EUR']], 'right.csv', headers);
  left.referenceColumn = right.referenceColumn = 1;
  assert.deepEqual(planCompleteReferenceSample({left, right}).references.map(group => group.reference), ['A', 'B']);
  for (const referenceColumn of [-1, 3, 0.5, undefined]) {
    assert.throws(() => planCompleteReferenceSample({left: {...left, referenceColumn}, right}), errorCode('SAMPLE_REFERENCE_COLUMN'));
  }
});

test('sample reuses verified XLSX displayed reference text and preserves original worksheet rows', async () => {
  const left = await workbookSource([[7, 10, 'USD'], ['00123', 20, 'USD']], sheet => {sheet.getCell('A2').numFmt = '00000';});
  const right = await csvSource(moneyRows(['00007', '00123']));
  const plan = planCompleteReferenceSample({left, right});
  assert.deepEqual(plan.references, [
    {reference: '00007', leftRows: 1, rightRows: 1},
    {reference: '00123', leftRows: 1, rightRows: 1},
  ]);
  const parsed = materializeImport(left.doc, plan.selections.left, {maxRows: 25});
  assert.equal(parsed.rows[0].line, 2);
  assert.equal(parsed.rows[0].values[0], '7');
  assert.equal(parsed.cellMetadata[2][0].display, '00007');
  assert.equal(validateMappedImport(parsed, mapping, {referenceFormat: 'displayed'}).parsed.rows[0].values[0], '00007');
  assert.throws(() => planCompleteReferenceSample({left: {...left, settings: {...left.settings, referenceFormat: 'raw'}}, right}), errorCode('REFERENCE_FORMAT'));
});

test('sample blocks unsafe and formula reference cells anywhere in the base scope, including after capacity is filled', async () => {
  const right = await csvSource(moneyRows(['A']));
  const unsafe = await workbookSource([['A', 10, 'USD'], [9007199254740992, 20, 'USD']]);
  assert.throws(() => planCompleteReferenceSample({left: unsafe, right}, {maxRows: 1}), errorCode('UNSAFE_REFERENCE'));
  const formula = await workbookSource([['A', 10, 'USD'], [{formula: '"A"', result: 'A'}, 20, 'USD']]);
  formula.settings.formulaPolicy = 'cached-values';
  assert.throws(() => planCompleteReferenceSample({left: formula, right}, {maxRows: 1}), errorCode('MAPPED_FORMULA'));
});

test('sample does not inspect amount formulas as references or silently remove their complete group', async () => {
  const left = await workbookSource([['A', {formula: '5+5', result: 10}, 'USD']]);
  const right = await csvSource(moneyRows(['A']));
  const plan = planCompleteReferenceSample({left, right});
  assert.deepEqual(plan.references, [{reference: 'A', leftRows: 1, rightRows: 1}]);
  const parsed = materializeImport(left.doc, plan.selections.left);
  assert.throws(() => validateMappedImport(parsed, mapping, {referenceFormat: 'displayed'}), errorCode('MAPPED_FORMULA'));
});

test('sample retains physical multiline-record positions and explicitly reports records outside the chosen base range', async () => {
  const left = await csvSource([['A', '1', 'USD', 'line one\nline two'], ['B', '2', 'USD', 'note'], ['C', '3', 'USD', 'outside']], 'left.csv', ['Reference', 'Amount', 'Currency', 'Note']);
  const right = await csvSource(moneyRows(['A', 'B', 'C']));
  left.selection.endRow = 4;
  right.selection.endRow = 3;
  const plan = planCompleteReferenceSample({left, right});
  assert.deepEqual(plan.selections.left.sourceRows, [2, 4]);
  assert.deepEqual(plan.selections.right.sourceRows, [2, 3]);
  assert.deepEqual(plan.summary.outsideRangeRows, {left: 1, right: 1});
  assert.deepEqual(plan.summary.tableRows, {left: 2, right: 2});
  assert.deepEqual(materializeImport(left.doc, plan.selections.left).rows.map(row => row.line), [2, 4]);
});

test('sample validates the whole chosen table and never hides a later malformed text row behind its cap', async () => {
  const rows = [...moneyRows(Array.from({length: 30}, (_, index) => `A${index}`)), ['LATE', '10']];
  const left = await csvSource(rows);
  const right = await csvSource(moneyRows(['A0']));
  assert.throws(() => planCompleteReferenceSample({left, right}, {maxRows: 1}), errorCode('ROW_WIDTH'));
  assert.throws(() => planCompleteReferenceSample({left: right, right}, {maxColumns: 2}), errorCode('COLUMN_LIMIT'));
  assert.throws(() => planCompleteReferenceSample({left: right, right}, {maxRows: 0}), RangeError);
});

test('sample scans beyond the prepared-edition row cap within existing document inspection bounds', async () => {
  const ids = ['A', ...Array.from({length: 10000}, (_, index) => `OTHER-${index}`), 'A'];
  const left = await csvSource(moneyRows(ids));
  const right = await csvSource(moneyRows(['A']));
  const plan = planCompleteReferenceSample({left, right});
  assert.equal(plan.summary.tableRows.left, 10002);
  assert.deepEqual(plan.references[0], {reference: 'A', leftRows: 2, rightRows: 1});
  assert.ok(plan.selections.left.sourceRows.includes(10003));
  assert.equal(plan.summary.selectedRows.left, 25);
});
