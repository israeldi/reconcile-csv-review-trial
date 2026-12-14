/** Local import orchestration. Settings are optional for recognizable inputs. */
const pendingImports = new Map();
let activeImport = null;
let importDialogRevision = 0;

function updateImportLimitOffer(error=null,selectedRows=0) {
  $('import-limit-offer').hidden=!(APP_EDITION.edition==='free-browser-trial'&&error?.code==='ROW_LIMIT'&&Number.isSafeInteger(selectedRows)&&selectedRows>25&&selectedRows<=10000);
}

function importSelectionForSheet(doc,sheetId) {
  const sheet=doc.sheets.find(s=>s.id===Number(sheetId)) || doc.sheets[0];
  if(sheet.suggestedSelection) return {...sheet.suggestedSelection};
  const same=doc.suggestedSelection?.sheet===sheet.id;
  const headerRow=same?doc.suggestedSelection.headerRow:(sheet.headerCandidates?.[0]?.row || sheet.usedRange?.startRow || 1);
  return {sheet:sheet.id,headerRow,startRow:headerRow+1,endRow:sheet.usedRange?.endRow || sheet.rowCount,startColumn:sheet.usedRange?.startColumn || 1,endColumn:sheet.usedRange?.endColumn || sheet.columnCount};
}

function chooseAutomaticTable(doc,side) {
  const candidates=[];
  for(const sheet of doc.sheets.filter(s=>!s.hidden)) {
    try {
      const selection=importSelectionForSheet(doc,sheet.id);
      const preview=previewImport(doc,selection);
      const map=suggestSmartMapping(preview.headers,preview.rows);
      const semantic=side==='left'?/invoice|receivable|billing/i.test(sheet.name):/payment|receipt|received|transaction/i.test(sheet.name);
      candidates.push({selection,preview,map,semantic,score:(map.id>=0?10:0)+(map.amount>=0?10:0)+(semantic?5:0),sheet});
    }catch(error){ /* An unusable sheet is still available in settings. */ }
  }
  candidates.sort((a,b)=>b.score-a.score);
  const chosen=candidates[0];
  if(!chosen) return {selection:doc.suggestedSelection || importSelectionForSheet(doc,doc.sheets[0].id),needsChoice:true};
  const headerChoices=chosen.sheet.headerCandidates?.filter(h=>h.confident) || [];
  const ambiguity=(candidates.length>1&&chosen.score===candidates[1].score)||doc.detection?.delimiterConfident===false||headerChoices.length!==1;
  return {...chosen,needsChoice:ambiguity};
}

async function beginSmartImport(side,input,epoch) {
  feedback(`Reading ${input.name} and finding its table…`);
  const doc=await openImport(input,{format:'auto',delimiter:'auto'});
  if(epoch!==state.sourceEpoch[side]) return;
  const choice=chooseAutomaticTable(doc,side);
  const entry={side,input,doc,selection:choice.selection,epoch,settings:{amountConvention:'auto',referenceRule:'exact',referenceFormat:doc.kind==='xlsx'?'displayed':'raw',formulaPolicy:'reject'}};
  if(!choice.needsChoice) {
    try {
      const parsed=materializeImport(doc,choice.selection,{maxRows:APP_EDITION.maxRows,maxColumns:APP_EDITION.maxColumns});
      setParsedSource(side,parsed,input.name,{doc,selection:choice.selection,bytes:input.bytes,settings:entry.settings});
      pendingImports.delete(side);
      // A workbook with explicitly named invoice and payment tables can supply
      // both sides in one action. Never displace another file selected by the user.
      const other=side==='left'?'right':'left';
      const otherReading=state.readingEpoch[other]===state.sourceEpoch[other];
      const otherWaiting=pendingImports.get(other)?.epoch===state.sourceEpoch[other];
      if(doc.kind==='xlsx'&&!state[other]&&!otherReading&&!otherWaiting&&choice.semantic) {
        const otherChoice=chooseAutomaticTable(doc,other);
        if(!otherChoice.needsChoice&&otherChoice.semantic&&otherChoice.selection.sheet!==choice.selection.sheet) {
          try {
            const otherParsed=materializeImport(doc,otherChoice.selection,{maxRows:APP_EDITION.maxRows,maxColumns:APP_EDITION.maxColumns});
            setParsedSource(other,otherParsed,input.name,{doc,selection:otherChoice.selection,bytes:input.bytes,settings:{...entry.settings}});
          }catch(error){
            // Keep the discovered mate available when only the first table fits.
            // Its settings, row-limit offer and paired sample remain actionable.
            pendingImports.set(other,{side:other,input,doc,selection:otherChoice.selection,epoch:state.sourceEpoch[other],settings:{...entry.settings},issue:error.message,issueCode:error.code});
          }
        }
      }
      maybeAutoCompare(true);
      showNextPendingImport();
      updateReferenceSampleControls();
      return;
    }catch(error){entry.issue=error.message;entry.issueCode=error.code;}
  }else entry.issue='Confirm the header row and table range below. After importing, choose any unidentified reference or amount columns in Detected columns and comparison settings.';
  pendingImports.set(side,entry);
  // Retain the other clearly named table for an explicit paired trial sample.
  // The oversized first table must not prevent discovery of its workbook mate.
  const other=side==='left'?'right':'left';
  if(APP_EDITION.edition==='free-browser-trial'&&entry.issueCode==='ROW_LIMIT'&&doc.kind==='xlsx'&&choice.semantic&&!state[other]&&state.readingEpoch[other]!==state.sourceEpoch[other]&&!pendingImports.has(other)) {
    const otherChoice=chooseAutomaticTable(doc,other);
    if(!otherChoice.needsChoice&&otherChoice.semantic&&otherChoice.selection.sheet!==choice.selection.sheet) {
      pendingImports.set(other,{side:other,input,doc,selection:otherChoice.selection,epoch:state.sourceEpoch[other],settings:{...entry.settings},issue:'The paired workbook table is available for a complete reference sample.'});
    }
  }
  showNextPendingImport();
  updateReferenceSampleControls();
}

function maybeAutoCompare(scroll=true) {
  if(['left','right'].every(side=>state[side]&&state.maps[side].id>=0&&state.maps[side].amount>=0&&(state.maps[side].currency>=0||SUPPORTED_CURRENCIES.includes(state.defaults[side])))) {
    compare(scroll);
    if(state.result&&!state.sample) {
      const shared=state.result.records.filter(r=>r.left.length&&r.right.length).length;
      if(!shared) feedback('No exact reference IDs are shared by these tables. Check the detected reference columns or the source records before interpreting the missing-record results.',true);
    }
  }else if(state.left&&state.right) {
    feedback('Both sources loaded. Choose the unidentified reference/amount column or the currency for a source without a currency column. The comparison starts as soon as those settings are complete.');
    $('mapping-details').open=true;
  }else feedback('First source ready. Add the other source to generate the review automatically.');
}

function showNextPendingImport() {
  if($('import-dialog').open||$('reference-sample-dialog').open) return;
  const entry=pendingImports.values().next().value;
  if(entry) openImportEditor(entry);
}

function openImportSettings(side) {
  const source=state[side];
  if(!source?.doc) return;
  openImportEditor({side,input:{name:source.name,bytes:source.bytes},doc:source.doc,selection:{...source.selection},settings:{...source.settings},epoch:state.sourceEpoch[side],existing:true,source});
}

function openImportEditor(entry) {
  updateImportLimitOffer();
  activeImport=entry;importDialogRevision++;
  $('import-title').textContent=`${entry.side==='left'?'Invoice':'Payment'} import settings`;
  $('import-filename').textContent=entry.input.name;
  $('import-sheet').innerHTML=entry.doc.sheets.map(s=>`<option value="${s.id}" ${s.id===entry.selection.sheet?'selected':''}>${esc(s.name)}${s.hidden?' (hidden)':''}</option>`).join('');
  $('import-sheet-field').hidden=entry.doc.kind!=='xlsx';
  $('import-delimiter-field').hidden=entry.doc.kind==='xlsx';
  $('import-delimiter').value=entry.doc.delimiter || 'auto';
  for(const [id,key] of [['import-header','headerRow'],['import-start','startRow'],['import-end','endRow'],['import-first-column','startColumn'],['import-last-column','endColumn']]) $(id).value=entry.selection[key] || (key==='endColumn'?entry.doc.sheets[entry.selection.sheet]?.columnCount:1);
  $('import-amount-format').value=entry.settings.amountConvention;
  $('import-reference-rule').value=entry.settings.referenceRule;
  $('import-reference-format').value=entry.settings.referenceFormat;
  $('import-formulas').checked=entry.settings.formulaPolicy==='cached-values';
  $('import-xlsx-options').hidden=entry.doc.kind!=='xlsx';
  $('import-issue').textContent=entry.issue || '';
  $('import-issue').hidden=!entry.issue;
  renderImportPreview();
  if(!$('import-dialog').open) $('import-dialog').showModal();
}

function currentImportSelection() {
  const selection={sheet:Number($('import-sheet').value),headerRow:Number($('import-header').value),startRow:Number($('import-start').value),endRow:Number($('import-end').value),startColumn:Number($('import-first-column').value),endColumn:Number($('import-last-column').value)};
  const suggestion=activeImport?.doc.sheets.find(s=>s.id===selection.sheet)?.suggestedSelection;
  selection.columnsExplicit=activeImport?.selection?.columnsExplicit || !!(suggestion&&(selection.startColumn!==suggestion.startColumn||selection.endColumn!==suggestion.endColumn));
  const previous=activeImport?.selection;
  if(previous?.sourceRows&&['sheet','headerRow','startRow','endRow','startColumn','endColumn'].every(key=>selection[key]===previous[key])) selection.sourceRows=[...previous.sourceRows];
  return selection;
}

function currentImportSettings() {
  return {amountConvention:$('import-amount-format').value,referenceRule:$('import-reference-rule').value,referenceFormat:$('import-reference-format').value,formulaPolicy:$('import-formulas').checked?'cached-values':'reject'};
}

function renderImportPreview() {
  updateImportLimitOffer();
  if(!activeImport) return;
  // The live preview reports the current row-limit error below. Do not retain
  // the initial count after the user changes the selected range.
  if(activeImport.issueCode==='ROW_LIMIT') {
    $('import-issue').textContent='';
    $('import-issue').hidden=true;
  }
  const selection=currentImportSelection();
  activeImport.selection=selection;
  let selectedRows=0;
  try {
    const preview=previewImport(activeImport.doc,selection,{maxPreviewRows:8});
    selectedRows=preview.dataRowCount;
    $('import-preview').innerHTML=`<table><caption>First ${preview.rows.length} selected data rows · ${activeImport.doc.kind==='xlsx'?'original worksheet row numbers':'original text line numbers'}</caption><thead><tr><th scope="col">Row</th>${preview.headers.map(h=>`<th scope="col">${esc(h)||'<em>Blank header</em>'}</th>`).join('')}</tr></thead><tbody>${preview.rows.map(row=>`<tr><th scope="row">${row.line}</th>${row.values.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    $('import-counts').textContent=selection.sourceRows?`${preview.dataRowCount.toLocaleString()} rows selected by reference from ${preview.scopeDataRowCount.toLocaleString()} table rows · ${preview.samplingExcludedRowCount.toLocaleString()} table rows excluded by the sample · ${preview.outsideRangeExcludedRowCount.toLocaleString()} other nonblank rows outside the table range. Preview shows up to 8 selected rows.`:`${preview.dataRowCount.toLocaleString()} data rows selected · ${preview.excludedRowCount.toLocaleString()} rows outside the selected data range. Preview shows up to 8 rows; the complete selection is imported.`;
    const warnings=[...(activeImport.doc.warnings||[]),...(preview.warnings||[])];
    $('import-warnings').textContent=[...new Set(warnings)].join(' ');
    $('import-warnings').hidden=!warnings.length;
    const parsed=materializeImport(activeImport.doc,selection,{maxRows:APP_EDITION.maxRows,maxColumns:APP_EDITION.maxColumns});
    $('import-apply').disabled=!parsed.rows.length;
    $('import-error').hidden=true;
  }catch(error) {
    updateImportLimitOffer(error,selectedRows);
    $('import-error').textContent=error.message;
    $('import-error').hidden=false;
    $('import-apply').disabled=true;
  }
  updateReferenceSampleControls();
}

function clearPendingImports() {
  updateImportLimitOffer();
  pendingImports.clear();activeImport=null;importDialogRevision++;
  if($('import-dialog').open) $('import-dialog').close();
  closeReferenceSample(false);referenceSampleInvalidReason='';
  updateReferenceSampleControls();
}

function nextBatchSource() {
  return ['left','right'].find(side=>{
    const epoch=state.sourceEpoch[side];
    const hasPersonalSource=state[side]&&!state[side].isSample;
    const reading=state.readingEpoch[side]===epoch;
    const awaitingChoice=pendingImports.get(side)?.epoch===epoch;
    const editing=activeImport?.side===side&&activeImport.epoch===epoch;
    return !hasPersonalSource&&!reading&&!awaitingChoice&&!editing;
  });
}

function installImportUi() {
  updateImportLimitOffer();
  for(const side of ['left','right']) $(side+'-import-button').addEventListener('click',()=>openImportSettings(side));
  for(const id of ['import-header','import-start','import-end','import-first-column','import-last-column']) $(id).addEventListener('change',renderImportPreview);
  $('import-sheet').addEventListener('change',()=>{
    const selection=importSelectionForSheet(activeImport.doc,Number($('import-sheet').value));
    for(const [id,key] of [['import-header','headerRow'],['import-start','startRow'],['import-end','endRow'],['import-first-column','startColumn'],['import-last-column','endColumn']]) $(id).value=selection[key];
    renderImportPreview();
  });
  $('import-delimiter').addEventListener('change',async()=>{
    updateImportLimitOffer();
    const current=activeImport;const revision=++importDialogRevision;
    $('import-apply').disabled=true;
    try {
      const doc=await openImport(current.input,{format:'auto',delimiter:$('import-delimiter').value});
      if(revision!==importDialogRevision||!$('import-dialog').open) return;
      current.doc=doc;current.selection=doc.suggestedSelection;current.settings=currentImportSettings();
      openImportEditor(current);
    }catch(error){if(revision===importDialogRevision){$('import-error').textContent=error.message;$('import-error').hidden=false;}}
  });
  $('import-apply').addEventListener('click',()=>{
    if(!activeImport) return;
    updateImportLimitOffer();
    const entry=activeImport;
    try {
      if(entry.epoch!==state.sourceEpoch[entry.side]||(entry.existing&&entry.source!==state[entry.side]))throw new Error('This source changed while its import settings were open. Cancel and reopen the current source settings.');
      const selection=currentImportSelection();
      const parsed=materializeImport(entry.doc,selection,{maxRows:APP_EDITION.maxRows,maxColumns:APP_EDITION.maxColumns});
      const settings=currentImportSettings();
      retainReferenceSampleForSettings(entry,parsed,selection,settings);
      setParsedSource(entry.side,parsed,entry.input.name,{doc:entry.doc,selection,bytes:entry.input.bytes,settings,preserveSource:entry.existing?entry.source:null});
      pendingImports.delete(entry.side);activeImport=null;importDialogRevision++;
      $('import-dialog').close();
      maybeAutoCompare(true);showNextPendingImport();
    }catch(error){$('import-error').textContent=error.message;$('import-error').hidden=false;}
  });
  $('import-cancel').addEventListener('click',()=>{
    updateImportLimitOffer();
    if(activeImport) pendingImports.delete(activeImport.side);
    activeImport=null;importDialogRevision++;$('import-dialog').close();showNextPendingImport();
  });
  $('import-dialog').addEventListener('cancel',()=>{updateImportLimitOffer();if(activeImport)pendingImports.delete(activeImport.side);activeImport=null;importDialogRevision++;});
  $('import-dialog').addEventListener('close',()=>{if(!$('import-dialog').open)updateImportLimitOffer();});
  $('batch-upload-button').addEventListener('click',()=>$('batch-files').click());
  $('batch-files').addEventListener('change',async event=>{
    const files=[...event.target.files];
    if(files.length>2) {feedback('Choose up to two sources. A workbook can contain both invoice and payment sheets.',true);event.target.value='';return;}
    if(files.length===1) {
      const side=nextBatchSource();
      if(!side) {
        feedback('Both sources have records or an import in progress. Finish or cancel any open import. To replace a source, use Choose file on its Invoice records or Payment records card, or Clear files to start again.',true);
        event.target.value='';
        return;
      }
      await readFile(side,files[0]);
    }
    if(files.length===2) {
      const roles=files.map(f=>({invoice:/invoice|receivable|billing/i.test(f.name),payment:/payment|receipt|received/i.test(f.name)}));
      const invoiceOnly=roles.flatMap((role,index)=>role.invoice&&!role.payment?[index]:[]);
      const paymentOnly=roles.flatMap((role,index)=>role.payment&&!role.invoice?[index]:[]);
      const invoice=roles.findIndex(role=>role.invoice),payment=roles.findIndex(role=>role.payment);
      // A mixed filename must not outrank the other file's unique exclusive role.
      const left=invoiceOnly.length===1?invoiceOnly[0]:paymentOnly.length===1?1-paymentOnly[0]:invoice>=0?invoice:payment>=0?1-payment:0;
      await Promise.all([readFile('left',files[left]),readFile('right',files[1-left])]);
    }
    event.target.value='';
  });
  const trial=APP_EDITION.edition==='free-browser-trial';
  $('edition-notice').hidden=!trial;
  document.querySelectorAll('[data-row-limit]').forEach(el=>el.textContent=APP_EDITION.maxRows.toLocaleString());
  document.title=trial?'Reconcile — Free import and review trial':'Reconcile — Invoice & payment review';
  installReferenceSampleUi();
}
