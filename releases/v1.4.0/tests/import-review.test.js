import test from 'node:test';
import assert from 'node:assert/strict';
import {
  suggestSmartMapping, detectAmountConvention, interpretSmartSource,
  attachImportEvidence, buildSmartReportCsv, buildSmartReviewMetadata,
} from '../source/import-review.js';
import {parseCsv, reconcile, buildReviewMetadata} from '../source/engine.js';
import {validateMappedImport} from '../source/importer.js';
import {attachContextReview} from '../source/context-review.js';

const MAP = {id:0, amount:1, currency:2};
const HEADERS = ['Invoice ID','Amount','Currency','Note'];

function source(rows, options={}) {
  return {
    name: options.name || 'source.csv', mapping: options.mapping || {...MAP},
    parsed: {
      headers: options.headers || [...HEADERS], warnings: [],
      rows: rows.map((values,index)=>({line:options.lines?.[index] ?? index+2,values:[...values]})),
      ...(options.provenance ? {provenance:structuredClone(options.provenance)} : {}),
      ...(options.cellMetadata ? {cellMetadata:structuredClone(options.cellMetadata)} : {}),
    },
  };
}

function review(left, right, leftSettings={}, rightSettings={}, mapped={}) {
  const leftMapped = mapped.left || validateMappedImport(left.parsed,left.mapping,leftSettings);
  const rightMapped = mapped.right || validateMappedImport(right.parsed,right.mapping,rightSettings);
  const interpretations = {
    left:interpretSmartSource(left,left.mapping,leftSettings,leftMapped),
    right:interpretSmartSource(right,right.mapping,rightSettings,rightMapped),
  };
  const result = reconcile(interpretations.left.parsed,interpretations.right.parsed,
    left.mapping,right.mapping,{
      leftDefaultCurrency:leftSettings.defaultCurrency,
      rightDefaultCurrency:rightSettings.defaultCurrency,
    });
  const base = buildReviewMetadata(result,{leftName:left.name,rightName:right.name});
  attachImportEvidence(result,{left,right},interpretations);
  attachContextReview(result,{left,right});
  return {result,interpretations,metadata:buildSmartReviewMetadata(result,base,'trial')};
}

function moneyReview(value, convention='dot', currency='USD', cellMetadata) {
  return review(source([['INV-1',value,currency,'original']],{cellMetadata}),
    source([['INV-1','0.00',currency,'comparison']]),
    {amountConvention:convention},{amountConvention:'dot'});
}

function parsedReport(result) {
  const csv = parseCsv(buildSmartReportCsv(result));
  return csv.rows.map(row=>Object.fromEntries(csv.headers.map((h,i)=>[h,row.values[i]])));
}

function freezeDeep(value) {
  if(value && typeof value==='object') {Object.values(value).forEach(freezeDeep);Object.freeze(value);}
  return value;
}

test('mapping suggestions prefer invoice references, disclose gross/net and leave ambiguity unresolved',()=>{
  const paypal = suggestSmartMapping(['Transaction ID','Invoice Number Text','Gross','Net','Currency']);
  assert.equal(paypal.id,1);assert.equal(paypal.amount,2);assert.equal(paypal.currency,4);
  assert.equal(paypal.platform,'PayPal activity export');
  assert.ok(paypal.warnings.some(w=>/gross.*net|gross, before fees/i.test(w)));
  assert.ok(paypal.warnings.some(w=>/transaction IDs are different/i.test(w)));
  assert.equal(suggestSmartMapping(['Invoice number','Invoice ref','Transaction ID','Amount']).id,-1);
});

test('clear dot/comma conventions and mixed sources are distinguished',()=>{
  const parsed = amounts=>source(amounts.map((n,i)=>['I'+i,n,'EUR',''])).parsed;
  assert.equal(detectAmountConvention(parsed(['1,234.56','12.34','(2,345.67)']),1),'dot');
  assert.equal(detectAmountConvention(parsed(['1.234,56','12,34','(2.345,67)','1\u202f234,50']),1),'comma');
  assert.equal(detectAmountConvention(parsed(['100','200','1 234']),1),'dot');
  assert.equal(detectAmountConvention(parsed(['12.34','12,34']),1),'mixed');
  const mixed=source([['A','12.34','EUR',''],['B','12,34','EUR','']],{name:'mixed.csv'});
  assert.throws(()=>interpretSmartSource(mixed,MAP,{amountConvention:'auto'}),/mix|convention|format/i);
});

test('auto requires a deliberate choice for solitary three-digit separators',async t=>{
  for(const value of ['1.234','1,234','0.123','0,123','€-1.234','$+1,234','(€1.234)','-£1,234']) await t.test(value,()=>{
    const input=source([['A',value,'USD','']]);
    assert.throws(()=>interpretSmartSource(input,MAP,{amountConvention:'auto'}),
      /ambiguous|choose|confirm|decimal|format/i,
      `${value} must not silently become a thousands amount under auto`);
  });
});

test('a clear neighboring decimal establishes grouping; contradictory precision remains invalid',()=>{
  for(const [ambiguous,clear,kind] of [['1,234','10.50','dot'],['1.234','10,50','comma']]) {
    const input=source([['A',ambiguous,'USD',''],['B',clear,'USD','']]);
    const interpretation=interpretSmartSource(input,MAP,{amountConvention:'auto'});
    assert.equal(interpretation.settings.amountConvention,kind);
    assert.equal(interpretation.parsed.rows[0].values[1],'1234');
  }
  const left=source([['A','1,234','USD',''],['B','10,50','USD','']]);
  const right=source([['A','1234.00','USD',''],['B','10.50','USD','']]);
  const {result}=review(left,right,{amountConvention:'auto'},{amountConvention:'dot'});
  assert.equal(result.records.find(r=>r.id==='A').status,'invalid');
  assert.equal(result.records.find(r=>r.id==='B').status,'matched');
});

test('explicit format contradictions cannot fall through to the legacy parser',async t=>{
  for(const [value,format] of [['1,234','comma'],['1.23','comma'],['12.34','comma'],['1.234','dot'],['1.234,56','dot']]) {
    await t.test(`${format}: ${value}`,()=>{
      const {result}=moneyReview(value,format);
      assert.equal(result.records[0].status,'invalid');
      assert.equal(result.records[0].left[0].amountCents,null);
      assert.equal(result.records[0].left[0].originalAmount,value);
      assert.ok(result.records[0].left[0].errors.length>0);
      assert.equal(parsedReport(result).find(r=>r.side==='left').source_amount,value);
    });
  }
});

test('explicit grouping choice works and integer cents are exact',()=>{
  assert.equal(moneyReview('1,234','dot').result.records[0].left[0].amountCents,'123400');
  assert.equal(moneyReview('1.234','comma').result.records[0].left[0].amountCents,'123400');
  assert.equal(moneyReview('1\u00a0234,56','comma','EUR').result.records[0].left[0].amountCents,'123456');
});

test('common currency/sign positions and accounting parentheses retain the correct sign',async t=>{
  const cases=[
    ['-$1,234.56','dot','USD','-123456'],['$-1,234.56','dot','USD','-123456'],
    ['($1,234.56)','dot','USD','-123456'],['+£1,234.56','dot','GBP','123456'],
    ['-€1.234,56','auto','EUR','-123456'],['€-1.234,56','auto','EUR','-123456'],
    ['(€1.234,56)','auto','EUR','-123456'],['€1.234,56','auto','EUR','123456'],
  ];
  for(const [value,format,currency,cents] of cases) await t.test(value,()=>{
    const {result}=moneyReview(value,format,currency);
    assert.equal(result.records[0].left[0].amountCents,cents);
    assert.equal(result.records[0].left[0].originalAmount,value);
  });
});

test('unsupported precision, signs, symbols and formula-like amounts stay invalid without rounding',async t=>{
  for(const [value,currency] of [['.123','USD'],['.12','USD'],['1.005','USD'],['1e3','USD'],
    ['--1.23','USD'],['(-1.23)','USD'],['−1.23','USD'],['$10.00','EUR'],['€10.00','USD'],['=1+2','USD']]) {
    await t.test(value+currency,()=>{
      const {result}=moneyReview(value,'dot',currency);
      assert.equal(result.records[0].left[0].amountCents,null);
      assert.equal(result.records[0].status,'invalid');
      assert.equal(result.records[0].left[0].originalAmount,value);
    });
  }
});

test('numeric spreadsheet cells use raw numeric decimals, independently of text locale',()=>{
  const left=source([['N','1234.5','EUR','numeric'],['T','12,34','EUR','text']],{
    cellMetadata:{2:{1:{type:'n',raw:1234.5,display:'1.234,50'}}},
  });
  assert.equal(detectAmountConvention(left.parsed,1),'comma');
  const right=source([['N','1234.50','EUR',''],['T','12.34','EUR','']]);
  const {result,interpretations}=review(left,right,{amountConvention:'auto'},{amountConvention:'dot'});
  assert.equal(interpretations.left.parsed.rows[0].values[1],'1234.5');
  assert.equal(result.summary.counts.matched,2);
  const numeric=moneyReview('1.234','comma','USD',{2:{1:{type:'n',raw:1.234,display:'1,234'}}});
  assert.equal(numeric.result.records[0].status,'invalid');
  assert.equal(numeric.result.records[0].left[0].amountCents,null);
});

test('raw originals survive explicit trim/case and locale interpretation, including frozen inputs',()=>{
  const left=source([[' inv-001 ',' €1.234,50 ',' eur ','raw note']],{
    lines:[8],name:'invoices.xlsx',provenance:{format:'xlsx',sheetName:'Invoices',selection:{headerRow:7,startRow:8,endRow:8}},
  });
  const right=source([['INV-001','1234.50','EUR','paid']],{name:'payments.csv'});
  const original=structuredClone(left.parsed);freezeDeep(left.parsed);
  const {result,interpretations,metadata}=review(left,right,
    {referenceRule:'trim-case',amountConvention:'comma'},{amountConvention:'dot'});
  assert.deepEqual(left.parsed,original);
  const row=result.records[0].left[0];
  assert.equal(result.records[0].status,'matched');
  assert.deepEqual(row.values,original.rows[0].values);
  assert.equal(row.originalReference,' inv-001 ');assert.equal(row.comparedReference,'INV-001');
  assert.equal(row.originalAmount,' €1.234,50 ');assert.equal(row.comparedAmount,'1234.50');
  assert.deepEqual(row.interpretedValues,['INV-001','1234.50',' eur ','raw note']);
  assert.deepEqual(interpretations.left.transformations[0].changes.map(c=>c.field),['reference','amount']);
  assert.equal(metadata.sourceFiles.left.provenance.sheetName,'Invoices');
  assert.equal(metadata.sourceFiles.left.settings.referenceRule,'trim-case');
});

test('exact mode retains leading zeros, spaces and case; explicit transforms never automatically allocate duplicates',()=>{
  const left=source([['001','1.00','USD',''],['1','1.00','USD',''],[' X ','2.00','USD',''],['X','2.00','USD','']]);
  const right=source([['001','1.00','USD',''],['x','2.00','USD','']]);
  const exact=review(left,right,{referenceRule:'exact',amountConvention:'dot'},{amountConvention:'dot'}).result;
  assert.equal(exact.summary.counts.matched,1);
  assert.equal(exact.records.find(r=>r.id==='1').status,'missing_right');
  assert.equal(exact.records.find(r=>r.id===' X ').status,'missing_right');
  const normalized=review(left,right,{referenceRule:'trim-case',amountConvention:'dot'},
    {referenceRule:'trim-case',amountConvention:'dot'}).result;
  const duplicate=normalized.records.find(r=>r.id==='X');
  assert.equal(duplicate.status,'ambiguous_duplicate');
  assert.equal(duplicate.left.length,2);assert.equal(duplicate.right.length,1);
  assert.equal(duplicate.deltaCents,null);
  assert.equal(parsedReport(normalized).filter(r=>r.comparison_reference==='X').length,3);
});

test('smart CSV protects formula prefixes in original values while preserving quotes and newlines',()=>{
  const attacks=['=1+1','+SUM(A1:A2)','-cmd','@SUM(A1:A2)','\t=1+1','\u200b=1+1','\u202e+1'];
  const left=source(attacks.map((v,i)=>['I'+i,'1.00','USD',v]).concat([['quoted','1.00','USD','a,"b"\nline']]));
  const right=source(left.parsed.rows.map(r=>[r.values[0],'1.00','USD','safe']));
  const {result}=review(left,right,{amountConvention:'dot'},{amountConvention:'dot'});
  const rows=parsedReport(result).filter(r=>r.side==='left');
  for(const [i,v] of attacks.entries()) assert.equal(rows.find(r=>r.comparison_reference==='I'+i)['left:Note'],"'"+v);
  assert.equal(rows.find(r=>r.comparison_reference==='quoted')['left:Note'],'a,"b"\nline');
  assert.equal(result.records.find(r=>r.id==='I0').left[0].values[3],'=1+1');
});

test('CSV contains every selected row once, including invalid/duplicate/missing rows and original worksheet coordinates',()=>{
  const left=source([['OUTSIDE','50.00','USD','excluded'],['D','10.00','USD','one'],
    ['D','10.00','USD','two'],['','bad','USD','blank'],['LEFT','3.00','USD','unpaired']],{
    lines:[3,4,5,8,11],name:'ledger.xlsx',provenance:{format:'xlsx',sheetName:'December',
      selection:{headerRow:2,startRow:4,endRow:11},sourceRowCount:5,importedRowCount:4,excludedRowCount:1},
  });
  const selected={parsed:{...left.parsed,rows:left.parsed.rows.slice(1)},warnings:[],
    disclosures:[{kind:'selected-range',excludedRows:[3]}]};
  const right=source([['D','10.00','USD',''],['RIGHT','2.00','USD','']],{
    name:'payments.tsv',lines:[2,5],provenance:{format:'tsv',rowMeaning:'physical starting text line',delimiter:'tab'},
  });
  const {result,metadata}=review(left,right,{amountConvention:'dot'},{amountConvention:'dot'},{left:selected});
  const rows=parsedReport(result);
  assert.equal(rows.length,6);
  assert.deepEqual(rows.filter(r=>r.side==='left').map(r=>Number(r.source_row)).sort((a,b)=>a-b),[4,5,8,11]);
  assert.deepEqual(rows.filter(r=>r.side==='right').map(r=>Number(r.source_row)).sort((a,b)=>a-b),[2,5]);
  assert.equal(new Set(rows.map(r=>r.side+':'+r.source_row)).size,6);
  assert.ok(rows.filter(r=>r.side==='left').every(r=>r.source_format==='xlsx' && r.source_sheet==='December' && r.source_row_kind==='worksheet row'));
  assert.ok(rows.filter(r=>r.side==='right').every(r=>r.source_format==='tsv' && r.source_sheet==='' && r.source_row_kind==='physical text line'));
  assert.equal(rows.some(r=>r.source_reference==='OUTSIDE'),false);
  assert.equal(metadata.sourceFiles.left.dataRowCount,4);
  assert.equal(metadata.sourceFiles.left.provenance.excludedRowCount,1);
  assert.deepEqual(metadata.sourceFiles.left.disclosures,[{kind:'selected-range',excludedRows:[3]}]);
  assert.equal(metadata.formatVersion,3);assert.equal(metadata.applicationVersion,'1.4.0');
  assert.equal(metadata.matchingEngineVersion,'1.1.1');
});

test('physical source lines remain correct for quoted multiline text records',()=>{
  const parsed=parseCsv('Invoice ID,Amount,Currency,Note\nA,1.00,USD,"first\nsecond"\nB,2.00,USD,last\n');
  const left={name:'multiline.csv',mapping:{...MAP},parsed};
  const right=source([['A','1.00','USD',''],['B','2.00','USD','']]);
  const {result}=review(left,right,{amountConvention:'dot'},{amountConvention:'dot'});
  const rows=parsedReport(result).filter(r=>r.side==='left');
  assert.deepEqual(rows.map(r=>r.source_row),['2','4']);
  assert.equal(rows[0]['left:Note'],'first\nsecond');
});

test('mapped formulas require explicit cached-result permission and retain the disclosure',()=>{
  const left=source([['A','42.50','USD','']],{name:'formulas.xlsx',
    provenance:{format:'xlsx',sheetName:'Payments'},
    cellMetadata:{2:{1:{type:'n',formula:'SUM(B3:B4)',raw:42.5,display:'42.50'}}},
  });
  const right=source([['A','42.50','USD','']]);
  assert.throws(()=>review(left,right,{amountConvention:'dot'},{amountConvention:'dot'}),/formula|stored/i);
  const {result,metadata}=review(left,right,{amountConvention:'dot',formulaPolicy:'cached-values'},{amountConvention:'dot'});
  assert.equal(result.records[0].status,'matched');
  assert.equal(metadata.sourceFiles.left.settings.formulaPolicy,'cached-values');
  assert.ok(metadata.sourceFiles.left.warnings.some(w=>/stale|without recalculation/i.test(w)));
  assert.equal(metadata.sourceFiles.left.disclosures[0].formula,'SUM(B3:B4)');
  for(const patch of [{raw:null},{type:'e',raw:'#VALUE!'}]) {
    const broken=structuredClone(left);Object.assign(broken.parsed.cellMetadata[2][1],patch);
    assert.throws(()=>review(broken,right,{formulaPolicy:'cached-values',amountConvention:'dot'},{}),/stored|result|error/i);
  }
});

test('displayed numeric IDs require explicit choice and preserve both raw and displayed references',()=>{
  const left=source([['1','10.00','USD','']],{cellMetadata:{2:{0:{type:'n',raw:1,display:'0001',displayReliable:true}}}});
  const right=source([['0001','10.00','USD','']]);
  assert.throws(()=>review(left,right,{amountConvention:'dot'},{}),/display|reference/i);
  const {result,metadata}=review(left,right,{amountConvention:'dot',referenceFormat:'displayed'},{amountConvention:'dot'});
  assert.equal(result.records[0].status,'matched');
  assert.equal(result.records[0].left[0].originalReference,'1');
  assert.equal(result.records[0].left[0].comparedReference,'0001');
  assert.equal(metadata.sourceFiles.left.disclosures[0].kind,'displayed-reference');
  assert.equal(metadata.sourceFiles.left.settings.referenceFormat,'displayed');
});

test('original evidence and source provenance are snapshots, not aliases of mutable import state',()=>{
  const left=source([[' A ','10.00','USD','original']],{
    provenance:{format:'xlsx',sheetName:'Before',selection:{headerRow:1,startRow:2,endRow:2}},
  });
  const right=source([['A','10.00','USD','']]);
  const li=interpretSmartSource(left,MAP,{referenceRule:'trim',amountConvention:'dot'});
  const ri=interpretSmartSource(right,MAP,{amountConvention:'dot'});
  const result=reconcile(li.parsed,ri.parsed,MAP,MAP);
  const base=buildReviewMetadata(result,{leftName:left.name,rightName:right.name});
  left.parsed.rows[0].values[0]='CHANGED AFTER INTERPRETATION';
  attachImportEvidence(result,{left,right},{left:li,right:ri});
  assert.equal(result.records[0].left[0].originalReference,' A ');
  const metadata=buildSmartReviewMetadata(result,base,'trial');
  left.parsed.provenance.sheetName='AFTER';left.parsed.provenance.selection.startRow=99;
  assert.equal(metadata.sourceFiles.left.provenance.sheetName,'Before');
  assert.equal(metadata.sourceFiles.left.provenance.selection.startRow,2);
});

test('CSV 1.3 and JSON 3 preserve financial status while exporting contextual review decisions and row-specific evidence',()=>{
  const left=source([
    ['CONTEXT-001','920.00','USD','2026-11-30','CUST-A','Fictional North'],
    ['CHECK-002','100.00','USD','2026-12-01','CUST-A','Fictional North'],
  ],{name:'invoices.csv',headers:['reference','amount','currency','invoice_date','customer_id','customer_name']});
  const right=source([
    ['CONTEXT-001','900.00','USD','2026-12-03','CUST-A','Wire fee noted by sender'],
    ['CHECK-002','100.00','USD','2026-12-04','CUST-B','Customer identifier intentionally different'],
  ],{name:'payments.csv',headers:['reference','amount','currency','clearing_date','customer_id','memo']});
  const {result,metadata}=review(left,right);
  const rows=parsedReport(result);
  assert.equal(rows.length,4);
  assert.equal(metadata.formatVersion,3);
  assert.equal(metadata.csvExport.reportFormatVersion,'1.3.0');
  assert.equal(metadata.applicationVersion,'1.4.0');
  assert.deepEqual(metadata.summary.counts,{matched:1,amount_mismatch:1,currency_mismatch:0,missing_left:0,missing_right:0,ambiguous_duplicate:0,invalid:0});
  assert.equal(metadata.summary.amountMismatchDeltaByCurrency.USD,'-2000');
  assert.equal(metadata.contextReview.summary.reviewGroups,2);
  assert.equal(metadata.contextReview.summary.cleanMatchedGroups,0);
  assert.equal(metadata.contextReview.summary.matchedWithFlags,1);
  const matched=metadata.contextReview.groups.find(group=>group.comparisonReference==='CHECK-002');
  assert.equal(matched.financialStatus,'matched');
  assert.equal(matched.needsReview,true);
  assert.equal(matched.customerIdAssessment.status,'different');
  assert.deepEqual(matched.flags.map(flag=>flag.code),['customer_id_differs']);
  for(const row of rows) {
    assert.equal(row.report_format_version,'1.3.0');
    assert.equal(row.needs_review,'true');
    const context=JSON.parse(row.context_fields);
    assert.ok(context.length>=3);
    assert.ok(context.every(entry=>entry.row===Number(row.source_row)));
    assert.ok(context.every(entry=>entry.rawValue===row[row.side+':'+entry.header]));
    if(row.comparison_reference==='CHECK-002') {
      assert.equal(row.status,'matched');
      assert.deepEqual(JSON.parse(row.context_flags).map(flag=>flag.code),['customer_id_differs']);
      assert.equal(row.customer_id_assessment,'different');
    } else {
      assert.equal(row.status,'amount_mismatch');
      assert.deepEqual(JSON.parse(row.context_flags),[]);
      assert.equal(row.customer_id_assessment,'same');
    }
  }
  const wire=rows.find(row=>row.comparison_reference==='CONTEXT-001'&&row.side==='right');
  assert.equal(wire['right:memo'],'Wire fee noted by sender');
  assert.equal(JSON.parse(wire.context_fields).find(entry=>entry.field==='memo').rawValue,'Wire fee noted by sender');
});

test('a maximum-size duplicate group exports each source row with only its own context and no invented ID pairs',()=>{
  const count=10000;
  const left=source(Array.from({length:count},(_,i)=>['DUP','1.00','USD','LEFT-'+i]),{headers:['reference','amount','currency','customer_id']});
  const right=source(Array.from({length:count},(_,i)=>['DUP','1.00','USD','RIGHT-'+i]),{headers:['reference','amount','currency','customer_id']});
  const {result,metadata}=review(left,right);
  assert.equal(result.records.length,1);
  assert.equal(result.records[0].status,'ambiguous_duplicate');
  assert.equal(metadata.contextReview.groups[0].customerIdAssessment.status,'not_assessed');
  assert.deepEqual(metadata.contextReview.groups[0].flags,[]);
  const output=parseCsv(buildSmartReportCsv(result),{maxRows:count*2,maxColumns:100});
  assert.equal(output.rows.length,count*2);
  const index=Object.fromEntries(output.headers.map((header,i)=>[header,i]));
  const seen=new Set();
  for(const row of output.rows) {
    const side=row.values[index.side],sourceRow=Number(row.values[index.source_row]);
    const context=JSON.parse(row.values[index.context_fields]);
    assert.equal(context.length,1);
    assert.equal(context[0].row,sourceRow);
    assert.equal(context[0].rawValue,(side==='left'?'LEFT-':'RIGHT-')+(sourceRow-2));
    assert.equal(row.values[index.needs_review],'true');
    assert.equal(row.values[index.status],'ambiguous_duplicate');
    seen.add(side+':'+sourceRow);
  }
  assert.equal(seen.size,count*2);
});

test('explicit row exports do not claim complete references without a matching paired sample proof',()=>{
  const selection={sheet:0,headerRow:1,startRow:2,endRow:31,startColumn:1,endColumn:4,sourceRows:[2]};
  const provenance={format:'csv',selection,sourceRowCount:31,importedRowCount:1,excludedRowCount:29};
  for(const markers of [
    {},
    {left:{pairToken:'sample-a'}},
    {left:{pairToken:'sample-a'},right:{pairToken:'sample-b'}},
  ]) {
    const left=source([['REF-1','10.00','USD','selected']],{provenance:{...provenance,...(markers.left?{referenceSample:markers.left}:{})}});
    const right=source([['REF-1','10.00','USD','selected']],{provenance:{...provenance,...(markers.right?{referenceSample:markers.right}:{})}});
    const {result,metadata}=review(left,right);
    assert.equal(metadata.reviewScope.kind,'explicit-row-selection');
    assert.match(metadata.inputScope,/Complete reference groups were not established/);
    assert.doesNotMatch(metadata.inputScope,/All rows for each chosen/);
    const rows=parsedReport(result);
    assert.ok(rows.every(row=>row.review_scope==='explicit-row-selection'));
    assert.ok(rows.every(row=>row.scope_note.includes('Complete reference groups were not established')));
    assert.ok(rows.every(row=>row.selected_reference_groups===''));
  }
});
