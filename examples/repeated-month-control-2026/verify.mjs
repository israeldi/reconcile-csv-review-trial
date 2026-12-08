import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Fictional records only. This test does not run the browser application.
const enginePath = resolve(process.argv[2] ?? '../../releases/v1.4.1/source/engine.js');
const output = resolve(process.argv[3] ?? 'generated-evidence');
const engineBytes = readFileSync(enginePath);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const blob = createHash('sha1').update(`blob ${engineBytes.length}\0`).update(engineBytes).digest('hex');
assert.equal(blob, '8dc330b3001c01d24c8865b335b9afa0b540871a');
const { parseCsv, reconcile, buildReportCsv } = await import(pathToFileURL(enginePath));
const months = ['2026-09', '2026-10', '2026-11'];
const expectedEvidence = [
  '010c4d21e77f6694c338e0a63e47dade81f595143f63e52eda6fbf4133be6969',
  '13164e36a23fa3af8879cbde18341612690e788bccee1836bd013ee8dff457ef',
  '20ef389b7f6a94e5039e4d2141228dcd1313374deb76d5ba63eef9af6b209ad3'
];
const mapping = { id: 0, amount: 1, currency: 2 };
function fixture(month, offset, side) {
  const rows = [['reference', 'amount', 'currency']];
  const add = (id, value) => rows.push([`${month}-${id}`, value.toFixed(2), 'USD']);
  for (let i = 1; i <= 28; i++) add(`INV-${String(i).padStart(3, '0')}`, 100 + offset + i);
  for (const amount of side === 'A' ? [60, 40] : [70, 30]) add('DUP-001', amount + offset);
  add('DIFF-001', side === 'A' ? 920 : 900);
  add(`${side}-ONLY`, 50);
  return rows.map(row => row.join(',')).join('\r\n') + '\r\n';
}
for (const [i, month] of months.entries()) {
  const aText = fixture(month, i * 10, 'A');
  const bText = fixture(month, i * 10, 'B');
  const a = parseCsv(aText), b = parseCsv(bText);
  const result = reconcile(a, b, mapping, mapping);
  assert.deepEqual(result.summary.sourceRows, { left: 32, right: 32 });
  assert.equal(result.summary.recordCount, 32);
  assert.deepEqual(result.summary.counts, {
    matched: 28, amount_mismatch: 1, currency_mismatch: 0,
    missing_left: 1, missing_right: 1, ambiguous_duplicate: 1, invalid: 0
  });
  const dup = result.records.find(g => g.id === `${month}-DUP-001`);
  assert.equal(dup.status, 'ambiguous_duplicate');
  assert.equal(dup.left.length, 2); assert.equal(dup.right.length, 2);
  const sum = rows => rows.reduce((total, row) => total + BigInt(row.amountCents), 0n);
  assert.equal(sum(dup.left), sum(dup.right));
  assert.notDeepEqual(dup.left.map(r => r.amountCents), dup.right.map(r => r.amountCents));
  assert.equal(String(result.records.find(g => g.id === `${month}-DIFF-001`).deltaCents), '-2000');
  for (const [side, parsed] of [['left', a], ['right', b]]) {
    const actual = result.records.flatMap(g => g[side]).map(({ line, values }) => ({ line, values })).sort((x, y) => x.line - y.line);
    assert.deepEqual(actual, parsed.rows);
  }
  const report = buildReportCsv(result);
  assert.equal(report, buildReportCsv(reconcile(a, b, mapping, mapping)));
  assert.equal(sha(report), expectedEvidence[i]);
  const folder = join(output, month);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'invoices.csv'), aText, { flag: 'wx' });
  writeFileSync(join(folder, 'payments.csv'), bText, { flag: 'wx' });
  writeFileSync(join(folder, 'engine-evidence.csv'), report, { flag: 'wx' });
  writeFileSync(join(folder, 'engine-result.json'), JSON.stringify(result, null, 2), { flag: 'wx' });
  console.log(`${month}: 64 source rows preserved; 28 matched; 1 ambiguous duplicate; 1 amount difference (-USD20); 2 missing-reference groups; SHA-256 ${sha(report)}`);
}
console.log('PASS: three fictional months, 192 source rows; identical repeated reports. Engine only.');
