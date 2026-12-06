/**
 * Reconcile standalone manual edition, modified 2026-12-06.
 * Derived from app.js at a7149febee6112c01a6743a61b462b43fcabfaaf.
 * Changes: optional AI controls/bindings removed; sample CSVs embedded.
 * Free browser trial of v1.1.1: 25 data rows per source; no matching changes.
 * The trial begins empty and adds its edition/limits to the JSON bundle.
 * Reconciliation rules and the published 1.1.0 CSV export are unchanged. Apache-2.0; see LICENSE.
 */

const $ = (id) => document.getElementById(id);
const state = {
  left: null, right: null,
  maps: { left: { id: -1, amount: -1, currency: -1 }, right: { id: -1, amount: -1, currency: -1 } },
  defaults: { left: 'USD', right: 'USD' },
  sourceEpoch: { left: 0, right: 0 },
  result: null, sample: false, filter: 'review', search: '', page: 0, pasteSide: 'left',
  mappingOrigin: 'Manual mapping', revision: 0
};
const PAGE_SIZE = 50;
const TRIAL_LIMITS = Object.freeze({ dataRowsPerFile: 25, bytesPerFile: 5 * 1024 * 1024, columnsPerFile: 100 });
const MAX_BYTES = TRIAL_LIMITS.bytesPerFile;
const labels = {
  matched: 'Matched', amount_mismatch: 'Amount difference', currency_mismatch: 'Currency difference',
  missing_left: 'Only in B', missing_right: 'Only in A', ambiguous_duplicate: 'Duplicate reference', invalid: 'Invalid value'
};
const explanations = {
  matched: 'Both exports contain exactly one record with this reference. The amount and currency agree.',
  amount_mismatch: 'The reference and currency agree, but the amounts differ. The difference is comparison B minus reference A.',
  currency_mismatch: 'The reference agrees, but the currencies differ. No currency conversion or monetary difference is calculated.',
  missing_left: 'This reference appears in the comparison export B, but has no exact match in reference export A.',
  missing_right: 'This reference appears in reference export A, but has no exact match in comparison export B.',
  ambiguous_duplicate: 'At least one export repeats this reference. These records are grouped for review; they are not paired, summed or netted automatically.',
  invalid: 'At least one source value cannot be used safely. Review the original values and validation notes before comparing this group.'
};
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function money(cents, currency = 'USD', signed = false) {
  if (cents === null || cents === undefined || cents === '') return '—';
  const value = BigInt(cents);
  const abs = value < 0n ? -value : value;
  const whole = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = (abs % 100n).toString().padStart(2, '0');
  const symbol = { USD: '$', EUR: '€', GBP: '£' }[currency] || `${currency} `;
  return `${value < 0n ? '−' : (signed && value > 0n ? '+' : '')}${symbol}${whole}.${fraction}`;
}

function feedback(message, isError = false) {
  const box = $('feedback');
  box.textContent = message;
  box.className = `feedback${isError ? ' error' : ''}`;
  box.hidden = !message;
}

function clearResults() {
  state.result = null;
  state.page = 0;
  $('result-content').hidden = true;
  $('empty-results').hidden = false;
  $('export-button').disabled = true;
  $('bundle-button').disabled = true;
  if ($('evidence-dialog').open) $('evidence-dialog').close();
  $('evidence-content').innerHTML = '';
  $('evidence-title').textContent = '';
}

function setSource(side, text, name, { isSample = false } = {}) {
  let parsed;
  try {
    parsed = parseCsv(text, { maxRows: TRIAL_LIMITS.dataRowsPerFile, maxColumns: TRIAL_LIMITS.columnsPerFile });
  } catch (error) {
    if (error.name === 'CsvError' && error.message.startsWith(`CSV exceeds the ${TRIAL_LIMITS.dataRowsPerFile}-row limit`)) {
      throw new Error(`This free trial accepts up to ${TRIAL_LIMITS.dataRowsPerFile} data rows per CSV. No rows from this input were loaded; your previous files and review are unchanged. Use a small pair covering the same references, or choose the full version for up to 10,000 rows per file.`);
    }
    throw error;
  }
  if (!parsed.rows.length) throw new Error('This CSV has a header but no data rows. Add at least one record.');
  state.sourceEpoch[side]++;
  const other = side === 'left' ? 'right' : 'left';
  // A personal export must never be compared with the opposite fictional
  // sample. Parse first so failed imports leave the existing review intact.
  // Do not advance the other epoch: a separately selected file may be loading.
  if (!isSample && state[other]?.isSample) {
    state[other] = null;
    state.maps[other] = { id: -1, amount: -1, currency: -1 };
    state.defaults[other] = 'USD';
  }
  state[side] = { parsed, name, isSample };
  state.sample = ['left', 'right'].every((sourceSide) => state[sourceSide]?.isSample);
  const suggested = inferMapping(parsed.headers);
  state.maps[side] = {
    id: Number.isInteger(suggested.id) ? suggested.id : -1,
    amount: Number.isInteger(suggested.amount) ? suggested.amount : -1,
    currency: Number.isInteger(suggested.currency) ? suggested.currency : -1
  };
  state.mappingOrigin = 'Confirm suggested columns';
  state.revision++;
  clearResults();
  renderSources();
  renderMappings();
  if (parsed.warnings.length) feedback(parsed.warnings.join(' '));
  return parsed;
}

function renderSources() {
  for (const side of ['left', 'right']) {
    const source = state[side];
    $(side + '-name').textContent = source ? source.name : (side === 'left' ? 'Your invoice register, for example' : 'Your payment export, for example');
    $(side + '-detail').textContent = source ? `${source.parsed.headers.length} columns · UTF-8 CSV · ready to map` : 'Drop a CSV here or choose a file';
    $(side + '-row-count').textContent = source ? `${source.parsed.rows.length.toLocaleString()} rows` : 'No file';
  }
  $('sample-banner').hidden = !state.sample;
}

function renderMappings() {
  for (const side of ['left', 'right']) {
    const headers = state[side]?.parsed.headers ?? [];
    $(side + '-mapping').innerHTML = ['id', 'amount', 'currency'].map((role) => {
      const label = {id:'Reference', amount:'Amount', currency:'Currency'}[role];
      const options = `<option value="-1">${role === 'currency' ? 'Use a default' : 'Choose a column'}</option>` + headers.map((header, index) => `<option value="${index}" ${state.maps[side][role] === index ? 'selected' : ''}>${esc(header)}</option>`).join('');
      const fallback = role === 'currency' && state.maps[side].currency < 0 ? `<div class="default-currency"><label for="${side}-default">Default</label><input id="${side}-default" data-default="${side}" value="${esc(state.defaults[side])}" maxlength="3" aria-label="${side === 'left' ? 'Reference' : 'Comparison'} default currency" autocomplete="off" spellcheck="false"></div>` : '';
      return `<div class="field"><label for="${side}-${role}">${label}${role === 'currency' ? ' (optional)' : ''}</label><select id="${side}-${role}" data-side="${side}" data-role="${role}" ${!headers.length ? 'disabled' : ''}>${options}</select>${fallback}</div>`;
    }).join('');
  }
  $('mapping-origin').textContent = state.mappingOrigin;
  updateCompare();
}

function updateCompare() {
  $('compare-button').disabled = !['left','right'].every((side) => state[side] && state.maps[side].id >= 0 && state.maps[side].amount >= 0);
}

function compare(scroll = true) {
  try {
    if (!state.left || !state.right) throw new Error('Add both source files first.');
    state.result = reconcile(state.left.parsed, state.right.parsed, state.maps.left, state.maps.right, {
      leftDefaultCurrency: state.defaults.left, rightDefaultCurrency: state.defaults.right
    });
    state.filter = 'review'; state.page = 0; state.search = ''; $('search').value = '';
    state.mappingOrigin = state.sample ? 'Sample mappings confirmed' : 'Mappings confirmed';
    $('mapping-origin').textContent = state.mappingOrigin;
    renderResults();
    feedback('');
    if (scroll) $('results').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  } catch (error) { feedback(error.message || 'The exports could not be compared.', true); }
}

function amountCell(evidence) {
  if (!evidence.length) return '<span class="subtle">No record</span>';
  if (evidence.length > 1) return `<span class="money">${evidence.length} records</span> <small class="subtle">not summed</small>`;
  const row = evidence[0];
  if (row.amountCents === null || row.amountCents === undefined) return `<span class="money">${esc(row.amount || 'Blank')}</span>`;
  return `<span class="money">${esc(money(row.amountCents, row.currency))}<small>${esc(row.currency)}</small></span>`;
}

function renderResults() {
  const result = state.result;
  if (!result) return clearResults();
  const matched = result.records.filter(r => r.status === 'matched').length;
  const exceptionCount = result.records.length - matched;
  $('empty-results').hidden = true; $('result-content').hidden = false; $('export-button').disabled = false;
  $('bundle-button').disabled = false;
  $('metric-matched').textContent = matched.toLocaleString();
  $('metric-exceptions').textContent = exceptionCount.toLocaleString();
  const totalRows = state.left.parsed.rows.length + state.right.parsed.rows.length;
  const coveredRows = result.records.reduce((sum, r) => sum + r.left.length + r.right.length, 0);
  $('metric-rows').textContent = `${coveredRows.toLocaleString()} / ${totalRows.toLocaleString()}`;
  $('rows-sub').textContent = `${state.left.parsed.rows.length.toLocaleString()} in A + ${state.right.parsed.rows.length.toLocaleString()} in B`;
  const gross = Object.entries(result.summary.matchedGrossByCurrency || {});
  $('matched-sub').textContent = gross.length ? gross.map(([c, value]) => money(value, c)).join(' · ') + ' gross in matching groups' : 'Exact reference, amount & currency';
  const differences = Object.entries(result.summary.amountMismatchDeltaByCurrency || {});
  $('metric-delta').textContent = differences.length ? differences.map(([c, value]) => money(value, c, true)).join(' / ') : '—';
  if (differences.length > 1) $('metric-delta').style.fontSize = '19px'; else $('metric-delta').style.fontSize = '';
  const exceptionTypes = new Set(result.records.filter(r => r.status !== 'matched').map(r => r.status)).size;
  $('exception-sub').textContent = exceptionCount ? `${exceptionTypes} ${exceptionTypes === 1 ? 'type' : 'types'} of exception to review` : 'Everything matched under these rules';
  $('review-count').textContent = exceptionCount; $('all-count').textContent = result.records.length; $('matched-count').textContent = matched;
  document.querySelectorAll('[data-filter]').forEach(button => { button.classList.toggle('active',button.dataset.filter === state.filter); button.setAttribute('aria-pressed', String(button.dataset.filter === state.filter)); });
  const filtered = result.records.map((record,index) => ({record,index})).filter(({record:r}) => (state.filter === 'all' || (state.filter === 'matched' ? r.status === 'matched' : r.status !== 'matched')) && String(r.id ?? '').toLowerCase().includes(state.search.toLowerCase()));
  state.page = Math.min(state.page, Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1));
  const start = state.page * PAGE_SIZE;
  $('results-body').innerHTML = filtered.slice(start, start + PAGE_SIZE).map(({record:r,index}) => {
    const difference = r.deltaCents !== null && r.deltaCents !== undefined && r.status === 'amount_mismatch' ? `<span class="difference">${esc(money(r.deltaCents,r.currency,true))}</span>` : '<span class="subtle">—</span>';
    return `<tr><td class="reference">${esc(r.id || '(Missing reference)')}</td><td><span class="status-pill ${r.status}">${esc(labels[r.status] || r.status)}</span></td><td>${amountCell(r.left)}</td><td>${amountCell(r.right)}</td><td>${difference}</td><td><button class="inspect-button" data-evidence="${index}" aria-label="Review evidence for ${esc(r.id || 'missing reference')}">↗</button></td></tr>`;
  }).join('');
  $('no-results').hidden = !!filtered.length;
  $('table-range').textContent = filtered.length ? `Showing ${start + 1}–${Math.min(start + PAGE_SIZE,filtered.length)} of ${filtered.length.toLocaleString()} groups · original row evidence included` : '0 groups';
  $('previous-page').disabled = state.page === 0;
  $('next-page').disabled = start + PAGE_SIZE >= filtered.length;
}

function showEvidence(index) {
  const record = state.result?.records[index];
  if (!record) return;
  $('evidence-title').textContent = record.id || 'Missing reference';
  const sides = ['left','right'].map((side) => {
    const source = state[side];
    const evidence = record[side];
    return `<section class="evidence-side"><h3><span class="source-letter ${side === 'right' ? 'source-letter-b' : ''}">${side === 'left' ? 'A' : 'B'}</span>${esc(source.name)}</h3>${evidence.length ? evidence.map(row => `<article class="evidence-row"><p>CSV LINE ${row.line}</p><dl>${source.parsed.headers.map((header,i) => `<dt>${esc(header)}</dt><dd>${esc(row.values[i]) || '<em>Blank</em>'}</dd>`).join('')}</dl>${row.errors?.length ? `<div class="evidence-errors">${row.errors.map(e=>esc(e)).join('<br>')}</div>` : ''}</article>`).join('') : '<p class="evidence-none">No record with this exact reference.</p>'}</section>`;
  }).join('');
  $('evidence-content').innerHTML = `<div class="evidence-summary"><span class="status-pill ${record.status}">${esc(labels[record.status])}</span><p>${esc(explanations[record.status])}</p></div><div class="evidence-sides">${sides}</div>`;
  $('evidence-dialog').showModal();
}

async function readFile(side, file) {
  if (!file) return;
  const requestEpoch = ++state.sourceEpoch[side];
  try {
    if (file.size > MAX_BYTES) throw new Error('This file is larger than 5 MiB. Use a smaller CSV export.');
    const bytes = await file.arrayBuffer();
    if (requestEpoch !== state.sourceEpoch[side]) return;
    const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    setSource(side,text,file.name);
    feedback(`${file.name} loaded. Confirm the column mappings before comparing.`);
  } catch (error) {
    if (requestEpoch !== state.sourceEpoch[side]) return;
    feedback(error instanceof TypeError && /encoded|decode/i.test(error.message) ? 'This file is not valid UTF-8. Export it as UTF-8 CSV and try again.' : error.message, true);
  } finally { $(side + '-file').value = ''; }
}

function loadSample() {
  // Modified for the standalone edition: synthetic examples are embedded.
  // No asynchronous request can overwrite a file the user subsequently loads.
  try {
    setSource('left', SAMPLE_CSV.invoices, 'invoices.csv', { isSample: true });
    setSource('right', SAMPLE_CSV.payments, 'payments.csv', { isSample: true });
    state.sample = true;
    state.maps.left = { id: 0, amount: 2, currency: 3 };
    state.maps.right = { id: 0, amount: 2, currency: 3 };
    state.mappingOrigin = 'Sample mappings confirmed';
    renderSources(); renderMappings(); compare(false);
  } catch (error) { feedback(error.message, true); }
}

function reset() {
  state.sourceEpoch.left++; state.sourceEpoch.right++;
  state.left = null; state.right = null; state.result = null; state.sample = false;
  state.maps = {left:{id:-1,amount:-1,currency:-1},right:{id:-1,amount:-1,currency:-1}};
  state.defaults = {left:'USD',right:'USD'}; state.mappingOrigin = 'Manual mapping'; state.revision++;
  clearResults(); renderSources(); renderMappings(); feedback('');
  $('sources').scrollIntoView({block:'start'});
}

// Reuse the same CSV exporter and ZIP writer; only the JSON identifies this
// trial edition. This UI limit is a product boundary, not an access control.
function buildTrialReviewBundle(result, sourceNames) {
  const metadata = buildReviewMetadata(result, sourceNames);
  metadata.applicationEdition = 'free-browser-trial';
  metadata.trialLimits = {
    ...TRIAL_LIMITS,
    oversizedInputHandling: 'The whole input is rejected; rows are never silently truncated.',
  };
  metadata.inputScope = 'The report covers all rows in the supplied CSVs. Those CSVs may be subsets of larger exports; Reconcile does not establish that they contain every business record.';
  return storedZip([
    ['reconcile-evidence-report.csv', '\uFEFF' + buildReportCsv(result)],
    ['reconcile-review-details.json', JSON.stringify(metadata, null, 2) + '\n'],
  ]);
}

function downloadBlob(blob,name) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function download(text,name) {
  downloadBlob(new Blob([text.startsWith('\ufeff') ? text : '\ufeff'+text],{type:'text/csv;charset=utf-8'}),name);
}

$('sample-button').addEventListener('click',loadSample);
$('reset-button').addEventListener('click',reset);
$('compare-button').addEventListener('click',()=>compare());
$('export-button').addEventListener('click',()=>{
  if (!state.result) return;
  download(buildReportCsv(state.result),'reconcile-evidence-report.csv');
  feedback(`Report downloaded with evidence for all ${state.left.parsed.rows.length+state.right.parsed.rows.length} source rows.`);
});
$('bundle-button').addEventListener('click',()=>{
  if (!state.result) return;
  const bundle = buildTrialReviewBundle(state.result, { leftName: state.left.name, rightName: state.right.name });
  downloadBlob(new Blob([bundle], { type: 'application/zip' }), 'reconcile-review-bundle.zip');
  feedback('Review bundle downloaded: the full evidence CSV plus column selections, matching rules and blank-reference counts in a JSON details file.');
});
$('sample-files-button').addEventListener('click', () => {
  download(SAMPLE_CSV.invoices, 'invoices.csv');
  download(SAMPLE_CSV.payments, 'payments.csv');
});
for (const side of ['left','right']) {
  $(side + '-file').addEventListener('change',(event)=>readFile(side,event.target.files[0]));
  const drop = $(side + '-drop');
  drop.addEventListener('dragover',(event)=>{event.preventDefault();drop.classList.add('dragging');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('dragging'));
  drop.addEventListener('drop',(event)=>{event.preventDefault();drop.classList.remove('dragging');readFile(side,event.dataTransfer.files[0]);});
}
document.querySelectorAll('[data-upload]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.upload+'-file').click()));
document.querySelectorAll('[data-paste]').forEach(button=>button.addEventListener('click',()=>{
  state.pasteSide=button.dataset.paste; $('paste-title').textContent=`Paste ${state.pasteSide==='left'?'reference':'comparison'} CSV`;
  $('paste-text').value=''; $('paste-error').hidden=true; $('paste-dialog').showModal(); $('paste-text').focus();
}));
$('paste-confirm').addEventListener('click',()=>{
  try {
    if(new TextEncoder().encode($('paste-text').value).length > MAX_BYTES)throw new Error('Pasted CSV is larger than 5 MiB.');
    setSource(state.pasteSide,$('paste-text').value,`pasted-${state.pasteSide==='left'?'reference':'comparison'}.csv`);
    $('paste-dialog').close(); feedback('CSV loaded. Confirm the selected columns before comparing.');
  } catch(error){$('paste-error').textContent=error.message;$('paste-error').hidden=false;}
});
$('mapping').addEventListener('change',(event)=>{
  const {side,role,default:defaultSide}=event.target.dataset;
  if(side&&role){state.maps[side][role]=Number(event.target.value);state.mappingOrigin='Manual mapping · confirm';state.revision++;clearResults();renderMappings();}
  if(defaultSide){state.defaults[defaultSide]=event.target.value.trim().toUpperCase();state.revision++;clearResults();event.target.value=state.defaults[defaultSide];}
});
document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{state.filter=button.dataset.filter;state.page=0;renderResults();}));
$('search').addEventListener('input',(event)=>{state.search=event.target.value;state.page=0;renderResults();});
$('results-body').addEventListener('click',(event)=>{const button=event.target.closest('[data-evidence]');if(button)showEvidence(Number(button.dataset.evidence));});
$('previous-page').addEventListener('click',()=>{state.page--;renderResults();});
$('next-page').addEventListener('click',()=>{state.page++;renderResults();});
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.close).close()));
for(const id of ['help-button','method-button'])$(id).addEventListener('click',()=>$('help-dialog').showModal());

renderSources();renderMappings();clearResults();
