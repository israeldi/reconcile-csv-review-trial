/** Research only: real XLSX parser-to-sidecar checks, using fictional rows. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { openImport, materializeImport, validateMappedImport } from '../../releases/v1.4.1/source/importer.js';
import { reconcile, buildReviewMetadata } from '../../releases/v1.4.1/source/engine.js';
import { interpretSmartSource, attachImportEvidence, buildSmartReportCsv, buildSmartReviewMetadata } from '../../releases/v1.4.1/source/import-review.js';
import { attachContextReview } from '../../releases/v1.4.1/source/context-review.js';
import { planCompleteReferenceSample } from '../../releases/v1.4.1/source/reference-sample.js';
import { reviewRepeatedReferences } from './review.mjs';
const vendor=readFileSync(new URL('../../releases/v1.4.1/vendor/exceljs-4.4.0.min.js',import.meta.url));
assert.equal(createHash('sha256').update(vendor).digest('hex'),'7e49da68588e250dbb8bba190d2caa8ab3787cc0284bda1d8b2f805c4df742c9');
const ctx={setTimeout,clearTimeout,setImmediate,Uint8Array,ArrayBuffer,DataView,TextDecoder,TextEncoder,Buffer};
ctx.globalThis=ctx;vm.runInNewContext(vendor.toString('utf8'),ctx);globalThis.ExcelJS=ctx.ExcelJS;
const settings={referenceRule:'exact',amountConvention:'dot',formulaPolicy:'reject',referenceFormat:'raw'};
const map={id:0,amount:1,currency:2};
const options={amountBasis:'comparable_signed_movements',confirmComparableSignedAmounts:true};
async function workbook(left,right){
 // Generate the arrays in the library's VM realm as well.
 const data=JSON.stringify([['Invoices',left],['Payments',right]]);
 const book=vm.runInNewContext(`(()=>{const book=new ExcelJS.Workbook();for(const [name,rows] of ${data}) book.addWorksheet(name).addRows([['reference','amount','currency'],...rows]);return book;})()`,ctx);
 const bytes=Buffer.from(await book.xlsx.writeBuffer());
 // Verify DEFLATE is actually exercised, rather than another stored-entry fixture.
 const e=bytes.length-22;assert.equal(bytes.readUInt32LE(e),0x06054b50);
 const entries=bytes.readUInt16LE(e+10);let offset=bytes.readUInt32LE(e+16),compressed=0;
 for(let i=0;i<entries;i++){
  assert.equal(bytes.readUInt32LE(offset),0x02014b50);
  if(bytes.readUInt16LE(offset+10)===8)compressed++;
  offset+=46+bytes.readUInt16LE(offset+28)+bytes.readUInt16LE(offset+30)+bytes.readUInt16LE(offset+32);
 }
 assert.ok(compressed>0,'fixture must contain DEFLATE-compressed ZIP entries');
 const doc=await openImport({name:'fictional.xlsx',bytes});
 const sources={};
 for(const [side,sheet] of [['left',0],['right',1]]){
  const selection={...doc.sheets[sheet].suggestedSelection};
  sources[side]={name:'fictional.xlsx',doc,selection,parsed:materializeImport(doc,selection,{maxRows:25,maxColumns:100}),mapping:{...map},settings:{...settings},bytes};
 }
 return sources;
}
function selected(source,selection){source.selection=selection;source.parsed=materializeImport(source.doc,selection,{maxRows:25,maxColumns:100});}
function run(sources){
 const interpreted={};for(const [side,s] of Object.entries(sources)) interpreted[side]=interpretSmartSource(s,s.mapping,s.settings,validateMappedImport(s.parsed,s.mapping,s.settings));
 const r=attachContextReview(attachImportEvidence(reconcile(interpreted.left.parsed,interpreted.right.parsed,map,map),sources,interpreted),sources);
 const snapshot=()=>JSON.stringify([r,buildSmartReportCsv(r),buildSmartReviewMetadata(r,buildReviewMetadata(r,{leftName:sources.left.name,rightName:sources.right.name}),'free-browser-trial'),sources.left.parsed,sources.right.parsed]);
 const before=snapshot(),out=reviewRepeatedReferences(r,options);assert.equal(snapshot(),before,'baseline result, evidence, or inputs mutated');
 assert.ok(out.records.every(g=>g.financialStatus==='ambiguous_duplicate'&&g.needsReview));return {r,out};
}
test('real workbook: exact shared IDs, signed movements, worksheet positions and unchanged evidence',async()=>{
 const s=await workbook([['A',100,'USD'],['B',100,'USD'],['C',100,'USD'],['D',100,'USD']],[['A',60,'USD'],['A',40,'USD'],['B',110,'USD'],['B',-10,'USD'],['C',60,'USD'],['C',60,'USD'],['D',60,'USD'],['D',40,'EUR']]);
 const {out}=run(s),at=id=>out.records.find(g=>g.reference===id);
 assert.deepEqual(at('A').evidence.map(e=>[e.sheet,e.sourceRow]),[['Invoices',2],['Payments',2],['Payments',3]]);
 assert.equal(at('A').amounts.netMovementCents,'10000');assert.equal(at('A').amounts.deltaCentsRightMinusLeft,'0');
 assert.equal(at('B').amounts.positiveMovementCents,'11000');assert.equal(at('B').amounts.negativeMovementCents,'-1000');assert.equal(at('B').amounts.netMovementCents,'10000');assert.ok(at('B').reasons.includes('signed_negative_movements_not_automatically_classified_as_refunds'));
 assert.equal(at('C').amounts.deltaCentsRightMinusLeft,'2000');assert.ok(at('C').reasons.includes('repeated_amounts_are_not_deduplicated'));
 assert.equal(at('D').advisoryStatus,'blocked');assert.equal(at('D').amounts,null);
});
test('explicit amount-basis confirmation required',async()=>{const {r}=run(await workbook([['A',100,'USD']],[['A',60,'USD'],['A',40,'USD']]));const out=reviewRepeatedReferences(r);assert.equal(out.records[0].advisoryStatus,'blocked');assert.ok(out.records[0].reasons.includes('signed_amount_basis_unconfirmed'));});
test('real workbook: one excluded payment can yield selected-row arithmetic agreement, not complete reconciliation',async()=>{
 const s=await workbook([['A',100,'USD']],[['A',60,'USD'],['A',40,'USD'],['A',20,'USD']]);
 selected(s.right,{...s.right.selection,endRow:3});const {out}=run(s);const row=out.records[0];
 assert.equal(out.sourceScope.right.excludedRowCount,1);assert.equal(out.sourceScope.right.completenessEstablished,false);
 assert.equal(row.amounts.netMovementCents,'10000');assert.equal(row.amounts.arithmeticAgreement,true);assert.ok(row.reasons.includes('source_has_excluded_rows'));assert.equal(row.needsReview,true);
 // This documents the current selected-row sidecar contract, not a clearance decision.
 // Any release UI must distinguish this from complete-reference coverage.
});
test('real workbook: complete-reference sample retains every selected group row and marks exclusions',async()=>{
 const s=await workbook([['A',100,'USD'],['B',100,'USD']],[['A',60,'USD'],['A',40,'USD'],['B',50,'USD'],['B',50,'USD']]);
 const plan=planCompleteReferenceSample({left:{...s.left,referenceColumn:0},right:{...s.right,referenceColumn:0}},{maxRows:2,maxColumns:100});
 for(const side of ['left','right']){selected(s[side],plan.selections[side]);s[side].parsed.provenance.referenceSample={pairToken:'fictional-pair',summary:plan.summary};}
 const {out}=run(s);assert.equal(out.records.length,1);assert.equal(out.records[0].reference,'A');assert.equal(out.records[0].evidence.length,3);assert.equal(out.sourceScope.right.excludedRowCount,2);assert.ok(out.sourceScope.right.explicitRowSelection);assert.equal(out.sourceScope.right.completenessEstablished,false);
});
test('real workbook: formula-derived amount rejected by the released importer',async()=>{
 const s=await workbook([['A',100,'USD']],[['A',{formula:'20+40',result:60},'USD'],['A',40,'USD']]);assert.throws(()=>run(s),e=>e.code==='MAPPED_FORMULA');
});
