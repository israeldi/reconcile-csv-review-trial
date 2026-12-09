// Actual byte-level XLSX integration; independent, standards-based OOXML fixture.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as E from '../../releases/v1.4.1/source/engine.js';
import * as C from '../../releases/v1.4.1/source/context-review.js';
import * as R from '../../releases/v1.4.1/source/import-review.js';
import * as I from '../../releases/v1.4.1/source/importer.js';
import * as S from '../../releases/v1.4.1/source/reference-sample.js';
import * as P from './review.mjs';
const context={setTimeout,clearTimeout,setImmediate,Uint8Array,ArrayBuffer,DataView,TextEncoder,TextDecoder,Buffer};
context.globalThis=context;
vm.runInNewContext(readFileSync(new URL('../../releases/v1.4.1/vendor/exceljs-4.4.0.min.js',import.meta.url),'utf8'),context);
globalThis.ExcelJS=context.ExcelJS;

function makeWorkbook(sheets, Encoder=TextEncoder) {
  // Build actual OOXML independently of ExcelJS. ZIP method 0 keeps the
  // test portable; compressed archive handling is a separate gate.
  const enc=new Encoder(),main="http://schemas.openxmlformats.org/spreadsheetml/2006/main",rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships",pkg="http://schemas.openxmlformats.org/package/2006/relationships",ct="http://schemas.openxmlformats.org/package/2006/content-types",prolog='<?xml version="1.0" encoding="UTF-8"?>';
  const esc=v=>String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  const cell=(v,a)=>typeof v==="number"?`<c r="${a}"><v>${v}</v></c>`:v!==null&&typeof v==="object"?`<c r="${a}"><f>${esc(v.formula)}</f><v>${v.cached}</v></c>`:`<c r="${a}" t="inlineStr"><is><t xml:space="preserve">${esc(v??"")}</t></is></c>`;
  const entries=new Map();
  entries.set("[Content_Types].xml",prolog+`<Types xmlns="${ct}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`);
  entries.set("_rels/.rels",prolog+`<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  entries.set("xl/workbook.xml",prolog+`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${sheets.map((v,i)=>`<sheet name="${esc(v.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets></workbook>`);
  entries.set("xl/_rels/workbook.xml.rels",prolog+`<Relationships xmlns="${pkg}">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${rel}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join("")}</Relationships>`);
  sheets.forEach((v,i)=>entries.set(`xl/worksheets/sheet${i+1}.xml`,prolog+`<worksheet xmlns="${main}"><sheetData>${v.rows.map(r=>`<row r="${r[0]}">${r[1].map((v,c)=>cell(v,String.fromCharCode(65+c)+r[0])).join("")}</row>`).join("")}</sheetData></worksheet>`));
  const crc=a=>{let n=0xffffffff;for(const b of a){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return(n^0xffffffff)>>>0;};
  const parts=[],directory=[];let offset=0,totalDir=0;
  for(const [name,str]of entries){const key=enc.encode(name),data=enc.encode(str),sum=crc(data),local=new Uint8Array(30+key.length+data.length),lv=new DataView(local.buffer),central=new Uint8Array(46+key.length),cv=new DataView(central.buffer);lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint32(14,sum,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,key.length,true);local.set(key,30);local.set(data,30+key.length);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint32(16,sum,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,key.length,true);cv.setUint32(42,offset,true);central.set(key,46);parts.push(local);directory.push(central);offset+=local.length;totalDir+=central.length;}
  const end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,entries.size,true);ev.setUint16(10,entries.size,true);ev.setUint32(12,totalDir,true);ev.setUint32(16,offset,true);let out=new Uint8Array(offset+totalDir+22),p=0;for(const b of [...parts,...directory,end]){out.set(b,p);p+=b.length;}return out;
}

async function runRealWorkbookTests({E,C,R,I,S,P,TextEncoder,makeWorkbook}) {
 const assert=(ok,why)=>{if(!ok)throw Error(why);},mapping={id:0,amount:1,currency:2},settings={referenceRule:"exact",amountConvention:"dot",referenceFormat:"raw",formulaPolicy:"reject"},confirmed={amountBasis:"comparable_signed_movements",confirmComparableSignedAmounts:true};
 const hdr=["Invoice Reference","Amount","Currency","Memo"],leftRows=[[1,hdr],[3,["001",100,"USD","Invoice"]],[8,["B",80,"USD","Invoice"]]],movements=[[1,hdr],[2,["001",120,"USD","Positive"]],[4,["B",80,"USD","Payment"]],[9,["001",-20,"USD","Adjustment"]]];
 async function open(rows=movements,first=leftRows){const bytes=makeWorkbook([{name:"Invoices",rows:first},{name:"Payment Detail",rows}],TextEncoder);assert(bytes[0]===80&&bytes[1]===75,"Not an OOXML ZIP");return I.openImport({name:"fictional-paired-workbook.xlsx",bytes});}
 function prep(d,index,override={},opts=settings){const selection={...d.sheets[index].suggestedSelection,...override};const parsed=I.materializeImport(d,selection,{maxRows:25,maxColumns:100});return{name:d.name,parsed,mapping,doc:d,selection,settings:opts,referenceColumn:0};}
 function pipeline(left,right,opts=confirmed){const sources={left,right},interps={};for(const side of ["left","right"]){const src=sources[side],valid=I.validateMappedImport(src.parsed,mapping,src.settings);interps[side]=R.interpretSmartSource(src,mapping,src.settings,valid);}const result=C.attachContextReview(R.attachImportEvidence(E.reconcile(interps.left.parsed,interps.right.parsed,mapping,mapping),sources,interps),sources);const before=JSON.stringify(result),csv=R.buildSmartReportCsv(result),base=E.buildReviewMetadata(result,{leftName:left.name,rightName:right.name}),metadata=JSON.stringify(R.buildSmartReviewMetadata(result,base,"trial")),sidecar=P.reviewRepeatedReferences(result,opts);assert(JSON.stringify(result)===before&&R.buildSmartReportCsv(result)===csv&&JSON.stringify(R.buildSmartReviewMetadata(result,base,"trial"))===metadata,"Core evidence changed");return {result,sidecar};}
 const pass=[],eligible=x=>{const a=x.sidecar.records.find(r=>r.reference==="001");assert(a?.advisoryStatus==="subtotal_for_review"&&a.needsReview===true&&a.financialStatus==="ambiguous_duplicate","Not eligible "+JSON.stringify(a));return a;};
 const blocked=(x,reason)=>{const a=x.sidecar.records.find(r=>r.reference==="001");assert(a?.advisoryStatus==="blocked"&&a.amounts===null&&a.reasons.includes(reason),"Missing blocker "+reason+" "+JSON.stringify(a));};
 const d=await open();assert(d.sheets.length===2&&d.sheets[1].name==="Payment Detail","Worksheet parse");
 const x=pipeline(prep(d,0),prep(d,1)),a=eligible(x);
 assert(a.amounts.positiveMovementCents==="12000"&&a.amounts.negativeMovementCents==="-2000"&&a.amounts.netMovementCents==="10000"&&a.amounts.deltaCentsRightMinusLeft==="0","Signed movement arithmetic");
 assert(a.evidence.filter(r=>r.side==="right").map(r=>[r.sheet,r.sourceRow]).flat().join(",")==="Payment Detail,2,Payment Detail,9","Original noncontiguous evidence");
 assert(x.result.summary.counts.matched===1&&x.result.summary.counts.ambiguous_duplicate===1,"Existing result changed");pass.push("actual stored XLSX bytes, paired worksheets, signed adjustments and unchanged CSV/JSON");
 const short=await open([[1,hdr],[2,["001",60,"USD","part"]],[9,["001",20,"USD","part"]]]);
 assert(eligible(pipeline(prep(short,0),prep(short,1))).amounts.deltaCentsRightMinusLeft==="-2000","Partial shortage");pass.push("actual XLSX installment shortage");
 const mix=await open([[1,hdr],[2,["001",60,"EUR","part"]],[9,["001",40,"USD","part"]]]);
 blocked(pipeline(prep(mix,0),prep(mix,1)),"mixed_or_unknown_currency");pass.push("actual XLSX mixed currency refusal");
 const fd=await open([[1,hdr],[2,["001",{formula:"60+60",cached:120},"USD","cached"]],[9,["001",-20,"USD","adjustment"]]]);
 let rejected=false;try{pipeline(prep(fd,0),prep(fd,1));}catch(e){rejected=e.code==="MAPPED_FORMULA";}assert(rejected,"Default formula gate");pass.push("actual XLSX mapped formula rejected by released importer");
 blocked(pipeline(prep(fd,0),prep(fd,1,{}, {...settings,formulaPolicy:"cached-values"})),"formula_derived_or_unsafe_mapped_cell");pass.push("actual XLSX cached formula refused by advisory despite importer opt-in");
 const l=prep(d,0),r=prep(d,1),sample=S.planCompleteReferenceSample({left:l,right:r},{maxRows:2,maxColumns:100}),q=pipeline(prep(d,0,sample.selections.left),prep(d,1,sample.selections.right));
 const sampleGroup=eligible(q);assert(sampleGroup.evidence.filter(e=>e.side==="right").map(e=>e.sourceRow).join(",")==="2,9"&&q.sidecar.sourceScope.right.excludedRowCount===1&&q.sidecar.sourceScope.right.completenessEstablished===false,"Whole reference sample/exclusion");pass.push("actual XLSX complete-group sample preserves scattered worksheet rows and exclusions");
 blocked(pipeline(prep(d,0),prep(d,1),{}),"signed_amount_basis_unconfirmed");pass.push("actual XLSX explicit signed-basis confirmation");
 const dup=await open(movements,[[1,hdr],[3,["001",40,"USD","first reference"]],[8,["001",60,"USD","second reference"]]]);
 blocked(pipeline(prep(dup,0),prep(dup,1)),"requires_one_reference_row_and_multiple_comparison_rows");pass.push("actual XLSX duplicate reference rows remain ambiguous");
 return {passed:pass.length,failed:0,scenarios:pass,fixtureBytes:makeWorkbook([{name:"Invoices",rows:leftRows},{name:"Payment Detail",rows:movements}],TextEncoder).length};
}

console.log(JSON.stringify(await runRealWorkbookTests({E,C,R,I,S,P,TextEncoder,makeWorkbook}),null,2));
