import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCsv,reconcile} from '../source/engine.js';
import {attachContextReview,groupNeedsReview} from '../source/context-review.js';

const baseHeaders=['reference','amount','currency'];
const mapping={id:0,amount:1,currency:2};
const csv=(headers,rows)=>[headers,...rows].map(row=>row.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(',')).join('\n');
function review(leftHeaders,leftRows,rightHeaders,rightRows,prepare=()=>{}) {
  const sources={left:{name:'invoices.csv',parsed:parseCsv(csv([...baseHeaders,...leftHeaders],leftRows))},right:{name:'payments.csv',parsed:parseCsv(csv([...baseHeaders,...rightHeaders],rightRows))}};
  prepare(sources);
  const result=reconcile(sources.left.parsed,sources.right.parsed,mapping,mapping);
  const engineSnapshot=structuredClone(result),sourceSnapshot=structuredClone(sources);
  attachContextReview(result,sources);
  const withoutContext=structuredClone(result);
  delete withoutContext.contextReview;
  for(const record of withoutContext.records) delete record.contextReview;
  assert.deepEqual(withoutContext,engineSnapshot,'Context review must not change the matching-engine result');
  assert.deepEqual(sources,sourceSnapshot,'Context review must not modify source fields or metadata');
  return {result,sources};
}
const single=(leftValue,rightValue,prepare)=>review(['customer_id'],[['I-1','100.00','USD',leftValue]],['customer_id'],[['I-1','100.00','USD',rightValue]],prepare).result;
const contextField=(record,key)=>record.contextReview.fields.find(field=>field.key===key);

test('the native customer-context case preserves all context and brings a financial match with differing IDs into review',()=>{
  const {result}=review(
    ['invoice_date','customer_id','customer_name'],
    [['CONTEXT-001','920.00','USD','2026-11-30','CUST-A','Fictional North'],['CHECK-002','100.00','USD','2026-12-01','CUST-A','Fictional North']],
    ['clearing_date','customer_id','memo'],
    [['CONTEXT-001','900.00','USD','2026-12-03','CUST-A','Wire fee noted by sender'],['CHECK-002','100.00','USD','2026-12-04','CUST-B','Customer identifier intentionally different']],
  );
  const matched=result.records.find(record=>record.id==='CHECK-002');
  const difference=result.records.find(record=>record.id==='CONTEXT-001');
  assert.equal(matched.status,'matched');
  assert.equal(matched.contextReview.customerIdAssessment.status,'different');
  assert.deepEqual(matched.contextReview.flags.map(flag=>flag.code),['customer_id_differs']);
  assert.equal(groupNeedsReview(matched),true);
  assert.deepEqual(contextField(matched,'customerId').left.map(entry=>[entry.column,entry.header,entry.row,entry.rawValue,entry.value]),[[5,'customer_id',3,'CUST-A','CUST-A']]);
  assert.equal(contextField(matched,'customerId').right[0].rawValue,'CUST-B');
  assert.equal(contextField(matched,'invoiceDate').left[0].value,'2026-12-01');
  assert.equal(contextField(matched,'clearingDate').right[0].value,'2026-12-04');
  assert.equal(contextField(matched,'customerName').left[0].value,'Fictional North');
  assert.equal(difference.status,'amount_mismatch');
  assert.equal(difference.contextReview.customerIdAssessment.status,'same');
  assert.equal(contextField(difference,'memo').right[0].value,'Wire fee noted by sender');
  assert.equal(groupNeedsReview(difference),true);
  assert.equal(result.summary.amountMismatchDeltaByCurrency.USD,'-2000');
  assert.deepEqual(result.contextReview.summary,{totalGroups:2,flaggedGroups:1,matchedWithFlags:1,reviewGroups:2,cleanMatchedGroups:0,sameCustomerIdTextGroups:1,differentCustomerIdTextGroups:1,customerIdNotAssessedGroups:0});
});

test('header recognition is explicit and unique, while customer-ID values retain case, spaces and leading zeros',()=>{
  const {result}=review([' Customer-ID ','CustomerName','InvoiceDate'],[['I-1','100.00','USD','007','Name A','2026-12-01']],['ClientID','Client Name','Payment Date'],[['I-1','100.00','USD','007','Different name','2026-12-05']]);
  const record=result.records[0];
  assert.equal(result.contextReview.columns.left.customerId.status,'identified');
  assert.equal(result.contextReview.columns.right.customerId.status,'identified');
  assert.equal(record.contextReview.customerIdAssessment.status,'same');
  assert.equal(groupNeedsReview(record),false);
  assert.equal(contextField(record,'customerName').right[0].value,'Different name');
  assert.equal(contextField(record,'paymentDate').right[0].value,'2026-12-05');
  assert.equal(result.contextReview.summary.cleanMatchedGroups,1);
  for(const [a,b] of [['A','a'],[' A','A'],['A ','A'],['007','7']]) {
    const compared=single(a,b).records[0];
    assert.equal(compared.contextReview.customerIdAssessment.status,'different');
    assert.equal(contextField(compared,'customerId').left[0].value,a);
    assert.equal(contextField(compared,'customerId').right[0].value,b);
  }
});

test('names alone, generic account IDs and one-sided customer columns do not imply an identity check or create flags',()=>{
  for(const [leftHeaders,leftContext,rightHeaders,rightContext] of [
    [['customer_name'],['Same name'],['customer_name'],['Different name']],
    [['account_id'],['ACCT-A'],['account_id'],['ACCT-B']],
    [['customer_id'],['CUST-A'],['memo'],['No customer field']],
    [[],[],[],[]],
  ]) {
    const {result}=review(leftHeaders,[['I-1','100.00','USD',...leftContext]],rightHeaders,[['I-1','100.00','USD',...rightContext]]);
    const record=result.records[0];
    assert.equal(record.contextReview.customerIdAssessment.status,'not_assessed');
    assert.deepEqual(record.contextReview.flags,[]);
    assert.equal(groupNeedsReview(record),false);
  }
});

test('duplicate and one-sided reference groups keep all source context without inventing customer-ID pairs',()=>{
  const {result}=review(['customer_id'],[['DUP','50.00','USD','A'],['DUP','50.00','USD','B'],['LEFT','10.00','USD','C']],['customer_id'],[['DUP','50.00','USD','Z'],['RIGHT','10.00','USD','D']]);
  const duplicate=result.records.find(record=>record.id==='DUP');
  assert.equal(duplicate.status,'ambiguous_duplicate');
  assert.deepEqual(contextField(duplicate,'customerId').left.map(entry=>entry.value),['A','B']);
  assert.equal(contextField(duplicate,'customerId').right[0].value,'Z');
  for(const record of result.records) {
    assert.equal(record.contextReview.customerIdAssessment.status,'not_assessed');
    assert.deepEqual(record.contextReview.flags,[]);
    assert.equal(groupNeedsReview(record),true);
  }
  assert.equal(result.contextReview.summary.reviewGroups,3);
});

test('ambiguous customer-ID columns remain visible and require review rather than choosing one',()=>{
  const {result}=review(['customer_id','Customer ID','client_id'],[['I-1','100.00','USD','A','A','Z']],['customer_id'],[['I-1','100.00','USD','A']]);
  const record=result.records[0];
  assert.equal(result.contextReview.columns.left.customerId.status,'ambiguous');
  assert.deepEqual(result.contextReview.columns.left.customerId.matches.map(match=>match.column),[4,5,6]);
  assert.deepEqual(contextField(record,'customerId').left.map(entry=>entry.value),['A','A','Z']);
  assert.equal(record.contextReview.customerIdAssessment.status,'not_assessed');
  assert.deepEqual(record.contextReview.flags.map(flag=>flag.code),['customer_id_not_assessed']);
  assert.equal(groupNeedsReview(record),true);
});

test('recognized blank customer IDs are unassessed even when both blanks agree',()=>{
  for(const [a,b] of [['',''],[' ','A'],['A','\t']]) {
    const record=single(a,b).records[0];
    assert.equal(record.contextReview.customerIdAssessment.status,'not_assessed');
    assert.deepEqual(record.contextReview.flags.map(flag=>flag.code),['customer_id_not_assessed']);
    assert.equal(groupNeedsReview(record),true);
    assert.equal(contextField(record,'customerId').left[0].rawValue,a);
    assert.equal(contextField(record,'customerId').right[0].rawValue,b);
  }
});

test('formula, error, missing metadata and unsafe or formatted numeric XLSX IDs never become automatic same-value assessments',()=>{
  // These are the importer cellMetadata shapes, not a new XLSX parser test.
  const cases=[
    {value:'A',cell:{type:'s',raw:'A',display:'A',formula:'"A"'}},
    {value:'#N/A',cell:{type:'e',raw:'#N/A',display:'#N/A'}},
    {value:'9007199254740992',cell:{type:'n',raw:9007199254740992,display:'9007199254740992',displayReliable:true,unsafeNumeric:true}},
    {value:'7',cell:{type:'n',raw:7,display:'00007',numberFormat:'00000',displayReliable:true}},
    {value:'7',cell:{type:'n',raw:7,display:'7',numberFormat:'0.00',displayReliable:false}},
    {value:'7',cell:{type:'n',raw:7,display:'7',displayReliable:true,sourceNumericText:'7E0'}},
    {value:'7.5',cell:{type:'n',raw:7.5,display:'7.5',displayReliable:true}},
    {value:'2026-12-01T00:00:00.000Z',cell:{type:'d',raw:'2026-12-01T00:00:00.000Z',display:'2026-12-01T00:00:00.000Z'}},
    {value:'TRUE',cell:{type:'b',raw:'TRUE',display:'TRUE'}},
    {value:'A',cell:undefined},
  ];
  for(const item of cases) {
    const result=single(item.value,item.value,sources=>{
      sources.left.parsed.provenance={format:'xlsx'};
      sources.left.parsed.cellMetadata={2:{3:item.cell}};
    });
    const record=result.records[0];
    assert.equal(record.status,'matched');
    assert.equal(record.contextReview.customerIdAssessment.status,'not_assessed',JSON.stringify(item));
    assert.deepEqual(record.contextReview.flags.map(flag=>flag.code),['customer_id_not_assessed']);
    assert.equal(contextField(record,'customerId').left[0].value,item.value);
    assert.equal(groupNeedsReview(record),true);
  }
  const safe=single('7','7',sources=>{
    sources.left.parsed.provenance={format:'xlsx'};
    sources.left.parsed.cellMetadata={2:{3:{type:'n',raw:7,display:'7',numberFormat:'General',displayReliable:true,unsafeNumeric:false,sourceNumericText:'7'}}};
  });
  assert.equal(safe.records[0].contextReview.customerIdAssessment.status,'same');
  assert.equal(groupNeedsReview(safe.records[0]),false);
});

test('context data preserves literal HTML, formulas-as-text, multiline memos and ambiguous date strings without interpreting them',()=>{
  const name='<img src=x onerror="bad()">';
  const memo='=HYPERLINK("https://example.invalid","text")\n<script>bad()</script>';
  const {result}=review(['customer_name','invoice_date'],[['I-1','100.00','USD',name,'01/02/2026']],['memo','clearing_date'],[['I-1','100.00','USD',memo,'02/01/2026']]);
  const record=result.records[0];
  assert.equal(contextField(record,'customerName').left[0].rawValue,name);
  assert.equal(contextField(record,'customerName').left[0].value,name);
  assert.equal(contextField(record,'memo').right[0].rawValue,memo);
  assert.equal(contextField(record,'memo').right[0].value,memo);
  assert.equal(contextField(record,'invoiceDate').left[0].value,'01/02/2026');
  assert.equal(contextField(record,'clearingDate').right[0].value,'02/01/2026');
  assert.deepEqual(record.contextReview.flags,[]);
  assert.equal(groupNeedsReview(record),false);
});
