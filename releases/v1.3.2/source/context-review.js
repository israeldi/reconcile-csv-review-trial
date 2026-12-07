/**
 * Optional source context for a Reconcile review. Apache-2.0.
 *
 * This layer observes original source text after attachImportEvidence(). It
 * never changes a matching-engine status, pairs duplicate rows, normalizes a
 * customer identifier, or concludes that two source systems share an ID space.
 */

const CONTEXT_REVIEW_FIELDS = Object.freeze([
  {key:'customerId',label:'Customer ID',aliases:['customer id','customer number','customer no','customer no.','customer #','client id','client number','client no','client no.','client #']},
  {key:'customerName',label:'Customer name',aliases:['customer name','client name','customer legal name','client legal name']},
  {key:'invoiceDate',label:'Invoice date',aliases:['invoice date','invoice issued date','invoice issue date']},
  {key:'clearingDate',label:'Clearing date',aliases:['clearing date','cleared date','payment clearing date','payment cleared date','bank clearing date']},
  {key:'paymentDate',label:'Payment date',aliases:['payment date','paid date','date paid']},
  {key:'memo',label:'Memo / description',aliases:['memo','payment memo','description','payment description','remittance memo','remittance information','payment note','payment notes','note','notes']},
]);

function contextHeaderKey(value) {
  return String(value).replace(/([a-z0-9])([A-Z])/g,'$1 $2')
    .trim().toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
}

function contextColumns(headers) {
  return Object.fromEntries(CONTEXT_REVIEW_FIELDS.map(field=>{
    const matches=[];
    headers.forEach((header,index)=>{
      if(field.aliases.includes(contextHeaderKey(header))) matches.push({column:index+1,header});
    });
    return [field.key,{status:matches.length===1?'identified':matches.length?'ambiguous':'not_found',matches}];
  }));
}

function contextCellDetails(cell) {
  if(!cell) return {};
  const details={};
  for(const key of ['type','formula','numberFormat','sourceNumericText','display','displayReliable','unsafeNumeric','scientific']) {
    if(cell[key]!==undefined&&cell[key]!==null) details[key]=cell[key];
  }
  return details;
}

function contextIdAssessment(rawValue,cell,isWorkbook) {
  const details=contextCellDetails(cell);
  const notAssessed=reason=>({status:'not_assessed',reason,...details});
  if(cell?.formula) return notAssessed('Customer ID is a formula or saved formula result; it was not used for a context comparison.');
  if(cell?.type==='e') return notAssessed('Customer ID contains a spreadsheet error.');
  if(!rawValue.trim()) return {status:'blank',reason:'Customer ID is empty or whitespace-only.',...details};
  if(isWorkbook&&!cell) return notAssessed('Customer ID cell metadata is unavailable; numeric formatting and formulas could not be checked.');
  if(cell?.type==='n') {
    const numeric=cell.raw;
    if(typeof numeric!=='number'||!Number.isSafeInteger(numeric)||cell.unsafeNumeric||String(Math.abs(numeric)).length>15) {
      return notAssessed('Numeric customer ID may be incomplete, imprecise, or non-integer; export the original identifier as text.');
    }
    if(cell.scientific||/[eE][+-]?\d/.test(String(cell.sourceNumericText??''))) {
      return notAssessed('Numeric customer ID uses scientific notation; export the identifier as text.');
    }
    if(cell.displayReliable!==true||typeof cell.display!=='string'||cell.display!==rawValue) {
      return notAssessed('Numeric customer ID has unverified or different display formatting; its source text was not normalized or compared.');
    }
    return {status:'usable',reason:'Unformatted, safe integer customer ID; compared as the original source text.',...details};
  }
  if(cell?.type&&!['s','str','inlineStr'].includes(cell.type)) {
    return notAssessed('Customer ID is not a text value or safely represented integer.');
  }
  return {status:'usable',reason:'Original source text is available for an exact value comparison.',...details};
}

function contextEntries(record,side,field,columns,source) {
  const isWorkbook=source.parsed.provenance?.format==='xlsx';
  const entries=[];
  for(const row of record[side]) for(const column of columns[field.key].matches) {
    const rawValue=String(row.values[column.column-1]??'');
    const cell=source.parsed.cellMetadata?.[row.line]?.[column.column-1];
    const entry={column:column.column,header:column.header,row:row.line,rawValue,value:rawValue};
    if(field.key==='customerId') entry.assessment=contextIdAssessment(rawValue,cell,isWorkbook);
    else if(cell?.formula) entry.assessment={status:'not_assessed',reason:'Context is a saved formula result and has not been recalculated or validated.',...contextCellDetails(cell)};
    else if(cell?.type==='e') entry.assessment={status:'not_assessed',reason:'Context contains a spreadsheet error.',...contextCellDetails(cell)};
    entries.push(entry);
  }
  return entries;
}

function contextAssessGroup(record,columns,fields) {
  const empty=reason=>({customerIdAssessment:{status:'not_assessed',reason},flags:[]});
  const left=columns.left.customerId,right=columns.right.customerId;
  if(!left.matches.length||!right.matches.length) {
    return empty('An explicit customer-ID column was not recognized on both sides. Customer identity was not checked.');
  }
  if(record.left.length!==1||record.right.length!==1) {
    return empty('This group does not contain exactly one row on each side. Customer IDs were not paired or compared.');
  }
  const notAssessed=reason=>({
    customerIdAssessment:{status:'not_assessed',reason},
    flags:[{code:'customer_id_not_assessed',message:'Customer ID context needs review: '+reason}],
  });
  if(left.status==='ambiguous'||right.status==='ambiguous') {
    return notAssessed('More than one customer-ID column was recognized on '+(left.status==='ambiguous'&&right.status==='ambiguous'?'both sides':left.status==='ambiguous'?'source A':'source B')+'. No column was chosen automatically.');
  }
  const ids=fields.find(field=>field.key==='customerId');
  const a=ids.left[0],b=ids.right[0];
  if(a.assessment.status!=='usable'||b.assessment.status!=='usable') {
    const reasons=[];
    if(a.assessment.status!=='usable') reasons.push('Source A: '+a.assessment.reason);
    if(b.assessment.status!=='usable') reasons.push('Source B: '+b.assessment.reason);
    return notAssessed(reasons.join(' '));
  }
  if(a.rawValue!==b.rawValue) return {
    customerIdAssessment:{status:'different',reason:'Customer ID source text differs. Spaces, case and leading zeros are preserved; the sources may use different ID systems.'},
    flags:[{code:'customer_id_differs',message:'Customer ID values differ. Verify whether both sources use the same ID system before interpreting the difference.'}],
  };
  return {
    customerIdAssessment:{status:'same',reason:'Customer ID source text agrees exactly. This does not establish that the sources use the same ID system or validate customer identity.'},
    flags:[],
  };
}

/** A source-context flag requires review even when the financial fields agree. */
export function groupNeedsReview(record) {
  return record.status!=='matched'||Boolean(record.contextReview?.flags?.length);
}

/**
 * Attach a fresh context snapshot without changing the existing engine result.
 * `sources` are the committed {left,right} UI sources, each with parsed headers,
 * rows and optional XLSX cellMetadata. Column positions are one-based positions
 * within the selected table; row numbers retain the original source positions.
 */
export function attachContextReview(result,sources) {
  if(!result||!Array.isArray(result.records)||!sources?.left?.parsed||!sources?.right?.parsed) {
    throw new TypeError('Context review requires a comparison result and both committed parsed sources.');
  }
  const columns={left:contextColumns(sources.left.parsed.headers),right:contextColumns(sources.right.parsed.headers)};
  for(const record of result.records) {
    const fields=CONTEXT_REVIEW_FIELDS.map(field=>({
      key:field.key,label:field.label,
      left:contextEntries(record,'left',field,columns.left,sources.left),
      right:contextEntries(record,'right',field,columns.right,sources.right),
    }));
    record.contextReview={...contextAssessGroup(record,columns,fields),fields};
  }
  const summary={totalGroups:result.records.length,flaggedGroups:0,matchedWithFlags:0,reviewGroups:0,cleanMatchedGroups:0,sameCustomerIdTextGroups:0,differentCustomerIdTextGroups:0,customerIdNotAssessedGroups:0};
  for(const record of result.records) {
    const flagged=record.contextReview.flags.length>0;
    if(flagged) summary.flaggedGroups++;
    if(flagged&&record.status==='matched') summary.matchedWithFlags++;
    if(groupNeedsReview(record)) summary.reviewGroups++;
    else if(record.status==='matched') summary.cleanMatchedGroups++;
    const assessment=record.contextReview.customerIdAssessment.status;
    if(assessment==='same') summary.sameCustomerIdTextGroups++;
    else if(assessment==='different') summary.differentCustomerIdTextGroups++;
    else summary.customerIdNotAssessedGroups++;
  }
  result.contextReview={
    version:'1.0.0',columns,summary,
    rules:{
      customerId:'Only unique, recognized customer-ID columns in one-to-one groups are eligible. Usable nonblank source strings are compared exactly, preserving spaces, case and leading zeros. Different values are advisory and do not prove different customers; equal values do not validate identity or shared ID systems.',
      context:'Recognized customer names, invoice dates, clearing dates, payment dates and memos are source context only. They are neither validated nor used to resolve financial differences.',
      engine:'Matching statuses, reference grouping, money amounts and engine summaries are unchanged. Review includes financial exceptions and separate customer-ID context flags.',
      columnPositions:'One-based positions within the selected table. Source row positions and original headers and values are retained.',
    },
  };
  return result;
}
