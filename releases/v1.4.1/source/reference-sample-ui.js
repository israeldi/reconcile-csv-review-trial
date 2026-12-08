/** Explicit, paired reference sampling. No source changes before confirmation. */
let referenceSampleSession = null;
let referenceSampleSequence = 0;
let referenceSampleApplying = false;
let referenceSampleInvalidReason = '';

function hasReferenceSample() {
  // Explicit sampled rows remain a limited selection even if an edited source
  // loses its paired proof. Both sides losing a marker must not revive exports.
  return ['left','right'].some(side=>state[side]?.parsed.provenance?.referenceSample||state[side]?.parsed.provenance?.selection?.sourceRows);
}

function invalidateReferenceSample(reason) {
  if(!referenceSampleApplying&&hasReferenceSample()) referenceSampleInvalidReason=reason;
}

function referenceSourceWillChange(side,parsed) {
  if(referenceSampleApplying||!hasReferenceSample()) return;
  const oldSample=state[side]?.parsed.provenance?.referenceSample;
  const nextSample=parsed.provenance?.referenceSample;
  if(!oldSample||!nextSample||JSON.stringify(oldSample)!==JSON.stringify(nextSample))
    invalidateReferenceSample('A source or its table selection changed after sampling. Choose a new complete sample from both current tables.');
}

function referenceSampleIssue() {
  if(!hasReferenceSample()||referenceSampleApplying) return '';
  if(referenceSampleInvalidReason) return referenceSampleInvalidReason;
  const samples=['left','right'].map(side=>state[side]?.parsed.provenance?.referenceSample);
  if(!samples[0]||!samples[1]||samples[0].pairToken!==samples[1].pairToken)
    return 'The two sources no longer belong to the same reference sample. Choose a new complete sample from both current tables.';
  for(const [index,side] of ['left','right'].entries()) {
    const sample=samples[index],source=state[side];
    if(state.maps[side].id!==sample.referenceColumn.position-1||source.settings.referenceRule!=='exact'||source.settings.referenceFormat!==sample.referenceFormat)
      return 'The reference column or its interpretation changed after sampling. Choose a new complete sample before comparing.';
  }
  return '';
}

function referenceSampleEntry(side) {
  if(activeImport?.side===side&&activeImport.epoch===state.sourceEpoch[side]) return activeImport;
  const pending=pendingImports.get(side);
  if(pending?.epoch===state.sourceEpoch[side]) return pending;
  const source=state[side];
  if(!source?.doc||source.isSample) return null;
  return {side,input:{name:source.name,bytes:source.bytes},doc:source.doc,selection:{...source.selection},settings:{...source.settings},epoch:state.sourceEpoch[side],existing:true,source};
}

function updateReferenceSampleControls() {
  const enabled=APP_EDITION.edition==='free-browser-trial';
  const entry=activeImport;
  let oversized=false;
  if(entry) {
    try {oversized=previewImport(entry.doc,currentImportSelection()).dataRowCount>APP_EDITION.maxRows;}catch{}
  }
  $('import-sample-option').hidden=!(enabled&&entry&&(oversized||hasReferenceSample()||entry.selection?.sourceRows));
  const entries={left:referenceSampleEntry('left'),right:referenceSampleEntry('right')};
  const missing=['left','right'].filter(side=>!entries[side]);
  const reading=['left','right'].some(side=>state.readingEpoch[side]===state.sourceEpoch[side]);
  $('import-sample-button').disabled=missing.length>0||reading;
  $('import-sample-readiness').textContent=reading?'Wait for both source files to finish reading before previewing a sample.':missing.length?`Add ${missing[0]==='left'?'invoice':'payment'} records so the sample can include every row for its references on both sides.`:'Both sources are available. Confirm the reference columns and review the proposed sample next.';
  $('import-sample-add-file').hidden=missing.length!==1;
  $('import-sample-add-file').disabled=reading;
  $('import-sample-add-file').textContent=`Add ${missing[0]==='left'?'invoice':'payment'} records`;
  renderSelectionScope();
}

function renderSelectionScope() {
  const sources=['left','right'].map(side=>state[side]);
  const sampled=hasReferenceSample();
  const excluded=sources.some(source=>(source?.parsed.provenance?.excludedRowCount||0)>0);
  const pendingLarge=[...pendingImports.values()].some(entry=>entry.issueCode==='ROW_LIMIT'&&entry.epoch===state.sourceEpoch[entry.side]);
  const visible=sampled||excluded||pendingLarge;
  $('selection-scope').hidden=!visible;
  if(!visible) return;
  const issue=referenceSampleIssue();
  const sample=sources.find(source=>source?.parsed.provenance?.referenceSample)?.parsed.provenance.referenceSample;
  $('selection-scope-title').textContent=issue?'Choose the sample again':sampled?'Complete reference sample · limited scope':'Selected data only';
  if(issue) $('selection-scope-description').textContent=issue+' The previous sampled rows are retained for inspection, but comparison and exports require a fresh sample.';
  else if(sample) {
    const s=sample.summary;
    $('selection-scope-description').textContent=`${s.selectedRows.left} of ${s.tableRows.left} invoice rows and ${s.selectedRows.right} of ${s.tableRows.right} payment rows from the chosen tables. ${s.selectedReferenceCount} of ${s.totalReferenceCount} nonblank reference groups selected; ${s.excludedReferenceCount} groups excluded. Blank-ID rows excluded: ${s.blankReferenceRows.left} invoice, ${s.blankReferenceRows.right} payment. Every row for each selected reference is included within those table ranges. Excluded references, rows outside the ranges and other worksheets remain unreviewed. This sample does not estimate the error rate of the remaining records.`;
  } else {
    const counts=['left','right'].flatMap(side=>{
      const source=state[side];
      return source?[`${side==='left'?'Invoice':'Payment'}: ${source.parsed.rows.length} rows selected; ${source.parsed.provenance?.excludedRowCount||0} other nonblank source rows excluded`]:[];
    });
    $('selection-scope-description').textContent=counts.length?counts.join('. ')+'. Missing records are missing only from this selection. Include every row for each reference on both sides before drawing conclusions.':'The chosen table exceeds the free row limit. You can preview a complete reference sample from both sources without editing the original files.';
  }
  const canSample=APP_EDITION.edition==='free-browser-trial';
  $('selection-sample-button').hidden=!canSample;
  $('selection-sample-button').disabled=['left','right'].some(side=>state.readingEpoch[side]===state.sourceEpoch[side])||!(referenceSampleEntry('left')&&referenceSampleEntry('right'));
}

function snapshotReferenceEntry(entry) {
  const selection={...entry.selection};
  delete selection.sourceRows;
  return {...entry,selection,settings:{...entry.settings},sourceIdentity:entry.existing?entry.source:entry};
}

function referenceSampleSessionCurrent(session) {
  if(['left','right'].some(side=>state.readingEpoch[side]===state.sourceEpoch[side])) return false;
  return ['left','right'].every(side=>{
    const entry=session.entries[side];
    const current=referenceSampleEntry(side);
    const sameIdentity=entry.existing?current?.existing&&entry.sourceIdentity===current.source:entry.sourceIdentity===current;
    return entry.epoch===state.sourceEpoch[side]&&sameIdentity&&(!entry.existing||entry.source===state[side]);
  });
}

function openReferenceSample() {
  if(APP_EDITION.edition!=='free-browser-trial') return;
  if(['left','right'].some(side=>state.readingEpoch[side]===state.sourceEpoch[side])) {
    feedback('Wait for both source files to finish reading before choosing a complete reference sample.',true);
    return;
  }
  if(activeImport) {
    activeImport.selection=currentImportSelection();
    activeImport.settings=currentImportSettings();
  }
  const entries={left:referenceSampleEntry('left'),right:referenceSampleEntry('right')};
  if(!entries.left||!entries.right) {feedback('Add both sources before choosing a complete reference sample.',true);return;}
  const returnEntry=activeImport;
  referenceSampleSession={entries:{left:snapshotReferenceEntry(entries.left),right:snapshotReferenceEntry(entries.right)},returnEntry,plan:null};
  activeImport=null;importDialogRevision++;
  if($('import-dialog').open) $('import-dialog').close();
  updateImportLimitOffer();
  try {
    for(const side of ['left','right']) {
      const entry=referenceSampleSession.entries[side];
      const preview=previewImport(entry.doc,entry.selection);
      const suggested=entry.existing?state.maps[side].id:suggestSmartMapping(preview.headers,preview.rows).id;
      $(`reference-sample-${side}-column`).innerHTML='<option value="-1">Choose the reference column</option>'+preview.headers.map((header,index)=>`<option value="${index}" ${index===suggested?'selected':''}>${esc(header)}</option>`).join('');
    }
    $('reference-sample-dialog').showModal();
    renderReferenceSamplePreview();
  }catch(error) {
    $('reference-sample-dialog').showModal();
    $('reference-sample-error').textContent=error.message;
    $('reference-sample-error').hidden=false;
    $('reference-sample-apply').disabled=true;
  }
}

function referenceSampleInputs(session) {
  return Object.fromEntries(['left','right'].map(side=>[side,{...session.entries[side],referenceColumn:Number($(`reference-sample-${side}-column`).value)}]));
}

function renderReferenceSamplePreview() {
  const session=referenceSampleSession;
  if(!session) return;
  session.plan=null;
  $('reference-sample-apply').disabled=true;
  $('reference-sample-preview').innerHTML='';
  $('reference-sample-summary').textContent='';
  $('reference-sample-sources').textContent=['left','right'].map(side=>{
    const entry=session.entries[side],s=entry.selection;
    const sheet=entry.doc.sheets.find(sheet=>sheet.id===s.sheet);
    return `${side==='left'?'Invoice':'Payment'}: ${entry.input.name}${entry.doc.kind==='xlsx'?' / '+sheet.name:''}; header ${s.headerRow}, data rows ${s.startRow}–${s.endRow}, columns ${s.startColumn}–${s.endColumn}`;
  }).join('. ')+'.';
  try {
    if(!referenceSampleSessionCurrent(session)) throw new Error('A source changed while this preview was open. Go back and choose a new sample.');
    const inputs=referenceSampleInputs(session);
    const plan=planCompleteReferenceSample(inputs,{maxRows:APP_EDITION.maxRows,maxColumns:APP_EDITION.maxColumns});
    session.plan=plan;session.inputs=inputs;
    const s=plan.summary;
    $('reference-sample-summary').textContent=`${s.selectedReferenceCount} of ${s.totalReferenceCount} nonblank reference groups selected. Invoice: ${s.selectedRows.left} of ${s.tableRows.left} table rows. Payment: ${s.selectedRows.right} of ${s.tableRows.right} table rows. ${s.excludedReferenceCount} groups excluded, including ${s.oversizedReferenceCount} groups larger than the row limit. Blank-ID rows excluded: ${s.blankReferenceRows.left} invoice, ${s.blankReferenceRows.right} payment. Other nonblank rows outside the chosen ranges: ${s.outsideRangeRows.left} invoice, ${s.outsideRangeRows.right} payment. Groups are considered in alternating source-row order; no group is split to fill the remaining space.`;
    $('reference-sample-preview').innerHTML='<table><caption>Proposed references · all their rows within the chosen table ranges</caption><thead><tr><th scope="col">Exact reference</th><th scope="col">Invoice rows</th><th scope="col">Payment rows</th></tr></thead><tbody>'+plan.references.map(ref=>`<tr><th scope="row">${esc(ref.reference)}</th><td>${ref.leftRows}</td><td>${ref.rightRows}</td></tr>`).join('')+'</tbody></table>';
    $('reference-sample-error').hidden=true;
    $('reference-sample-apply').disabled=false;
  }catch(error) {
    $('reference-sample-error').textContent=error.message;
    $('reference-sample-error').hidden=false;
  }
}

function closeReferenceSample(returnToImport=true) {
  const session=referenceSampleSession;
  referenceSampleSession=null;
  if($('reference-sample-dialog').open) $('reference-sample-dialog').close();
  if(returnToImport&&session) {
    const entry=session.returnEntry;
    if(entry&&entry.epoch===state.sourceEpoch[entry.side]&&(!entry.existing||entry.source===state[entry.side])) openImportEditor(entry);
    else showNextPendingImport();
  }
}

function applyReferenceSample() {
  const session=referenceSampleSession;
  if(!session?.plan) return;
  try {
    if(!referenceSampleSessionCurrent(session)) throw new Error('A source changed while this preview was open. Go back and choose a new sample.');
    const inputs=referenceSampleInputs(session);
    if(['left','right'].some(side=>inputs[side].referenceColumn!==session.inputs[side].referenceColumn)) throw new Error('The reference columns changed. Preview the sample again before using it.');
    const plan=planCompleteReferenceSample(inputs,{maxRows:APP_EDITION.maxRows,maxColumns:APP_EDITION.maxColumns});
    if(JSON.stringify(plan)!==JSON.stringify(session.plan)) throw new Error('The proposed sample changed. Preview it again before using it.');
    const prepared={};
    const pairToken='local-reference-sample-'+(++referenceSampleSequence);
    for(const side of ['left','right']) {
      const entry=inputs[side];
      const parsed=materializeImport(entry.doc,plan.selections[side],{maxRows:APP_EDITION.maxRows,maxColumns:APP_EDITION.maxColumns});
      parsed.provenance.referenceSample={formatVersion:1,pairToken,selectionMethod:plan.summary.strategy,referenceColumn:{position:entry.referenceColumn+1,name:parsed.headers[entry.referenceColumn]},referenceRule:'exact',referenceFormat:entry.settings.referenceFormat,summary:JSON.parse(JSON.stringify(plan.summary)),selectedReferences:plan.references.map(ref=>ref.reference)};
      prepared[side]={entry,parsed};
    }
    referenceSampleApplying=true;
    for(const side of ['left','right']) {
      const {entry,parsed}=prepared[side];
      setParsedSource(side,parsed,entry.input.name,{doc:entry.doc,selection:plan.selections[side],bytes:entry.input.bytes,settings:{...entry.settings},preserveSource:entry.existing?entry.source:null});
      state.maps[side].id=entry.referenceColumn;
      pendingImports.delete(side);
    }
    referenceSampleInvalidReason='';
    referenceSampleApplying=false;
    activeImport=null;importDialogRevision++;
    closeReferenceSample(false);
    renderSources();renderMappings();maybeAutoCompare(true);updateReferenceSampleControls();
  }catch(error) {
    referenceSampleApplying=false;
    $('reference-sample-error').textContent=error.message;
    $('reference-sample-error').hidden=false;
  }
}

function retainReferenceSampleForSettings(entry,parsed,selection,settings) {
  const source=entry.existing&&entry.source;
  const sample=source?.parsed.provenance?.referenceSample;
  const sameSelection=source&&['sheet','headerRow','startRow','endRow','startColumn','endColumn'].every(key=>selection[key]===source.selection[key])&&JSON.stringify(selection.sourceRows)===JSON.stringify(source.selection.sourceRows);
  if(sample&&sameSelection&&settings.referenceRule==='exact'&&settings.referenceFormat===source.settings.referenceFormat)
    parsed.provenance.referenceSample=JSON.parse(JSON.stringify(sample));
}

function installReferenceSampleUi() {
  $('import-sample-button').addEventListener('click',openReferenceSample);
  $('selection-sample-button').addEventListener('click',openReferenceSample);
  $('import-sample-add-file').addEventListener('click',()=>{
    const missing=['left','right'].find(side=>!referenceSampleEntry(side));
    if(missing) $(missing+'-file').click();
  });
  for(const side of ['left','right']) $(`reference-sample-${side}-column`).addEventListener('change',renderReferenceSamplePreview);
  $('reference-sample-cancel').addEventListener('click',()=>closeReferenceSample(true));
  $('reference-sample-dialog').addEventListener('cancel',event=>{event.preventDefault?.();closeReferenceSample(true);});
  $('reference-sample-apply').addEventListener('click',applyReferenceSample);
}
