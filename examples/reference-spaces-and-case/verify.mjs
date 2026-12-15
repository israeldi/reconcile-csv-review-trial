import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, reconcile } from '../../releases/v1.4.3/source/engine.js';
import { interpretSmartSource, attachImportEvidence } from '../../releases/v1.4.3/source/import-review.js';
import { validateMappedImport } from '../../releases/v1.4.3/source/importer.js';

const mapping = { id: 0, amount: 1, currency: 2 };
const sources = Object.fromEntries(
  Object.entries({ left: 'invoices.csv', right: 'payments.csv' }).map(([side, name]) => [
    side, { name, mapping, parsed: parseCsv(readFileSync(new URL(name, import.meta.url), 'utf8')) },
  ]),
);

for (const [referenceRule, expected] of [
  ['exact', [1, 3, 3]],
  ['trim', [2, 2, 2]],
  ['trim-case', [3, 1, 1]],
]) {
  const settings = { referenceRule, amountConvention: 'dot' };
  const interpretations = Object.fromEntries(
    Object.entries(sources).map(([side, source]) => [
      side, interpretSmartSource(source, mapping, settings, validateMappedImport(source.parsed, mapping, settings)),
    ]),
  );
  const result = reconcile(interpretations.left.parsed, interpretations.right.parsed, mapping, mapping);
  attachImportEvidence(result, sources, interpretations);
  const { matched, missing_left, missing_right } = result.summary.counts;
  assert.deepEqual([matched, missing_left, missing_right], expected);
  assert.equal(result.records.find(record => record.id === '000418').status, 'missing_right');
  assert.equal(result.records.find(record => record.id === '418').status, 'missing_left');
  assert.equal(result.records.flatMap(record => record.right).find(row => row.originalReference === ' INV-200 ').values[0], ' INV-200 ');
  console.log(`${referenceRule}: ${matched} matched, ${missing_left} missing invoice, ${missing_right} missing payment`);
}
