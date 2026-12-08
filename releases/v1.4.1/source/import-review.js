/** Reconcile 1.2 import interpretation and evidence. Apache-2.0.
 * The exact-reference matching engine is unchanged. All interpreted values
 * are retained alongside the original source values in the review output.
 */

import { groupNeedsReview } from './context-review.js';

const SMART_VERSION = '1.4.1';
const SMART_REPORT_VERSION = '1.3.0';
const cleanHeader = value => String(value).trim().toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ');

export function suggestSmartMapping(headers, rows = []) {
  const normalized = headers.map(cleanHeader);
  const select = groups => {
    for (const names of groups) {
      const hits = normalized.flatMap((name,index) => names.includes(name) ? [index] : []);
      if (hits.length === 1) return hits[0];
      if (hits.length > 1) return -1;
    }
    return -1;
  };
  const id = select([
    ['invoice number text'],
    ['invoice number','invoice no','invoice #','invoice ref','invoice reference','document number','docnumber'],
    ['invoice id','invoiceid'],
    ['reference','reference id','ref','reference number'],
    ['id','transaction id','transactionid','txn id','payment id']
  ]);
  const amount = select([
    ['invoice total','amount received','amount paid','payment amount','total amount','transaction amount'],
    ['amount','total'],
    ['gross','gross amount']
  ]);
  const currency = select([['currency','currency code','currencycode','iso currency','ccy']]);
  const warnings = [];
  const platform = normalized.includes('invoice number text') && normalized.includes('gross') ? 'PayPal activity export'
    : normalized.includes('balance transaction id') && normalized.includes('gross') ? 'Stripe itemized export' : null;
  if (normalized.includes('gross') && normalized.includes('net')) warnings.push('This source contains gross and net amounts. The suggested comparison uses gross, before fees; check whether that matches the other source.');
  if (platform === 'PayPal activity export') warnings.push('PayPal invoice references can be blank. Transaction IDs are different identifiers. Review transaction status and refunds in the original export.');
  if (platform === 'Stripe itemized export') warnings.push('Stripe payouts are batches. Use itemized payment rows with the same invoice reference as the other source; refunds and fees remain separate rows.');
  return {id,amount,currency,warnings,platform};
}

function moneyStyle(value) {
  let s = String(value).trim().replace(/^\((.*)\)$/,'$1').replace(/^[+\-]/,'').replace(/^[$€£]/,'').replace(/^[+\-]/,'').replace(/[\u00a0\u202f]/g,' ');
  const dot = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+)(?:\.\d{1,2})?$/.test(s);
  const comma = /^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+)(?:,\d{1,2})?$/.test(s);
  return dot && !comma ? 'dot' : comma && !dot ? 'comma' : dot && comma ? 'neutral' : 'unknown';
}

export function detectAmountConvention(parsed, column) {
  const kinds = new Set();
  let ambiguous=false;
  for (const row of parsed.rows) {
    if (!String(row.values[column] ?? '').trim()) continue;
    const cell = parsed.cellMetadata?.[row.line]?.[column];
    if (cell?.type === 'n') continue;
    const simple=String(row.values[column]).trim().replace(/^\((.*)\)$/,'$1').replace(/^[+\-]/,'').replace(/^[$€£]/,'').replace(/^[+\-]/,'');
    if(/^\d{1,3}[.,]\d{3}$/.test(simple)) {ambiguous=true;continue;}
    const kind = moneyStyle(row.values[column]);
    if (kind === 'dot' || kind === 'comma') kinds.add(kind);
  }
  return kinds.size > 1 ? 'mixed' : kinds.size === 1 ? [...kinds][0] : ambiguous?'ambiguous':'dot';
}

function normalizeMoney(value, convention, currency, numericCell = false) {
  if (numericCell) return {value:String(value)};
  let s = String(value).trim();
  const symbol = {USD:'$',EUR:'€',GBP:'£'}[String(currency).trim().toUpperCase()];
  const negative = s.startsWith('(') && s.endsWith(')');
  if (negative) s = s.slice(1,-1).trim();
  let sign = '';
  if (/^[+-]/.test(s)) {sign=s[0];s=s.slice(1);}
  if (symbol && s.startsWith(symbol)) s=s.slice(symbol.length).trim();
  if (!sign && /^[+-]/.test(s)) {sign=s[0];s=s.slice(1);}
  s=s.replace(/[\u00a0\u202f]/g,' ');
  const plain = convention === 'comma'
    ? /^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+)(?:,\d{1,2})?$/.test(s)
    : /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+)(?:\.\d{1,2})?$/.test(s);
  if (!plain || (negative && sign)) return {value:null,error:`Amount does not match the selected ${convention==='comma'?'decimal-comma':'decimal-point'} format, or has more than two decimal places.`};
  s=convention==='comma' ? s.replace(/[. ]/g,'').replace(',','.') : s.replace(/[, ]/g,'');
  return {value:`${negative?'-':sign}${s}`};
}

/** Interpret explicitly selected import settings while keeping originals. */
export function interpretSmartSource(source, mapping, settings = {}, mappedResult = null) {
  const parsed = mappedResult?.parsed || source.parsed;
  const warnings = [...(mappedResult?.warnings || [])];
  const amountConvention = settings.amountConvention && settings.amountConvention !== 'auto'
    ? settings.amountConvention : detectAmountConvention(parsed,mapping.amount);
  if (amountConvention === 'mixed') throw new Error(`${source.name}: the amount column mixes decimal conventions. Review the source or choose the intended amount format under Import settings.`);
  if (amountConvention === 'ambiguous') throw new Error(`${source.name}: an amount such as 1.234 or 1,234 could have different meanings. Choose the decimal convention under Import settings; no comparison was made.`);
  const referenceRule = settings.referenceRule || 'exact';
  const defaultCurrency = settings.defaultCurrency || '';
  const transformations = [];
  const rowErrors=[];
  const originalRows=new Map(source.parsed.rows.map(row=>[row.line,row]));
  const rows = parsed.rows.map(row => {
    const values = [...row.values];
    const original = originalRows.get(row.line) || row;
    const id = values[mapping.id];
    values[mapping.id] = referenceRule === 'trim' ? id.trim() : referenceRule === 'trim-case' ? id.trim().toUpperCase() : id;
    const currency = mapping.currency < 0 ? defaultCurrency : values[mapping.currency];
    const money=normalizeMoney(values[mapping.amount],amountConvention,currency,parsed.cellMetadata?.[row.line]?.[mapping.amount]?.type==='n');
    if(money.error) rowErrors.push({row:row.line,field:'amount',error:money.error});
    values[mapping.amount] = money.value===null?'[Amount format needs review]':money.value;
    const changes = [];
    for(const [field,col] of [['reference',mapping.id],['amount',mapping.amount]]) {
      if(values[col]!==original.values[col]&&!(field==='amount'&&money.error)) changes.push({field,original:original.values[col],interpreted:values[col]});
    }
    if(changes.length) transformations.push({row:row.line,changes});
    return {...row,values};
  });
  const originalByRow = Object.fromEntries(source.parsed.rows.map(row=>[row.line,[...row.values]]));
  return {
    parsed:{...parsed,rows}, originalByRow, transformations,rowErrors,
    settings:{referenceRule,amountConvention,formulaPolicy:settings.formulaPolicy||'reject',referenceFormat:settings.referenceFormat||'raw'},
    warnings,disclosures:mappedResult?.disclosures||[],
  };
}

/** Attach provenance and restore original evidence after matching. */
export function attachImportEvidence(result, sources, interpretations) {
  result.imports = {};
  for(const side of ['left','right']) {
    const source=sources[side]; const interpreted=interpretations[side];
    const provenance=source.parsed.provenance || {format:'csv',rowMeaning:'physical text line',sheet:null};
    const mappedCellMetadata=provenance.format==='xlsx'?source.parsed.rows.map(row=>({row:row.line,cells:['id','amount','currency'].filter(role=>source.mapping[role]>=0).map(role=>({role,column:source.mapping[role]+1,...source.parsed.cellMetadata?.[row.line]?.[source.mapping[role]]}))})):undefined;
    result.imports[side]=JSON.parse(JSON.stringify({name:source.name,provenance,settings:interpreted.settings,warnings:interpreted.warnings,disclosures:interpreted.disclosures,transformations:interpreted.transformations,rowErrors:interpreted.rowErrors,mappedCellMetadata}));
    const changesByRow=new Map(interpreted.transformations.map(change=>[change.row,change.changes]));
    const errorsByRow=new Map(interpreted.rowErrors.map(error=>[error.row,error.error]));
    for(const record of result.records) for(const row of record[side]) {
      row.comparedReference=row.id; row.comparedAmount=row.amount;
      row.interpretedValues=[...row.values];
      row.values=[...(interpreted.originalByRow[row.line]||row.values)];
      row.originalReference=row.values[source.mapping.id];
      row.originalAmount=row.values[source.mapping.amount];
      row.importChanges=JSON.parse(JSON.stringify(changesByRow.get(row.line) || []));
      row.amount=row.originalAmount;
      if(errorsByRow.has(row.line)) {row.errors.push(errorsByRow.get(row.line));row.comparedAmount='';}
    }
  }
  return result;
}

function smartCell(value) {
  let text=value===null||value===undefined?'':String(value);
  if(/^[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f]*[=+\-@]/u.test(text)||/^[\t\r\n]/.test(text)) text="'"+text;
  return '"'+text.replace(/"/g,'""')+'"';
}

function smartReportScope(result) {
  const p={left:result.imports?.left?.provenance||{},right:result.imports?.right?.provenance||{}};
  const leftSample=p.left.referenceSample,rightSample=p.right.referenceSample;
  const sample=leftSample&&rightSample&&leftSample.pairToken===rightSample.pairToken?leftSample:null;
  if(!sample&&!p.left.sourceRows&&!p.right.sourceRows&&!p.left.selection?.sourceRows&&!p.right.selection?.sourceRows) return null;
  return {kind:sample?'complete-reference-sample':'explicit-row-selection',sample:sample?.summary||null,excludedRows:{left:p.left.excludedRowCount||0,right:p.right.excludedRowCount||0}};
}

export function buildSmartReportCsv(result) {
  const scope=smartReportScope(result);
  const reportVersion=scope?'1.4.0':SMART_REPORT_VERSION;
  const headers=['record','status','comparison_reference','side','source_name','source_format','source_sheet','source_row','source_row_kind','source_reference','source_amount','comparison_amount','normalized_currency','amount_cents','group_currency','group_delta_cents_right_minus_left','errors','import_changes',...result.headers.left.map(h=>'left:'+h),...result.headers.right.map(h=>'right:'+h),'needs_review','context_flags','customer_id_assessment','context_fields','report_format_version'];
  if(scope) headers.push('review_scope','selected_reference_groups','excluded_reference_groups','excluded_blank_id_rows_left','excluded_blank_id_rows_right','excluded_source_rows_left','excluded_source_rows_right','scope_note');
  const lines=[headers.map(smartCell).join(',')];
  result.records.forEach((record,index)=>{
    const context=record.contextReview;
    const contextRows={left:new Map(),right:new Map()};
    for(const field of context?.fields || []) for(const side of ['left','right']) for(const entry of field[side]) {
      const entries=contextRows[side].get(entry.row) || [];
      entries.push({field:field.key,...entry});
      contextRows[side].set(entry.row,entries);
    }
    let first=true;
    for(const side of ['left','right']) for(const row of [...record[side]].sort((a,b)=>a.line-b.line)) {
      const source=result.imports[side]; const p=source.provenance;
      const format=p.format||p.kind||'csv';
      const sheet=p.sheetName||p.sheet?.name||p.sheet||'';
      const rowContext=contextRows[side].get(row.line) || [];
      const values=[index+1,record.status,row.comparedReference,side,source.name,format,typeof sheet==='string'?sheet:'',row.line,format==='xlsx'?'worksheet row':'physical text line',row.originalReference,row.originalAmount,row.comparedAmount,row.currency,row.amountCents,record.currency,first?record.deltaCents:'',row.errors.join('; '),JSON.stringify(row.importChanges),...(side==='left'?row.values:result.headers.left.map(()=>'')),...(side==='right'?row.values:result.headers.right.map(()=>'')),groupNeedsReview(record)?'true':'false',JSON.stringify(context?.flags || []),context?.customerIdAssessment.status || 'not_assessed',JSON.stringify(rowContext),reportVersion];
      if(scope) values.push(scope.kind,scope.sample?.selectedReferenceCount??'',scope.sample?.excludedReferenceCount??'',scope.sample?.blankReferenceRows.left??'',scope.sample?.blankReferenceRows.right??'',scope.excludedRows.left,scope.excludedRows.right,scope.sample?'Only the explicitly selected rows are reviewed. Complete reference groups are complete only within the chosen table ranges. Excluded references, blank-ID rows, other rows and other worksheets remain unreviewed. See the paired JSON for exact table bounds and selected source row positions.':'Only the explicitly selected rows are reviewed. Complete reference groups were not established for this selection. Excluded rows and other worksheets remain unreviewed. See the paired JSON for exact table bounds and selected source row positions.');
      lines.push(values.map(smartCell).join(','));first=false;
    }
  });
  return lines.join('\r\n')+'\r\n';
}

export function buildSmartReviewMetadata(result, baseMetadata, edition) {
  const metadata={...baseMetadata,formatVersion:3,applicationVersion:SMART_VERSION,matchingEngineVersion:'1.1.1',applicationEdition:edition};
  metadata.sourceFiles={};
  for(const side of ['left','right']) metadata.sourceFiles[side]={...baseMetadata.sourceFiles[side],...result.imports[side]};
  metadata.countDefinitions={...baseMetadata.countDefinitions,dataRowCount:'Records in the selected source table and row range; blank rows are skipped with disclosure.',columnPosition:'One-based position in the selected source table.',sourceRow:'Original worksheet row for XLSX; physical starting text line for delimited files. See each source import record.'};
  delete metadata.countDefinitions.sourceLine;
  metadata.matchingRules={...baseMetadata.matchingRules,referenceComparison:'Exact equality after the recorded import interpretation. Original and comparison references are retained separately in the CSV.',amountComparison:'Exact signed integer cents after the recorded decimal-convention interpretation. No rounding or exchange-rate conversion.'};
  metadata.csvExport={...baseMetadata.csvExport,reportFormatVersion:SMART_REPORT_VERSION,scope:'Every row in the selected source tables/ranges is exported, regardless of the results filter. Excluded rows and import settings are recorded separately.'};
  metadata.inputScope='The review covers the selected tables and ranges. It does not establish completeness of the business records or the correctness of cached spreadsheet formulas.';
  metadata.valueRepresentations={textFiles:'Field text is preserved after decoding the declared/BOM-detected encoding and parsing quoting.',workbooks:'Source fields contain underlying cell values rendered as text, not a screenshot of Excel formatting. Mapped-cell metadata retains cell type, source numeric text when available, number format, saved formula/result, and supported displayed-ID text.',comparison:'Original and interpreted reference/amount values are separate. The report does not reproduce workbook layout or attach the source file.'};
  metadata.countDefinitions.financialStatus='The unchanged matching engine status describes reference, amount and currency comparison. Context flags are recorded separately.';
  metadata.countDefinitions.needsReview='A group needs review when its financial status is not matched or it has a context review flag. UI matched counts exclude flagged groups.';
  metadata.contextReview={...(result.contextReview || {version:'1.0.0',columns:{},summary:{}}),rules:{customerId:'Recognizable unambiguous customer-ID columns are compared as exact original text for one-to-one groups only. Different values are advisory: source systems may use different ID namespaces. Missing, blank, ambiguous, formula-derived or unsafe values are not evidence of equal identity.',otherFields:'Names, invoice dates, clearing dates, payment dates and memos are original review context; they are not validated or used to explain a monetary difference.'},groups:result.records.map((record,index)=>({record:index+1,comparisonReference:record.id,financialStatus:record.status,needsReview:groupNeedsReview(record),...(record.contextReview || {flags:[],fields:[],customerIdAssessment:{status:'not_assessed',reason:'Context review was not attached.'}})}))};
  const scope=smartReportScope(result);
  if(scope) {
    metadata.reviewScope=scope;
    metadata.countDefinitions.dataRowCount='Explicitly selected source records. Exact original positions are listed in each source provenance.selection.sourceRows; the bounding range alone does not describe the selection.';
    metadata.csvExport.reportFormatVersion='1.4.0';
    metadata.csvExport.scope='Every explicitly selected source row is exported, regardless of the results filter. The CSV includes scope and exclusion markers; the JSON records original positions, table bounds and reference-sampling counts. Excluded row contents are not exported.';
    metadata.inputScope=scope.sample?'This is a limited reference sample. All rows for each chosen nonblank reference are retained only within the recorded source tables and ranges. Excluded references, blank-ID rows, other rows and other worksheets are unreviewed. It is not a statistical estimate and does not establish complete business records.':'This review covers only the explicitly selected source rows. Complete reference groups were not established for this selection. Excluded rows and other worksheets are unreviewed; this does not establish complete business records.';
  }
  return metadata;
}
