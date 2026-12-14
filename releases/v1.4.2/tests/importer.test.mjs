import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import vm from 'node:vm';
import {openImport,previewImport,materializeImport,validateMappedImport} from '../source/importer.js';
import {reconcile} from '../source/engine.js';

// The actual, vendored browser artifact is tested. Fixtures were written by
// openpyxl, independently of ExcelJS; test variants alter their OOXML bytes.
const context={setTimeout,clearTimeout,setImmediate,Uint8Array,ArrayBuffer,DataView,TextDecoder,TextEncoder,Buffer};
context.globalThis=context;
vm.runInNewContext(readFileSync(new URL('../vendor/exceljs-4.4.0.min.js',import.meta.url),'utf8'),context);
globalThis.ExcelJS=context.ExcelJS;
const enc=new TextEncoder();
const fromText=(text,options={},name='example.csv')=>openImport({name,bytes:enc.encode(text)},options);
const base=readFileSync(new URL('./fixtures/simple.xlsx',import.meta.url));
const irregular=readFileSync(new URL('./fixtures/inconsistent-workbook.xlsx',import.meta.url));
const mapping={id:0,amount:1,currency:2};
const expectedCode=code=>error=>error?.code===code;
function unzip(buffer){
  const files=new Map();let p=0;
  while(buffer.readUInt32LE(p)===0x04034b50){
    const size=buffer.readUInt32LE(p+18),n=buffer.readUInt16LE(p+26),extra=buffer.readUInt16LE(p+28),method=buffer.readUInt16LE(p+8),start=p+30+n+extra;
    const bytes=buffer.subarray(start,start+size),name=buffer.subarray(p+30,p+30+n).toString('utf8');
    files.set(name,method===8?inflateRawSync(bytes):bytes);p=start+size;
  }return files;
}
function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
function zip(files,{declaredSize,duplicate=false,crcWrong=false}={}){
  const locals=[],centrals=[];let offset=0;
  const pairs=[...files];if(duplicate)pairs.push(pairs[0]);
  for(const [name,raw]of pairs){const bytes=Buffer.from(raw),n=Buffer.from(name),data=deflateRawSync(bytes),size=declaredSize&&name==='xl/worksheets/sheet1.xml'?declaredSize:bytes.length,crc=crc32(bytes)^(crcWrong?1:0);
    const l=Buffer.alloc(30+n.length);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(0x800,6);l.writeUInt16LE(8,8);l.writeUInt32LE(crc>>>0,14);l.writeUInt32LE(data.length,18);l.writeUInt32LE(size,22);l.writeUInt16LE(n.length,26);n.copy(l,30);
    const c=Buffer.alloc(46+n.length);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(8,10);c.writeUInt32LE(crc>>>0,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(size,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);n.copy(c,46);
    locals.push(l,data);centrals.push(c);offset+=l.length+data.length;
  }
  const directory=Buffer.concat(centrals),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(pairs.length,8);end.writeUInt16LE(pairs.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...locals,directory,end]);
}
function workbook(change,options={},source=base){const files=unzip(source);if(change)change(files);return openImport({name:'fixture.xlsx',bytes:zip(files)},options);}
function alterSheet(files,fn){const key='xl/worksheets/sheet1.xml';files.set(key,Buffer.from(fn(files.get(key).toString())));}
function replaceCell(files,address,xml){alterSheet(files,s=>s.replace(new RegExp(`<c\\b[^>]*r="${address}"[^>]*>[\\s\\S]*?</c>`),xml));}

for(const [delimiter,name]of [[',','csv'],['\t','tsv'],[';','semicolon'],['|','pipe']]){
  test(`detects ${name} and preserves exact reference text`,async()=>{
    const d=await fromText(['Invoice number','Amount','Currency'].join(delimiter)+'\n'+[' 001a ','920.00','USD'].join(delimiter)+'\n');
    assert.equal(d.format,name);assert.equal(d.detection.confident,true);
    assert.deepEqual(materializeImport(d).rows,[{line:2,values:[' 001a ','920.00','USD']}]);
  });
}
test('quoted delimiter, quote and embedded CRLF retain physical starting line',async()=>{
  const d=await fromText('Reference\tAmount\tCurrency\tNote\r\n"INV\t01"\t20\tUSD\t"line1\r\nline2 ""quoted"""\r\n\r\n002\t21\tUSD\tok\r\n',{},'data.tab');
  const p=materializeImport(d);assert.equal(p.rows[0].values[0],'INV\t01');assert.equal(p.rows[0].values[3],'line1\r\nline2 "quoted"');assert.equal(p.rows[1].line,5);assert.match(p.warnings.join(' '),/empty physical line 4/);
});
test('BOM UTF-16 is decoded explicitly and bad UTF-8 fails',async()=>{
  const text='Reference\tAmount\tCurrency\n001\t1\tUSD\n';
  const d=await openImport({name:'table.txt',bytes:Buffer.concat([Buffer.from([255,254]),Buffer.from(text,'utf16le')])});assert.equal(materializeImport(d).rows[0].values[0],'001');assert.equal(d.encoding,'utf-16le');
  await assert.rejects(openImport({name:'bad.csv',bytes:Uint8Array.from([255,0,0,0])}),expectedCode('TEXT_ENCODING'));
});
test('ambiguous delimiter needs explicit selection, never silent import',async()=>{
  const text='a,b|c\nx,y|z\n';const d=await fromText(text);assert.equal(d.detection.delimiterConfident,false);assert.throws(()=>materializeImport(d),expectedCode('DELIMITER_UNCERTAIN'));
  const explicit=await fromText(text,{delimiter:'|'});assert.deepEqual(materializeImport(explicit).headers,['a,b','c']);
});
test('preamble/header detection retains source positions and discloses exclusions',async()=>{
  const d=await fromText('December report\n\nReference,Amount,Currency\n001,20,USD\n002,30,USD\n');
  assert.equal(d.suggestedSelection.headerRow,3);const p=materializeImport(d);assert.equal(p.rows[0].line,4);assert.equal(p.provenance.excludedRowCount,1);
});
test('duplicate and blank headers are visible but materialization rejects them',async()=>{
  for(const text of ['Reference,Amount,amount\n1,2,3','Reference,,Currency\n1,2,USD']){
    const d=await fromText(text,{delimiter:','});assert.ok(previewImport(d).warnings.some(w=>/header/i.test(w)));assert.throws(()=>materializeImport(d),expectedCode('HEADER_INVALID'));
  }
});
test('inconsistent record width is rejected, while blank lines are disclosed',async()=>{
  const d=await fromText('Reference,Amount,Currency\n001,20,USD\n002,30\n',{delimiter:','});assert.throws(()=>materializeImport(d),expectedCode('ROW_WIDTH'));
});
test('total-like rows are preserved and no end range is silently shortened',async()=>{
  const d=await fromText('Reference,Amount,Currency\n001,20,USD\nTotal,20,USD\n');const p=previewImport(d);assert.equal(p.totalLikeRowCount,1);assert.equal(materializeImport(d).rows.length,2);assert.equal(materializeImport(d).rows[1].values[0],'Total');
});
test('trial cap rejects 26 rows while preview still shows total count',async()=>{
  const d=await fromText('Reference,Amount,Currency\n'+Array.from({length:26},(_,i)=>`${i},20,USD`).join('\n'));assert.equal(previewImport(d).dataRowCount,26);assert.equal(previewImport(d).rows.length,8);assert.throws(()=>materializeImport(d,undefined,{maxRows:25}),expectedCode('ROW_LIMIT'));
});
test('explicit source rows retain a complete scattered duplicate group and original row order',async()=>{
  const refs=Array.from({length:30},(_,i)=>`INV-${i+1}`);
  const text='Reference,Amount,Currency\n'+[...refs,...refs].map(id=>`${id},100.00,USD`).join('\n');
  const d=await fromText(text),selection={...d.suggestedSelection,sourceRows:[32,2]};
  const p=materializeImport(d,selection,{maxRows:25});
  assert.deepEqual(p.rows,[{line:2,values:['INV-1','100.00','USD']},{line:32,values:['INV-1','100.00','USD']}]);
  assert.deepEqual(selection.sourceRows,[32,2],'Caller-owned selection must not be sorted in place');
  assert.deepEqual(p.provenance.selection.sourceRows,[2,32]);
  assert.equal(p.provenance.scopeDataRowCount,60);assert.equal(p.provenance.samplingExcludedRowCount,58);
  assert.equal(p.provenance.outsideRangeExcludedRowCount,0);assert.equal(p.provenance.excludedRowCount,58);
  assert.equal(p.provenance.sourceRowCount,61);assert.equal(p.provenance.importedRowCount,2);
  assert.ok(p.warnings.some(w=>w.includes('58 row(s) from the chosen table are excluded by explicit row selection')));
  assert.ok(!p.warnings.some(w=>w.includes('outside the selected header/data range')));
  const invoice=materializeImport(await fromText('Reference,Amount,Currency\nINV-1,100.00,USD'));
  const result=reconcile(invoice,p,mapping,mapping);assert.equal(result.summary.counts.ambiguous_duplicate,1);
  assert.equal(result.records[0].right.length,2,'Sampling must not hide the second duplicate row');
});
test('explicit source rows reject empty, malformed, duplicate, header, blank and out-of-scope positions',async()=>{
  const d=await fromText('Reference,Amount,Currency\nA,1,USD\n,,\nB,2,USD\nC,3,USD');
  const baseSelection={...d.suggestedSelection,startRow:2,endRow:4};
  for(const sourceRows of [[],null,undefined,'2',[2,2],[0],[-1],[2.5],['2'],[NaN],[Infinity],[1],[3],[5],[999]]){
    const selection={...baseSelection,sourceRows};
    assert.throws(()=>previewImport(d,selection),expectedCode('ROW_SELECTION_INVALID'));
    assert.throws(()=>materializeImport(d,selection,{maxRows:25}),expectedCode('ROW_SELECTION_INVALID'));
  }
  assert.equal(materializeImport(d,{...baseSelection,sourceRows:[4,2]},{maxRows:25}).rows.length,2);
});
test('explicit source rows use physical record starts and retain quoted multiline fields',async()=>{
  const d=await fromText('Reference,Amount,Currency,Note\nA,1,USD,"first\nsecond"\nB,2,USD,ordinary\nC,3,USD,last');
  const selection={...d.suggestedSelection,sourceRows:[5,2]},p=materializeImport(d,selection,{maxRows:25});
  assert.deepEqual(p.rows.map(r=>r.line),[2,5]);assert.equal(p.rows[0].values[3],'first\nsecond');
  assert.equal(p.cellMetadata[2][3].raw,'first\nsecond');assert.equal(p.provenance.samplingExcludedRowCount,1);
  assert.equal(p.provenance.rowMeaning,'physical starting text line');
  assert.throws(()=>materializeImport(d,{...selection,sourceRows:[3]}),expectedCode('ROW_SELECTION_INVALID'));
});
test('explicit selection separately counts outside-range rows, sampling exclusions and scope blanks',async()=>{
  const d=await fromText('Report\nReference,Amount,Currency\nA,1,USD\n,,\nB,2,USD\nC,3,USD\nFooter,,',{delimiter:','});
  const selection={sheet:0,headerRow:2,startRow:3,endRow:6,startColumn:1,endColumn:3,sourceRows:[6,3]};
  const preview=previewImport(d,selection),p=materializeImport(d,selection,{maxRows:25});
  assert.equal(preview.scopeDataRowCount,3);assert.equal(preview.dataRowCount,2);assert.equal(preview.blankRowCount,1);
  assert.equal(preview.outsideRangeExcludedRowCount,2);assert.equal(preview.samplingExcludedRowCount,1);assert.equal(preview.excludedRowCount,3);
  assert.equal(preview.totalRowCount,6);assert.deepEqual(preview.rows.map(r=>r.line),[3,6]);
  assert.ok(preview.warnings.includes('2 nonblank source row(s) outside the selected header/data range are excluded.'));
  assert.ok(preview.warnings.includes('1 row(s) from the chosen table are excluded by explicit row selection.'));
  for(const key of ['scopeDataRowCount','outsideRangeExcludedRowCount','samplingExcludedRowCount','excludedRowCount'])assert.equal(p.provenance[key],preview[key]);
  assert.deepEqual(p.provenance.selection,{...selection,sourceRows:[3,6]});
});
test('explicit source-row materialization still hard-rejects 26 selected rows and accepts 25',async()=>{
  const d=await fromText('Reference,Amount,Currency\n'+Array.from({length:30},(_,i)=>`I${i},20,USD`).join('\n'));
  const rows=Array.from({length:26},(_,i)=>i+2),selection={...d.suggestedSelection,sourceRows:rows};
  assert.equal(previewImport(d,selection).dataRowCount,26);
  assert.throws(()=>materializeImport(d,selection,{maxRows:25}),expectedCode('ROW_LIMIT'));
  const p=materializeImport(d,{...selection,sourceRows:rows.slice(0,25)},{maxRows:25});
  assert.equal(p.rows.length,25);assert.equal(p.provenance.samplingExcludedRowCount,5);
  assert.throws(()=>materializeImport(d,d.suggestedSelection,{maxRows:25}),expectedCode('ROW_LIMIT'));
});
test('explicit XLSX rows preserve original cell metadata and do not count skipped data as blanks',async()=>{
  const d=await openImport({name:'irregular.xlsx',bytes:irregular});
  const p=materializeImport(d,{...d.suggestedSelection,sourceRows:[6,4]},{maxRows:25});
  const complete=materializeImport(d);
  assert.deepEqual(p.rows.map(r=>r.line),[4,6]);assert.deepEqual(Object.keys(p.cellMetadata),['4','6']);
  for(const line of [4,6])assert.deepEqual(p.cellMetadata[line],complete.cellMetadata[line]);
  const preview=previewImport(d,{...d.suggestedSelection,sourceRows:[6,4]});
  assert.equal(preview.blankRowCount,0);assert.equal(preview.scopeDataRowCount,3);assert.equal(preview.samplingExcludedRowCount,1);
  assert.equal(p.provenance.rowMeaning,'original worksheet row');
  assert.throws(()=>validateMappedImport(p,mapping,{referenceFormat:'displayed'}),expectedCode('MAPPED_FORMULA'));
});
test('explicit rows retain conservative merged-range checks even when a merged row is omitted',async()=>{
  const d=await workbook(files=>alterSheet(files,s=>s.replace('</worksheet>','<mergeCells count="1"><mergeCell ref="A2:C2"/></mergeCells></worksheet>')));
  assert.throws(()=>materializeImport(d,{...d.suggestedSelection,sourceRows:[3]},{maxRows:25}),expectedCode('MERGED_TABLE'));
});
test('explicit rows apply row-width and outside-column checks to selected records',async()=>{
  const uneven=await fromText('Reference,Amount,Currency\nA,1,USD\nB,2\nC,3,USD',{delimiter:','});
  assert.throws(()=>materializeImport(uneven),expectedCode('ROW_WIDTH'));
  assert.deepEqual(materializeImport(uneven,{...uneven.suggestedSelection,sourceRows:[2,4]}).rows.map(r=>r.line),[2,4]);
  const d=await fromText('Reference,Amount,Currency,Note\nA,1,USD,extra\nB,2,USD,');
  const selection={...d.suggestedSelection,endColumn:3,sourceRows:[3]};
  assert.equal(previewImport(d,selection).hasOutsideColumnData,false);assert.equal(materializeImport(d,selection).rows.length,1);
  assert.throws(()=>materializeImport(d,{...selection,sourceRows:[2]}),expectedCode('OUTSIDE_COLUMNS'));
  assert.equal(materializeImport(d,{...selection,sourceRows:[2],columnsExplicit:true}).rows.length,1);
});
test('ordinary contiguous imports retain their existing return shape and exclusion semantics',async()=>{
  const d=await fromText('Reference,Amount,Currency\nA,1,USD\nB,2,USD\nC,3,USD');
  const selection={...d.suggestedSelection,endRow:3},preview=previewImport(d,selection),p=materializeImport(d,selection);
  for(const value of [preview,p.provenance])for(const key of ['scopeDataRowCount','samplingExcludedRowCount','outsideRangeExcludedRowCount'])assert.equal(Object.hasOwn(value,key),false);
  assert.equal(Object.hasOwn(preview.selection,'sourceRows'),false);assert.equal(Object.hasOwn(p.provenance.selection,'sourceRows'),false);
  assert.equal(preview.excludedRowCount,1);assert.equal(p.provenance.excludedRowCount,1);
  assert.deepEqual(p.warnings,['1 nonblank source row(s) outside the selected header/data range are excluded.']);
  assert.deepEqual(p.rows,[{line:2,values:['A','1','USD']},{line:3,values:['B','2','USD']}]);
});
test('file, document row and cell limits fail without truncation',async()=>{
  await assert.rejects(fromText('Reference,Amount\na,2',{limits:{maxBytes:5}}),expectedCode('FILE_SIZE'));
  await assert.rejects(fromText('Reference,Amount\na,2\nb,3',{delimiter:',',limits:{maxDocumentRows:2}}),expectedCode('DOCUMENT_LIMIT'));
  await assert.rejects(fromText('Reference,Amount\na,2',{delimiter:',',limits:{maxCells:3}}),expectedCode('DOCUMENT_LIMIT'));
});
test('column cropping records original positions and blocks unexplained outside data',async()=>{
  const d=await fromText(',Reference,Amount,Currency,\nignored,001,20,USD,\n',{delimiter:','});const s={sheet:0,headerRow:1,startRow:2,endRow:2,startColumn:2,endColumn:4};
  assert.throws(()=>materializeImport(d,s),expectedCode('OUTSIDE_COLUMNS'));
  const p=materializeImport(d,{...s,columnsExplicit:true});assert.deepEqual(p.rows[0].values,['001','20','USD']);assert.equal(p.provenance.sourceColumns[0].position,2);assert.equal(p.provenance.columnRangeExplicit,true);
});
test('XLSX simple rows and currency values match equivalent CSV engine results',async()=>{
  const d=await openImport({name:'simple.xlsx',bytes:base});const parsed=materializeImport(d);assert.equal(d.detection.confident,true);assert.equal(parsed.rows[0].values[0],'0001');assert.equal(parsed.provenance.rowMeaning,'original worksheet row');
  const c=materializeImport(await fromText('Invoice number,Amount,Currency\n0001,20,USD\n0002,21.23,USD'));
  assert.equal(reconcile(parsed,c,mapping,mapping).summary.counts.matched,2);
});
test('irregular workbook finds row3 B:D, records hidden sheets, preserves row4–6',async()=>{
  const d=await openImport({name:'irregular.xlsx',bytes:irregular});assert.deepEqual(d.suggestedSelection,{sheet:0,headerRow:3,startRow:4,endRow:6,startColumn:2,endColumn:4});assert.equal(d.sheets[1].hidden,true);
  const p=materializeImport(d);assert.deepEqual(p.rows.map(r=>r.line),[4,5,6]);assert.equal(p.cellMetadata[5][0].display,'00007');assert.equal(p.cellMetadata[6][1].formula,'10+2');assert.equal(p.provenance.sourceColumns[0].position,2);
});
test('numeric zero-mask reference requires disclosed displayed choice; no mutation',async()=>{
  const d=await openImport({name:'irregular.xlsx',bytes:irregular});const p=materializeImport(d,{...d.suggestedSelection,endRow:5});
  assert.throws(()=>validateMappedImport(p,mapping),expectedCode('REFERENCE_FORMAT'));
  const accepted=validateMappedImport(p,mapping,{referenceFormat:'displayed'});assert.equal(accepted.parsed.rows[1].values[0],'00007');assert.equal(p.rows[1].values[0],'7');assert.equal(accepted.disclosures[0].kind,'displayed-reference');
});
test('mapped formula rejects by default, missing cache rejects even opted in',async()=>{
  const d=await openImport({name:'irregular.xlsx',bytes:irregular});const p=materializeImport(d);
  assert.throws(()=>validateMappedImport(p,mapping,{referenceFormat:'displayed'}),expectedCode('MAPPED_FORMULA'));
  assert.throws(()=>validateMappedImport(p,mapping,{referenceFormat:'displayed',formulaPolicy:'cached-values'}),expectedCode('FORMULA_CACHE'));
});
test('cached formula is explicitly disclosed and never recalculated',async()=>{
  const d=await workbook(files=>replaceCell(files,'B2','<c r="B2"><f>999+1</f><v>20</v></c>'));
  const p=materializeImport(d);assert.throws(()=>validateMappedImport(p,mapping),expectedCode('MAPPED_FORMULA'));
  const result=validateMappedImport(p,mapping,{formulaPolicy:'cached-values'});assert.equal(result.parsed.rows[0].values[1],'20');assert.equal(result.disclosures[0].formula,'999+1');assert.match(result.warnings[0],/without recalculation/);
});
test('formula-only row with no cache is retained and rejected, never skipped',async()=>{
  const d=await workbook(files=>alterSheet(files,s=>s.replace('</sheetData>','<row r="4"><c r="A4"><f>1+1</f><v></v></c></row></sheetData>')));
  const p=materializeImport(d);assert.equal(p.rows.at(-1).line,4);assert.throws(()=>validateMappedImport(p,mapping),expectedCode('MAPPED_FORMULA'));
});
test('spreadsheet errors and nonnumeric date values cannot be mapped as amounts',async()=>{
  const d=await workbook(files=>replaceCell(files,'B2','<c r="B2" t="e"><v>#DIV/0!</v></c>'));assert.throws(()=>validateMappedImport(materializeImport(d),mapping),expectedCode('MAPPED_CELL_ERROR'));
});
test('unsafe numeric IDs block despite displayed option',async()=>{
  const d=await workbook(files=>replaceCell(files,'A2','<c r="A2"><v>12345678901234567</v></c>'));
  assert.throws(()=>validateMappedImport(materializeImport(d),mapping,{referenceFormat:'displayed'}),expectedCode('UNSAFE_REFERENCE'));
});
test('scientific and unsupported custom numeric ID formats block',async()=>{
  for(const [format,code]of [['0.00E+00','SCIENTIFIC_REFERENCE'],['#,##0','REFERENCE_FORMAT']]){
    const d=await workbook(files=>{
      replaceCell(files,'A2','<c r="A2" s="1"><v>123</v></c>');
      const k='xl/styles.xml';files.set(k,Buffer.from(files.get(k).toString().replace('<numFmts count="0"/>',`<numFmts count="1"><numFmt numFmtId="164" formatCode="${format}"/></numFmts>`).replace('<cellXfs count="1">','<cellXfs count="2">').replace('</cellXfs>','<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>')));
    });assert.throws(()=>validateMappedImport(materializeImport(d),mapping,{referenceFormat:'displayed'}),expectedCode(code));
  }
});
test('declared expansion cap rejects before workbook parser',async()=>{
  await assert.rejects(openImport({name:'oversize.xlsx',bytes:base},{limits:{maxExpandedBytes:1000}}),expectedCode('XLSX_EXPANSION'));
});
test('actual inflation rejects a lying ZIP size rather than allocating its output',async()=>{
  await assert.rejects(openImport({name:'lying.xlsx',bytes:zip(unzip(base),{declaredSize:10})}),expectedCode('XLSX_EXPANSION'));
});
test('CRC errors, duplicate ZIP entries and unsafe paths are rejected',async()=>{
  await assert.rejects(openImport({name:'bad.xlsx',bytes:zip(unzip(base),{crcWrong:true})}),expectedCode('XLSX_CRC'));
  await assert.rejects(openImport({name:'bad.xlsx',bytes:zip(unzip(base),{duplicate:true})}),/duplicate ZIP entry/);
  await assert.rejects(workbook(files=>files.set('../payload',Buffer.from('x'))),/unsafe or duplicate/);
});
test('physical cell count and sparse position are bounded before parsing',async()=>{
  await assert.rejects(openImport({name:'bad.xlsx',bytes:base},{limits:{maxCells:4}}),expectedCode('XLSX_CELL_LIMIT'));
  await assert.rejects(workbook(files=>replaceCell(files,'A2','<c r="A1000000"><v>1</v></c>')),expectedCode('XLSX_CELL_LIMIT'));
  await assert.rejects(workbook(files=>replaceCell(files,'A2','<c r="XFD2"><v>1</v></c>')),expectedCode('XLSX_CELL_LIMIT'));
});
test('entity declarations and macro workbook types are refused',async()=>{
  await assert.rejects(workbook(files=>alterSheet(files,s=>'<!DOCTYPE worksheet [<!ENTITY x "y">]>'+s)),/entity declarations/);
  await assert.rejects(workbook(files=>{const k='[Content_Types].xml';files.set(k,Buffer.from(files.get(k).toString().replace('spreadsheetml.sheet.main+xml','ms-excel.sheet.macroEnabled.main+xml')));}),expectedCode('XLSX_UNSUPPORTED'));
});
test('merged selected rows are blocked; merged titles outside selected table can remain',async()=>{
  const d=await workbook(files=>alterSheet(files,s=>s.replace('</worksheet>','<mergeCells count="1"><mergeCell ref="A2:A3"/></mergeCells></worksheet>')));assert.throws(()=>materializeImport(d),expectedCode('MERGED_TABLE'));
});
test('duplicate cell addresses are rejected instead of last value winning',async()=>{
  await assert.rejects(workbook(files=>alterSheet(files,s=>s.replace('</sheetData>','<row r="4"><c r="A2"><v>999</v></c></row></sheetData>'))),/duplicate cell/);
});

test('16-digit numeric IDs block even when trailing zeros are exactly representable',async()=>{
  const d=await workbook(files=>replaceCell(files,'A2','<c r="A2"><v>1000000000000000</v></c>'));
  assert.throws(()=>validateMappedImport(materializeImport(d),mapping,{referenceFormat:'displayed'}),expectedCode('UNSAFE_REFERENCE'));
});
test('happy two-table fixture preserves merged title outside its selected table',async()=>{
  const bytes=readFileSync(new URL('./fixtures/two-tables-happy.xlsx',import.meta.url));const d=await openImport({name:'two-tables.xlsx',bytes});
  assert.equal(d.detection.ambiguousSheets,true);assert.equal(d.sheets.length,2);
  const invoice=materializeImport(d,d.sheets[0].suggestedSelection),payment=materializeImport(d,d.sheets[1].suggestedSelection);
  const left=validateMappedImport(invoice,mapping,{referenceFormat:'displayed'}).parsed;
  const result=reconcile(left,payment,mapping,mapping);assert.equal(result.summary.counts.matched,1);assert.equal(result.summary.counts.amount_mismatch,1);
});
test('duplicate row positions cannot merge distinct source records',async()=>{
  await assert.rejects(workbook(files=>alterSheet(files,s=>s.replace('</sheetData>','<row r="2"><c r="D2" t="inlineStr"><is><t>Hidden replacement</t></is></c></row></sheetData>'))),/duplicate worksheet row/);
});

test('blank worksheet row positions are counted and disclosed inside a selection',async()=>{
  const d=await workbook(files=>alterSheet(files,s=>s.replace('r="3"','r="4"').replace('r="A3"','r="A4"').replace('r="B3"','r="B4"').replace('r="C3"','r="C4"')));
  const p=previewImport(d);assert.equal(p.blankRowCount,1);assert.equal(p.dataRowCount,2);assert.match(p.warnings.join(' '),/1 blank source row/);assert.deepEqual(materializeImport(d).rows.map(r=>r.line),[2,4]);
});

test('namespace-prefixed workbook retains both tables, styles and every source row',async()=>{
  const bytes=readFileSync(new URL('./fixtures/namespace-prefixed-two-tables.xlsx',import.meta.url));
  const d=await openImport({name:'prefixed.xlsx',bytes});
  assert.deepEqual(d.sheets.map(s=>s.name),['Invoices','Payments']);
  const invoice=materializeImport(d,d.sheets[0].suggestedSelection),payment=materializeImport(d,d.sheets[1].suggestedSelection);
  assert.deepEqual(invoice.rows.map(r=>r.line),[4,5]);assert.deepEqual(payment.rows.map(r=>r.line),[2,3]);
  assert.equal(invoice.cellMetadata[5][0].display,'00007');assert.equal(invoice.cellMetadata[5][0].sourceNumericText,'7');
  const result=reconcile(validateMappedImport(invoice,mapping,{referenceFormat:'displayed'}).parsed,payment,mapping,mapping);
  assert.deepEqual(result.summary.sourceRows,{left:2,right:2});assert.equal(result.summary.counts.matched,1);
  assert.equal(result.summary.counts.amount_mismatch,1);assert.equal(result.summary.amountMismatchDeltaByCurrency.USD,'-2000');
});
test('worksheet-scoped relationship aliases retain the original worksheet part',async()=>{
  const d=await workbook(files=>{
    const key='xl/workbook.xml';files.set(key,Buffer.from(files.get(key).toString().replaceAll('xmlns:r=','xmlns:link=').replaceAll(' r:id=',' link:id=')));
  });
  const p=materializeImport(d);assert.equal(p.provenance.sheetName,'Data');
  assert.deepEqual(p.rows.map(r=>r.values[0]),['0001','0002']);assert.equal(d.sheets[0].worksheetPart,'xl/worksheets/sheet1.xml');
});
test('foreign namespace cells and scoped prefix rebinding cannot become worksheet records',async()=>{
  const d=await workbook(files=>alterSheet(files,xml=>{
    const prefixed=xml.replace('xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"','xmlns:s="http://schemas.openxmlformats.org/spreadsheetml/2006/main"').replace(/<(\/?)([A-Za-z][\w.-]*)(?=[\s/>])/g,'<$1s:$2');
    return prefixed.replace('<s:sheetData>','<s:extLst><s:ext uri="test"><s:row xmlns:s="urn:foreign" r="999999"><s:c r="XFD999999"><s:v>999</s:v></s:c></s:row><foreign xmlns="urn:foreign"><row r="999999"><c r="XFD999999"/></row></foreign></s:ext></s:extLst><s:sheetData>');
  }));
  assert.deepEqual(materializeImport(d).rows.map(r=>r.values),[['0001','20','USD'],['0002','21.23','USD']]);
});
test('namespace repair preserves literal CDATA, escaped text and quoted attribute delimiters',async()=>{
  const literal='  00 <c r="XFD999999">s:value</c> & >  ';
  const d=await workbook(files=>{
    replaceCell(files,'A2','<c note="a > b" r="A2" t="inlineStr"><is><t xml:space="preserve"><![CDATA['+literal+']]></t></is></c>');
    alterSheet(files,xml=>xml.replace('<sheetData>','<!-- <row r="999999"><c r="XFD999999"/></row> --><sheetData>'));
  });
  assert.equal(materializeImport(d).rows[0].values[0],literal);
});
test('prefixed formula cells keep cached-value opt-in and numeric source evidence',async()=>{
  const d=await workbook(files=>{
    replaceCell(files,'B2','<c r="B2"><f>999+1</f><v>20</v></c>');
    alterSheet(files,xml=>xml.replace('xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"','xmlns:s="http://schemas.openxmlformats.org/spreadsheetml/2006/main"').replace(/<(\/?)([A-Za-z][\w.-]*)(?=[\s/>])/g,'<$1s:$2'));
  });
  const p=materializeImport(d);assert.throws(()=>validateMappedImport(p,mapping),expectedCode('MAPPED_FORMULA'));
  const accepted=validateMappedImport(p,mapping,{formulaPolicy:'cached-values'});
  assert.equal(accepted.parsed.rows[0].values[1],'20');assert.equal(p.cellMetadata[2][1].sourceNumericText,'20');
  assert.equal(accepted.disclosures[0].formula,'999+1');
});
test('conflicting reserved relationship aliases fail explicitly instead of losing rows',async()=>{
  await assert.rejects(workbook(files=>{
    const key='xl/workbook.xml';files.set(key,Buffer.from(files.get(key).toString().replaceAll('xmlns:r=','xmlns:r="urn:foreign" xmlns:link=').replaceAll(' r:id=',' link:id=')));
  }),expectedCode('XLSX_NAMESPACE'));
});
