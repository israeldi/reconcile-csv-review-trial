import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { readStoredZip } from './zip-helper.mjs';
import {parseCsv, reconcile, buildReportCsv, buildReviewMetadata} from '../source/engine.js';
import { createHash } from 'node:crypto';

// Packaging checks execute the actual inline JavaScript with a small DOM double.
// They do not prove browser layout, file:// execution or OS compatibility.
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const script = html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1];
const expectedReport = await readFile(new URL('../samples/expected-report.csv', import.meta.url));
const elementIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));

function harness({ loadSample = true } = {}) {
  const elements = new Map();
  const blobs = new Map();
  const downloads = [];
  const networkCalls = [];
  const groups = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      id, textContent: '', innerHTML: '', value: '', hidden: false,
      disabled: false, style: {}, dataset: {}, listeners: {}, open: false,
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener(type, handler) { this.listeners[type] = handler; },
      setAttribute() {}, scrollIntoView() {}, focus() {},
      showModal() { this.open = true; }, close() { this.open = false; },
    });
    return elements.get(id);
  }
  for (const attr of ['paste', 'upload']) {
    groups.set('[data-' + attr + ']', ['left', 'right'].map(side => {
      const item = element(attr + '-' + side); item.dataset[attr] = side; return item;
    }));
  }
  groups.set('[data-filter]', ['review', 'all', 'matched'].map(filter => {
    const item = element('filter-' + filter); item.dataset.filter = filter; return item;
  }));
  groups.set('[data-close]', []);
  const blockedNetwork = (...args) => { networkCalls.push(args); throw new Error('Unexpected network access'); };
  const context = vm.createContext({
    BigInt, TextDecoder, TextEncoder, Blob,
    URL: {
      createObjectURL(blob) { const url = 'blob:test/' + blobs.size; blobs.set(url, blob); return url; },
      revokeObjectURL() {},
    },
    setTimeout() {}, fetch: blockedNetwork, XMLHttpRequest: blockedNetwork,
    WebSocket: blockedNetwork, EventSource: blockedNetwork,
    window: { matchMedia: () => ({ matches: true }) },
    document: {
      getElementById(id) { assert.ok(elementIds.has(id), 'Missing document element ' + id); return element(id); },
      querySelectorAll(selector) { assert.ok(groups.has(selector), 'Unexpected selector ' + selector); return groups.get(selector); },
      createElement(tag) {
        assert.equal(tag, 'a');
        return { href: '', download: '', click() { downloads.push({ name: this.download, blob: blobs.get(this.href) }); } };
      },
    },
  });
  vm.runInContext(script, context, { timeout: 3000 });
  const click = id => element(id).listeners.click();
  if (loadSample) click('sample-button');
  const paste = (side, text) => {
    click('paste-' + side);
    element('paste-text').value = text;
    click('paste-confirm');
  };
  return { element, click, paste, downloads, networkCalls, context };
}

test('standalone packaging has one inline script, no external dependencies or AI config', () => {
  assert.equal([...html.matchAll(/<script\b/g)].length, 1);
  assert.ok(script);
  assert.doesNotMatch(html, /<(?:script|link|img|iframe)[^>]+(?:src|href)="(?!#)/i);
  assert.doesNotMatch(script, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b|\bimport\s*(?:\(|[\s{*])/);
  assert.doesNotMatch(html, /aiConfig|appCheckSiteKey|firebaseConfig|reconcile-1edb9|ai-button|ai-mode/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /Apache License/);
});

test('explicitly loading the sample produces the known results and exact export bytes', async () => {
  const app = harness();
  assert.equal(app.element('metric-matched').textContent, '2');
  assert.equal(app.element('metric-exceptions').textContent, '7');
  assert.equal(app.element('metric-rows').textContent, '18 / 18');
  assert.equal(app.element('metric-delta').textContent, '−$20.00');
  assert.equal(app.element('sample-banner').hidden, false);
  app.click('export-button');
  assert.equal(app.downloads.length, 1);
  assert.equal(app.downloads[0].name, 'reconcile-evidence-report.csv');
  assert.deepEqual(Buffer.from(await app.downloads[0].blob.arrayBuffer()), expectedReport);
  assert.deepEqual(app.networkCalls, []);
  app.element('results-body').listeners.click({ target: { closest: () => ({ dataset: { evidence: '2' } }) } });
  assert.equal(app.element('evidence-dialog').open, true);
  assert.match(app.element('evidence-content').innerHTML, /920\.00/);
  assert.match(app.element('evidence-content').innerHTML, /900\.00/);
});

test('manual paste keeps leading-zero references distinct and computes a one-cent difference', () => {
  const app = harness();
  app.click('reset-button');
  assert.equal(app.element('export-button').disabled, true);
  assert.equal(app.element('sample-banner').hidden, true);
  app.paste('left', 'id,amount\n001,1.00\n1,2.00');
  app.paste('right', 'reference,amount\n001,1.01\n1,2.00');
  assert.equal(app.element('compare-button').disabled, false);
  app.click('compare-button');
  assert.equal(app.element('metric-matched').textContent, '1');
  assert.equal(app.element('metric-exceptions').textContent, '1');
  assert.equal(app.element('metric-rows').textContent, '4 / 4');
  assert.equal(app.element('metric-delta').textContent, '+$0.01');
  assert.match(app.element('results-body').innerHTML, /001/);
  const previousResults = app.element('results-body').innerHTML;
  app.paste('left', 'id,amount\nbroken-row');
  assert.equal(app.element('paste-error').hidden, false);
  assert.match(app.element('paste-error').textContent, /Expected 2 fields/);
  assert.equal(app.element('results-body').innerHTML, previousResults);
});

test('reset invalidates a pending file read and embedded examples can reload without network', async () => {
  const app = harness();
  let completeRead;
  const pending = new Promise(resolve => { completeRead = resolve; });
  const reading = app.element('left-file').listeners.change({ target: { files: [{ name: 'pending.csv', size: 24, arrayBuffer: () => pending }] } });
  app.click('reset-button');
  completeRead(new TextEncoder().encode('id,amount\nold,1.00').buffer);
  await reading;
  assert.equal(app.element('left-row-count').textContent, 'No file');
  assert.equal(app.element('export-button').disabled, true);
  app.click('sample-button');
  assert.equal(app.element('metric-rows').textContent, '18 / 18');
  app.click('sample-files-button');
  assert.deepEqual(app.downloads.map(item => item.name), ['invoices.csv', 'payments.csv']);
  assert.deepEqual(app.networkCalls, []);
});


test('actual inline export retains manual mappings and blank-ID context', async () => {
  const app = harness();
  app.click('reset-button');
  app.paste('left', 'Key,Total,ISO\n001,1.00,USD\n,2.00,USD\n  ,3.00,USD');
  app.paste('right', 'PayRef,Received,CCY\n001,1.00,USD\n,2.00,USD');
  for (const side of ['left','right']) {
    for (const [role,index] of [['id',0],['amount',1],['currency',2]]) {
      app.element('mapping').listeners.change({target:{dataset:{side,role},value:String(index)}});
    }
  }
  app.click('compare-button');
  app.click('export-button');
  const report = parseCsv(await app.downloads[0].blob.text());
  assert.equal(report.rows.length, 5);
  for (const row of report.rows) {
    const get = name => row.values[report.headers.indexOf(name)];
    assert.equal(get('mapped_id_column'), get('side') === 'left' ? 'Key' : 'PayRef');
    assert.equal(get('mapped_amount_column'), get('side') === 'left' ? 'Total' : 'Received');
    assert.equal(get('mapped_currency_column'), get('side') === 'left' ? 'ISO' : 'CCY');
    assert.equal(get('blank_id_rows_left_source'), '2');
    assert.equal(get('blank_id_rows_right_source'), '1');
  }
  assert.deepEqual(app.networkCalls, []);
});

test('bundle button downloads the unchanged CSV with the sample column selections and counts', async () => {
  const app = harness();
  assert.equal(app.element('bundle-button').disabled, false);
  app.click('bundle-button');
  assert.equal(app.downloads.length, 1);
  assert.equal(app.downloads[0].name, 'reconcile-review-bundle.zip');
  assert.equal(app.downloads[0].blob.type, 'application/zip');
  const files = readStoredZip(await app.downloads[0].blob.arrayBuffer());
  assert.deepEqual(files.get('reconcile-evidence-report.csv'), expectedReport);
  const details = JSON.parse(files.get('reconcile-review-details.json'));
  assert.deepEqual(details.sourceFiles.left.selectedColumns.reference, { position: 1, name: 'Invoice ID' });
  assert.deepEqual(details.sourceFiles.right.selectedColumns.amount, { position: 3, name: 'Amount received' });
  assert.equal(details.sourceFiles.left.dataRowCount, 9);
  assert.deepEqual(details.sourceFiles.left.blankIdRows, { total: 0, empty: 0, whitespaceOnly: 0 });
  assert.deepEqual(app.networkCalls, []);
});

test('changing a reference mapping clears the old bundle and recomputes metadata from the new column', async () => {
  const app = harness();
  app.click('reset-button');
  assert.equal(app.element('bundle-button').disabled, true);
  app.paste('left', 'id,alternate,amount\n001,x,1.00\n,002,2.00\n"   ",003,3.00');
  app.paste('right', 'id,amount\n001,1.00\n002,2.00\n003,3.00');
  app.click('compare-button');
  app.click('bundle-button');
  const details = async (index) => JSON.parse(readStoredZip(await app.downloads[index].blob.arrayBuffer()).get('reconcile-review-details.json'));
  const first = await details(0);
  assert.deepEqual(first.sourceFiles.left.blankIdRows, { total: 2, empty: 1, whitespaceOnly: 1 });
  app.element('mapping').listeners.change({ target: { dataset: { side: 'left', role: 'id' }, value: '1' } });
  assert.equal(app.element('bundle-button').disabled, true);
  assert.equal(app.element('export-button').disabled, true);
  app.click('bundle-button');
  assert.equal(app.downloads.length, 1, 'no stale report after a mapping change');
  app.click('compare-button');
  app.click('bundle-button');
  const second = await details(1);
  assert.deepEqual(second.sourceFiles.left.selectedColumns.reference, { position: 2, name: 'alternate' });
  assert.deepEqual(second.sourceFiles.left.blankIdRows, { total: 0, empty: 0, whitespaceOnly: 0 });
  assert.equal(second.sourceFiles.left.name, 'pasted-reference.csv');
  assert.equal(second.sourceFiles.left.dataRowCount, 3);
  assert.deepEqual(second.sourceFiles.left.selectedColumns.currency, { mode: 'default', value: 'USD' });
});

test('the first successful personal source retires the opposite sample, while a failed paste preserves it', () => {
  const app = harness();
  app.paste('left', 'id,amount\nbroken');
  assert.equal(app.element('paste-error').hidden, false);
  assert.equal(app.element('sample-banner').hidden, false);
  assert.equal(app.element('right-name').textContent, 'payments.csv');
  assert.equal(app.element('bundle-button').disabled, false);
  app.paste('left', 'id,amount,currency\nINV-1003,999.00,USD');
  assert.equal(app.element('right-row-count').textContent, 'No file');
  assert.equal(app.element('compare-button').disabled, true);
  assert.equal(app.element('bundle-button').disabled, true);
  app.click('compare-button');
  assert.equal(app.element('result-content').hidden, true);
  assert.match(app.element('feedback').textContent, /Add both source files/);
  app.paste('right', 'id,amount,currency\nINV-1003,999.00,USD');
  app.click('compare-button');
  assert.equal(app.element('metric-matched').textContent, '1');
  assert.equal(app.element('metric-exceptions').textContent, '0');
  assert.equal(app.element('metric-rows').textContent, '2 / 2');
});

for (const firstSide of ['left', 'right']) {
  test(`retiring the sample preserves both concurrent personal imports when ${firstSide} finishes first`, async () => {
    const app = harness();
    const complete = {};
    const reading = {};
    for (const side of ['left', 'right']) {
      const pending = new Promise(resolve => { complete[side] = resolve; });
      reading[side] = app.element(side + '-file').listeners.change({ target: { files: [{
        name: 'personal-' + side + '.csv', size: 50, arrayBuffer: () => pending,
      }] } });
    }
    const secondSide = firstSide === 'left' ? 'right' : 'left';
    complete[firstSide](new TextEncoder().encode('id,amount,currency\n001,7.00,USD').buffer);
    await reading[firstSide];
    assert.equal(app.element(secondSide + '-row-count').textContent, 'No file');
    assert.equal(app.element('compare-button').disabled, true);
    complete[secondSide](new TextEncoder().encode('id,amount,currency\n001,7.00,USD').buffer);
    await reading[secondSide];
    assert.equal(app.element('left-name').textContent, 'personal-left.csv');
    assert.equal(app.element('right-name').textContent, 'personal-right.csv');
    assert.equal(app.element('compare-button').disabled, false);
    app.click('compare-button');
    assert.equal(app.element('metric-matched').textContent, '1');
    assert.equal(app.element('metric-rows').textContent, '2 / 2');
  });
}

test('a successful source replacement closes and clears the previous evidence dialog', () => {
  const app = harness();
  app.element('results-body').listeners.click({ target: { closest: () => ({ dataset: { evidence: '2' } }) } });
  assert.equal(app.element('evidence-dialog').open, true);
  assert.match(app.element('evidence-content').innerHTML, /920\.00/);
  app.paste('left', 'id,amount\n001,2.00');
  assert.equal(app.element('evidence-dialog').open, false);
  assert.equal(app.element('evidence-content').innerHTML, '');
  assert.equal(app.element('evidence-title').textContent, '');
  assert.equal(app.element('bundle-button').disabled, true);
});


test('trial begins empty, discloses its cap and preserves the unchanged paid engine', async () => {
  const app = harness({ loadSample: false });
  assert.equal(app.element('left-row-count').textContent, 'No file');
  assert.equal(app.element('right-row-count').textContent, 'No file');
  assert.equal(app.element('sample-banner').hidden, true);
  assert.equal(app.element('result-content').hidden, true);
  for (const id of ['compare-button','export-button','bundle-button']) assert.equal(app.element(id).disabled, true);
  assert.match(html, /Free: up to 25 data rows per CSV/);
  assert.match(html, /Reconcile processes your file contents in this browser; it does not upload them/);
  assert.match(html, /id="purchase-link"[^>]+href="https:\/\/idiego612\.itch\.io\/reconcile-csv-review\/purchase"[^>]+target="_blank"[^>]+rel="noopener noreferrer"/);
  assert.doesNotMatch(script, /\b(?:localStorage|sessionStorage|indexedDB)\b/);
  const baseline = JSON.parse(await readFile(new URL('../paid-baseline-hashes.json', import.meta.url)));
  const engine = await readFile(new URL('../source/engine.js', import.meta.url));
  assert.equal(createHash('sha256').update(engine).digest('hex'), baseline['source/engine.js']);
});

function csvRows(count, { multiline = false } = {}) {
  const rows = ['id,amount,currency,note'];
  for (let i = 1; i <= count; i++) {
    rows.push(`T${String(i).padStart(3,'0')},${i}.00,USD,${multiline && i === 1 ? '"first line\nsecond line"' : 'fictional'}`);
  }
  return rows.join('\n') + '\n\n';
}

async function importCsv(app, side, text, method = 'file', name = side + '.csv') {
  const bytes = new TextEncoder().encode(text);
  const file = { name, size: bytes.length, arrayBuffer: async () => bytes.buffer };
  if (method === 'drop') {
    app.element(side + '-drop').listeners.drop({ preventDefault() {}, dataTransfer: { files: [file] } });
    await new Promise(resolve => setImmediate(resolve));
  } else {
    await app.element(side + '-file').listeners.change({ target: { files: [file] } });
  }
}

test('paste accepts 25 records despite quoted newlines and blank lines, then rejects record 26 atomically', async () => {
  const app = harness({ loadSample: false });
  const valid = csvRows(25, { multiline: true });
  app.paste('left', valid);
  app.paste('right', valid);
  assert.equal(app.element('left-row-count').textContent, '25 rows');
  assert.equal(app.element('right-row-count').textContent, '25 rows');
  app.click('compare-button');
  assert.equal(app.element('metric-matched').textContent, '25');
  assert.equal(app.element('metric-rows').textContent, '50 / 50');
  app.click('bundle-button');
  const original = Buffer.from(await app.downloads[0].blob.arrayBuffer());
  app.paste('left', csvRows(26, { multiline: true }));
  assert.equal(app.element('paste-error').hidden, false);
  assert.match(app.element('paste-error').textContent, /25 data rows/);
  assert.match(app.element('paste-error').textContent, /No rows from this input were loaded/);
  assert.equal(app.element('left-row-count').textContent, '25 rows');
  assert.equal(app.element('metric-rows').textContent, '50 / 50');
  assert.equal(app.element('bundle-button').disabled, false);
  app.click('bundle-button');
  assert.deepEqual(Buffer.from(await app.downloads[1].blob.arrayBuffer()), original, 'rejected input preserves the previous report');
  assert.deepEqual(app.networkCalls, []);
});

for (const method of ['file','drop']) {
  test(`${method} import applies the 25-row cap before replacing a valid source or review`, async () => {
    const app = harness({ loadSample: false });
    const valid = csvRows(25);
    await importCsv(app, 'left', valid, method, 'accepted-left.csv');
    await importCsv(app, 'right', valid, method, 'accepted-right.csv');
    app.click('compare-button');
    app.click('export-button');
    const original = await app.downloads[0].blob.text();
    await importCsv(app, 'right', csvRows(26), method, 'rejected-right.csv');
    assert.equal(app.element('right-name').textContent, 'accepted-right.csv');
    assert.equal(app.element('right-row-count').textContent, '25 rows');
    assert.equal(app.element('result-content').hidden, false);
    assert.equal(app.element('export-button').disabled, false);
    assert.match(app.element('feedback').textContent, /25 data rows/);
    app.click('export-button');
    assert.equal(await app.downloads[1].blob.text(), original);
    // A successful replacement must invalidate both exports; no old download
    // can be generated until the user compares the newly supplied rows.
    await importCsv(app, 'right', csvRows(1), method, 'replacement-right.csv');
    assert.equal(app.element('export-button').disabled, true);
    assert.equal(app.element('bundle-button').disabled, true);
    assert.equal(app.element('result-content').hidden, true);
    app.click('export-button'); app.click('bundle-button');
    assert.equal(app.downloads.length, 2);
  });
}

test('header-only and over-limit inputs leave an empty trial empty', async () => {
  const app = harness({ loadSample: false });
  app.paste('left', 'id,amount\n');
  assert.match(app.element('paste-error').textContent, /header but no data rows/);
  app.paste('left', csvRows(26));
  assert.match(app.element('paste-error').textContent, /25 data rows/);
  await importCsv(app, 'right', csvRows(26));
  assert.match(app.element('feedback').textContent, /25 data rows/);
  assert.equal(app.element('left-row-count').textContent, 'No file');
  assert.equal(app.element('right-row-count').textContent, 'No file');
  for (const id of ['compare-button','export-button','bundle-button']) assert.equal(app.element(id).disabled, true);
  assert.equal(app.element('sample-banner').hidden, true);
});

test('trial exports retain paid semantics and add only truthful trial context to JSON', async () => {
  const app = harness({ loadSample: false });
  const leftText = 'Key,Value,Currency\n001,1.00,USD\n1,2.00,USD\n,3.00,USD\n"   ",4.00,USD\n" 001",5.00,USD';
  const rightText = 'Received,Reference\n1.01,001\n2.00,1\n5.00," 001"';
  app.paste('left', leftText); app.paste('right', rightText);
  for (const [side,values] of [['left',{id:0,amount:1,currency:2}],['right',{id:1,amount:0,currency:-1}]]) {
    for (const [role,value] of Object.entries(values)) app.element('mapping').listeners.change({ target: { dataset: { side, role }, value:String(value) } });
  }
  app.click('compare-button'); app.click('bundle-button'); app.click('export-button');
  const files = readStoredZip(await app.downloads[0].blob.arrayBuffer());
  const result = reconcile(parseCsv(leftText),parseCsv(rightText),{id:0,amount:1,currency:2},{id:1,amount:0,currency:-1});
  assert.equal(files.get('reconcile-evidence-report.csv').toString('utf8'), '\ufeff' + buildReportCsv(result));
  assert.deepEqual(files.get('reconcile-evidence-report.csv'), Buffer.from(await app.downloads[1].blob.arrayBuffer()));
  const details = JSON.parse(files.get('reconcile-review-details.json'));
  assert.equal(details.applicationEdition, 'free-browser-trial');
  assert.deepEqual(details.trialLimits, {
    dataRowsPerFile:25, bytesPerFile:5242880, columnsPerFile:100,
    oversizedInputHandling:'The whole input is rejected; rows are never silently truncated.'
  });
  assert.match(details.inputScope, /subsets of larger exports/);
  delete details.applicationEdition; delete details.trialLimits; delete details.inputScope;
  assert.deepEqual(details, buildReviewMetadata(result,{leftName:'pasted-reference.csv',rightName:'pasted-comparison.csv'}));
  assert.deepEqual(details.sourceFiles.left.blankIdRows,{total:2,empty:1,whitespaceOnly:1});
  assert.equal(details.summary.counts.matched,2);
  assert.deepEqual(details.summary.amountMismatchDeltaByCurrency,{USD:'1'});
});
