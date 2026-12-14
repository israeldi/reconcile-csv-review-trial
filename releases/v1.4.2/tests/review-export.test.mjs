import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseCsv, reconcile, buildReportCsv, buildReviewMetadata, buildReviewBundle } from '../source/engine.js';

import { readStoredZip } from './zip-helper.mjs';

test('metadata captures selected headers and distinguishes empty, whitespace-only and nonblank exact IDs', () => {
  const left = parseCsv('  Ref A  ,Other Ref,Value,CCY\n001,alternate-1,1.00,USD\n,alternate-2,2.00,USD\n" \t ",alternate-3,3.00,USD\n"\u00a0",alternate-4,4.00,USD\n" \u200b ",alternate-5,5.00,USD\n" X ",,6.00,USD\n\n');
  const right = parseCsv('Reference,Amount\n001,1.01\nX,6.00');
  const leftMap = { id: 0, amount: 2, currency: 3 };
  const rightMap = { id: 0, amount: 1, currency: -1 };
  const result = reconcile(left, right, leftMap, rightMap, { rightDefaultCurrency: ' usd ' });
  // Altering the caller's map must not rewrite the settings of an earlier run.
  leftMap.id = 1;
  const details = buildReviewMetadata(result, { leftName: 'a, original.csv', rightName: 'payments.csv' });
  assert.deepEqual(details.sourceFiles.left.selectedColumns.reference, { position: 1, name: '  Ref A  ' });
  assert.deepEqual(details.sourceFiles.left.selectedColumns.amount, { position: 3, name: 'Value' });
  assert.deepEqual(details.sourceFiles.left.selectedColumns.currency, { mode: 'column', position: 4, name: 'CCY' });
  assert.deepEqual(details.sourceFiles.right.selectedColumns.currency, { mode: 'default', value: 'USD' });
  assert.equal(details.sourceFiles.left.dataRowCount, 6);
  assert.deepEqual(details.sourceFiles.left.blankIdRows, { total: 3, empty: 1, whitespaceOnly: 2 });
  assert.deepEqual(details.sourceFiles.right.blankIdRows, { total: 0, empty: 0, whitespaceOnly: 0 });
  assert.deepEqual(details.sourceFiles.left.parserWarnings, ['Skipped empty line 8.']);
  assert.match(details.matchingRules.referenceComparison, /leading zeros and all spaces are preserved/);
  assert.match(details.matchingRules.blankReferenceDefinition, /U\+200B/);
  assert.equal(result.records.find(row => row.id === '001').deltaCents, '1');
  assert.equal(result.records.find(row => row.id === ' X ').status, 'missing_right');
  assert.equal(result.records.find(row => row.id === 'X').status, 'missing_left');
  assert.equal(result.records.find(row => row.id === ' \u200b ').status, 'missing_right');
  const changed = buildReviewMetadata(reconcile(left, right, leftMap, rightMap));
  assert.deepEqual(changed.sourceFiles.left.selectedColumns.reference, { position: 2, name: 'Other Ref' });
  assert.deepEqual(changed.sourceFiles.left.blankIdRows, { total: 1, empty: 1, whitespaceOnly: 0 });
});

test('review ZIP pairs complete unchanged CSV bytes with metadata for the same sample run', async () => {
  const left = parseCsv(await readFile(new URL('../samples/invoices.csv', import.meta.url), 'utf8'));
  const right = parseCsv(await readFile(new URL('../samples/payments.csv', import.meta.url), 'utf8'));
  const expected = await readFile(new URL('../samples/expected-report.csv', import.meta.url));
  const result = reconcile(left, right, { id: 0, amount: 2, currency: 3 }, { id: 0, amount: 2, currency: 3 });
  const names = { leftName: 'invoices.csv', rightName: 'payments.csv' };
  const first = buildReviewBundle(result, names);
  assert.deepEqual(first, buildReviewBundle(result, names), 'identical inputs produce identical archive bytes');
  const files = readStoredZip(first);
  assert.deepEqual([...files.keys()], ['reconcile-evidence-report.csv', 'reconcile-review-details.json']);
  assert.deepEqual(files.get('reconcile-evidence-report.csv'), expected);
  assert.equal(files.get('reconcile-evidence-report.csv').toString('utf8'), '\ufeff' + buildReportCsv(result));
  const details = JSON.parse(files.get('reconcile-review-details.json'));
  assert.equal(details.applicationVersion, '1.1.1');
  assert.equal(details.csvExport.reportFormatVersion, '1.1.0');
  assert.equal(details.evidenceReport, 'reconcile-evidence-report.csv');
  assert.equal(details.sourceFiles.left.name, 'invoices.csv');
  assert.equal(details.sourceFiles.left.dataRowCount, 9);
  assert.equal(details.sourceFiles.right.dataRowCount, 9);
  assert.equal(details.summary.counts.matched, 2);
  assert.deepEqual(details.summary.amountMismatchDeltaByCurrency, { USD: '-2000' });
  assert.equal(parseCsv(files.get('reconcile-evidence-report.csv').toString('utf8')).rows.length, 18);
});

test('merged release preserves the published 1.1.0 CSV and agrees with its per-row context', async () => {
  const left = parseCsv(await readFile(new URL('../samples/invoices.csv', import.meta.url), 'utf8'));
  const right = parseCsv(await readFile(new URL('../samples/payments.csv', import.meta.url), 'utf8'));
  const publishedCsv = await readFile(new URL('./fixtures/v1.1.0-sample-report.csv', import.meta.url));
  const mapping = { id: 0, amount: 2, currency: 3 };
  const sample = reconcile(left, right, mapping, mapping);
  assert.deepEqual(Buffer.from('\ufeff' + buildReportCsv(sample)), publishedCsv);
  const reference = parseCsv('Key,Total,ISO\n001,1.00,EUR\n,2.00,EUR\n"   ",3.00,EUR');
  const comparison = parseCsv('Paid,Ref\n1.00,001\n2.00,');
  const result = reconcile(reference, comparison,
    { id: 0, amount: 1, currency: 2 }, { id: 1, amount: 0, currency: -1 },
    { rightDefaultCurrency: ' eur ' });
  const details = buildReviewMetadata(result);
  const report = parseCsv(buildReportCsv(result));
  for (const row of report.rows) {
    const get = name => row.values[report.headers.indexOf(name)];
    const source = details.sourceFiles[get('side')];
    assert.equal(get('report_format_version'), details.csvExport.reportFormatVersion);
    assert.equal(get('mapped_id_column'), source.selectedColumns.reference.name);
    assert.equal(get('mapped_amount_column'), source.selectedColumns.amount.name);
    assert.equal(get('mapped_currency_column'), source.selectedColumns.currency.name || '');
    assert.equal(get('default_currency'), source.selectedColumns.currency.mode === 'default' ? 'EUR' : '');
    assert.equal(Number(get('blank_id_rows_left_source')), details.sourceFiles.left.blankIdRows.total);
    assert.equal(Number(get('blank_id_rows_right_source')), details.sourceFiles.right.blankIdRows.total);
  }
  assert.equal(details.sourceFiles.left.blankIdRows.total, 2);
  assert.equal(details.sourceFiles.right.blankIdRows.total, 1);
});
