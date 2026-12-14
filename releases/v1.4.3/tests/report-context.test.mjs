import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseCsv, reconcile, buildReportCsv} from '../source/engine.js';

const values = (report, name) => report.rows.map(row => row.values[report.headers.indexOf(name)]);
const csv = (headers, rows) => parseCsv([headers, ...rows].map(row => row.map(value => '"' + value.replace(/"/g, '""') + '"').join(',')).join('\r\n'));

test('report captures confirmed column names and per-source blank IDs without normalizing references', () => {
  const left = csv(['Ref, "key"', 'Invoice total', 'Unused', 'ISO'], [
    ['001','920.00','a','USD'], ['1','1.00','','USD'], [' 001 ','2.00','','USD'],
    ['Case','3.00','','USD'], ['','4.00','','USD'], [' \t ','5.00','','USD'],
  ]);
  const right = csv(['Paid amount', 'Payment reference', 'CCY'], [
    ['900.00','001','USD'], ['1.00','1','USD'], ['2.00','001 ','USD'],
    ['3.00','case','USD'], ['6.00','','USD'],
  ]);
  const leftMap = {id:0, amount:1, currency:3};
  const rightMap = {id:1, amount:0, currency:2};
  const result = reconcile(left, right, leftMap, rightMap);
  assert.equal(result.records.find(record => record.id === '001').deltaCents, '-2000');
  assert.equal(result.records.find(record => record.id === '1').status, 'matched');
  for (const id of [' 001 ', '001 ', 'Case', 'case']) {
    assert.match(result.records.find(record => record.id === id).status, /^missing_/);
  }
  assert.equal(result.records.filter(record => record.status === 'invalid').length, 3);
  leftMap.id = 2; left.headers[0] = 'Changed after comparison';
  const report = parseCsv(buildReportCsv(result));
  assert.equal(report.rows.length, 11);
  for (const row of report.rows) {
    const get = name => row.values[report.headers.indexOf(name)];
    const isLeft = get('side') === 'left';
    assert.equal(get('mapped_id_column'), isLeft ? 'Ref, "key"' : 'Payment reference');
    assert.equal(get('mapped_amount_column'), isLeft ? 'Invoice total' : 'Paid amount');
    assert.equal(get('mapped_currency_column'), isLeft ? 'ISO' : 'CCY');
    assert.equal(get('default_currency'), '');
    assert.equal(get('blank_id_rows_left_source'), '2');
    assert.equal(get('blank_id_rows_right_source'), '1');
    assert.equal(get('report_format_version'), '1.1.0');
    assert.match(get('id_matching_rule'), /case, spaces and leading zeros are preserved/);
    assert.match(get('blank_id_rule'), /whitespace-only IDs are invalid/);
  }
});

test('export records normalized configured defaults and safely quotes formula-risk column names', () => {
  const left = csv(['=Reference, "ID"\ncontinued', 'Amount'], [['001','1.00']]);
  const right = csv(['Reference', 'Paid'], [['001','1.00']]);
  const mapping = {id:0, amount:1, currency:-1};
  const report = parseCsv(buildReportCsv(reconcile(left, right, mapping, mapping, {
    leftDefaultCurrency:' eur ', rightDefaultCurrency:'EUR',
  })));
  assert.deepEqual(values(report, 'default_currency'), ['EUR','EUR']);
  assert.deepEqual(values(report, 'mapped_currency_column'), ['','']);
  assert.deepEqual(values(report, 'mapped_id_column'), ['\'=Reference, "ID"\ncontinued','Reference']);
  assert.deepEqual(values(report, 'blank_id_rows_left_source'), ['0','0']);
  assert.deepEqual(values(report, 'blank_id_rows_right_source'), ['0','0']);
});

test('new sample report preserves every legacy column and value and its single nonzero delta', async () => {
  const legacy = parseCsv(await readFile(new URL('./fixtures/v1.0.0-sample-report.csv', import.meta.url), 'utf8'));
  const current = parseCsv(await readFile(new URL('../samples/expected-report.csv', import.meta.url), 'utf8'));
  assert.deepEqual(current.headers.slice(0, legacy.headers.length), legacy.headers);
  assert.deepEqual(current.rows.map(row => row.values.slice(0, legacy.headers.length)), legacy.rows.map(row => row.values));
  assert.equal(current.headers.length, legacy.headers.length + 9);
  assert.equal(current.rows.length, 18);
  assert.deepEqual(values(current, 'group_delta_cents_right_minus_left').filter(value => value !== '' && value !== '0'), ["'-2000"]);
});

test('empty engine results retain zero blank counts and a header-only CSV without fabricated evidence', () => {
  const source = parseCsv('Reference,Amount\n');
  const mapping = {id:0, amount:1, currency:-1};
  const result = reconcile(source, source, mapping, mapping);
  assert.deepEqual(result.reportContext.blankIdRows, {left:0, right:0});
  assert.equal(result.reportContext.mappings.left.idColumn, 'Reference');
  const report = parseCsv(buildReportCsv(result));
  assert.equal(report.rows.length, 0);
  assert.ok(report.headers.includes('blank_id_rows_left_source'));
  assert.ok(report.headers.includes('blank_id_rows_right_source'));
});
