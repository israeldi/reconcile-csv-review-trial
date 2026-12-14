/** XLSX-only adapter around the vendored ExcelJS 4.4.0 browser bundle.
 * Entries are actually inflated with a byte cap, then repacked uncompressed.
 * Apache-2.0 for this adapter; see vendor/EXCELJS-LICENSE for ExcelJS.
 */
function xlsxFail(message,code='XLSX_INVALID') { const e=new Error(message);e.name='ImportError';e.code=code;throw e; }
const xlsxU16=(v,at)=>v.getUint16(at,true),xlsxU32=(v,at)=>v.getUint32(at,true);
const xlsxCrcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function xlsxCrc(bytes){let c=0xffffffff;for(const b of bytes)c=xlsxCrcTable[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
function xlsxReadZip(bytes,limits) {
  if(bytes.length<22)xlsxFail('This is not an unencrypted XLSX ZIP workbook. Save an .xlsx copy without a password.');
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let eocd=-1;
  for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--)if(xlsxU32(v,p)===0x06054b50&&p+22+xlsxU16(v,p+20)===bytes.length){eocd=p;break;}
  if(eocd<0)xlsxFail('Workbook ZIP directory is missing or incomplete. Export a fresh XLSX file.');
  const count=xlsxU16(v,eocd+10),size=xlsxU32(v,eocd+12),offset=xlsxU32(v,eocd+16);
  if(xlsxU16(v,eocd+4)||xlsxU16(v,eocd+6)||xlsxU16(v,eocd+8)!==count)xlsxFail('Multi-part ZIP workbooks are not supported.');
  if(count===65535||size===0xffffffff||offset===0xffffffff)xlsxFail('ZIP64 workbooks are outside the inspection limits.','XLSX_LIMIT');
  if(count>limits.maxEntries)xlsxFail(`Workbook has more than ${limits.maxEntries} ZIP entries. Export only the relevant table.`,'XLSX_LIMIT');
  if(offset+size!==eocd)xlsxFail('Workbook ZIP directory has inconsistent bounds.');
  const entries=[],names=new Set(),ranges=[];let cursor=offset,total=0;const decoder=new TextDecoder('utf-8',{fatal:true});
  for(let i=0;i<count;i++){
    if(cursor+46>eocd||xlsxU32(v,cursor)!==0x02014b50)xlsxFail('Workbook ZIP directory entry is invalid.');
    const flags=xlsxU16(v,cursor+8),method=xlsxU16(v,cursor+10),crc=xlsxU32(v,cursor+16),compressed=xlsxU32(v,cursor+20),expanded=xlsxU32(v,cursor+24),n=xlsxU16(v,cursor+28),extra=xlsxU16(v,cursor+30),comment=xlsxU16(v,cursor+32),start=xlsxU32(v,cursor+42);
    if(cursor+46+n+extra+comment>eocd)xlsxFail('Workbook ZIP entry name exceeds the directory.');
    if((flags&1)||(flags&64))xlsxFail('Password-protected workbooks are not supported. Save an unencrypted XLSX copy.','XLSX_ENCRYPTED');
    if(![0,8].includes(method))xlsxFail('Workbook uses an unsupported ZIP compression method.');
    if(expanded===0xffffffff||compressed===0xffffffff||start===0xffffffff)xlsxFail('ZIP64 entries exceed inspection limits.','XLSX_LIMIT');
    let name;try{name=decoder.decode(bytes.subarray(cursor+46,cursor+46+n));}catch{xlsxFail('Workbook ZIP entry name is not valid UTF-8.');}
    if(!name||name.startsWith('/')||name.includes('\\')||name.split('/').some(p=>p==='..'||p==='.')||/[\u0000-\u001f]/.test(name)||names.has(name))xlsxFail('Workbook contains an unsafe or duplicate ZIP entry name.');
    names.add(name);
    if(expanded>limits.maxEntryBytes||(total+=expanded)>limits.maxExpandedBytes)xlsxFail(`Workbook expands beyond the ${Math.floor(limits.maxExpandedBytes/1048576)} MiB inspection cap. Export a smaller workbook.`,'XLSX_EXPANSION');
    if(start+30>offset||xlsxU32(v,start)!==0x04034b50)xlsxFail('Workbook ZIP local entry is invalid.');
    const localFlags=xlsxU16(v,start+6),localMethod=xlsxU16(v,start+8),localN=xlsxU16(v,start+26),localExtra=xlsxU16(v,start+28),dataStart=start+30+localN+localExtra,dataEnd=dataStart+compressed;
    if(localFlags!==flags||localMethod!==method||dataEnd>offset)xlsxFail('Workbook ZIP local entry disagrees with its directory.');
    if(localN!==n||bytes.subarray(start+30,start+30+localN).some((b,j)=>b!==bytes[cursor+46+j]))xlsxFail('Workbook ZIP entry names disagree.');
    if(!(flags&8)&&(xlsxU32(v,start+18)!==compressed||xlsxU32(v,start+22)!==expanded||xlsxU32(v,start+14)!==crc))xlsxFail('Workbook ZIP entry sizes disagree.');
    ranges.push([start,dataEnd]);entries.push({name,method,crc,compressed,expanded,dataStart,dataEnd});cursor+=46+n+extra+comment;
  }
  if(cursor!==offset+size)xlsxFail('Workbook ZIP directory size does not match its entries.');
  ranges.sort((a,b)=>a[0]-b[0]);for(let i=1;i<ranges.length;i++)if(ranges[i][0]<ranges[i-1][1])xlsxFail('Workbook ZIP entries overlap.');
  if(!names.has('[Content_Types].xml')||!names.has('xl/workbook.xml'))xlsxFail('This is not a standard XLSX workbook. Legacy XLS/XLSB and arbitrary ZIP files are not supported.');
  return entries;
}
async function xlsxInflate(bytes,entry,limit) {
  const compressed=bytes.subarray(entry.dataStart,entry.dataEnd);
  if(entry.method===0){if(compressed.length!==entry.expanded)xlsxFail('Workbook stored-entry length is inconsistent.');return compressed;}
  if(typeof DecompressionStream==='undefined')xlsxFail('This browser cannot safely decompress XLSX. Use a recent browser or export CSV.','XLSX_BROWSER');
  let stream;try{stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));}catch{xlsxFail('This browser lacks safe raw ZIP decompression. Use a recent browser or export CSV.','XLSX_BROWSER');}
  const reader=stream.getReader(),chunks=[];let total=0;
  try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.length;
    if(total>limit||total>entry.expanded){await reader.cancel();xlsxFail('Workbook ZIP expands beyond its declared size or the safety cap. No data was imported.','XLSX_EXPANSION');}chunks.push(value);}}
  catch(error){if(error.name==='ImportError')throw error;xlsxFail('Workbook contains an invalid compressed ZIP entry.');}
  if(total!==entry.expanded)xlsxFail('Workbook ZIP expanded length does not match its directory.');
  const out=new Uint8Array(total);let at=0;for(const chunk of chunks){out.set(chunk,at);at+=chunk.length;}return out;
}
function xlsxPackStored(files) {
  const encoder=new TextEncoder(),records=[];let total=22;
  for(const[name,data]of files){const filename=encoder.encode(name);records.push({filename,data,crc:xlsxCrc(data)});total+=30+46+filename.length*2+data.length;}
  const out=new Uint8Array(total),view=new DataView(out.buffer);let cursor=0;const u16=(at,n)=>view.setUint16(at,n,true),u32=(at,n)=>view.setUint32(at,n,true);
  for(const r of records){r.offset=cursor;u32(cursor,0x04034b50);u16(cursor+4,20);u16(cursor+6,0x800);u32(cursor+14,r.crc);u32(cursor+18,r.data.length);u32(cursor+22,r.data.length);u16(cursor+26,r.filename.length);out.set(r.filename,cursor+30);out.set(r.data,cursor+30+r.filename.length);cursor+=30+r.filename.length+r.data.length;}
  const directory=cursor;
  for(const r of records){u32(cursor,0x02014b50);u16(cursor+4,20);u16(cursor+6,20);u16(cursor+8,0x800);u32(cursor+16,r.crc);u32(cursor+20,r.data.length);u32(cursor+24,r.data.length);u16(cursor+28,r.filename.length);u32(cursor+42,r.offset);out.set(r.filename,cursor+46);cursor+=46+r.filename.length;}
  const size=cursor-directory;u32(cursor,0x06054b50);u16(cursor+8,records.length);u16(cursor+10,records.length);u32(cursor+12,size);u32(cursor+16,directory);return out;
}
function xlsxAttrs(tag){const attrs={};for(const m of tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))attrs[m[1]]=m[2]??m[3];return attrs;}
function xlsxAddress(address,limits){
  const m=/^\$?([A-Z]{1,3})\$?([1-9]\d*)$/.exec(address||'');if(!m)xlsxFail('Workbook contains an invalid cell address.');
  let col=0;for(const ch of m[1])col=col*26+ch.charCodeAt(0)-64;const row=Number(m[2]);
  if(row>limits.maxDocumentRows||col>limits.maxDocumentColumns)xlsxFail(`Workbook has cells beyond row ${limits.maxDocumentRows} or column ${limits.maxDocumentColumns}. Export only the relevant table.`,'XLSX_CELL_LIMIT');return {row,col};
}
function xlsxRange(value,limits){const parts=value.split(':');if(parts.length>2)xlsxFail('Invalid worksheet range.');const a=xlsxAddress(parts[0],limits),b=xlsxAddress(parts[1]||parts[0],limits);if(a.row>b.row||a.col>b.col)xlsxFail('Reversed worksheet range.');return{startRow:a.row,endRow:b.row,startColumn:a.col,endColumn:b.col};}
function xlsxXml(bytes,name){let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{xlsxFail(`Workbook XML ${name} is not UTF-8. Save a standard XLSX copy.`);}if(/<!DOCTYPE|<!ENTITY/i.test(text))xlsxFail('Workbooks with XML entity declarations are not supported.');return text;}
// ExcelJS's SAX transforms compare literal qualified names, rather than their
// namespace URIs. Normalize names only; never replace prefixes inside values.
// The input/output namespace scopes are separate so a prefix rebound in one
// subtree cannot change how a following sibling is interpreted.
const xlsxNamespaces=new Map([
  ['http://schemas.openxmlformats.org/spreadsheetml/2006/main',''],
  ['http://schemas.openxmlformats.org/package/2006/relationships',''],
  ['http://schemas.openxmlformats.org/package/2006/content-types',''],
  ['http://schemas.openxmlformats.org/officeDocument/2006/extended-properties',''],
  ['http://schemas.openxmlformats.org/officeDocument/2006/custom-properties',''],
  ['http://schemas.openxmlformats.org/officeDocument/2006/relationships','r'],
  ['http://schemas.openxmlformats.org/package/2006/metadata/core-properties','cp'],
  ['http://purl.org/dc/elements/1.1/','dc'],
  ['http://purl.org/dc/terms/','dcterms'],
  ['http://purl.org/dc/dcmitype/','dcmitype'],
  ['http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes','vt'],
  ['http://www.w3.org/2001/XMLSchema-instance','xsi'],
  ['http://www.w3.org/XML/1998/namespace','xml'],
]);
const xlsxXmlToken=/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(?:"[^"]*"|'[^']*'|[^'">])*>/g;
const xlsxEscapeAttribute=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
const xlsxEscapeText=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function xlsxNormalizeXml(xml,name,limits){
  const initial=new Map([['xml','http://www.w3.org/XML/1998/namespace']]);
  const stack=[],foreign=new Map();let roots=0;
  const fail=()=>xlsxFail(`Workbook XML ${name} has unsupported or inconsistent namespace markup. Save a fresh XLSX copy.`,'XLSX_NAMESPACE');
  const normalized=xml.replace(xlsxXmlToken,token=>{
    if(token.startsWith('<?')||token.startsWith('<!--'))return token;
    // ExcelJS subscribes to SAX text events, not CDATA events. Equivalent
    // escaped text preserves the literal cell value in the parser-only copy.
    if(token.startsWith('<![CDATA['))return xlsxEscapeText(token.slice(9,-3));
    const tag=/^<(\/?)([^\s<>/=]+)([\s\S]*?)(\/?)>$/.exec(token);if(!tag)fail();
    const [,closing,originalName,tail,selfClosing]=tag;
    if(closing){const frame=stack.pop();if(!frame||frame.name!==originalName||tail.trim()||selfClosing)fail();return '</'+frame.outputName+tail+'>';}
    if(!stack.length&&++roots>1)fail();
    if(stack.length>=256)xlsxFail('Workbook XML nesting exceeds the inspection limit.','XLSX_LIMIT');
    const parent=stack.at(-1),inputNs=new Map(parent?.inputNs||initial),outputNs=new Map(parent?.outputNs||initial),attrs=[];
    let cursor=0;const names=new Set();
    for(const match of tail.matchAll(/(\s+)([^\s<>/=]+)(\s*=\s*)("[^"]*"|'[^']*')/g)){
      if(match.index!==cursor||names.has(match[2]))fail();cursor+=match[0].length;names.add(match[2]);
      const attr={space:match[1],name:match[2],equals:match[3],quoted:match[4]};attrs.push(attr);
      if(attr.name==='xmlns'||attr.name.startsWith('xmlns:')){
        const prefix=attr.name==='xmlns'?'':attr.name.slice(6),uri=xlsxEntity(attr.quoted.slice(1,-1));
        if(prefix==='xmlns'||(prefix==='xml'&&uri!==initial.get('xml'))||(!uri&&prefix))fail();
        inputNs.set(prefix,uri);outputNs.set(prefix,uri);
      }
    }
    if(tail.slice(cursor).trim())fail();
    const required=new Map();
    function canonical(qname,attribute=false){
      const parts=qname.split(':');if(parts.length>2||parts.some(p=>!p))fail();
      const prefix=parts.length===2?parts[0]:'',local=parts.at(-1);
      const uri=prefix?inputNs.get(prefix):(attribute?'':inputNs.get('')||'');if(uri===undefined)fail();
      if(!uri){if(!attribute)required.set('','');return local;}
      let target=xlsxNamespaces.get(uri);
      if(target===undefined||(attribute&&target==='')){
        if(!foreign.has(uri))foreign.set(uri,'reconcileForeign'+foreign.size);target=foreign.get(uri);
      }
      // A conflicting reserved alias can also occur inside QName-valued
      // metadata. Refuse that rare case rather than changing its meaning.
      if(target&&inputNs.has(target)&&inputNs.get(target)!==uri)fail();
      required.set(target,uri);return target?target+':'+local:local;
    }
    const outputName=canonical(originalName);
    for(const attr of attrs)if(attr.name!=='xmlns'&&!attr.name.startsWith('xmlns:'))attr.name=canonical(attr.name,true);
    if(new Set(attrs.map(a=>a.name)).size!==attrs.length)fail();
    for(const[prefix,uri]of required){
      if((outputNs.get(prefix)||'')===uri)continue;
      const declaration=prefix?'xmlns:'+prefix:'xmlns',existing=attrs.find(a=>a.name===declaration);
      if(existing)existing.quoted='"'+xlsxEscapeAttribute(uri)+'"';
      else attrs.push({space:' ',name:declaration,equals:'=',quoted:'"'+xlsxEscapeAttribute(uri)+'"'});
      outputNs.set(prefix,uri);
    }
    if(!selfClosing)stack.push({name:originalName,outputName,inputNs,outputNs});
    return '<'+outputName+attrs.map(a=>a.space+a.name+a.equals+a.quoted).join('')+tail.slice(cursor)+selfClosing+'>';
  });
  if(stack.length||roots!==1)fail();
  const bytes=new TextEncoder().encode(normalized);
  if(bytes.length>limits.maxEntryBytes)xlsxFail('Normalized workbook XML exceeds the entry inspection cap.','XLSX_EXPANSION');
  return bytes;
}
function xlsxNormalizeFiles(files,limits){
  const result=new Map();let total=0;
  for(const[name,data]of files){
    const bytes=/\.(xml|rels)$/i.test(name)?xlsxNormalizeXml(xlsxXml(data,name),name,limits):data;
    if((total+=bytes.length)>limits.maxExpandedBytes)xlsxFail('Normalized workbook XML exceeds the total inspection cap.','XLSX_EXPANSION');
    result.set(name,bytes);
  }
  return result;
}
function xlsxInspectionXml(xml){
  // Markup-like text in a comment/CDATA section is not a worksheet cell.
  // Only the inspection view is escaped; ExcelJS receives the unchanged text.
  return xml.replace(/<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>/g,(token,cdata)=>cdata===undefined?'':xlsxEscapeText(cdata));
}
function xlsxPreflight(files,limits) {
  const xmls=new Map(),sheetMeta=new Map();let cells=0,sheets=0;
  for(const[name,bytes]of files){
    if(/(?:^|\/)vbaProject\./i.test(name))xlsxFail('Macro-enabled workbooks are not supported.');
    if(!/\.(xml|rels)$/i.test(name))continue;const xml=xlsxInspectionXml(xlsxXml(bytes,name));xmls.set(name,xml);
    if(name==='[Content_Types].xml'&&/macroEnabled|vbaProject|sheet\.binary/i.test(xml))xlsxFail('Macros and binary Excel formats are not supported. Save a plain .xlsx copy.','XLSX_UNSUPPORTED');
    if(/xl\/worksheets\/[^/]+\.xml$/.test(name)){
      sheets++;if(sheets>limits.maxSheets)xlsxFail(`Workbook exceeds the ${limits.maxSheets}-worksheet inspection limit.`,'XLSX_LIMIT');
      const rawCells=new Map(),merges=[],rowNumbers=new Set();let rowCount=0,currentRow=null;
      for(const m of xml.matchAll(/<(row|c|col|mergeCell)\b(?:"[^"]*"|'[^']*'|[^'">])*>/g)){
        const attrs=xlsxAttrs(m[0]);
        if(m[1]==='row'){rowCount++;if(rowCount>limits.maxDocumentRows||!/^\d+$/.test(attrs.r||'')||Number(attrs.r)>limits.maxDocumentRows||Number(attrs.r)<1)xlsxFail('Workbook worksheet row count/index exceeds the inspection limit.','XLSX_CELL_LIMIT');currentRow=Number(attrs.r);if(rowNumbers.has(currentRow))xlsxFail('Workbook has duplicate worksheet row positions.');rowNumbers.add(currentRow);}
        if(m[1]==='col'&&(!/^\d+$/.test(attrs.max||'')||Number(attrs.max)>limits.maxDocumentColumns))xlsxFail('Workbook column formatting extends beyond the inspection limit. Export a narrower table.','XLSX_CELL_LIMIT');
        if(m[1]==='c'){cells++;if(cells>limits.maxCells)xlsxFail(`Workbook exceeds the ${limits.maxCells}-cell inspection limit.`,'XLSX_CELL_LIMIT');const address=xlsxAddress(attrs.r,limits);if(rawCells.has(attrs.r))xlsxFail('Workbook has duplicate cell addresses.');if(address.row!==currentRow)xlsxFail('Workbook cell address disagrees with its worksheet row.');rawCells.set(attrs.r,{type:attrs.t||'n'});}
        if(m[1]==='mergeCell'){const range=xlsxRange(attrs.ref||'',limits);if((range.endRow-range.startRow+1)*(range.endColumn-range.startColumn+1)>limits.maxCells)xlsxFail('Merged worksheet range exceeds the cell limit.','XLSX_CELL_LIMIT');merges.push(range);}
      }
      for(const m of xml.matchAll(/<c\b(?:"[^"]*"|'[^']*'|[^'">])*\/>|<c\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/c\s*>/g)){
        if(m[1]===undefined)continue;
        const attrs=xlsxAttrs(m[1]),record=rawCells.get(attrs.r);if(!record)continue;
        const value=/<v\b[^>]*>([^<]*)<\/v\s*>/.exec(m[2]);if(value)record.lexical=xlsxEntity(value[1]);
        if(/<f\b/.test(m[2]))record.formula=true;
      }
      sheetMeta.set(name,{rawCells,merges});
    }
    if(name==='xl/sharedStrings.xml'&&(xml.match(/<si\b/g)||[]).length>limits.maxCells)xlsxFail('Workbook shared-string count exceeds the inspection limit.','XLSX_CELL_LIMIT');
  }
  if(!sheets)xlsxFail('Workbook has no supported worksheet parts.');return {xmls,sheetMeta,cells};
}
function xlsxEntity(s){return s.replace(/&(?:amp|lt|gt|quot|apos);|&#(?:x[\da-f]+|\d+);/gi,x=>{const map={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"};if(map[x])return map[x];const n=x[2].toLowerCase()==='x'?parseInt(x.slice(3,-1),16):Number(x.slice(2,-1));return Number.isInteger(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):'';});}
function xlsxSheetPaths(xmls){
  const rels=new Map();for(const m of (xmls.get('xl/_rels/workbook.xml.rels')||'').matchAll(/<Relationship\b(?:"[^"]*"|'[^']*'|[^'">])*>/g)){const a=xlsxAttrs(m[0]);if(a.TargetMode==='External')continue;let path=xlsxEntity(a.Target||'');if(path.startsWith('/'))path=path.slice(1);else path='xl/'+path;const parts=[];for(const p of path.split('/')){if(p==='..')parts.pop();else if(p!=='.')parts.push(p);}rels.set(a.Id,parts.join('/'));}
  const result=new Map();for(const m of (xmls.get('xl/workbook.xml')||'').matchAll(/<sheet\b(?:"[^"]*"|'[^']*'|[^'">])*>/g)){const a=xlsxAttrs(m[0]);result.set(xlsxEntity(a.name||''),rels.get(a['r:id']));}return result;
}
function xlsxNumberDisplay(value,format) {
  const raw=String(value),fmt=format||'General';
  if(/[eE][+-]0/.test(fmt))return{display:raw,scientific:true,displayReliable:false};
  if(fmt==='General'||fmt==='@'||fmt==='0')return{display:raw,displayReliable:true};
  if(/^0+$/.test(fmt)&&Number.isSafeInteger(value)&&value>=0)return{display:raw.padStart(fmt.length,'0'),displayReliable:true};
  const literal=/^(?:"([^"]*)")?(0+)(?:"([^"]*)")?$/.exec(fmt);
  if(literal&&Number.isSafeInteger(value)&&value>=0)return{display:(literal[1]||'')+raw.padStart(literal[2].length,'0')+(literal[3]||''),displayReliable:true};
  return{display:raw,displayReliable:false};
}
function xlsxCell(cell,original={}) {
  let value=cell.value,formula=null,type='s';
  if(value&&typeof value==='object'&&('formula'in value||'sharedFormula'in value)){formula=value.formula||`Shared formula from ${value.sharedFormula}`;value=Object.prototype.hasOwnProperty.call(value,'result')?value.result:null;}
  else if(original.formula)formula='Formula recorded in source workbook';
  if(value===null||value===undefined)return{value:'',meta:{type:'s',raw:null,display:'',formula}};
  if(typeof value==='number'){
    const digits=String(original.lexical??value).replace(/^[+-]/,'').split(/[eE]/)[0].replace('.','').replace(/^0+/,'').replace(/0+$/,'').length;
    const display=xlsxNumberDisplay(value,cell.numFmt),unsafeNumeric=!Number.isFinite(value)||digits>15||(Number.isInteger(value)&&!Number.isSafeInteger(value));
    return{value:String(value),meta:{type:'n',raw:value,formula,numberFormat:cell.numFmt||'General',sourceNumericText:original.lexical??null,unsafeNumeric,...display}};
  }
  if(value instanceof Date||Object.prototype.toString.call(value)==='[object Date]'){type='d';value=isNaN(value.getTime())?'Invalid date':value.toISOString();}
  else if(typeof value==='boolean'){type='b';value=value?'TRUE':'FALSE';}
  else if(typeof value==='object'){if(value.error){type='e';value=value.error;}else if(value.richText)value=value.richText.map(part=>part.text||'').join('');else if(Object.prototype.hasOwnProperty.call(value,'text'))value=String(value.text);else{type='o';value=String(value);}}
  const text=String(value);return{value:text,meta:{type,raw:text,display:text,formula}};
}
export async function readBoundedXlsx(bytes,limits) {
  const entries=xlsxReadZip(bytes,limits),files=new Map();let expandedBytes=0;
  for(const entry of entries){const data=await xlsxInflate(bytes,entry,limits.maxEntryBytes);expandedBytes+=data.length;if(expandedBytes>limits.maxExpandedBytes)xlsxFail('Workbook exceeds the expanded byte cap.','XLSX_EXPANSION');if(xlsxCrc(data)!==entry.crc)xlsxFail('Workbook ZIP checksum failed. Download/export a fresh copy.','XLSX_CRC');files.set(entry.name,data);}
  const parserFiles=xlsxNormalizeFiles(files,limits);
  const {xmls,sheetMeta}=xlsxPreflight(parserFiles,limits),paths=xlsxSheetPaths(xmls),ExcelLibrary=globalThis.ExcelJS;
  if(!ExcelLibrary?.Workbook)xlsxFail('The bundled XLSX parser is missing. Re-download the complete Reconcile app.','XLSX_PARSER');
  const workbook=new ExcelLibrary.Workbook();
  try{await workbook.xlsx.load(xlsxPackStored(parserFiles),{ignoreNodes:['mergeCells','dataValidations','conditionalFormatting','drawing','legacyDrawing','picture','extLst']});}
  catch(error){xlsxFail(`The workbook could not be parsed. Save a plain XLSX copy with values. ${String(error.message||error).slice(0,180)}`);}
  const sheets=[],warnings=[];
  if(workbook.worksheets.length>limits.maxSheets)xlsxFail('Workbook worksheet count exceeds the inspection limit.','XLSX_LIMIT');
  for(const sheet of workbook.worksheets){
    const meta=sheetMeta.get(paths.get(sheet.name));if(!meta)xlsxFail(`Cannot establish original worksheet provenance for ${sheet.name}. Save a standard XLSX copy.`);const rows=[];
    sheet.eachRow({includeEmpty:false},row=>{const values=[],cells=[];
      row.eachCell({includeEmpty:false},(cell,column)=>{if(row.number>limits.maxDocumentRows||column>limits.maxDocumentColumns)xlsxFail('Workbook cell position exceeds the inspection limit.','XLSX_CELL_LIMIT');const item=xlsxCell(cell,meta.rawCells.get(cell.address));values[column-1]=item.value;cells[column-1]=item.meta;});
      if(values.length){for(let i=0;i<values.length;i++)if(values[i]===undefined)values[i]='';rows.push({line:row.number,values,cells});}
    });
    if(sheet.state!=='visible')warnings.push(`Worksheet ${JSON.stringify(sheet.name)} is hidden; it remains available for explicit selection.`);
    if(meta.merges.length)warnings.push(`Worksheet ${JSON.stringify(sheet.name)} contains merged cells. Choose a table range outside those cells or unmerge a copy.`);
    sheets.push({name:sheet.name,hidden:sheet.state!=='visible',rows,metadata:{mergedRanges:meta.merges,worksheetPart:paths.get(sheet.name)}});
  }
  warnings.push('Workbook formulas are not calculated. Mapped formulas require an explicit choice to use stored results.');
  return {sheets,warnings,expandedBytes};
}
