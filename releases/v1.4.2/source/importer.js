/** Local table ingestion for Reconcile 1.2. Apache-2.0.
 * Matching is deliberately outside this module. Source rows and text survive
 * parsing unchanged; table/range choices and conversions are disclosed.
 */
import { readBoundedXlsx } from './xlsx-reader.js';

export const IMPORT_LIMITS = Object.freeze({
  maxBytes: 5 * 1024 * 1024, maxExpandedBytes: 32 * 1024 * 1024,
  maxEntryBytes: 16 * 1024 * 1024, maxEntries: 1000, maxSheets: 30,
  maxDocumentRows: 50000, maxDocumentColumns: 256, maxCells: 250000,
  maxRows: 10000, maxColumns: 100,
});

export class ImportError extends Error {
  constructor(message, code = 'IMPORT_INVALID', detail = {}) {
    super(message); this.name = 'ImportError'; this.code = code; Object.assign(this, detail);
  }
}
function impFail(message, code, detail) { throw new ImportError(message, code, detail); }
function impLimits(overrides = {}) {
  const limits = {...IMPORT_LIMITS, ...overrides};
  for (const [key, value] of Object.entries(limits)) if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`${key} must be a positive safe integer.`);
  return limits;
}
const impAliases = {
  id: new Set(['id','transaction id','transactionid','txn id','payment id','invoice id','invoiceid','reference id','reference','ref','reference number','invoice number','invoice no','invoice #','invoice ref','invoice reference','invoice number text','document number','docnumber']),
  amount: new Set(['amount','transaction amount','payment amount','gross amount','total amount','invoice total','amount received','amount paid','total','gross']),
  currency: new Set(['currency','currency code','currencycode','iso currency','ccy']),
};
function impMapping(headers) {
  const names = headers.map(value => value.trim().toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' '));
  const candidates = Object.fromEntries(Object.entries(impAliases).map(([key, set]) => [key,names.flatMap((name,index) => set.has(name) ? [index] : [])]));
  const mapping = Object.fromEntries(Object.entries(candidates).map(([key, list]) => [key,list.length === 1 ? list[0] : -1]));
  return {mapping,candidates};
}
function impHeaderProblems(headers) {
  const warnings = [], seen = new Set();
  headers.forEach((h,i) => {
    const key=h.trim().toLowerCase();
    if(!key) warnings.push(`Header in selected column ${i+1} is blank. Choose the header row and column range; headers are never silently renamed.`);
    else if(seen.has(key)) warnings.push(`Duplicate header ${JSON.stringify(h)}. Choose a table with distinct column names.`);
    seen.add(key);
  });
  return warnings;
}
function impNonempty(row) { return row.values.some(v => v !== '') || Boolean(row.cells?.some(cell=>cell?.formula)); }
function impRecord(text, delimiter, limits) {
  if(![',','\t',';','|'].includes(delimiter)) impFail('Choose comma, tab, semicolon or pipe as the delimiter.','DELIMITER_INVALID');
  const rows=[]; const warnings=[];
  let fields=[], value='', state='start', line=1, recordLine=1, content=false, cells=0;
  const field=()=>{
    fields.push(value); value=''; state='start';
    if(fields.length>limits.maxDocumentColumns) impFail(`The source exceeds the ${limits.maxDocumentColumns}-column inspection limit at line ${recordLine}. Export a smaller table.`, 'DOCUMENT_COLUMNS');
  };
  const record=()=>{
    if(content) {
      field(); cells+=fields.length;
      if(rows.length>=limits.maxDocumentRows || cells>limits.maxCells) impFail(`The source exceeds the inspection limit (${limits.maxDocumentRows} records / ${limits.maxCells} cells). Export a smaller table; no rows were imported.`, 'DOCUMENT_LIMIT');
      rows.push({line:recordLine, values:fields});
    } else warnings.push(`Skipped empty physical line ${recordLine}.`);
    fields=[]; value=''; state='start'; content=false;
  };
  if(text.startsWith('\uFEFF')) text=text.slice(1);
  for(let i=0;i<text.length;i++) {
    const c=text[i], newline=c==='\r'||c==='\n', crlf=c==='\r'&&text[i+1]==='\n';
    if(c==='\0') impFail(`NUL character at physical line ${line}. Use UTF-8 or a BOM-marked UTF-16 text export.`, 'TEXT_ENCODING');
    if(state==='quoted') {
      if(c==='"') { if(text[i+1]==='"') {value+='"';i++;} else state='after_quote'; }
      else {value+=crlf?'\r\n':c;if(newline){line++;if(crlf)i++;}}
      continue;
    }
    if(newline){record();line++;if(crlf)i++;recordLine=line;continue;}
    if(c===delimiter){content=true;field();continue;}
    if(state==='after_quote') impFail(`Unexpected text after a closing quote at physical line ${line}. Check the delimiter.`, 'TEXT_QUOTE', {line});
    if(c==='"'){if(state!=='start')impFail(`Unexpected quote in an unquoted field at physical line ${line}. Check the delimiter.`, 'TEXT_QUOTE',{line});state='quoted';}
    else{value+=c;state='unquoted';}
    content=true;
  }
  if(state==='quoted')impFail(`Unterminated quoted field beginning at physical line ${recordLine}.`,'TEXT_QUOTE',{line:recordLine});
  if(content)record();
  if(!rows.length)impFail('This file contains no table rows.','EMPTY_SOURCE');
  return {rows,warnings};
}
function impHeaderCandidates(rows) {
  const candidates=[];
  for(const row of rows.slice(0,100)) {
    const first=row.values.findIndex(v=>v.trim()!=='');
    if(first<0) continue;
    let last=row.values.length-1;while(last>=first&&!row.values[last].trim())last--;
    const headers=row.values.slice(first,last+1), {mapping, candidates:columns}=impMapping(headers);
    const problems=impHeaderProblems(headers);
    const following=rows.filter(r=>r.line>row.line&&impNonempty(r)).slice(0,20);
    const uniform=following.length>0&&following.every(r=>r.values.slice(last+1).every(v=>v==='')&&r.values.slice(0,first).every(v=>v==='')&&(r.values.length===row.values.length||r.cells));
    const reasons=[];
    if(mapping.id>=0)reasons.push('Unique explicit reference header');
    if(mapping.amount>=0)reasons.push('Unique explicit amount header');
    if(uniform)reasons.push('Following rows fit the same table width');
    if(problems.length)reasons.push(...problems);
    const confident=mapping.id>=0&&mapping.amount>=0&&problems.length===0&&uniform;
    const score=(mapping.id>=0?40:0)+(mapping.amount>=0?40:0)+(mapping.currency>=0?5:0)+(uniform?10:0)-(problems.length?20:0);
    if(score>0)candidates.push({row:row.line, score,reasons,confident,startColumn:first+1,endColumn:last+1,mapping,mappingCandidates:columns});
  }
  return candidates.sort((a,b)=>b.score-a.score||a.row-b.row);
}
function impSheet(id,name,rows,hidden=false,extra={}) {
  const nonempty=rows.filter(impNonempty);
  const startRow=nonempty[0]?.line||1,endRow=nonempty.at(-1)?.line||1;
  let startColumn=Infinity,endColumn=0;
  for(const row of nonempty)row.values.forEach((v,i)=>{if(v!==''){startColumn=Math.min(startColumn,i+1);endColumn=Math.max(endColumn,i+1);}});
  const headerCandidates=impHeaderCandidates(nonempty),best=headerCandidates[0];
  const fallback=nonempty[0]||{line:1,values:[]};
  const suggestion={sheet:id,headerRow:best?.row||fallback.line,startRow:(best?.row||fallback.line)+1,endRow:Math.max(endRow,(best?.row||fallback.line)+1),startColumn:best?.startColumn||(Number.isFinite(startColumn)?startColumn:1),endColumn:best?.endColumn||endColumn||1};
  return {id,name,hidden,rowCount:nonempty.length,columnCount:endColumn,usedRange:{startRow,endRow,startColumn:Number.isFinite(startColumn)?startColumn:1,endColumn:endColumn||1},headerCandidates,suggestedSelection:suggestion,suggestedMapping:best?.mapping||impMapping(fallback.values).mapping, ...extra, _rows:rows};
}
function impDocument(base,sheets,delimiterConfident=true) {
  const eligible=sheets.filter(s=>!s.hidden&&s.headerCandidates.filter(h=>h.confident).length===1);
  const best=eligible.length===1?eligible[0]:(sheets.find(s=>!s.hidden&&s.headerCandidates.length)||sheets.find(s=>!s.hidden)||sheets[0]);
  const ambiguousHeaders=(best?.headerCandidates.filter(h=>h.confident).length||0)>1;
  const reasons=[];
  if(eligible.length!==1)reasons.push(eligible.length?'Multiple worksheets contain plausible tables.':'No unique worksheet/header with explicit reference and amount names.');
  if(ambiguousHeaders)reasons.push('More than one header row looks plausible.');
  if(!delimiterConfident)reasons.push('The text delimiter is uncertain. Choose it explicitly.');
  return {...base,sheets:sheets.map(({_rows,...s})=>s),_sheets:sheets,suggestedSelection:best.suggestedSelection,suggestedMapping:best.suggestedMapping,detection:{confident:eligible.length===1&&!ambiguousHeaders&&delimiterConfident,reasons,ambiguousSheets:eligible.length>1,ambiguousHeaders,delimiterConfident}};
}

/** Async because workbook decompression and parsing are bounded/streamed. */
export async function openImport(input,options={}) {
  if(!input||typeof input.name!=='string')throw new TypeError('An import needs a file name and bytes.');
  const bytes=input.bytes instanceof Uint8Array?input.bytes:new Uint8Array(input.bytes);
  const limits=impLimits(options.limits);
  if(!bytes.byteLength)impFail('This file is empty.','EMPTY_SOURCE');
  if(bytes.byteLength>limits.maxBytes)impFail(`File exceeds the ${Math.floor(limits.maxBytes/1048576)} MiB limit. Export a smaller table.`,'FILE_SIZE');
  const ext=input.name.toLowerCase().split('.').at(-1), format=options.format||'auto';
  if(!['auto','csv','tsv','xlsx'].includes(format))impFail('Supported imports are XLSX and comma/tab/semicolon/pipe text.','FORMAT_UNSUPPORTED');
  const zip=bytes[0]===0x50&&bytes[1]===0x4b;
  if(format==='xlsx'||(format==='auto'&&(ext==='xlsx'||zip))) {
    const workbook=await readBoundedXlsx(bytes,limits);
    const sheets=workbook.sheets.map((s,i)=>impSheet(i,s.name,s.rows,s.hidden,s.metadata));
    if(!sheets.length)impFail('This workbook has no readable worksheets.','EMPTY_SOURCE');
    return impDocument({kind:'xlsx',format:'xlsx',name:input.name,delimiter:null,warnings:workbook.warnings,limits,byteLength:bytes.length,expandedBytes:workbook.expandedBytes},sheets);
  }
  if(format==='auto'&&!['csv','tsv','tab','txt',''].includes(ext))impFail('Choose an XLSX workbook or a CSV/TSV/TAB/text export. Legacy XLS, XLSB, PDFs and images are not supported.','FORMAT_UNSUPPORTED');
  let encoding='utf-8',text;
  if(bytes[0]===255&&bytes[1]===254)encoding='utf-16le';
  else if(bytes[0]===254&&bytes[1]===255)encoding='utf-16be';
  try{text=new TextDecoder(encoding,{fatal:true}).decode(bytes);}catch{impFail('The text encoding is unreadable. Save as UTF-8 CSV or BOM-marked UTF-16 text.','TEXT_ENCODING');}
  let delimiter=options.delimiter||'auto',parsed,delimiterConfident=true;
  if(delimiter==='auto') {
    const optionsFound=[]; const errors=[];
    for(const d of [',','\t',';','|']){
      try{const p=impRecord(text,d,limits),candidates=impHeaderCandidates(p.rows),widths=p.rows.map(r=>r.values.length),count=widths.filter(w=>w>1).length;
        if(count)optionsFound.push({delimiter:d,score:(candidates[0]?.score||0)+(count===widths.length?3:0),header:candidates.some(c=>c.confident)});
      }catch(error){errors.push(error);}
    }
    optionsFound.sort((a,b)=>b.score-a.score);
    if(!optionsFound.length){if(errors.length===4)throw errors[0];impFail('A multi-column delimiter could not be identified. Choose comma, tab, semicolon or pipe.','DELIMITER_UNCERTAIN');}
    delimiter=optionsFound[0].delimiter;
    delimiterConfident=optionsFound.length===1||(optionsFound[0].header&&optionsFound[0].score>optionsFound[1].score+10);
    parsed=impRecord(text,delimiter,limits);
  } else parsed=impRecord(text,delimiter,limits);
  const formatName=delimiter==='\t'?'tsv':delimiter===';'?'semicolon':delimiter==='|'?'pipe':'csv';
  const warnings=[...parsed.warnings];
  if(encoding!=='utf-8')warnings.push(`Decoded ${encoding.toUpperCase()} using the file's byte-order mark.`);
  if(!delimiterConfident)warnings.push('Delimiter detection is ambiguous; choose the delimiter before importing.');
  return impDocument({kind:'delimited',format:formatName,name:input.name,delimiter,encoding,warnings,limits,byteLength:bytes.length},[impSheet(0,input.name,parsed.rows)],delimiterConfident);
}

function impSelection(doc,selection={}) {
  const id=Number(selection.sheet??doc.suggestedSelection.sheet),sheet=doc._sheets[id];
  if(!sheet)impFail('Choose a worksheet in this file.','SHEET_INVALID');
  const s={...sheet.suggestedSelection,...selection,sheet:id};
  for(const key of ['headerRow','startRow','endRow','startColumn','endColumn']){
    s[key]=Number(s[key]);if(!Number.isSafeInteger(s[key])||s[key]<1)impFail(`${key} must be a positive source position.`,'RANGE_INVALID');
  }
  if(s.startRow<=s.headerRow||s.endRow<s.startRow||s.endColumn<s.startColumn)impFail('The data must start after the header row, and range end positions must follow their starts.','RANGE_INVALID');
  if(s.endRow>Math.max(sheet.usedRange.endRow,s.headerRow+1)||s.endColumn>sheet.usedRange.endColumn)impFail('The chosen range extends beyond this source table.','RANGE_INVALID');
  const header=sheet._rows.find(row=>row.line===s.headerRow);
  if(!header)impFail('The chosen header row is blank or starts inside a multiline text record. Choose an existing source row.','HEADER_INVALID');
  if(Object.prototype.hasOwnProperty.call(s,'sourceRows')) {
    if(!Array.isArray(s.sourceRows)||!s.sourceRows.length)impFail('Explicit row selection needs a nonempty array of original data-row positions.','ROW_SELECTION_INVALID');
    const selected=new Set();
    for(const line of s.sourceRows) {
      if(!Number.isSafeInteger(line)||line<1)impFail('Explicit row positions must be positive integers from the original source.','ROW_SELECTION_INVALID');
      if(selected.has(line))impFail(`Original row ${line} is repeated in the explicit row selection.`,'ROW_SELECTION_INVALID');
      selected.add(line);
    }
    const eligible=sheet._rows.filter(row=>row.line>=s.startRow&&row.line<=s.endRow&&impNonempty(row));
    const ordered=eligible.filter(row=>selected.has(row.line)).map(row=>row.line);
    if(ordered.length!==selected.size)impFail('Explicit rows must identify existing nonblank data records inside the chosen row range; header rows and lines inside multiline records cannot be selected.','ROW_SELECTION_INVALID');
    s.sourceRows=ordered;
  }
  return {sheet,s,header};
}
function impPreview(doc,selection,maxPreviewRows=8) {
  const {sheet,s,header}=impSelection(doc,selection);
  const headers=Array.from({length:s.endColumn-s.startColumn+1},(_,i)=>header.values[i+s.startColumn-1]??'');
  const scopeData=sheet._rows.filter(r=>r.line>=s.startRow&&r.line<=s.endRow&&impNonempty(r));
  const selected=s.sourceRows?new Set(s.sourceRows):null;
  const data=selected?scopeData.filter(row=>selected.has(row.line)):scopeData;
  const outside=data.filter(r=>r.values.some((v,i)=>v!==''&&(i<s.startColumn-1||i>=s.endColumn)));
  const blanks=doc.kind==='xlsx'?s.endRow-s.startRow+1-scopeData.length:sheet._rows.filter(r=>r.line>=s.startRow&&r.line<=s.endRow&&!impNonempty(r)).length;
  const totalRows=sheet._rows.filter(impNonempty).length;
  const warnings=[...doc.warnings,...impHeaderProblems(headers)];
  const excludedRowCount=totalRows-data.length-1;
  const outsideRangeExcludedRowCount=totalRows-scopeData.length-1;
  const samplingExcludedRowCount=scopeData.length-data.length;
  if(outsideRangeExcludedRowCount>0)warnings.push(`${outsideRangeExcludedRowCount} nonblank source row(s) outside the selected header/data range are excluded.`);
  if(selected&&samplingExcludedRowCount>0)warnings.push(`${samplingExcludedRowCount} row(s) from the chosen table are excluded by explicit row selection.`);
  if(blanks)warnings.push(`${blanks} blank source row(s) in this range are skipped.`);
  if(outside.length)warnings.push(`${outside.length} selected row(s) contain data outside columns ${s.startColumn}–${s.endColumn}. Widen the columns or explicitly acknowledge this column range.`);
  const totalLike=data.filter(r=>r.values.some(v=>/^(?:grand\s+total|subtotal|sub-total|total|opening balance|closing balance)\b/i.test(v.trim())));
  if(totalLike.length)warnings.push(`${totalLike.length} total/balance-like row(s) are retained. If these are summaries, exclude them explicitly with the row range; Reconcile does not silently remove them.`);
  const project=r=>({line:r.line,values:Array.from({length:headers.length},(_,i)=>r.values[i+s.startColumn-1]??''),cells:Array.from({length:headers.length},(_,i)=>r.cells?.[i+s.startColumn-1]||{type:'s',formula:null,display:r.values[i+s.startColumn-1]??'',raw:r.values[i+s.startColumn-1]??''})});
  return {sheet:sheet.id,selection:s,headers,rows:data.slice(0,maxPreviewRows).map(project),dataRowCount:data.length,totalRowCount:totalRows,excludedRowCount,...(selected?{scopeDataRowCount:scopeData.length,samplingExcludedRowCount,outsideRangeExcludedRowCount}:{}),blankRowCount:blanks,truncatedPreview:data.length>maxPreviewRows,warnings,suggestedMapping:impMapping(headers).mapping,hasOutsideColumnData:outside.length>0,totalLikeRowCount:totalLike.length,_data:data,_project:project,_header:header};
}
export function previewImport(doc,selection=doc.suggestedSelection,options={}) {
  const {_data,_project,_header,...preview}=impPreview(doc,selection,options.maxPreviewRows??8);return preview;
}
export function materializeImport(doc,selection=doc.suggestedSelection,options={}) {
  if(!doc.detection.delimiterConfident)impFail('Choose the delimiter explicitly before importing this text file.','DELIMITER_UNCERTAIN');
  const limits=impLimits({...doc.limits,...options});
  const p=impPreview(doc,selection,0),problems=impHeaderProblems(p.headers);
  if(problems.length)impFail(problems.join(' '),'HEADER_INVALID');
  if(p.headers.length>limits.maxColumns)impFail(`Selected table exceeds the ${limits.maxColumns}-column limit.`,'COLUMN_LIMIT');
  if(p.dataRowCount>limits.maxRows)impFail(`Selected table has ${p.dataRowCount} data rows; this edition allows ${limits.maxRows}. Choose a complete smaller set of references with all their duplicate rows. No rows were truncated.`,'ROW_LIMIT');
  if(p.hasOutsideColumnData&&!selection.columnsExplicit)impFail('Some selected rows contain data outside the suggested columns. Widen the column range or explicitly confirm the intended column range.','OUTSIDE_COLUMNS');
  const merged=doc.sheets[p.sheet].mergedRanges||[];
  if(merged.some(m=>m.startColumn<=p.selection.endColumn&&m.endColumn>=p.selection.startColumn&&((m.startRow<=p.selection.headerRow&&m.endRow>=p.selection.headerRow)||(m.startRow<=p.selection.endRow&&m.endRow>=p.selection.startRow))))impFail('The selected header/data table intersects merged cells. Choose a table range outside the merged cells or unmerge and fill the intended values in a copy. Merged values are never copied into multiple source rows.','MERGED_TABLE');
  const rows=[],cellMetadata={};
  for(const source of p._data){
    if(doc.kind==='delimited'&&source.values.length!==p._header.values.length)impFail(`Physical line ${source.line} has ${source.values.length} fields; the header has ${p._header.values.length}. Choose the correct range/delimiter or fix the export.`,'ROW_WIDTH',{line:source.line});
    const row=p._project(source);rows.push({line:row.line,values:row.values});cellMetadata[row.line]=row.cells;
  }
  const sh=doc.sheets[p.sheet];
  return {headers:p.headers,rows,warnings:p.warnings,cellMetadata,provenance:{format:doc.format,kind:doc.kind,name:doc.name,sheetName:doc.kind==='xlsx'?sh.name:null,sheetIndex:doc.kind==='xlsx'?sh.id:null,rowMeaning:doc.kind==='xlsx'?'original worksheet row':'physical starting text line',delimiter:doc.delimiter,encoding:doc.encoding||null,selection:p.selection,sourceUsedRange:sh.usedRange,sourceRowCount:p.totalRowCount,importedRowCount:rows.length,excludedRowCount:p.excludedRowCount,...(p.selection.sourceRows?{scopeDataRowCount:p.scopeDataRowCount,samplingExcludedRowCount:p.samplingExcludedRowCount,outsideRangeExcludedRowCount:p.outsideRangeExcludedRowCount}:{}),sourceColumns:p.headers.map((name,i)=>({name,position:i+p.selection.startColumn})),columnRangeExplicit:Boolean(selection.columnsExplicit),warnings:[...p.warnings]}};
}

/** Reject hazardous mapped cells before any interpretation/matching. */
export function validateMappedImport(parsed,mapping,options={}) {
  const formulaPolicy=options.formulaPolicy||'reject',referenceFormat=options.referenceFormat||'raw';
  if(!['reject','cached-values'].includes(formulaPolicy))throw new RangeError('Unknown formula policy.');
  if(!['raw','displayed'].includes(referenceFormat))throw new RangeError('Unknown reference format.');
  const warnings=[],disclosures=[],rows=parsed.rows.map(row=>({...row,values:[...row.values]}));
  const mapped=[['reference',mapping.id],['amount',mapping.amount],['currency',mapping.currency]].filter(([,c])=>Number.isInteger(c)&&c>=0);
  for(const row of rows)for(const [role,col]of mapped){
    const cell=parsed.cellMetadata?.[row.line]?.[col];if(!cell)continue;
    const where=`${parsed.provenance?.sheetName?`${parsed.provenance.sheetName}, `:''}row ${row.line}, ${parsed.headers[col]}`;
    if(cell.formula){
      if(formulaPolicy==='reject')impFail(`Formula in mapped ${role} cell (${where}). Paste values in a copy of the workbook, or explicitly choose stored formula results. Reconcile never calculates formulas.`,'MAPPED_FORMULA',{line:row.line,column:col});
      if(cell.raw===null||cell.raw===undefined||cell.type==='e')impFail(`Formula in ${where} has no usable stored result. Open/recalculate and save in a spreadsheet, or paste values in a copy.`,'FORMULA_CACHE');
      disclosures.push({kind:'cached-formula',row:row.line,column:col+1,formula:cell.formula,value:row.values[col],warning:'Stored result used without recalculation; may be stale.'});
    }
    if(cell.type==='e')impFail(`Spreadsheet error in mapped ${role} cell (${where}). Correct the source before comparison.`,'MAPPED_CELL_ERROR');
    if(role==='reference'&&cell.type==='n'){
      const raw=Number(cell.raw);
      if(!Number.isSafeInteger(raw)||cell.unsafeNumeric||String(Math.abs(raw)).length>15)impFail(`Numeric reference in ${where} may have lost precision. Export the identifier as text from the original system; displayed formatting cannot recover lost digits.`,'UNSAFE_REFERENCE');
      if(cell.scientific||/[eE][+-]?\d/.test(String(cell.display)))impFail(`Reference in ${where} is displayed in scientific notation. Export it as text from the original system before comparing.`,'SCIENTIFIC_REFERENCE');
      if(cell.displayReliable===false)impFail(`The numeric reference format in ${where} cannot be reproduced safely. Export identifiers as text.`,'REFERENCE_FORMAT');
      if(referenceFormat==='displayed'&&String(cell.display)!==row.values[col]){
        if(cell.displayReliable===false)impFail(`The numeric reference format in ${where} cannot be reproduced safely. Export identifiers as text.`,'REFERENCE_FORMAT');
        disclosures.push({kind:'displayed-reference',row:row.line,column:col+1,raw:row.values[col],displayed:String(cell.display)});row.values[col]=String(cell.display);
      }else if(referenceFormat==='raw'&&String(cell.display)!==row.values[col])impFail(`Numeric reference in ${where} has display formatting (${JSON.stringify(cell.display)}). Choose displayed reference text or export references as text to preserve those characters.`,'REFERENCE_FORMAT');
    }
    if((role==='reference'||role==='amount')&&['d','b','o'].includes(cell.type))impFail(`Mapped ${role} cell in ${where} is a date, boolean or unsupported spreadsheet value. Export a text reference and plain amount.`,'MAPPED_CELL_TYPE');
    if(role==='amount'&&cell.type==='n'&&(!Number.isFinite(Number(cell.raw))||cell.unsafeNumeric))impFail(`Numeric amount in ${where} cannot be represented safely. Export the original decimal amount as text.`,'UNSAFE_AMOUNT');
  }
  if(disclosures.some(d=>d.kind==='cached-formula'))warnings.push('Stored formula results were used without recalculation. They may be stale.');
  if(disclosures.some(d=>d.kind==='displayed-reference'))warnings.push('Displayed numeric reference text was used; original numeric values and conversions are recorded.');
  return {parsed:{...parsed,rows},warnings,disclosures};
}
