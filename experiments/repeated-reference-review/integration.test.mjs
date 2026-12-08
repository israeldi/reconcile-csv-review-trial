import * as E from '../../releases/v1.4.1/source/engine.js';
import * as C from '../../releases/v1.4.1/source/context-review.js';
import * as R from '../../releases/v1.4.1/source/import-review.js';
import * as I from '../../releases/v1.4.1/source/importer.js';
import * as S from '../../releases/v1.4.1/source/reference-sample.js';
import * as P from './review.mjs';

async function runIntegration({E,C,R,I,S,P,TextEncoder}) {
 const assert=(x,label)=>{if(!x)throw Error(label);};
 const encoder=new TextEncoder(),m={id:0,amount:1,currency:2},settings={referenceRule:"exact",amountConvention:"dot",referenceFormat:"raw",formulaPolicy:"reject"},opt={amountBasis:"comparable_signed_movements",confirmComparableSignedAmounts:true};
 const buildText=(rows,delimiter)=>[["Invoice Reference","Amount","Currency","Memo"],...rows].map(r=>r.map(x=>String(x)).join(delimiter)).join("\n")+"\n";
 async function doc(name,rows,delimiter=","){return I.openImport({name,bytes:encoder.encode(buildText(rows,delimiter))},{delimiter,format:"auto"});}
 function prepare(d,selection=d.suggestedSelection,opts=settings,maxRows=10000){
   const parsed=I.materializeImport(d,selection,{maxRows,maxColumns:100});
   return {name:d.name,parsed,mapping:m,doc:d,selection,settings:opts,referenceColumn:0};
 }
 function pipeline(left,right,opts=opt){
   const inputs={left,right},interps={};
   for(const side of ["left","right"]){let s=inputs[side];const valid=I.validateMappedImport(s.parsed,m,s.settings);interps[side]=R.interpretSmartSource(s,m,s.settings,valid);}
   const result=C.attachContextReview(R.attachImportEvidence(E.reconcile(interps.left.parsed,interps.right.parsed,m,m),inputs,interps),inputs);
   const before=JSON.stringify(result),csv=R.buildSmartReportCsv(result);
   const base=E.buildReviewMetadata(result,{leftName:left.name,rightName:right.name});
   const metadata=JSON.stringify(R.buildSmartReviewMetadata(result,base,"full"));
   const sidecar=P.reviewRepeatedReferences(result,opts);
   assert(JSON.stringify(result)===before,"Sidecar mutated authoritative reconciliation result");
   assert(R.buildSmartReportCsv(result)===csv,"Sidecar changed existing CSV evidence");
   assert(JSON.stringify(R.buildSmartReviewMetadata(result,base,"full"))===metadata,"Sidecar changed existing metadata");
   assert(sidecar.records.every(x=>x.financialStatus==="ambiguous_duplicate"&&x.needsReview===true),"Review status elevated");
   return {sidecar,result,csv};
 }
 const checked=[];
 async function one(label,leftRows,rightRows,verify,{delimiter=",",leftOpts=settings,rightOpts=settings,optOverride=opt}={}){
   const a=await doc("invoice.csv",leftRows,delimiter),b=await doc("movements.csv",rightRows,delimiter);
   const x=pipeline(prepare(a,a.suggestedSelection,leftOpts),prepare(b,b.suggestedSelection,rightOpts),optOverride);verify(x);checked.push(label);
 }
 const eligible=x=>{assert(x.sidecar.records.length===1,"Expected one advisory group");const r=x.sidecar.records[0];assert(r.advisoryStatus==="subtotal_for_review","Expected subtotal: "+JSON.stringify(r.reasons));return r;};
 const blocked=(x,why)=>{let r=x.sidecar.records[0];assert(r?.advisoryStatus==="blocked"&&r.amounts===null&&r.reasons.includes(why),"Expected blocked "+why+": "+JSON.stringify(r));};
 await one("real CSV split", [["A","100.00","USD","expected"]],[["A","60.00","USD","installment"],["A","40.00","USD","installment"]],x=>{let r=eligible(x);assert(r.amounts.deltaCentsRightMinusLeft==="0"&&r.evidence.map(y=>y.sourceRow).join(",")==="2,2,3","split cents or source rows");});
 await one("real TSV signed movements",[["A","100.00","USD","expected"]],[["A","120.00","USD","movement"],["A","(20.00)","USD","adjustment"]],x=>{let r=eligible(x);assert(r.amounts.positiveMovementCents==="12000"&&r.amounts.negativeMovementCents==="-2000"&&r.amounts.netMovementCents==="10000","signed movement");},{delimiter:"\t"});
 await one("real semicolon import",[["A","100.00","EUR","expected"]],[["A","30.00","EUR","p"],["A","40.00","EUR","p"]],x=>assert(eligible(x).amounts.deltaCentsRightMinusLeft==="-3000","semicolon"),{delimiter:";"});
 await one("real pipe import",[["A","100.00","USD","expected"]],[["A","60.00","USD","p"],["A","60.00","USD","p"]],x=>assert(eligible(x).amounts.netMovementCents==="12000","pipe"),{delimiter:"|"});
 await one("real mixed currencies",[["A","100.00","USD","expected"]],[["A","50.00","EUR","p"],["A","50.00","USD","p"]],x=>blocked(x,"mixed_or_unknown_currency"));
 await one("real malformed amount",[["A","100.00","USD","expected"]],[["A","50.00","USD","p"],["A","garbage","USD","p"]],x=>blocked(x,"invalid_or_unsafe_source_row"));
 await one("real trimmed reference",[["A","100.00","USD","expected"]],[[" A","50.00","USD","p"],["A","50.00","USD","p"]],x=>blocked(x,"nonliteral_reference_interpretation"),{rightOpts:{...settings,referenceRule:"trim"}});
 await one("literal case and zeros stay separate",[["001","100.00","USD","expected"],["abc","100.00","USD","expected"]],[["1","50.00","USD","p"],["ABC","50.00","USD","p"]],x=>assert(x.sidecar.records.length===0&&x.result.summary.counts.matched===0,"case or zeros merged"));
 await one("normal single-pair review preserved",[["A","100.00","USD","expected"]],[["A","100.00","USD","p"]],x=>assert(x.result.summary.counts.matched===1&&x.sidecar.records.length===0,"matched group changed"));
 await one("real CSV confirmation required",[["A","100.00","USD","expected"]],[["A","50.00","USD","p"],["A","50.00","USD","p"]],x=>blocked(x,"signed_amount_basis_unconfirmed"),{optOverride:{}});
 const l=await doc("invoices.csv",[["A","100.00","USD","expected"],["B","80.00","USD","expected"]]);
 const r=await doc("payments.csv",[["A","60.00","USD","first"],["B","80.00","USD","single"],["A","40.00","USD","second"]]);
 const ld=prepare(l),rd=prepare(r);
 const sampling=S.planCompleteReferenceSample({left:ld,right:rd},{maxRows:2,maxColumns:100});
 const sampled=pipeline(prepare(l,sampling.selections.left,settings,2),prepare(r,sampling.selections.right,settings,2));
 const ar=eligible(sampled);assert(ar.evidence.filter(x=>x.side==="right").map(x=>x.sourceRow).join(",")==="2,4","complete sample lost noncontiguous original row");
 assert(sampled.sidecar.sourceScope.right.explicitRowSelection&&sampled.sidecar.sourceScope.right.excludedRowCount===1&&!sampled.sidecar.sourceScope.right.completenessEstablished,"sample scope lost");
 assert(ar.reasons.includes("source_has_excluded_rows")&&sampled.sidecar.selectedRows.right===2,"excluded source rows hidden");checked.push("actual complete-reference sampling and original positions");
 const manually=pipeline(prepare(l,{...l.suggestedSelection,sourceRows:[2]},settings),prepare(r,{...r.suggestedSelection,sourceRows:[2,4]},settings));
 assert(eligible(manually).amounts.arithmeticAgreement&&manually.sidecar.sourceScope.right.excludedRowCount===1&&!manually.sidecar.sourceScope.right.completenessEstablished,"manual selection scope");checked.push("actual explicit source selection");
 // XLSX boundary fixture: actual materialization, validation, interpretation, engine
 // and evidence attachment. This fixture substitutes the decoded workbook document;
 // the raw ZIP/ExcelJS adapter itself is not executed.
 const toDecodedXlsx=(d,name)=>{
   const out=JSON.parse(JSON.stringify(d));out.kind="xlsx";out.format="xlsx";out.name=name+".xlsx";out.sheets[0].name=name;out._sheets[0].name=name;out.sheets[0].mergedRanges=[];out._sheets[0].mergedRanges=[];
   for(const row of out._sheets[0]._rows){row.cells=row.values.map((v,i)=>({type:row.line>1&&i===1?"n":"s",raw:row.line>1&&i===1?Number(v):v,display:v,formula:null,unsafeNumeric:false}));}
   return out;
 };
 const xl=toDecodedXlsx(l,"Invoices"),xr=toDecodedXlsx(r,"Payment Detail");
 const xreview=pipeline(prepare(xl),prepare(xr));
 assert(eligible(xreview).evidence.filter(x=>x.side==="right").every(x=>x.sheet==="Payment Detail"),"sheetName mismatch");checked.push("decoded-XLSX contract: actual importer sheetName and original rows");
 const fx=JSON.parse(JSON.stringify(xr));fx._sheets[0]._rows[1].cells[1].formula="30+30";
 let rejected=false;try{pipeline(prepare(xl),prepare(fx));}catch(e){rejected=e.code==="MAPPED_FORMULA";}assert(rejected,"raw mapped formulas not rejected");
 checked.push("decoded-XLSX contract: released default formula rejection");
 const cached=pipeline(prepare(xl),prepare(fx,fx.suggestedSelection,{...settings,formulaPolicy:"cached-values"}));blocked(cached,"formula_derived_or_unsafe_mapped_cell");
 checked.push("decoded-XLSX contract: advisory blocks cached formulas");
 return {passed:checked.length,failed:0,scenarios:checked};
}
console.log(JSON.stringify(await runIntegration({E,C,R,I,S,P,TextEncoder}),null,2));
