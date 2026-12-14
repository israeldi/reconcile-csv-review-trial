/**
 * Reconcile 1.3 local import and review UI. Apache-2.0.
 * Automatic table import, recorded interpretations, and source evidence.
 * Uses the unchanged 1.1.1 comparison engine with separate context review flags.
 */

const $ = (id) => document.getElementById(id);
const state = {
  left: null, right: null,
  maps: { left: { id: -1, amount: -1, currency: -1 }, right: { id: -1, amount: -1, currency: -1 } },
  defaults: { left: '', right: '' },
  sourceEpoch: { left: 0, right: 0 },
  readingEpoch: { left: null, right: null },
  result: null, sample: false, filter: 'review', search: '', page: 0, pasteSide: 'left',
  mappingOrigin: 'Manual mapping', revision: 0
};
const PAGE_SIZE = 50;
const APP_EDITION = typeof EDITION_CONFIG === 'undefined' ? {version:'1.4.2',edition:'full',maxRows:10000,maxColumns:100,maxBytes:5242880} : EDITION_CONFIG;
const MAX_BYTES = APP_EDITION.maxBytes;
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
  const parsed = parseCsv(text, { maxRows: APP_EDITION.maxRows, maxColumns: APP_EDITION.maxColumns });
  parsed.provenance = {format:'csv',sheet:null,headerRow:1,startRow:2,endRow:parsed.rows.at(-1)?.line || 1,rowMeaning:'physical text line'};
  return setParsedSource(side, parsed, name, {isSample});
}

function setParsedSource(side, parsed, name, {isSample=false,doc=null,selection=null,bytes=null,settings=null,preserveSource=null}={}) {
  if (!parsed.rows.length) throw new Error('The selected table has no data rows. Check its header and row range.');
  referenceSourceWillChange(side,parsed);
  const previous=state[side];
  // Only the editor for this exact committed source may retain its choices.
  // A reselected file is a new source even when its filename/headers match.
  // Worksheet/header/column changes identify a different table; changing only
  // the data-row range does not change the meaning of its confirmed columns.
  const preserveChoices=Boolean(previous&&previous===preserveSource&&doc&&previous.bytes===bytes&&
    previous.doc?.kind===doc.kind&&previous.doc?.format===doc.format&&previous.doc?.delimiter===doc.delimiter&&
    ['sheet','headerRow','startColumn','endColumn'].every(key=>previous.selection?.[key]===selection?.[key])&&
    previous.parsed.headers.length===parsed.headers.length&&previous.parsed.headers.every((header,index)=>header===parsed.headers[index]));
  const retainedMapping=preserveChoices?{...state.maps[side]}:null;
  const retainedCurrency=preserveChoices?state.defaults[side]:'';
  state.sourceEpoch[side]++;
  const other = side === 'left' ? 'right' : 'left';
  // A personal export must never be compared with the opposite fictional
  // sample. Parse first so failed imports leave the existing review intact.
  // Do not advance the other epoch: a separately selected file may be loading.
  if (!isSample && state[other]?.isSample) {
    state[other] = null;
    state.maps[other] = { id: -1, amount: -1, currency: -1 };
    state.defaults[other] = '';
  }
  state[side] = { parsed, name, isSample,doc,selection,bytes,settings:settings || {amountConvention:'auto',referenceRule:'exact',referenceFormat:doc?.kind==='xlsx'?'displayed':'raw',formulaPolicy:'reject'} };
  state.defaults[side] = retainedCurrency;
  state.sample = ['left', 'right'].every((sourceSide) => state[sourceSide]?.isSample);
  const suggested = suggestSmartMapping(parsed.headers,parsed.rows);
  state.maps[side] = retainedMapping || {
    id: Number.isInteger(suggested.id) ? suggested.id : -1,
    amount: Number.isInteger(suggested.amount) ? suggested.amount : -1,
    currency: Number.isInteger(suggested.currency) ? suggested.currency : -1
  };
  state[side].importNotes = suggested.warnings;
  state.mappingOrigin = preserveChoices?'Column choices retained · settings available':'Columns detected · settings available';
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
    $(side + '-name').textContent = source ? source.name : (side === 'left' ? 'Your invoice register · reference A' : 'Your payment list · comparison B');
    const format=source?.parsed.provenance?.format || 'csv';
    const sheet=source?.parsed.provenance?.sheetName || source?.doc?.sheets?.find(s=>s.id===source.selection?.sheet)?.name;
    $(side + '-detail').textContent = source ? `${source.parsed.headers.length} columns · ${format.toUpperCase()}${sheet?' · '+sheet:''}` : 'Excel workbook, CSV, TSV, or a pasted table';
    $(side + '-row-count').textContent = source ? `${source.parsed.rows.length.toLocaleString()} rows` : 'No file';
    if($(side+'-import-button')) $(side+'-import-button').hidden=!source?.doc;
  }
  $('sample-banner').hidden = !state.sample;
}

function renderMappings() {
  for (const side of ['left', 'right']) {
    const headers = state[side]?.parsed.headers ?? [];
    $(side + '-mapping').innerHTML = ['id', 'amount', 'currency'].map((role) => {
      const label = {id:'Reference', amount:'Amount', currency:'Currency'}[role];
      const options = `<option value="-1">${role === 'currency' ? 'Use a default' : 'Choose a column'}</option>` + headers.map((header, index) => `<option value="${index}" ${state.maps[side][role] === index ? 'selected' : ''}>${esc(header)}</option>`).join('');
      const fallback = role === 'currency' && state.maps[side].currency < 0 ? `<div class="default-currency"><label for="${side}-default">Default</label><input id="${side}-default" data-default="${side}" value="${esc(state.defaults[side])}" placeholder="e.g. USD" maxlength="3" aria-label="${side === 'left' ? 'Reference' : 'Comparison'} default currency" autocomplete="off" spellcheck="false"></div>` : '';
      return `<div class="field"><label for="${side}-${role}">${label}${role === 'currency' ? ' (optional)' : ''}</label><select id="${side}-${role}" data-side="${side}" data-role="${role}" ${!headers.length ? 'disabled' : ''}>${options}</select>${fallback}</div>`;
    }).join('');
  }
  $('mapping-origin').textContent = state.mappingOrigin;
  updateCompare();
}

function updateCompare() {
  $('compare-button').disabled = Boolean(referenceSampleIssue()) || !['left','right'].every((side) => state[side] && state.maps[side].id >= 0 && state.maps[side].amount >= 0 && (state.maps[side].currency >= 0 || SUPPORTED_CURRENCIES.includes(state.defaults[side])));
  renderSelectionScope();
}

function compare(scroll = true) {
  try {
    if (!state.left || !state.right) throw new Error('Add both source files first.');
    const sampleIssue=referenceSampleIssue();
    if(sampleIssue) throw new Error(sampleIssue);
    const interpreted = {};
    for(const side of ['left','right']) {
      const source=state[side];
      source.mapping={...state.maps[side]};
      const options={...source.settings,defaultCurrency:state.defaults[side]};
      const validation=source.isSample ? {parsed:source.parsed,warnings:[],disclosures:[]} : validateMappedImport(source.parsed,state.maps[side],options);
      interpreted[side]=interpretSmartSource(source,state.maps[side],options,validation);
    }
    const result = reconcile(interpreted.left.parsed, interpreted.right.parsed, state.maps.left, state.maps.right, {
      leftDefaultCurrency: state.defaults.left, rightDefaultCurrency: state.defaults.right
    });
    state.result=attachContextReview(attachImportEvidence(result,{left:state.left,right:state.right},interpreted),{left:state.left,right:state.right});
    state.filter = 'review'; state.page = 0; state.search = ''; $('search').value = '';
    state.mappingOrigin = state.sample ? 'Fictional sample' : 'Automatic review · settings available';
    $('mapping-origin').textContent = state.mappingOrigin;
    renderResults();
    const notes=[...new Set(['left','right'].flatMap(side=>[...(state[side].importNotes||[]),...interpreted[side].warnings]))];
    feedback(notes.length ? notes.join(' ') : state.sample ? '' : 'Both sources are ready. The comparison covers the selected source rows. Check the scope notice, import settings and original-row evidence before drawing conclusions.');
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
  const matched = result.records.filter(r => !groupNeedsReview(r)).length;
  const exceptionCount = result.records.length - matched;
  $('empty-results').hidden = true; $('result-content').hidden = false; $('export-button').disabled = false;
  $('bundle-button').disabled = false;
  $('metric-matched').textContent = matched.toLocaleString();
  $('metric-exceptions').textContent = exceptionCount.toLocaleString();
  const totalRows = state.left.parsed.rows.length + state.right.parsed.rows.length;
  const coveredRows = result.records.reduce((sum, r) => sum + r.left.length + r.right.length, 0);
  $('metric-rows').textContent = `${coveredRows.toLocaleString()} / ${totalRows.toLocaleString()}`;
  $('rows-sub').textContent = `${state.left.parsed.rows.length.toLocaleString()} in A + ${state.right.parsed.rows.length.toLocaleString()} in B`;
  $('matched-sub').textContent = 'Reference, amount and currency agree; no context flags';
  const differences = Object.entries(result.summary.amountMismatchDeltaByCurrency || {});
  $('metric-delta').textContent = differences.length ? differences.map(([c, value]) => money(value, c, true)).join(' / ') : '—';
  if (differences.length > 1) $('metric-delta').style.fontSize = '19px'; else $('metric-delta').style.fontSize = '';
  const contextCount = result.contextReview?.summary.flaggedGroups || 0;
  $('exception-sub').textContent = contextCount ? `${contextCount} ${contextCount === 1 ? 'group has' : 'groups have'} a customer-ID review flag` : exceptionCount ? 'Reference, amount, currency or source issues' : 'No differences or context flags under these rules';
  $('context-review-note').textContent = contextCount ? 'Customer-ID flags are included in Needs review. Different IDs can come from different systems; inspect the context before drawing a conclusion.' : 'Matched means the selected reference, amount and currency agree, with no detected context flags. Customer identity and dates still require your judgment.';
  $('review-count').textContent = exceptionCount; $('all-count').textContent = result.records.length; $('matched-count').textContent = matched;
  document.querySelectorAll('[data-filter]').forEach(button => { button.classList.toggle('active',button.dataset.filter === state.filter); button.setAttribute('aria-pressed', String(button.dataset.filter === state.filter)); });
  const filtered = result.records.map((record,index) => ({record,index})).filter(({record:r}) => (state.filter === 'all' || (state.filter === 'matched' ? !groupNeedsReview(r) : groupNeedsReview(r))) && String(r.id ?? '').toLowerCase().includes(state.search.toLowerCase()));
  state.page = Math.min(state.page, Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1));
  const start = state.page * PAGE_SIZE;
  $('results-body').innerHTML = filtered.slice(start, start + PAGE_SIZE).map(({record:r,index}) => {
    const difference = r.deltaCents !== null && r.deltaCents !== undefined && r.status === 'amount_mismatch' ? `<span class="difference">${esc(money(r.deltaCents,r.currency,true))}</span>` : '<span class="subtle">—</span>';
    const flags=r.contextReview?.flags || [];
    const contextualMatch=r.status==='matched' && flags.length>0;
    const statusText=contextualMatch?'Review customer ID':labels[r.status] || r.status;
    const flagNote=flags.length?`<small class="context-flag">${esc(flags.some(flag=>flag.code==='customer_id_differs')?'Customer ID values differ':'Customer ID check needs review')}</small>`:'';
    return `<tr><td class="reference">${esc(r.id || '(Missing reference)')}</td><td><span class="status-pill ${contextualMatch?'context_review':r.status}">${esc(statusText)}</span>${flagNote}</td><td>${amountCell(r.left)}</td><td>${amountCell(r.right)}</td><td>${difference}</td><td><button class="inspect-button" data-evidence="${index}" aria-label="Review evidence for ${esc(r.id || 'missing reference')}">↗</button></td></tr>`;
  }).join('');
  $('no-results').hidden = !!filtered.length;
  $('table-range').textContent = filtered.length ? `Showing ${start + 1}–${Math.min(start + PAGE_SIZE,filtered.length)} of ${filtered.length.toLocaleString()} groups · original row evidence included` : '0 groups';
  $('previous-page').disabled = state.page === 0;
  $('next-page').disabled = start + PAGE_SIZE >= filtered.length;
}

function contextEvidence(record) {
  const context=record.contextReview;
  if(!context) return '';
  const fields=context.fields.filter(field=>field.left.length || field.right.length);
  if(!fields.length) return '';
  const entries=values=>values.length?values.map(entry=>`<div class="context-value"><span>${esc(entry.value) || '<em>Blank</em>'}</span><small>${esc(entry.header)} · row ${entry.row}</small>${entry.assessment?.status==='not_assessed'?`<small class="context-unassessed">${esc(entry.assessment.reason)}</small>`:''}</div>`).join(''):'<span class="subtle">Not provided</span>';
  const flags=context.flags.length?`<ul class="context-alerts">${context.flags.map(flag=>`<li>${esc(flag.message)}</li>`).join('')}</ul>`:'';
  const grouping=record.left.length>1 || record.right.length>1?'<p class="context-scope">Values are listed by source row. Duplicate records have not been paired.</p>':'';
  return `<section class="context-evidence" aria-labelledby="context-evidence-title"><h3 id="context-evidence-title">Review context together</h3>${flags}<div class="context-table-scroll" tabindex="0" aria-label="Invoice and payment context"><table class="context-table"><thead><tr><th scope="col">Field</th><th scope="col">A · Invoice records</th><th scope="col">B · Payment records</th></tr></thead><tbody>${fields.map(field=>`<tr><th scope="row">${esc(field.label)}</th><td>${entries(field.left)}</td><td>${entries(field.right)}</td></tr>`).join('')}</tbody></table></div><p class="context-scope">${esc(context.customerIdAssessment.reason)}</p>${grouping}<p class="context-scope">Dates, names and memos are original context, not validated facts. A memo does not establish why amounts differ.</p></section>`;
}

function showEvidence(index) {
  const record = state.result?.records[index];
  if (!record) return;
  $('evidence-title').textContent = record.id || 'Missing reference';
  const sides = ['left','right'].map((side) => {
    const source = state[side];
    const evidence = record[side];
    const p=source.parsed.provenance||{};
    const sheet=p.sheetName||source.doc?.sheets?.find(s=>s.id===source.selection?.sheet)?.name||'';
    return `<section class="evidence-side"><h3><span class="source-letter ${side === 'right' ? 'source-letter-b' : ''}">${side === 'left' ? 'A' : 'B'}</span>${esc(source.name)}</h3>${evidence.length ? evidence.map(row => `<article class="evidence-row"><p>${p.format==='xlsx'?`${esc(sheet)} · WORKSHEET ROW`:'TEXT LINE'} ${row.line}</p><dl>${source.parsed.headers.map((header,i) => `<dt>${esc(header)}</dt><dd>${esc(row.values[i]) || '<em>Blank</em>'}</dd>`).join('')}</dl>${row.importChanges?.length?`<div class="interpretation-note">Used for comparison: ${row.importChanges.map(c=>`${esc(c.field)} ${esc(c.original)} → ${esc(c.interpreted)}`).join('; ')}</div>`:''}${row.errors?.length ? `<div class="evidence-errors">${row.errors.map(e=>esc(e)).join('<br>')}</div>` : ''}</article>`).join('') : '<p class="evidence-none">No record with this exact reference.</p>'}</section>`;
  }).join('');
  const contextualMatch=record.status==='matched' && record.contextReview?.flags.length>0;
  $('evidence-content').innerHTML = `<div class="evidence-summary"><span class="status-pill ${contextualMatch?'context_review':record.status}">${esc(contextualMatch?'Review customer ID':labels[record.status])}</span><p>${esc(explanations[record.status])}</p></div>${contextEvidence(record)}<div class="evidence-sides">${sides}</div>`;
  $('evidence-dialog').showModal();
}

async function readFile(side, file) {
  if (!file) return;
  const requestEpoch = ++state.sourceEpoch[side];
  state.readingEpoch[side] = requestEpoch;
  try {
    if (file.size > MAX_BYTES) throw new Error('This file is larger than 5 MiB. Use a smaller workbook or export.');
    const bytes = await file.arrayBuffer();
    if (requestEpoch !== state.sourceEpoch[side]) return;
    await beginSmartImport(side,{name:file.name,bytes},requestEpoch);
  } catch (error) {
    if (requestEpoch !== state.sourceEpoch[side]) return;
    feedback(error.message || 'This file could not be read.', true);
  } finally {
    if(state.readingEpoch[side]===requestEpoch) state.readingEpoch[side]=null;
    $(side + '-file').value = '';
    updateReferenceSampleControls();
  }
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
    renderSources(); renderMappings(); compare(true);
  } catch (error) { feedback(error.message, true); }
}

function reset() {
  state.sourceEpoch.left++; state.sourceEpoch.right++;
  state.readingEpoch = {left:null,right:null};
  state.left = null; state.right = null; state.result = null; state.sample = false;
  state.maps = {left:{id:-1,amount:-1,currency:-1},right:{id:-1,amount:-1,currency:-1}};
  state.defaults = {left:'',right:''}; state.mappingOrigin = 'Manual mapping'; state.revision++;
  clearResults(); renderSources(); renderMappings(); feedback('');
  clearPendingImports();
  $('sources').scrollIntoView({block:'start'});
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
  download(buildSmartReportCsv(state.result),'reconcile-evidence-report.csv');
  feedback(`Report downloaded with evidence for all ${state.left.parsed.rows.length+state.right.parsed.rows.length} source rows.`);
});
$('bundle-button').addEventListener('click',()=>{
  if (!state.result) return;
  const base=buildReviewMetadata(state.result,{leftName:state.left.name,rightName:state.right.name});
  const metadata=buildSmartReviewMetadata(state.result,base,APP_EDITION.edition);
  metadata.editionLimits={dataRowsPerSource:APP_EDITION.maxRows,bytesPerFile:MAX_BYTES,columnsPerTable:APP_EDITION.maxColumns};
  const bundle = storedZip([['reconcile-evidence-report.csv','\uFEFF'+buildSmartReportCsv(state.result)],['reconcile-review-details.json',JSON.stringify(metadata,null,2)+'\n']]);
  downloadBlob(new Blob([bundle], { type: 'application/zip' }), 'reconcile-review-bundle.zip');
  feedback('Review bundle downloaded: the full evidence CSV plus column selections, matching rules, context flags and original context fields in a JSON details file.');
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
  state.pasteSide=button.dataset.paste; $('paste-title').textContent=`Paste ${state.pasteSide==='left'?'invoice':'payment'} data`;
  $('paste-text').value=''; $('paste-error').hidden=true; $('paste-dialog').showModal(); $('paste-text').focus();
}));
$('paste-confirm').addEventListener('click',async()=>{
  let request=null;
  try {
    const bytes=new TextEncoder().encode($('paste-text').value);
    if(bytes.length > MAX_BYTES)throw new Error('Pasted data is larger than 5 MiB.');
    const side=state.pasteSide;const epoch=++state.sourceEpoch[side];
    request={side,epoch};state.readingEpoch[side]=epoch;
    $('paste-dialog').close();
    await beginSmartImport(side,{name:`pasted-${side==='left'?'invoices':'payments'}.txt`,bytes},epoch);
  } catch(error){$('paste-error').textContent=error.message;$('paste-error').hidden=false;if(!$('paste-dialog').open&&!$('import-dialog').open)$('paste-dialog').showModal();}
  finally {
    if(request&&state.readingEpoch[request.side]===request.epoch)state.readingEpoch[request.side]=null;
    updateReferenceSampleControls();
  }
});
$('mapping').addEventListener('change',(event)=>{
  const {side,role,default:defaultSide}=event.target.dataset;
  if(side&&role){if(role==='id'&&state.maps[side][role]!==Number(event.target.value))invalidateReferenceSample('A reference column changed after sampling. Choose a new complete sample before comparing.');state.maps[side][role]=Number(event.target.value);state.mappingOrigin='Custom column selection';state.revision++;clearResults();renderMappings();maybeAutoCompare(false);}
  if(defaultSide){state.defaults[defaultSide]=event.target.value.trim().toUpperCase();state.revision++;clearResults();event.target.value=state.defaults[defaultSide];updateCompare();maybeAutoCompare(false);}
});
document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{state.filter=button.dataset.filter;state.page=0;renderResults();}));
$('search').addEventListener('input',(event)=>{state.search=event.target.value;state.page=0;renderResults();});
$('results-body').addEventListener('click',(event)=>{const button=event.target.closest('[data-evidence]');if(button)showEvidence(Number(button.dataset.evidence));});
$('previous-page').addEventListener('click',()=>{state.page--;renderResults();});
$('next-page').addEventListener('click',()=>{state.page++;renderResults();});
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.close).close()));
for(const id of ['help-button','method-button'])$(id).addEventListener('click',()=>$('help-dialog').showModal());

installImportUi();
renderSources();renderMappings();clearResults();
