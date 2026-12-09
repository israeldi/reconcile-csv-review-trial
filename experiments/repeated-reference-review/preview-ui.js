/** Experimental UI for the bounded trial. Original reconciliation and exports remain unchanged. */
const rr={bound:null,sidecar:null,payload:null};
const rrReasons={
signed_amount_basis_unconfirmed:'Confirm the same signed amount basis first.',
blank_or_invalid_reference:'Blank or invalid reference.',
requires_one_reference_row_and_multiple_comparison_rows:'Requires one A record and multiple B movements; no inferred pairing.',
missing_or_unsupported_import_provenance:'Source provenance is unavailable or unsupported.',
nonliteral_reference_interpretation:'Requires exact original reference text.',
explicit_currency_column_required:'Both sources must have explicitly mapped currencies.',
missing_worksheet_identity:'Worksheet identity is unavailable.',
missing_mapped_cell_metadata:'Mapped worksheet evidence is unavailable.',
duplicate_mapped_row_metadata:'Repeated worksheet metadata positions.',
missing_import_error_evidence:'Import validation evidence is unavailable.',
selected_row_count_disagrees:'Selected row count disagrees with recorded evidence.',
selected_row_positions_disagree:'Selected row positions disagree with recorded evidence.',
missing_or_reused_source_row:'A source row is missing or reused.',
reference_evidence_disagrees:'Original and compared references disagree.',
invalid_or_unsafe_source_row:'An original row has invalid or unsafe values.',
invalid_integer_cent_amount:'An amount is not a valid integer-cent value.',
currency_missing_unsupported_or_inconsistent:'Currency is missing, unsupported or inconsistent.',
incomplete_mapped_cell_metadata:'Mapped worksheet cell evidence is incomplete.',
formula_derived_or_unsafe_mapped_cell:'Formula-derived or unsafe mapped cell; use valid original values.',
mixed_or_unknown_currency:'Currency differs or cannot be established.',
repeated_reference_requires_review:'Original group remains ambiguous and requires review.',
payment_uniqueness_not_verified:'Payment uniqueness is not verified.',
not_payment_settlement:'No settlement conclusion.',
signed_negative_movements_not_automatically_classified_as_refunds:'Negative values have not been classified as refunds.',
zero_value_movement_present:'A zero-value movement is retained.',
repeated_amounts_are_not_deduplicated:'Repeated amounts are retained, not deduplicated.',
source_has_excluded_rows:'Rows outside the selection were not reviewed.',
excluded_row_count_unavailable:'Excluded-row count is unavailable.'
};
function rrCurrent(){
  const b=rr.bound;
  return Boolean(b&&state.result===b.result&&state.revision===b.revision&&!referenceSampleIssue()&&
    ['left','right'].every(s=>state[s]===b.sources[s]&&state.sourceEpoch[s]===b.epochs[s]&&state.readingEpoch[s]!==state.sourceEpoch[s]&&pendingImports.get(s)?.epoch!==state.sourceEpoch[s])&&!activeImport);
}
function rrDrop(){
  rr.sidecar=null;rr.payload=null;$('rr-content').hidden=true;$('rr-download').disabled=true;$('rr-rows').innerHTML='';$('rr-scope').textContent='';
}
function rrReset(){
  rr.bound=null;rrDrop();$('rr-confirm').checked=false;$('rr-confirm').disabled=true;$('rr-status').textContent='';$('rr-panel').hidden=true;
}
function rrBind(){
  rrReset();
  if(!state.result?.records.some(r=>r.status==='ambiguous_duplicate'))return;
  rr.bound={result:state.result,revision:state.revision,sources:{left:state.left,right:state.right},epochs:{...state.sourceEpoch}};
  if(!rrCurrent()){rrReset();return;}
  $('rr-panel').hidden=false;$('rr-confirm').disabled=false;
  $('rr-status').textContent=state.result.records.filter(r=>r.status==='ambiguous_duplicate').length.toLocaleString()+' repeated-reference group(s). Confirm the basis to calculate advisory subtotals.';
}
function rrRender(){
  const fmt=(cents,c)=>esc(c+' '+money(cents,c,true));
  $('rr-rows').innerHTML=rr.sidecar.records.map(g=>{
    const a=g.amounts,amounts=a?[a.expectedCents,a.positiveMovementCents,a.negativeMovementCents,a.netMovementCents,a.deltaCentsRightMinusLeft].map(v=>'<td class="rr-amount">'+fmt(v,a.currency)+'</td>').join(''):'<td>—</td>'.repeat(5);
    const headline=a?(a.arithmeticAgreement?'Selected-row arithmetic agrees — review required':'Selected-row arithmetic differs — review required'):'Subtotal blocked — review required';
    const reasons=g.reasons.map(r=>'<small>'+esc(rrReasons[r]||r)+'</small>').join('');
    return '<tr><td class="reference">'+esc(g.reference||'(Missing reference)')+'</td>'+amounts+'<td class="rr-review"><strong>'+headline+'</strong>'+reasons+'</td><td><button type="button" class="inspect-button" data-rr-record="'+(g.record-1)+'" aria-label="Review original evidence">↗</button></td></tr>';
  }).join('');
}
function rrConfirm(){
  rrDrop();if(!rrCurrent()){rrReset();return;}
  if(!$('rr-confirm').checked){$('rr-status').textContent='Confirmation withdrawn. No advisory report is retained.';return;}
  try{
    const sidecar=reviewRepeatedReferences(rr.bound.result,{amountBasis:'comparable_signed_movements',confirmComparableSignedAmounts:true});
    if(!rrCurrent())throw Error('Comparison changed.');
    const scope=side=>{const p=sidecar.sourceScope[side];return (side==='left'?'A':'B')+': '+p.selectedRowCount.toLocaleString()+' selected; '+(p.excludedRowCount===null?'excluded-row count unknown':p.excludedRowCount.toLocaleString()+' known excluded');};
    const count=sidecar.records.filter(r=>r.advisoryStatus==='subtotal_for_review').length;
    const scopeText=scope('left')+'; '+scope('right')+'. Selected-row arithmetic does not establish complete reference coverage, payment uniqueness or settlement. Other sheets and excluded rows remain unreviewed.';
    const report={...sidecar,experimental:true,baseApplicationVersion:APP_EDITION.version,edition:APP_EDITION.edition,runContext:{selectedColumns:rr.bound.result.reviewDetails,imports:Object.fromEntries(['left','right'].map(side=>{const p=rr.bound.result.imports?.[side];return [side,{sourceName:p?.name??'',settings:p?.settings??null,selection:p?.provenance?.selection??null,referenceSample:p?.provenance?.referenceSample??null}];})),scopeNotice:scopeText}};
    rr.payload=JSON.stringify(report,null,2)+'\n';rr.sidecar=sidecar;$('rr-scope').textContent=scopeText;
    $('rr-status').textContent=count.toLocaleString()+' group(s) with advisory arithmetic; '+(sidecar.records.length-count).toLocaleString()+' blocked. All remain under review.';
    rrRender();$('rr-content').hidden=false;$('rr-download').disabled=false;
  }catch(error){rrDrop();$('rr-confirm').checked=false;$('rr-status').textContent='Advisory review unavailable. '+String(error.message||'Recompare the selected sources.');}
}
function rrInstall(){
  $('rr-confirm').addEventListener('change',rrConfirm);
  $('rr-rows').addEventListener('click',event=>{
    const button=event.target.closest('[data-rr-record]');if(!button||!rrCurrent()||!rr.sidecar||!$('rr-confirm').checked)return;
    const index=Number(button.dataset.rrRecord);if(Number.isSafeInteger(index)&&rr.sidecar.records.some(g=>g.record===index+1))showEvidence(index);
  });
  $('rr-download').addEventListener('click',()=>{
    if(!rrCurrent()){rrReset();return;}
    if(!$('rr-confirm').checked||!rr.payload)return;
    downloadBlob(new Blob([rr.payload],{type:'application/json;charset=utf-8'}),'reconcile-repeated-reference-advisory.json');
    $('rr-status').textContent='Advisory JSON download requested. All original review statuses remain unchanged.';
  });
}
