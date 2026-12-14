import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { readStoredZip } from './zip-helper.mjs';
import {parseCsv} from '../source/engine.js';

// Execute each configured edition's actual vendor/app scripts using a small
// DOM double. A distributed source package contains only its own HTML and a
// restricted build-config; testing it must never generate the other edition.
// These checks do not establish native layout, file:// or OS compatibility.
const buildConfig=JSON.parse(await readFile(new URL('../build-config.json',import.meta.url),'utf8'));
assert.ok(Array.isArray(buildConfig.editions)&&buildConfig.editions.length>0,'At least one packaged edition must be configured');
assert.ok(buildConfig.editions.every(e=>['full','free-browser-trial'].includes(e)),'Unknown packaged edition');
const editionNames=[...new Set(buildConfig.editions.map(e=>e==='full'?'full':'trial'))];
const defaultEdition=editionNames.includes('full')?'full':'trial';
const defaultRowLimit=defaultEdition==='full'?10000:25;
// A coordination-safe source check can exercise an unbuilt patch in memory.
// Default runs still execute the delivered HTML exactly as packaged. This
// opt-in mode writes no HTML/ZIP and is not a substitute for the release gate.
const sourceMode=process.env.RECONCILE_TEST_SOURCE==='1';
const sourceFiles=['engine.js','xlsx-reader.js','importer.js','context-review.js','import-review.js','reference-sample.js','import-ui.js','reference-sample-ui.js','app.js'];
const sourceBody=sourceMode?(await Promise.all(sourceFiles.map(name=>readFile(new URL('../source/'+name,import.meta.url),'utf8')))).map(code=>code.replace(/^import [^\n]+;\n/gm,'').replace(/^export /gm,'')).join('\n\n'):null;
const sourceSamples=sourceMode?Object.fromEntries(await Promise.all(['invoices','payments'].map(async name=>[name,await readFile(new URL('../samples/'+name+'.csv',import.meta.url),'utf8')]))):null;
const editions=Object.fromEntries(await Promise.all(editionNames.map(async edition=>{
  const path=edition==='full'?'../Reconcile.html':'../index.html';
  const html=await readFile(new URL(path,import.meta.url),'utf8');
  const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>\s*([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  const config=JSON.parse(/const EDITION_CONFIG = Object\.freeze\((\{[^\n]+\})\);/.exec(scripts[1])[1]);
  if(sourceMode){
    config.version=/const SMART_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(sourceBody)[1];
    scripts[1]="(function(){\n'use strict';\nconst EDITION_CONFIG=Object.freeze("+JSON.stringify(config)+");\nconst SAMPLE_CSV=Object.freeze("+JSON.stringify(sourceSamples)+");\n"+sourceBody+'\n})();';
  }
  return [edition,{html,scripts,config}];
})));
const applicationVersion=editions[defaultEdition].config.version;
const expectedSampleCsv=await readFile(new URL('../samples/expected-report-v1.3.0.csv',import.meta.url));
const expectedSampleMetadata=JSON.parse(await readFile(new URL('../samples/expected-review-details-v1.3.0.json',import.meta.url),'utf8'));
const previousSampleCsv=await readFile(new URL('../samples/expected-report-v1.2.0.csv',import.meta.url));
const previousSampleMetadata=JSON.parse(await readFile(new URL('../samples/expected-review-details-v1.2.2.json',import.meta.url),'utf8'));

function harness(edition=defaultEdition){
  assert.ok(editions[edition],'Edition must be present in this source package: '+edition);
  const {html,scripts}=editions[edition];
  const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
  const elements=new Map(),blobs=new Map(),downloads=[],networkCalls=[],groups=new Map();
  function element(id){
    if(!elements.has(id)){
      let inner='';
      elements.set(id,{
        id,textContent:'',value:'',hidden:false,disabled:false,checked:false,style:{},dataset:{},listeners:{},open:false,
        get innerHTML(){return inner;},
        set innerHTML(value){
          inner=String(value);
          // A browser selects the marked option, or first option, on population.
          const opts=[...inner.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)];
          if(opts.length){const chosen=opts.find(m=>/\bselected\b/.test(m[1]))||opts[0];this.value=/\bvalue="([^"]*)"/.exec(chosen[1])?.[1]||chosen[2];}
        },
        classList:{add(){},remove(){},toggle(){}},addEventListener(type,fn){this.listeners[type]=fn;},
        setAttribute(){},scrollIntoView(){},focus(){},click(){return this.listeners.click?.();},
        showModal(){this.open=true;},close(){this.open=false;},
      });
    }
    return elements.get(id);
  }
  for(const attr of ['paste','upload'])groups.set('[data-'+attr+']',['left','right'].map(side=>{const el=element(attr+'-'+side);el.dataset[attr]=side;return el;}));
  groups.set('[data-filter]',['review','all','matched'].map(filter=>{const el=element('filter-'+filter);el.dataset.filter=filter;return el;}));
  groups.set('[data-close]',[]);groups.set('[data-row-limit]',[element('test-row-limit')]);
  const blocked=(...args)=>{networkCalls.push(args);throw new Error('Unexpected network access');};
  const context=vm.createContext({
    BigInt,TextDecoder,TextEncoder,Blob,Buffer,ArrayBuffer,Uint8Array,Uint16Array,Uint32Array,Int8Array,Int16Array,Int32Array,Float32Array,Float64Array,DataView,
    DecompressionStream,ReadableStream,TransformStream,structuredClone,
    URL:{createObjectURL(blob){const url='blob:test/'+blobs.size;blobs.set(url,blob);return url;},revokeObjectURL(){}},
    setTimeout(fn,delay,...args){const timer=setTimeout(fn,delay,...args);timer.unref?.();return timer;},clearTimeout,setImmediate,clearImmediate,
    fetch:blocked,XMLHttpRequest:blocked,WebSocket:blocked,EventSource:blocked,matchMedia:()=>({matches:true}),
    document:{
      title:'',getElementById(id){assert.ok(ids.has(id),'Missing document element '+id);return element(id);},
      querySelectorAll(selector){assert.ok(groups.has(selector),'Unexpected selector '+selector);return groups.get(selector);},
      createElement(tag){assert.equal(tag,'a');return{href:'',download:'',click(){downloads.push({name:this.download,blob:blobs.get(this.href)});}};},
    },
  });
  context.window=context;context.self=context;
  scripts.forEach((script,i)=>vm.runInContext(script,context,{timeout:5000,filename:edition+'-inline-'+i+'.js'}));
  const click=id=>element(id).listeners.click?.();
  const paste=async(side,text)=>{click('paste-'+side);element('paste-text').value=text;await click('paste-confirm');};
  const mapping=(side,role,value)=>element('mapping').listeners.change({target:{dataset:{side,role},value:String(value)}});
  const currency=(side,value)=>element('mapping').listeners.change({target:{dataset:{default:side},value}});
  const upload=(side,name,bytes)=>element(side+'-file').listeners.change({target:{files:[{name,size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}]}});
  const batch=files=>element('batch-files').listeners.change({target:{files,value:'selected'}});
  const pendingBatch=name=>{
    let done;const waiting=new Promise(resolve=>{done=resolve;});
    const reading=batch([{name,size:128,arrayBuffer:()=>waiting}]);
    return{reading,finish(text){done(new TextEncoder().encode(text).buffer);}};
  };
  const pendingUpload=(side,name='pending.csv')=>{
    let done;const waiting=new Promise(resolve=>{done=resolve;});
    const reading=element(side+'-file').listeners.change({target:{files:[{name,size:50,arrayBuffer:()=>waiting}]}});
    return{reading,finish(text){done(new TextEncoder().encode(text).buffer);}};
  };
  return{element,click,paste,mapping,currency,upload,batch,pendingBatch,pendingUpload,downloads,networkCalls,context};
}
const field=(csv,row,name)=>row.values[csv.headers.indexOf(name)];
const diagnostic=app=>JSON.stringify(Object.fromEntries(['feedback','left-row-count','right-row-count','import-issue','import-error','paste-error'].map(id=>[id,app.element(id).textContent])));
async function exported(app,index=app.downloads.length-1){return parseCsv(await app.downloads[index].blob.text());}
async function bundle(app,index=app.downloads.length-1){const files=readStoredZip(await app.downloads[index].blob.arrayBuffer());return{files,metadata:JSON.parse(files.get('reconcile-review-details.json')),csv:parseCsv(files.get('reconcile-evidence-report.csv').toString())};}
const csvRows=n=>'Invoice ID,Amount,Currency\n'+Array.from({length:n},(_,i)=>'I'+i+',10.00,USD').join('\n');
const batchInvoices='Invoice ID,Amount,Currency\nSEQ-1,920.00,USD\nSEQ-2,12.50,USD';
const batchPayments='Invoice ID,Amount,Currency\nSEQ-1,900.00,USD\nSEQ-2,12.50,USD';
const batchFile=(name,data)=>{
  const bytes=typeof data==='string'?new TextEncoder().encode(data):data;
  return{name,size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
};

if(editions.trial){
  test('row-limit offer: trial opens the purchase path at 26 rows and clears it when the range fits',async()=>{
    const app=harness('trial');
    assert.equal(app.element('import-limit-offer').hidden,true);
    await app.batch([batchFile('invoices.csv',csvRows(26))]);
    assert.equal(app.element('import-dialog').open,true,diagnostic(app));
    assert.equal(app.element('import-limit-offer').hidden,false);
    assert.equal(app.element('import-apply').disabled,true);
    assert.equal(app.element('left-row-count').textContent,'No file','Oversized input must not load partially');
    app.element('import-end').value='26';app.element('import-end').listeners.change();
    assert.equal(app.element('import-limit-offer').hidden,true);
    assert.equal(app.element('import-apply').disabled,false);
    assert.equal(app.element('import-issue').hidden,true,'A valid smaller range must not retain the initial 26-row failure');
    assert.equal(app.element('import-issue').textContent,'');
    app.click('import-apply');
    assert.equal(app.element('left-row-count').textContent,'25 rows');
    assert.equal(app.element('import-dialog').open,false);
    assert.equal(app.element('import-limit-offer').hidden,true);
    app.click('left-import-button');
    assert.equal(app.element('import-limit-offer').hidden,true,'Reopened valid settings must not inherit the previous offer');
  });

  test('row-limit offer: 10000 selected rows qualify but 10001 do not imply a paid resolution',async()=>{
    const app=harness('trial');
    await app.batch([batchFile('invoices.csv',csvRows(10001))]);
    assert.equal(app.element('import-dialog').open,true,diagnostic(app));
    assert.match(app.element('import-error').textContent,/10001/);
    assert.equal(app.element('import-limit-offer').hidden,true);
    app.element('import-end').value='10001';app.element('import-end').listeners.change();
    assert.match(app.element('import-error').textContent,/10000/);
    assert.equal(app.element('import-limit-offer').hidden,false);
    assert.equal(app.element('import-apply').disabled,true);
    app.element('import-end').value='10002';app.element('import-end').listeners.change();
    assert.equal(app.element('import-limit-offer').hidden,true);
    assert.equal(app.element('left-row-count').textContent,'No file');
  });

  test('row-limit offer: an unrelated range or header error clears the prior purchase callout',async()=>{
    const app=harness('trial');
    await app.batch([batchFile('invoices.csv',csvRows(26))]);
    assert.equal(app.element('import-limit-offer').hidden,false);
    app.element('import-first-column').value='0';app.element('import-first-column').listeners.change();
    assert.equal(app.element('import-error').hidden,false);
    assert.equal(app.element('import-limit-offer').hidden,true);
    assert.equal(app.element('import-apply').disabled,true);
    app.click('import-cancel');
    await app.batch([batchFile('bad-headers.csv',csvRows(26).replace('Invoice ID,Amount,Currency','Invoice ID,Amount,Amount'))]);
    assert.equal(app.element('import-dialog').open,true,diagnostic(app));
    assert.match(app.element('import-error').textContent,/duplicate/i);
    assert.equal(app.element('import-limit-offer').hidden,true,'An oversized input with HEADER_INVALID must not show the row-limit offer');
  });

  test('row-limit offer: Cancel, native dismissal and Clear files reset the visible notice',async()=>{
    const app=harness('trial');
    const reopen=async()=>{
      await app.batch([batchFile('invoices.csv',csvRows(26))]);
      assert.equal(app.element('import-limit-offer').hidden,false);
    };
    await reopen();app.click('import-cancel');
    assert.equal(app.element('import-limit-offer').hidden,true);
    assert.equal(app.element('import-dialog').open,false);
    await reopen();app.element('import-dialog').listeners.cancel();app.element('import-dialog').close();app.element('import-dialog').listeners.close();
    assert.equal(app.element('import-limit-offer').hidden,true);
    await reopen();app.element('import-dialog').close();app.element('import-dialog').listeners.close();
    assert.equal(app.element('import-limit-offer').hidden,true,'A native close event must hide the notice even without the Cancel button');
    app.click('reset-button');
    await reopen();app.click('reset-button');
    assert.equal(app.element('import-dialog').open,false);
    assert.equal(app.element('import-limit-offer').hidden,true);
    await app.batch([batchFile('small-invoices.csv',csvRows(2))]);app.click('left-import-button');
    assert.equal(app.element('import-limit-offer').hidden,true);
    assert.equal(app.element('import-apply').disabled,false);
  });

  test('row-limit offer: the next pending source is evaluated afresh and ignores the prior close event',async()=>{
    const app=harness('trial');
    await app.batch([batchFile('invoices.csv',csvRows(26)),batchFile('payments.csv',csvRows(27))]);
    assert.equal(app.element('import-filename').textContent,'invoices.csv');
    assert.equal(app.element('import-limit-offer').hidden,false);
    app.click('import-cancel');
    assert.equal(app.element('import-filename').textContent,'payments.csv');
    assert.equal(app.element('import-dialog').open,true);
    assert.equal(app.element('import-limit-offer').hidden,false);
    app.element('import-dialog').listeners.close();
    assert.equal(app.element('import-limit-offer').hidden,false,'A queued close event from the prior dialog must not hide a current eligible notice');
    app.element('import-end').value='26';app.element('import-end').listeners.change();
    assert.equal(app.element('import-limit-offer').hidden,true);
    app.click('import-cancel');
    await app.batch([batchFile('invoices.csv',csvRows(26)),batchFile('payments.csv',csvRows(1).replace('Invoice ID','Unrecognized key'))]);
    app.click('import-cancel');
    assert.equal(app.element('import-filename').textContent,'payments.csv');
    assert.equal(app.element('import-limit-offer').hidden,true,'A table-choice dialog for a different small source must not inherit the prior row-limit offer');
  });

  test('row-limit offer: delimiter re-read hides stale eligibility before a new parse failure',async()=>{
    const app=harness('trial');
    await app.batch([batchFile('invoices.csv',csvRows(26).replaceAll(',10.00,',',"10.00",'))]);
    assert.equal(app.element('import-limit-offer').hidden,false);
    app.element('import-delimiter').value=';';
    const reading=app.element('import-delimiter').listeners.change();
    assert.equal(app.element('import-limit-offer').hidden,true,'The old offer must disappear during the asynchronous re-read');
    await reading;
    assert.equal(app.element('import-error').hidden,false);
    assert.equal(app.element('import-limit-offer').hidden,true);
    assert.equal(app.element('import-apply').disabled,true);
    assert.deepEqual(app.networkCalls,[]);
  });
}

if(editions.full)test('row-limit offer: the full edition never shows an upgrade offer, including its own row-limit error',async()=>{
  const app=harness('full');
  assert.equal(app.element('import-limit-offer').hidden,true);
  await app.batch([batchFile('invoices.csv',csvRows(26))]);
  assert.equal(app.element('left-row-count').textContent,'26 rows');
  app.click('left-import-button');
  assert.equal(app.element('import-limit-offer').hidden,true);
  app.click('import-cancel');
  await app.upload('left','oversized.csv',new TextEncoder().encode(csvRows(10001)));
  assert.equal(app.element('import-dialog').open,true);
  assert.equal(app.element('import-apply').disabled,true);
  assert.equal(app.element('import-limit-offer').hidden,true);
  assert.equal(app.element('left-row-count').textContent,'26 rows');
});

test('row-limit offer: the link is inside the modal, explicit and separate from any automatic request',()=>{
  const html=editions[defaultEdition].html;
  const dialog=/<dialog id="import-dialog"[\s\S]*?<\/dialog>/.exec(html)?.[0];
  const offer=/<aside id="import-limit-offer"[^>]*hidden[^>]*>[\s\S]*?<\/aside>/.exec(dialog)?.[0];
  assert.ok(offer,'The initially hidden offer must be inside the blocking modal');
  const href=/href="([^"]+)"/.exec(offer)?.[1];
  assert.equal(href,'https://idiego612.itch.io/reconcile-csv-review/purchase');
  assert.match(offer,/target="_blank" rel="noopener noreferrer"/);
  assert.match(offer,/other import checks still apply/);
  assert.match(offer,/free Apache-2\.0 source and its row cap remain editable/);
  const app=harness();assert.deepEqual(app.networkCalls,[]);
});

async function workbook(app){
  // Independent openpyxl parser fixtures live in the importer tests. This
  // in-memory fixture exercises bundled UI dispatch and worksheet provenance.
  const result=await vm.runInContext(`(async()=>{
    const book=new ExcelJS.Workbook();
    book.addWorksheet('Invoices').addRows([['Invoice ID','Amount','Currency','Note'],['INV-1003',920,'USD','Original invoice'],['INV-1004',315,'USD','Invoice only']]);
    book.addWorksheet('Payments').addRows([['Invoice ID','Amount','Currency','Note'],['INV-1003',900,'USD','Original payment'],['INV-1005',50,'USD','Payment only']]);
    return book.xlsx.writeBuffer();
  })()`,app.context);
  return new Uint8Array(result);
}

for(const edition of editionNames){
  test(edition+': successive main-picker selections retain the first file and export both sources',async()=>{
    const app=harness(edition);
    await app.batch([batchFile('invoices.csv',batchInvoices)]);
    assert.equal(app.element('left-name').textContent,'invoices.csv');
    assert.equal(app.element('right-row-count').textContent,'No file');
    await app.batch([batchFile('payments.csv',batchPayments)]);
    assert.equal(app.element('left-name').textContent,'invoices.csv');
    assert.equal(app.element('right-name').textContent,'payments.csv');
    assert.equal(app.element('metric-rows').textContent,'4 / 4',diagnostic(app));
    assert.equal(app.element('metric-matched').textContent,'1');
    assert.equal(app.element('metric-exceptions').textContent,'1');
    assert.equal(app.element('metric-delta').textContent,'−$20.00');
    app.click('bundle-button');const{csv,metadata}=await bundle(app);
    assert.equal(metadata.sourceFiles.left.name,'invoices.csv');
    assert.equal(metadata.sourceFiles.right.name,'payments.csv');
    assert.deepEqual(csv.rows.filter(r=>field(csv,r,'side')==='left').map(r=>field(csv,r,'source_amount')),['920.00','12.50']);
    assert.deepEqual(csv.rows.filter(r=>field(csv,r,'side')==='right').map(r=>field(csv,r,'source_amount')),['900.00','12.50']);
    assert.equal(metadata.applicationVersion,applicationVersion);
    assert.equal(metadata.csvExport.reportFormatVersion,'1.3.0');
    assert.equal(metadata.editionLimits.dataRowsPerSource,edition==='trial'?25:10000);
    const rightFirst=harness(edition);
    await rightFirst.upload('right','payments.csv',new TextEncoder().encode(batchPayments));
    await rightFirst.batch([batchFile('invoices.csv',batchInvoices)]);
    assert.equal(rightFirst.element('left-name').textContent,'invoices.csv');
    assert.equal(rightFirst.element('right-name').textContent,'payments.csv');
    assert.equal(rightFirst.element('metric-delta').textContent,'−$20.00');
  });
  test(edition+': a third main-picker file preserves a completed review while explicit replacement still works',async()=>{
    const app=harness(edition);
    await app.batch([batchFile('invoices.csv',batchInvoices),batchFile('payments.csv',batchPayments)]);
    app.click('bundle-button');const before=Buffer.from(await app.downloads.at(-1).blob.arrayBuffer());
    let readCount=0;
    await app.batch([{name:'accidental-third.csv',size:40,arrayBuffer:async()=>{readCount++;return new TextEncoder().encode('id,amount,currency\nOTHER,999,USD').buffer;}}]);
    assert.equal(readCount,0);
    assert.equal(app.element('left-name').textContent,'invoices.csv');
    assert.equal(app.element('right-name').textContent,'payments.csv');
    assert.equal(app.element('metric-rows').textContent,'4 / 4');
    assert.equal(app.element('bundle-button').disabled,false);
    assert.match(app.element('feedback').textContent,/Choose file.*Invoice records.*Payment records/);
    app.click('bundle-button');assert.deepEqual(Buffer.from(await app.downloads.at(-1).blob.arrayBuffer()),before);
    await app.upload('left','replacement-invoices.csv',new TextEncoder().encode(batchPayments));
    assert.equal(app.element('left-name').textContent,'replacement-invoices.csv');
    assert.equal(app.element('right-name').textContent,'payments.csv');
    assert.equal(app.element('metric-matched').textContent,'2');
  });
  for(const finishFirst of ['invoice','payment'])test(edition+': main-picker in-flight files keep their slots when '+finishFirst+' completes first',async()=>{
    for(const startWithSample of [false,true]){
      const app=harness(edition);if(startWithSample)app.click('sample-button');
      const invoice=app.pendingBatch('invoices.csv'),payment=app.pendingBatch('payments.csv');
      let thirdReads=0;
      await app.batch([{name:'third.csv',size:1,arrayBuffer:async()=>{thirdReads++;return new ArrayBuffer(1);}}]);
      assert.equal(thirdReads,0,'A pending read reserves its source even before rows are committed');
      if(finishFirst==='invoice'){
        invoice.finish(batchInvoices);await invoice.reading;
        payment.finish(batchPayments);await payment.reading;
      }else{
        payment.finish(batchPayments);await payment.reading;
        invoice.finish(batchInvoices);await invoice.reading;
      }
      assert.equal(app.element('left-name').textContent,'invoices.csv');
      assert.equal(app.element('right-name').textContent,'payments.csv');
      assert.equal(app.element('metric-rows').textContent,'4 / 4',diagnostic(app));
      assert.equal(app.element('metric-delta').textContent,'−$20.00');
      assert.equal(app.element('sample-banner').hidden,true);
    }
  });
  test(edition+': a main-picker table awaiting confirmation keeps its slot and retains its original values',async()=>{
    const app=harness(edition);
    await app.batch([batchFile('unrecognized-invoices.csv','Key,Expected,CCY\nSEQ-1,920.00,USD\nSEQ-2,12.50,USD')]);
    assert.equal(app.element('import-dialog').open,true,diagnostic(app));
    assert.equal(app.element('left-row-count').textContent,'No file');
    await app.batch([batchFile('payments.csv',batchPayments)]);
    assert.equal(app.element('import-filename').textContent,'unrecognized-invoices.csv');
    assert.equal(app.element('right-name').textContent,'payments.csv');
    app.click('import-apply');app.mapping('left','id',0);app.mapping('left','amount',1);app.mapping('left','currency',2);
    assert.equal(app.element('left-name').textContent,'unrecognized-invoices.csv');
    assert.equal(app.element('metric-rows').textContent,'4 / 4',diagnostic(app));
    assert.equal(app.element('metric-delta').textContent,'−$20.00');
    app.click('bundle-button');const{csv}=await bundle(app);
    assert.deepEqual(csv.rows.filter(r=>field(csv,r,'side')==='left').map(r=>field(csv,r,'source_amount')),['920.00','12.50']);
  });
  test(edition+': a failed second main-picker import leaves the invoice available for a valid retry',async()=>{
    const app=harness(edition);await app.batch([batchFile('invoices.csv',batchInvoices)]);
    await app.batch([batchFile('broken-payments.csv','Invoice ID,Amount,Currency\n"unterminated')]);
    assert.equal(app.element('left-name').textContent,'invoices.csv');
    assert.equal(app.element('right-row-count').textContent,'No file');
    assert.equal(app.element('bundle-button').disabled,true);
    await app.batch([batchFile('payments.csv',batchPayments)]);
    assert.equal(app.element('left-name').textContent,'invoices.csv');
    assert.equal(app.element('right-name').textContent,'payments.csv');
    assert.equal(app.element('metric-rows').textContent,'4 / 4',diagnostic(app));
  });
  test(edition+': main-picker own records replace a fictional sample without retaining its opposite side',async()=>{
    const app=harness(edition);app.click('sample-button');
    await app.batch([batchFile('invoices.csv',batchInvoices)]);
    assert.equal(app.element('left-name').textContent,'invoices.csv');
    assert.equal(app.element('right-row-count').textContent,'No file');
    assert.equal(app.element('sample-banner').hidden,true);
    assert.equal(app.element('bundle-button').disabled,true);
    await app.batch([batchFile('payments.csv',batchPayments)]);
    assert.equal(app.element('metric-rows').textContent,'4 / 4');
    assert.equal(app.element('metric-delta').textContent,'−$20.00');
  });
  test(edition+': a two-file main-picker selection still assigns filenames and intentionally replaces the pair',async()=>{
    const app=harness(edition);await app.batch([batchFile('old-invoices.csv',batchPayments)]);await app.batch([batchFile('old-payments.csv',batchPayments)]);
    await app.batch([batchFile('new-payments.csv',batchPayments),batchFile('new-invoices.csv',batchInvoices)]);
    assert.equal(app.element('left-name').textContent,'new-invoices.csv');
    assert.equal(app.element('right-name').textContent,'new-payments.csv');
    assert.equal(app.element('metric-rows').textContent,'4 / 4');
    assert.equal(app.element('metric-delta').textContent,'−$20.00');
  });
  test(edition+': filename priority keeps exclusive source roles and exported amounts in either selection order',async()=>{
    for(const [invoiceName,paymentName] of [['invoices.csv','invoice-payments.csv'],['invoices-received.csv','payments.csv']]){
      for(const invoiceFirst of [false,true]){
        const app=harness(edition);
        const invoice=batchFile(invoiceName,batchInvoices),payment=batchFile(paymentName,batchPayments);
        await app.batch(invoiceFirst?[invoice,payment]:[payment,invoice]);
        assert.equal(app.element('left-name').textContent,invoiceName);
        assert.equal(app.element('right-name').textContent,paymentName);
        assert.equal(app.element('metric-rows').textContent,'4 / 4',diagnostic(app));
        assert.equal(app.element('metric-delta').textContent,'−$20.00');
        app.click('bundle-button');const{csv,metadata}=await bundle(app);
        const invoiceRow=csv.rows.find(row=>field(csv,row,'source_reference')==='SEQ-1'&&field(csv,row,'side')==='left');
        const paymentRow=csv.rows.find(row=>field(csv,row,'source_reference')==='SEQ-1'&&field(csv,row,'side')==='right');
        assert.equal(field(csv,invoiceRow,'source_name'),invoiceName);
        assert.equal(field(csv,invoiceRow,'source_amount'),'920.00');
        assert.equal(field(csv,paymentRow,'source_name'),paymentName);
        assert.equal(field(csv,paymentRow,'source_amount'),'900.00');
        assert.equal(metadata.sourceFiles.left.name,invoiceName);
        assert.equal(metadata.sourceFiles.right.name,paymentName);
        assert.equal(metadata.summary.amountMismatchDeltaByCurrency.USD,'-2000');
        assert.deepEqual(metadata.summary.sourceRows,{left:2,right:2});
        assert.equal(metadata.applicationVersion,applicationVersion);
        assert.equal(metadata.csvExport.reportFormatVersion,'1.3.0');
        assert.equal(metadata.editionLimits.dataRowsPerSource,edition==='trial'?25:10000);
      }
    }
  });
  test(edition+': filename priority preserves the existing fallback when no unique exclusive role exists',async()=>{
    for(const names of [['invoice-payments-a.csv','invoice-payments-b.csv'],['export-a.csv','export-b.csv'],['invoices-a.csv','invoices-b.csv'],['payments-a.csv','payments-b.csv'],['invoice-payments.csv','export.csv'],['export.csv','invoice-payments.csv']]){
      const app=harness(edition);
      await app.batch([batchFile(names[0],batchInvoices),batchFile(names[1],batchPayments)]);
      const left=names[0].startsWith('payments-')||names[1]==='invoice-payments.csv'?1:0;
      assert.equal(app.element('left-name').textContent,names[left]);
      assert.equal(app.element('right-name').textContent,names[1-left]);
      assert.equal(app.element('metric-rows').textContent,'4 / 4',diagnostic(app));
      assert.equal(app.element('metric-delta').textContent,left===0?'−$20.00':'+$20.00');
    }
  });
  test(edition+': a single two-sheet workbook from the main picker still fills both empty sources',async()=>{
    const app=harness(edition);await app.batch([batchFile('month-end.xlsx',await workbook(app))]);
    assert.equal(app.element('left-name').textContent,'month-end.xlsx');
    assert.equal(app.element('right-name').textContent,'month-end.xlsx');
    assert.match(app.element('left-detail').textContent,/Invoices/);
    assert.match(app.element('right-detail').textContent,/Payments/);
    assert.equal(app.element('metric-rows').textContent,'4 / 4',diagnostic(app));
    assert.equal(app.element('metric-delta').textContent,'−$20.00');
    app.click('bundle-button');const{csv,metadata}=await bundle(app);
    assert.equal(metadata.sourceFiles.left.provenance.sheetName,'Invoices');
    assert.equal(metadata.sourceFiles.right.provenance.sheetName,'Payments');
    assert.equal(csv.rows.length,4);
  });
  test(edition+': namespace-prefixed workbook auto-compares and exports every original row',async()=>{
    const app=harness(edition),bytes=new Uint8Array(await readFile(new URL('./fixtures/namespace-prefixed-two-tables.xlsx',import.meta.url)));
    await app.upload('left','namespace-prefixed-two-tables.xlsx',bytes);
    assert.equal(app.element('metric-rows').textContent,'4 / 4',diagnostic(app));
    assert.equal(app.element('metric-matched').textContent,'1');assert.equal(app.element('metric-exceptions').textContent,'1');
    assert.equal(app.element('metric-delta').textContent,'−$20.00');app.click('bundle-button');
    const{csv,metadata}=await bundle(app);assert.equal(csv.rows.length,4);
    assert.deepEqual(csv.rows.filter(r=>field(csv,r,'side')==='left').map(r=>field(csv,r,'source_row')).sort(),['4','5']);
    assert.deepEqual(csv.rows.filter(r=>field(csv,r,'side')==='right').map(r=>field(csv,r,'source_row')).sort(),['2','3']);
    assert.equal(metadata.sourceFiles.left.provenance.sheetName,'Invoices');assert.equal(metadata.sourceFiles.right.provenance.sheetName,'Payments');
    assert.equal(metadata.editionLimits.dataRowsPerSource,edition==='trial'?25:10000);assert.deepEqual(app.networkCalls,[]);
  });
  test(edition+': standalone local vendor/app, CSP and no external resources',()=>{
    const {html,scripts}=editions[edition];assert.equal(scripts.length,2);
    assert.doesNotMatch(html,/<(?:script|link|img|iframe)[^>]+(?:src|href)="(?!#)/i);
    assert.doesNotMatch(scripts[1],/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\s*\(|^\s*import\s+[{'"]|^\s*import\s+\*/m);
    assert.doesNotMatch(html,/aiConfig|appCheckSiteKey|firebaseConfig|reconcile-1edb9|ai-button|ai-mode/);
    assert.ok(/connect-src 'none'/.test(html));assert.ok(/Apache License/.test(html));assert.ok(/ExcelJS/.test(html));assert.ok(/id="batch-upload-button"/.test(html));
  });
  test(edition+': empty startup and explicitly loaded sample produce all original evidence',async()=>{
    const app=harness(edition);
    assert.equal(app.element('left-row-count').textContent,'No file');assert.equal(app.element('right-row-count').textContent,'No file');
    assert.equal(app.element('result-content').hidden,true);assert.equal(app.element('sample-banner').hidden,true);assert.equal(app.element('export-button').disabled,true);
    assert.equal(app.element('edition-notice').hidden,edition==='full');assert.equal(app.element('test-row-limit').textContent,edition==='trial'?'25':'10,000');
    app.click('sample-button');
    assert.equal(app.element('metric-matched').textContent,'2');assert.equal(app.element('metric-exceptions').textContent,'7');
    assert.equal(app.element('metric-rows').textContent,'18 / 18');assert.equal(app.element('metric-delta').textContent,'−$20.00');assert.equal(app.element('sample-banner').hidden,false);
    app.click('export-button');const csv=await exported(app);assert.equal(csv.rows.length,18);
    assert.deepEqual(Buffer.from(await app.downloads[0].blob.arrayBuffer()),expectedSampleCsv,'Current 1.3 sample CSV stays reproducible');
    assert.ok(csv.rows.every(r=>field(csv,r,'report_format_version')==='1.3.0'));
    const mismatch=csv.rows.filter(r=>field(csv,r,'comparison_reference')==='INV-1003');
    assert.equal(mismatch.length,2);assert.deepEqual(mismatch.map(r=>field(csv,r,'source_amount')),['920.00','900.00']);
    app.element('results-body').listeners.click({target:{closest:()=>({dataset:{evidence:'2'}})}});
    assert.equal(app.element('evidence-dialog').open,true);assert.match(app.element('evidence-content').innerHTML,/920\.00/);assert.match(app.element('evidence-content').innerHTML,/900\.00/);
    assert.deepEqual(app.networkCalls,[]);
  });
}

test('async pasted tables auto-compare with Ccy columns, retaining distinct leading-zero references',async()=>{
  const app=harness();await app.paste('left','Invoice ID\tAmount\tCcy\n001\t1.00\tUSD\n1\t2.00\tUSD');await app.paste('right','Reference,Amount,Ccy\n001,1.01,USD\n1,2.00,USD');
  assert.equal(app.element('compare-button').disabled,false);assert.equal(app.element('metric-matched').textContent,'1');assert.equal(app.element('metric-exceptions').textContent,'1');
  assert.equal(app.element('metric-rows').textContent,'4 / 4');assert.equal(app.element('metric-delta').textContent,'+$0.01');assert.match(app.element('results-body').innerHTML,/001/);
  app.click('bundle-button');const {metadata}=await bundle(app);assert.equal(metadata.sourceFiles.left.provenance.format,'tsv');assert.equal(metadata.sourceFiles.right.provenance.format,'csv');assert.equal(metadata.sourceFiles.left.settings.referenceRule,'exact');assert.deepEqual(app.networkCalls,[]);
});
test('absent currencies never acquire an implicit USD default',async()=>{
  const app=harness();await app.paste('left','id,amount\n001,1.00');await app.paste('right','id,amount\n001,1.01');
  assert.equal(app.element('compare-button').disabled,true);assert.equal(app.element('export-button').disabled,true);assert.equal(app.element('mapping-details').open,true);
  app.currency('left','eur');assert.equal(app.element('export-button').disabled,true);app.currency('right','EUR');
  assert.equal(app.element('metric-delta').textContent,'+€0.01');app.click('bundle-button');const {metadata}=await bundle(app);
  for(const side of ['left','right'])assert.deepEqual(metadata.sourceFiles[side].selectedColumns.currency,{mode:'default',value:'EUR'});
});
test('failed paste preserves the old review and opposite fictional sample',async()=>{
  const app=harness();app.click('sample-button');const before=app.element('results-body').innerHTML;await app.paste('left','id,amount\nbroken-row');
  assert.equal(app.element('sample-banner').hidden,false);assert.equal(app.element('right-name').textContent,'payments.csv');assert.equal(app.element('results-body').innerHTML,before);assert.equal(app.element('bundle-button').disabled,false);
  assert.ok(!app.element('paste-error').hidden||!app.element('import-error').hidden||app.element('import-dialog').open);
});
test('reset invalidates a pending read, and embedded sample files download without network',async()=>{
  const app=harness();const pending=app.pendingUpload('left');app.click('reset-button');pending.finish('id,amount,currency\nold,1.00,USD');await pending.reading;
  assert.equal(app.element('left-row-count').textContent,'No file');assert.equal(app.element('export-button').disabled,true);
  app.click('sample-button');assert.equal(app.element('metric-rows').textContent,'18 / 18');app.click('sample-files-button');
  assert.deepEqual(app.downloads.map(d=>d.name),['invoices.csv','payments.csv']);assert.deepEqual(app.networkCalls,[]);
});
test('later source selection wins over a slower prior read on the same side',async()=>{
  const app=harness();const old=app.pendingUpload('left','old.csv');await app.paste('left','id,amount,currency\nNEW,12.00,USD');old.finish('id,amount,currency\nOLD,1.00,USD');await old.reading;
  await app.paste('right','id,amount,currency\nNEW,12.00,USD');assert.equal(app.element('left-name').textContent,'pasted-invoices.txt');assert.equal(app.element('metric-matched').textContent,'1');
  app.click('export-button');const csv=await exported(app);assert.ok(csv.rows.every(r=>field(csv,r,'source_reference')==='NEW'));
});
test('manual columns and blank-ID counts survive in the full smart review bundle',async()=>{
  const app=harness();await app.paste('left','Key,Total,ISO\n001,1.00,USD\n,2.00,USD\n  ,3.00,USD');
  assert.equal(app.element('import-dialog').open,true);app.click('import-apply');
  await app.paste('right','PayRef,Received,CCY\n001,1.00,USD\n,2.00,USD');
  assert.equal(app.element('import-dialog').open,true);app.click('import-apply');
  for(const side of ['left','right'])for(const [role,index]of[['id',0],['amount',1],['currency',2]])app.mapping(side,role,index);
  assert.equal(app.element('bundle-button').disabled,false,diagnostic(app));app.click('bundle-button');const{metadata,csv}=await bundle(app);
  assert.equal(csv.rows.length,5);assert.deepEqual(metadata.sourceFiles.left.selectedColumns.reference,{position:1,name:'Key'});assert.deepEqual(metadata.sourceFiles.right.selectedColumns.amount,{position:2,name:'Received'});
  assert.deepEqual(metadata.sourceFiles.left.blankIdRows,{total:2,empty:1,whitespaceOnly:1});assert.deepEqual(metadata.sourceFiles.right.blankIdRows,{total:1,empty:1,whitespaceOnly:0});
  assert.equal(metadata.sourceFiles.left.dataRowCount,3);assert.equal(metadata.sourceFiles.right.dataRowCount,2);assert.ok(csv.rows.some(r=>field(csv,r,'status')==='invalid'));
});
test('bundle CSV equals standalone CSV and includes all rows regardless of filter/search',async()=>{
  const app=harness();app.click('sample-button');app.click('filter-matched');app.element('search').listeners.input({target:{value:'INV-1001'}});app.click('export-button');
  const bytes=Buffer.from(await app.downloads[0].blob.arrayBuffer());app.click('bundle-button');const{files,metadata,csv}=await bundle(app);
  assert.deepEqual(files.get('reconcile-evidence-report.csv'),bytes);assert.equal(csv.rows.length,18);assert.equal(metadata.applicationVersion,applicationVersion);assert.equal(metadata.matchingEngineVersion,'1.1.1');
  assert.deepEqual(metadata.sourceFiles.left.selectedColumns.reference,{position:1,name:'Invoice ID'});assert.equal(metadata.sourceFiles.left.dataRowCount,9);
  assert.deepEqual(metadata.editionLimits,{dataRowsPerSource:defaultRowLimit,bytesPerFile:5242880,columnsPerTable:100});
  assert.deepEqual(bytes,expectedSampleCsv);
  const expected=structuredClone(expectedSampleMetadata);
  expected.applicationVersion=applicationVersion;
  expected.applicationEdition=defaultEdition==='full'?'full':'free-browser-trial';
  expected.editionLimits.dataRowsPerSource=defaultRowLimit;
  assert.deepEqual(metadata,expected,'Current sample JSON differs only by the packaged edition and its row limit');
});
test('invalid mapping clears old exports; new valid mapping recomputes all metadata',async()=>{
  const app=harness();await app.paste('left','id,alternate,amount,currency\n001,x,1.00,USD\n,002,2.00,USD\n"   ",003,3.00,USD');await app.paste('right','id,amount,currency\n001,1.00,USD\n002,2.00,USD\n003,3.00,USD');
  app.click('bundle-button');assert.equal((await bundle(app)).metadata.sourceFiles.left.blankIdRows.total,2);
  app.mapping('left','id',-1);assert.equal(app.element('bundle-button').disabled,true);assert.equal(app.element('export-button').disabled,true);app.click('bundle-button');assert.equal(app.downloads.length,1);
  app.mapping('left','id',1);app.click('bundle-button');const{metadata}=await bundle(app);
  assert.deepEqual(metadata.sourceFiles.left.selectedColumns.reference,{position:2,name:'alternate'});assert.equal(metadata.sourceFiles.left.blankIdRows.total,0);assert.equal(metadata.sourceFiles.left.name,'pasted-invoices.txt');assert.equal(metadata.sourceFiles.left.dataRowCount,3);
});
test('successful personal source retires the opposite sample',async()=>{
  const app=harness();app.click('sample-button');await app.paste('left','id,amount,currency\nINV-1003,999.00,USD');
  assert.equal(app.element('right-row-count').textContent,'No file');assert.equal(app.element('sample-banner').hidden,true);assert.equal(app.element('compare-button').disabled,true);assert.equal(app.element('bundle-button').disabled,true);
  await app.paste('right','id,amount,currency\nINV-1003,999.00,USD');assert.equal(app.element('metric-matched').textContent,'1');assert.equal(app.element('metric-exceptions').textContent,'0');assert.equal(app.element('metric-rows').textContent,'2 / 2');
});
for(const first of ['left','right'])test('concurrent personal reads survive sample retirement: '+first+' first',async()=>{
  const app=harness();app.click('sample-button');const p={left:app.pendingUpload('left','personal-left.csv'),right:app.pendingUpload('right','personal-right.csv')};const second=first==='left'?'right':'left';
  p[first].finish('id,amount,currency\n001,7.00,USD');await p[first].reading;assert.equal(app.element(second+'-row-count').textContent,'No file');assert.equal(app.element('compare-button').disabled,true);
  p[second].finish('id,amount,currency\n001,7.00,USD');await p[second].reading;assert.equal(app.element('left-name').textContent,'personal-left.csv');assert.equal(app.element('right-name').textContent,'personal-right.csv');assert.equal(app.element('metric-matched').textContent,'1');assert.equal(app.element('metric-rows').textContent,'2 / 2');
});
test('replacement closes stale evidence and explicit settings preserve raw values',async()=>{
  const app=harness();app.click('sample-button');app.element('results-body').listeners.click({target:{closest:()=>({dataset:{evidence:'2'}})}});
  await app.paste('left','Invoice ID;Amount;Currency\n  abc  ;1.234,50;EUR');assert.equal(app.element('evidence-dialog').open,false);assert.equal(app.element('evidence-content').innerHTML,'');assert.equal(app.element('evidence-title').textContent,'');assert.equal(app.element('bundle-button').disabled,true);
  await app.paste('right','Invoice ID,Amount,Currency\nABC,1234.50,EUR');app.click('left-import-button');assert.equal(app.element('import-dialog').open,true);assert.match(app.element('import-preview').innerHTML,/1\.234,50/);
  app.element('import-reference-rule').value='trim-case';app.element('import-amount-format').value='comma';app.click('import-apply');assert.equal(app.element('import-dialog').open,false);assert.equal(app.element('metric-matched').textContent,'1');
  app.click('bundle-button');const{csv,metadata}=await bundle(app);const row=csv.rows.find(r=>field(csv,r,'side')==='left');
  assert.equal(field(csv,row,'source_reference'),'  abc  ');assert.equal(field(csv,row,'comparison_reference'),'ABC');assert.equal(field(csv,row,'source_amount'),'1.234,50');assert.equal(field(csv,row,'comparison_amount'),'1234.50');assert.equal(metadata.sourceFiles.left.settings.referenceRule,'trim-case');
});
test('configured editions enforce their 25/26-row boundary without loading an absent edition',async()=>{
  if(editions.trial){
    const app=harness('trial');await app.paste('left',csvRows(25));await app.paste('right',csvRows(25));assert.equal(app.element('metric-rows').textContent,'50 / 50');
    await app.paste('left',csvRows(26));assert.equal(app.element('left-row-count').textContent,'25 rows');assert.equal(app.element('metric-rows').textContent,'50 / 50');assert.equal(app.element('import-dialog').open,true);assert.equal(app.element('import-apply').disabled,true);assert.match(app.element('import-error').textContent,/25/);
    app.click('import-cancel');
  }
  if(editions.full){const full=harness('full');await full.paste('left',csvRows(26));await full.paste('right',csvRows(26));assert.equal(full.element('metric-rows').textContent,'52 / 52');}
});
test('full import accepts exactly 10,000 selected rows and rejects 10,001 without replacement',{skip:!editions.full&&'Full edition is absent from this source package'},async()=>{
  const app=harness('full');await app.paste('left',csvRows(10000));
  assert.equal(app.element('left-row-count').textContent,'10,000 rows');
  await app.paste('left',csvRows(10001));
  assert.equal(app.element('left-row-count').textContent,'10,000 rows');
  assert.equal(app.element('import-dialog').open,true);assert.equal(app.element('import-apply').disabled,true);
  assert.match(app.element('import-error').textContent,/10,?000/);assert.equal(app.element('export-button').disabled,true);
});
test('named two-table XLSX fills both empty sources and exports original worksheet evidence',async()=>{
  const app=harness();const bytes=await workbook(app);await app.upload('left','month-end.xlsx',bytes);
  assert.equal(app.element('metric-rows').textContent,'4 / 4',diagnostic(app));assert.equal(app.element('metric-exceptions').textContent,'3');assert.equal(app.element('metric-delta').textContent,'−$20.00');
  assert.match(app.element('left-detail').textContent,/Invoices/);assert.match(app.element('right-detail').textContent,/Payments/);
  app.click('bundle-button');const{csv,metadata}=await bundle(app);assert.equal(metadata.sourceFiles.left.dataRowCount,2);assert.equal(metadata.sourceFiles.right.dataRowCount,2);
  assert.equal(metadata.sourceFiles.left.provenance.sheetName,'Invoices');assert.equal(metadata.sourceFiles.right.provenance.sheetName,'Payments');assert.equal(csv.rows.length,4);assert.ok(csv.rows.every(r=>field(csv,r,'source_row_kind')==='worksheet row'));
  const inv=csv.rows.find(r=>field(csv,r,'side')==='left'&&field(csv,r,'source_reference')==='INV-1003');assert.equal(field(csv,inv,'source_row'),'2');assert.equal(field(csv,inv,'source_amount'),'920');assert.equal(field(csv,inv,'left:Note'),'Original invoice');assert.deepEqual(app.networkCalls,[]);
});
test('workbook auto-fill never overwrites an existing or still-loading selected source',async()=>{
  for(const pending of [false,true]){
    const app=harness();const bytes=await workbook(app);const incoming=pending?app.pendingUpload('right','chosen-payments.csv'):null;
    if(!pending)await app.paste('right','Invoice ID,Amount,Currency\nINV-1003,920.00,USD');
    await app.upload('left','month-end.xlsx',bytes);
    if(incoming){assert.equal(app.element('right-row-count').textContent,'No file');incoming.finish('Invoice ID,Amount,Currency\nINV-1003,920.00,USD');await incoming.reading;}
    assert.equal(app.element('right-name').textContent,pending?'chosen-payments.csv':'pasted-payments.txt');assert.equal(app.element('metric-matched').textContent,'1',diagnostic(app));assert.equal(app.element('metric-rows').textContent,'3 / 3');
  }
});

test('new source selection clears an old explicit currency even with the same filename and headers',async()=>{
  const app=harness();
  await app.paste('left','id,amount\nI1,10.00');await app.paste('right','id,amount\nI1,10.00');
  app.currency('left','EUR');app.currency('right','EUR');assert.equal(app.element('metric-matched').textContent,'1');
  await app.paste('left','id,amount\nI1,12.00');
  assert.equal(app.element('compare-button').disabled,true,'The newly selected source requires its own currency choice');
  assert.equal(app.element('export-button').disabled,true);assert.equal(app.element('bundle-button').disabled,true);
  app.currency('left','USD');app.click('bundle-button');const{metadata}=await bundle(app);
  assert.deepEqual(metadata.sourceFiles.left.selectedColumns.currency,{mode:'default',value:'USD'});
  assert.deepEqual(metadata.sourceFiles.right.selectedColumns.currency,{mode:'default',value:'EUR'});
});

test('same-source settings retain manual mappings and explicit currency for unchanged table columns',async()=>{
  const app=harness();
  await app.paste('left','id,alternate,amount\nIGNORED,I1,10.00\nIGNORED2,I2,12.00');
  await app.paste('right','id,amount\nI1,10.00\nI2,12.00');
  app.mapping('left','id',1);app.currency('left','EUR');app.currency('right','EUR');
  assert.equal(app.element('metric-matched').textContent,'2');
  app.click('left-import-button');app.element('import-end').value='2';app.element('import-amount-format').value='dot';app.click('import-apply');
  assert.equal(app.element('bundle-button').disabled,false,diagnostic(app));assert.equal(app.element('metric-matched').textContent,'1');
  app.click('bundle-button');const{metadata}=await bundle(app);
  assert.deepEqual(metadata.sourceFiles.left.selectedColumns.reference,{position:2,name:'alternate'});
  assert.deepEqual(metadata.sourceFiles.left.selectedColumns.currency,{mode:'default',value:'EUR'});
  assert.equal(metadata.sourceFiles.left.settings.amountConvention,'dot');assert.equal(metadata.sourceFiles.left.dataRowCount,1);
});

test('new source selection resets interpretation choices instead of inheriting prior normalization',async()=>{
  const app=harness();
  await app.paste('left','id,amount,currency\n abc ,1.234,EUR');await app.paste('right','id,amount,currency\nABC,1234.00,EUR');
  app.click('left-import-button');app.element('import-reference-rule').value='trim-case';app.element('import-amount-format').value='comma';app.click('import-apply');
  assert.equal(app.element('metric-matched').textContent,'1');
  await app.paste('left','id,amount,currency\n abc ,12.34,EUR');
  app.click('bundle-button');const{metadata,csv}=await bundle(app);
  assert.equal(metadata.sourceFiles.left.settings.referenceRule,'exact');assert.equal(metadata.sourceFiles.left.settings.amountConvention,'dot');
  const row=csv.rows.find(r=>field(csv,r,'side')==='left');assert.equal(field(csv,row,'comparison_reference'),' abc ');assert.equal(field(csv,row,'comparison_amount'),'12.34');
});

test('switching worksheet does not reuse a currency choice from an identical header layout',async()=>{
  const app=harness();
  const bytes=new Uint8Array(await vm.runInContext(`(async()=>{const book=new ExcelJS.Workbook();book.addWorksheet('Invoices').addRows([['id','amount'],['I1',10]]);book.addWorksheet('Adjustments').addRows([['id','amount'],['I1',10]]);return book.xlsx.writeBuffer();})()`,app.context));
  await app.upload('left','two-registers.xlsx',bytes);await app.paste('right','id,amount,currency\nI1,10.00,USD');app.currency('left','EUR');
  assert.equal(app.element('bundle-button').disabled,false);
  app.click('left-import-button');app.element('import-sheet').value='1';app.element('import-sheet').listeners.change();app.click('import-apply');
  assert.match(app.element('left-detail').textContent,/Adjustments/);assert.equal(app.element('compare-button').disabled,true);assert.equal(app.element('bundle-button').disabled,true);
});

test('Clear files permits the next workbook to fill both empty sides again',async()=>{
  const app=harness();const bytes=await workbook(app);
  await app.upload('left','first-month.xlsx',bytes);assert.equal(app.element('metric-rows').textContent,'4 / 4');
  app.click('reset-button');await app.upload('left','next-month.xlsx',bytes);
  assert.equal(app.element('left-name').textContent,'next-month.xlsx');assert.equal(app.element('right-name').textContent,'next-month.xlsx');
  assert.equal(app.element('metric-rows').textContent,'4 / 4');assert.equal(app.element('metric-delta').textContent,'−$20.00');
});

test('a pre-reset read neither blocks workbook auto-fill nor overwrites its new payment source',async()=>{
  const app=harness();const bytes=await workbook(app),old=app.pendingUpload('right','old-payments.csv');
  app.click('reset-button');await app.upload('left','current-month.xlsx',bytes);
  assert.equal(app.element('right-name').textContent,'current-month.xlsx');
  old.finish('id,amount,currency\nSTALE,999,USD');await old.reading;
  assert.equal(app.element('right-name').textContent,'current-month.xlsx');assert.equal(app.element('metric-rows').textContent,'4 / 4');
});

test('after Clear files a current payment read or pending table choice still prevents workbook auto-fill',async()=>{
  for(const needsChoice of [false,true]){
    const app=harness();const bytes=await workbook(app);app.click('reset-button');
    const incoming=needsChoice?null:app.pendingUpload('right','chosen-payments.csv');
    if(needsChoice){await app.paste('right','Key,Received,CCY\nINV-1003,920,USD');assert.equal(app.element('import-dialog').open,true);}
    await app.upload('left','invoice-workbook.xlsx',bytes);assert.equal(app.element('right-row-count').textContent,'No file');
    if(incoming){incoming.finish('id,amount,currency\nINV-1003,920,USD');await incoming.reading;}
    else{app.click('import-apply');app.mapping('right','id',0);app.mapping('right','amount',1);app.mapping('right','currency',2);}
    assert.equal(app.element('right-name').textContent,needsChoice?'pasted-payments.txt':'chosen-payments.csv');assert.equal(app.element('metric-matched').textContent,'1',diagnostic(app));
  }
});

test('an older completed read cannot clear the protection for a newer pending source',async()=>{
  const app=harness();const bytes=await workbook(app);
  const old=app.pendingUpload('right','old.csv'),current=app.pendingUpload('right','new.csv');
  old.finish('id,amount,currency\nOLD,999,USD');await old.reading;
  await app.upload('left','month-end.xlsx',bytes);assert.equal(app.element('right-row-count').textContent,'No file');
  current.finish('id,amount,currency\nINV-1003,920,USD');await current.reading;
  assert.equal(app.element('right-name').textContent,'new.csv');assert.equal(app.element('metric-matched').textContent,'1');
});

test('stale settings cannot restore a source replaced by a later completed selection',async()=>{
  const app=harness();await app.paste('left','id,amount,currency\nOLD,10,USD');
  app.click('left-import-button');
  await app.upload('left','replacement.csv',new TextEncoder().encode('id,amount,currency\nNEW,12,USD'));
  app.click('import-apply');
  assert.match(app.element('import-error').textContent,/source changed/i);assert.equal(app.element('left-name').textContent,'replacement.csv');
  app.click('import-cancel');await app.paste('right','id,amount,currency\nNEW,12,USD');
  assert.equal(app.element('metric-matched').textContent,'1');app.click('export-button');const csv=await exported(app);
  assert.ok(csv.rows.every(r=>field(csv,r,'source_reference')==='NEW'));
});

test('the 1.3 sample preserves every previous financial and original-source CSV field and engine summary',async()=>{
  const app=harness();app.click('sample-button');app.click('bundle-button');
  const {csv,metadata}=await bundle(app),previous=parseCsv(previousSampleCsv.toString('utf8'));
  assert.equal(csv.rows.length,previous.rows.length);
  for(let i=0;i<previous.rows.length;i++) for(const name of previous.headers.filter(name=>name!=='report_format_version')) {
    assert.ok(csv.headers.includes(name),'Existing evidence column removed: '+name);
    assert.equal(field(csv,csv.rows[i],name),field(previous,previous.rows[i],name),'Changed existing evidence at row '+i+', column '+name);
  }
  assert.deepEqual(metadata.summary,previousSampleMetadata.summary);
  assert.equal(metadata.contextReview.summary.flaggedGroups,0);
  assert.equal(metadata.contextReview.summary.reviewGroups,7);
  assert.equal(metadata.contextReview.summary.cleanMatchedGroups,2);
});

const contextCsv=(headers,rows)=>[headers,...rows].map(row=>row.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(',')).join('\n');
const contextInputs=()=>({
  left:contextCsv(['reference','amount','currency','invoice_date','customer_id','customer_name'],[
    ['CONTEXT-001','920.00','USD','2026-11-30','CUST-A','Fictional North'],
    ['CHECK-002','100.00','USD','2026-12-01','CUST-A','<img src=x onerror="bad()">'],
  ]),
  right:contextCsv(['reference','amount','currency','clearing_date','customer_id','memo'],[
    ['CONTEXT-001','900.00','USD','2026-12-03','CUST-A','Wire fee noted by sender'],
    ['CHECK-002','100.00','USD','2026-12-04','CUST-B','<script>bad()</script>\nSecond memo line'],
  ]),
});
function inspectContextGroup(app,reference) {
  const row=[...app.element('results-body').innerHTML.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].find(match=>match[1].includes('>'+reference+'</td>'));
  assert.ok(row,'Expected group in current view: '+reference);
  const evidence=/data-evidence="(\d+)"/.exec(row[1])?.[1];
  assert.ok(evidence!==undefined,'Expected evidence action');
  app.element('results-body').listeners.click({target:{closest:()=>({dataset:{evidence}})}});
}

for(const edition of editionNames) {
  test(edition+': customer context enters Needs review, is escaped side by side, and exports all rows even from the empty Matched view',async()=>{
    const app=harness(edition),inputs=contextInputs();
    await app.paste('left',inputs.left);await app.paste('right',inputs.right);
    assert.equal(app.element('metric-matched').textContent,'0',diagnostic(app));
    assert.equal(app.element('metric-exceptions').textContent,'2');
    assert.equal(app.element('metric-rows').textContent,'4 / 4');
    assert.equal(app.element('metric-delta').textContent,'−$20.00');
    assert.match(app.element('results-body').innerHTML,/CHECK-002/);
    assert.match(app.element('results-body').innerHTML,/CONTEXT-001/);
    assert.match(app.element('results-body').innerHTML,/Review customer ID/);
    inspectContextGroup(app,'CHECK-002');
    assert.equal(app.element('evidence-dialog').open,true);
    const visible=app.element('evidence-content').innerHTML;
    assert.match(visible,/Review context together/);
    assert.match(visible,/CUST-A/);assert.match(visible,/CUST-B/);
    assert.match(visible,/2026-12-01/);assert.match(visible,/2026-12-04/);
    assert.match(visible,/&lt;img src=x onerror=&quot;bad\(\)&quot;&gt;/);
    assert.match(visible,/&lt;script&gt;bad\(\)&lt;\/script&gt;/);
    assert.doesNotMatch(visible,/<(?:script|img)\b/i);
    inspectContextGroup(app,'CONTEXT-001');
    assert.match(app.element('evidence-content').innerHTML,/Wire fee noted by sender/);
    assert.match(app.element('evidence-content').innerHTML,/memo does not establish why amounts differ/i);
    app.click('filter-matched');
    assert.equal(app.element('results-body').innerHTML,'');
    assert.equal(app.element('no-results').hidden,false);
    app.click('export-button');const standalone=Buffer.from(await app.downloads.at(-1).blob.arrayBuffer());
    app.click('bundle-button');const {files,csv,metadata}=await bundle(app);
    assert.deepEqual(files.get('reconcile-evidence-report.csv'),standalone);
    assert.equal(csv.rows.length,4);
    assert.equal(metadata.applicationVersion,applicationVersion);assert.equal(metadata.formatVersion,3);
    assert.equal(metadata.csvExport.reportFormatVersion,'1.3.0');
    assert.equal(metadata.applicationEdition,edition==='trial'?'free-browser-trial':'full');
    assert.equal(metadata.editionLimits.dataRowsPerSource,edition==='trial'?25:10000);
    assert.equal(metadata.summary.counts.matched,1);assert.equal(metadata.summary.counts.amount_mismatch,1);
    assert.equal(metadata.summary.amountMismatchDeltaByCurrency.USD,'-2000');
    assert.equal(metadata.contextReview.summary.flaggedGroups,1);
    assert.equal(metadata.contextReview.summary.reviewGroups,2);
    assert.equal(metadata.contextReview.summary.cleanMatchedGroups,0);
    const flagged=metadata.contextReview.groups.find(group=>group.comparisonReference==='CHECK-002');
    assert.equal(flagged.financialStatus,'matched');assert.equal(flagged.needsReview,true);
    assert.equal(flagged.customerIdAssessment.status,'different');
    assert.deepEqual(flagged.flags.map(flag=>flag.code),['customer_id_differs']);
    assert.equal(flagged.fields.find(item=>item.key==='customerName').left[0].rawValue,'<img src=x onerror="bad()">');
    for(const row of csv.rows) {
      assert.equal(field(csv,row,'needs_review'),'true');
      assert.equal(field(csv,row,'report_format_version'),'1.3.0');
      const context=JSON.parse(field(csv,row,'context_fields'));
      assert.ok(context.every(entry=>entry.row===Number(field(csv,row,'source_row'))));
      if(field(csv,row,'comparison_reference')==='CHECK-002') {
        assert.equal(field(csv,row,'status'),'matched');
        assert.deepEqual(JSON.parse(field(csv,row,'context_flags')).map(flag=>flag.code),['customer_id_differs']);
      } else assert.equal(field(csv,row,'status'),'amount_mismatch');
    }
    assert.deepEqual(app.networkCalls,[]);
  });

  test(edition+': XLSX formatted and formula-derived customer IDs remain unassessed in the compiled UI and exported evidence',async()=>{
    const app=harness(edition);
    // Independent openpyxl-authored input: the formula deliberately has no cache.
    const bytes=await readFile(new URL('./fixtures/customer-context-guards.xlsx',import.meta.url));
    await app.upload('left','customer-context.xlsx',new Uint8Array(bytes));
    assert.equal(app.element('metric-rows').textContent,'4 / 4',diagnostic(app));
    assert.equal(app.element('metric-matched').textContent,'0');
    assert.equal(app.element('metric-exceptions').textContent,'2');
    app.click('bundle-button');const {metadata,csv}=await bundle(app);
    assert.equal(metadata.summary.counts.matched,2);
    assert.equal(metadata.contextReview.summary.flaggedGroups,2);
    assert.equal(metadata.contextReview.summary.cleanMatchedGroups,0);
    for(const group of metadata.contextReview.groups) {
      assert.equal(group.financialStatus,'matched');assert.equal(group.needsReview,true);
      assert.equal(group.customerIdAssessment.status,'not_assessed');
      assert.deepEqual(group.flags.map(flag=>flag.code),['customer_id_not_assessed']);
    }
    const pad=metadata.contextReview.groups.find(group=>group.comparisonReference==='PAD-1');
    const paddedId=pad.fields.find(item=>item.key==='customerId').left[0];
    assert.equal(paddedId.rawValue,'7');assert.equal(paddedId.assessment.display,'00007');
    assert.equal(paddedId.assessment.numberFormat,'00000');
    assert.equal(pad.fields.find(item=>item.key==='invoiceDate').left[0].rawValue,'2026-12-01T00:00:00.000Z');
    const formula=metadata.contextReview.groups.find(group=>group.comparisonReference==='FORM-2').fields.find(item=>item.key==='customerId').left[0];
    assert.equal(formula.rawValue,'');assert.equal(formula.assessment.formula,'"CUST-A"');
    assert.equal(csv.rows.length,4);assert.ok(csv.rows.every(row=>field(csv,row,'customer_id_assessment')==='not_assessed'));
    assert.deepEqual(app.networkCalls,[]);
  });
}

test('replacement sources and Clear files discard old customer-context flags and selected context columns',async()=>{
  const app=harness();
  await app.paste('left','reference,amount,currency,customer_id\nI-1,100.00,USD,CUST-A');
  await app.paste('right','reference,amount,currency,customer_id\nI-1,100.00,USD,CUST-B');
  assert.equal(app.element('metric-exceptions').textContent,'1');assert.match(app.element('results-body').innerHTML,/Review customer ID/);
  await app.paste('right','reference,amount,currency,customer_id\nI-1,100.00,USD,CUST-A');
  assert.equal(app.element('metric-matched').textContent,'1');assert.equal(app.element('metric-exceptions').textContent,'0');
  assert.equal(app.element('results-body').innerHTML,'');
  app.click('bundle-button');let result=await bundle(app);
  assert.equal(result.metadata.contextReview.summary.flaggedGroups,0);
  assert.equal(result.metadata.contextReview.groups[0].customerIdAssessment.status,'same');
  app.click('reset-button');
  assert.equal(app.element('export-button').disabled,true);assert.equal(app.element('bundle-button').disabled,true);
  assert.equal(app.element('evidence-content').innerHTML,'');
  await app.paste('left','reference,amount,currency\nNEW,10.00,USD');
  await app.paste('right','reference,amount,currency\nNEW,10.00,USD');
  assert.equal(app.element('metric-matched').textContent,'1');assert.equal(app.element('metric-exceptions').textContent,'0');
  app.click('bundle-button');result=await bundle(app);
  assert.equal(result.csv.rows.length,2);
  assert.equal(result.metadata.contextReview.columns.left.customerId.status,'not_found');
  assert.equal(result.metadata.contextReview.columns.right.customerId.status,'not_found');
  assert.equal(result.metadata.contextReview.groups[0].customerIdAssessment.status,'not_assessed');
  assert.deepEqual(result.metadata.contextReview.groups[0].flags,[]);
  assert.ok(result.csv.rows.every(row=>JSON.parse(field(result.csv,row,'context_fields')).length===0));
});

test('ambiguous customer-ID columns remain visible and flagged in the compiled review and exports',async()=>{
  const app=harness();
  await app.paste('left','reference,amount,currency,customer_id,client_id\nI-1,100.00,USD,CUST-A,ALT-A');
  await app.paste('right','reference,amount,currency,customer_id\nI-1,100.00,USD,CUST-A');
  assert.equal(app.element('metric-matched').textContent,'0');assert.equal(app.element('metric-exceptions').textContent,'1');
  inspectContextGroup(app,'I-1');
  assert.match(app.element('evidence-content').innerHTML,/customer_id/);assert.match(app.element('evidence-content').innerHTML,/client_id/);
  assert.match(app.element('evidence-content').innerHTML,/CUST-A/);assert.match(app.element('evidence-content').innerHTML,/ALT-A/);
  app.click('bundle-button');const {metadata,csv}=await bundle(app);
  assert.equal(metadata.contextReview.columns.left.customerId.status,'ambiguous');
  const group=metadata.contextReview.groups[0];
  assert.equal(group.customerIdAssessment.status,'not_assessed');
  assert.deepEqual(group.flags.map(flag=>flag.code),['customer_id_not_assessed']);
  assert.deepEqual(group.fields.find(item=>item.key==='customerId').left.map(entry=>entry.rawValue),['CUST-A','ALT-A']);
  const left=csv.rows.find(row=>field(csv,row,'side')==='left');
  assert.equal(JSON.parse(field(csv,left,'context_fields')).filter(item=>item.field==='customerId').length,2);
});

if(editions.trial) {
  const sampleLargeInvoices=()=>csvRows(30);
  const sampleDuplicatePayments=()=>csvRows(30)+'\n'+csvRows(30).split('\n').slice(1).join('\n');
  const openPairedSample=async(app, left=sampleLargeInvoices(), right=sampleDuplicatePayments())=>{
    await app.batch([batchFile('invoices.csv',left),batchFile('payments.csv',right)]);
    assert.equal(app.element('import-sample-option').hidden,false,diagnostic(app));
    assert.equal(app.element('import-sample-button').disabled,false,diagnostic(app));
    app.click('import-sample-button');
    assert.equal(app.element('reference-sample-dialog').open,true);
    assert.equal(app.element('reference-sample-apply').disabled,false,app.element('reference-sample-error').textContent);
  };
  test('reference sample: scattered duplicates remain complete and CSV/JSON disclose exact limited scope',async()=>{
    const app=harness('trial');await openPairedSample(app);
    assert.match(app.element('reference-sample-summary').textContent,/12 of 30 nonblank reference groups/);
    assert.equal(app.element('left-row-count').textContent,'No file','Preview must not silently import the sample');
    app.click('reference-sample-apply');
    assert.equal(app.element('reference-sample-dialog').open,false);
    assert.equal(app.element('metric-matched').textContent,'0');
    assert.equal(app.element('metric-exceptions').textContent,'12');
    assert.equal(app.element('left-row-count').textContent,'12 rows');
    assert.equal(app.element('right-row-count').textContent,'24 rows');
    assert.equal(app.element('selection-scope').hidden,false);
    assert.match(app.element('selection-scope-description').textContent,/12 of 30 invoice rows and 24 of 60 payment rows/);
    app.click('bundle-button');const {metadata,csv}=await bundle(app);
    assert.equal(metadata.applicationVersion,'1.4.2');
    assert.equal(metadata.csvExport.reportFormatVersion,'1.4.0');
    assert.equal(metadata.reviewScope.kind,'complete-reference-sample');
    assert.equal(metadata.reviewScope.sample.excludedReferenceCount,18);
    assert.equal(csv.rows.length,36);
    assert.ok(csv.rows.every(row=>field(csv,row,'status')==='ambiguous_duplicate'));
    assert.ok(csv.rows.every(row=>field(csv,row,'review_scope')==='complete-reference-sample'));
    assert.ok(csv.rows.every(row=>field(csv,row,'excluded_source_rows_left')==='18'&&field(csv,row,'excluded_source_rows_right')==='36'));
    assert.deepEqual(metadata.sourceFiles.right.provenance.selection.sourceRows,[...Array.from({length:12},(_,i)=>i+2),...Array.from({length:12},(_,i)=>i+32)]);
    assert.equal(metadata.sourceFiles.right.provenance.scopeDataRowCount,60);
    assert.equal(metadata.sourceFiles.right.provenance.samplingExcludedRowCount,36);
    assert.match(metadata.inputScope,/not a statistical estimate/);
    app.click('export-button');assert.deepEqual(Buffer.from(await app.downloads.at(-1).blob.arrayBuffer()),Buffer.from('\ufeff'+await (async()=>{const files=(await bundle(app,0)).files;return files.get('reconcile-evidence-report.csv').toString().replace(/^\ufeff/,'');})()));
    assert.deepEqual(app.networkCalls,[]);
  });
  test('reference sample: reversed payment order does not invent missing records',async()=>{
    const app=harness('trial'),right=csvRows(30).split('\n');
    await openPairedSample(app,sampleLargeInvoices(),[right[0],...right.slice(1).reverse()].join('\n'));
    app.click('reference-sample-apply');
    assert.equal(app.element('metric-matched').textContent,'25');
    assert.equal(app.element('metric-exceptions').textContent,'0');
    app.click('bundle-button');const{metadata,csv}=await bundle(app);
    assert.equal(csv.rows.length,50);assert.equal(metadata.reviewScope.sample.excludedReferenceCount,5);
    assert.ok(csv.rows.every(row=>field(csv,row,'status')==='matched'));
  });
  test('reference sample: first oversized paste enables adding its missing peer',async()=>{
    const app=harness('trial');
    await app.paste('left',csvRows(26));
    assert.equal(app.element('import-dialog').open,true,diagnostic(app));
    assert.equal(app.element('left-row-count').textContent,'No file');
    assert.equal(app.element('import-apply').disabled,true);
    assert.equal(Number(app.element('import-end').value),27);
    assert.equal(app.element('import-sample-option').hidden,false);
    assert.equal(app.element('import-sample-button').disabled,true);
    assert.equal(app.element('import-sample-add-file').hidden,false);
    assert.equal(app.element('import-sample-add-file').disabled,false);
    assert.match(app.element('import-sample-readiness').textContent,/Add payment records/);
  });
  test('reference sample: second-source paste enables a ready pair without editing settings',async()=>{
    const app=harness('trial');
    await app.paste('left',csvRows(25));
    await app.paste('right',csvRows(26));
    assert.equal(app.element('import-sample-button').disabled,false);
    assert.match(app.element('import-sample-readiness').textContent,/Both sources are available/);
    app.click('import-sample-button');
    assert.equal(app.element('reference-sample-dialog').open,true);
    app.click('reference-sample-apply');
    assert.equal(app.element('metric-matched').textContent,'25');
    assert.equal(app.element('metric-rows').textContent,'50 / 50');
    app.click('bundle-button');
    const {metadata,csv}=await bundle(app);
    assert.equal(csv.rows.length,50);
    assert.equal(metadata.reviewScope.kind,'complete-reference-sample');
    assert.deepEqual(metadata.reviewScope.sample.tableRows,{left:25,right:26});
    assert.deepEqual(metadata.reviewScope.excludedRows,{left:0,right:1});
  });
  test('reference sample: paste completion preserves an opposite-source read guard',async()=>{
    const app=harness('trial');
    await app.batch([batchFile('old-invoices.csv',csvRows(2)),batchFile('old-payments.csv',csvRows(2))]);
    const replacement=app.pendingUpload('right','new-payments.csv');
    await app.paste('left',csvRows(26));
    assert.equal(app.element('import-sample-button').disabled,true);
    assert.equal(app.element('selection-sample-button').disabled,true);
    app.click('import-sample-button');
    assert.equal(app.element('reference-sample-dialog').open,false);
    replacement.finish(csvRows(26));await replacement.reading;
    assert.equal(app.element('import-sample-button').disabled,false);
    app.click('import-sample-button');
    assert.match(app.element('reference-sample-sources').textContent,/new-payments\.csv/);
    assert.doesNotMatch(app.element('reference-sample-sources').textContent,/old-payments\.csv/);
  });
  test('reference sample: first oversized source can retain its settings while adding the other file',async()=>{
    const app=harness('trial');await app.batch([batchFile('invoices.csv',sampleLargeInvoices())]);
    assert.equal(app.element('import-sample-add-file').hidden,false);
    assert.equal(app.element('import-sample-button').disabled,true);
    await app.upload('right','payments.csv',new TextEncoder().encode(sampleDuplicatePayments()));
    assert.equal(app.element('import-filename').textContent,'invoices.csv');
    assert.equal(app.element('import-sample-button').disabled,false);
    app.click('import-sample-button');app.click('reference-sample-apply');
    assert.equal(app.element('metric-exceptions').textContent,'12');
  });
  test('reference sample: Cancel preserves pending sources and Clear files closes all sample state',async()=>{
    const app=harness('trial');await openPairedSample(app);
    app.click('reference-sample-cancel');
    assert.equal(app.element('import-dialog').open,true);
    assert.equal(app.element('left-row-count').textContent,'No file');
    assert.equal(app.element('right-row-count').textContent,'No file');
    app.click('import-sample-button');app.click('reset-button');
    assert.equal(app.element('reference-sample-dialog').open,false);
    assert.equal(app.element('import-dialog').open,false);
    assert.equal(app.element('selection-scope').hidden,true);
    assert.equal(app.element('bundle-button').disabled,true);
  });
  test('reference sample: changing and reverting the ID mapping still requires a fresh preview',async()=>{
    const app=harness('trial');await openPairedSample(app);app.click('reference-sample-apply');
    app.mapping('left','id',1);
    assert.equal(app.element('bundle-button').disabled,true);
    assert.match(app.element('selection-scope-description').textContent,/reference column changed/i);
    app.mapping('left','id',0);
    assert.equal(app.element('bundle-button').disabled,true,'Reverting a mapping must not restore a stale completion claim');
    app.click('selection-sample-button');app.click('reference-sample-apply');
    assert.equal(app.element('bundle-button').disabled,false);
    assert.equal(app.element('metric-exceptions').textContent,'12');
  });
  test('reference sample: a source replaced during preview cannot be overwritten by Apply',async()=>{
    const app=harness('trial');await openPairedSample(app);
    await app.upload('left','replacement.csv',new TextEncoder().encode('Invoice ID,Amount,Currency\nNEW,3.00,USD'));
    app.click('reference-sample-apply');
    assert.match(app.element('reference-sample-error').textContent,/source changed/i);
    assert.equal(app.element('left-name').textContent,'replacement.csv');
    assert.equal(app.element('right-row-count').textContent,'No file');
    assert.equal(app.element('bundle-button').disabled,true);
  });
  test('reference sample: source replacement invalidates both comparison and exports until resampled',async()=>{
    const app=harness('trial');await openPairedSample(app);app.click('reference-sample-apply');
    await app.upload('left','replacement-invoices.csv',new TextEncoder().encode('Invoice ID,Amount,Currency\nI0,3.00,USD'));
    assert.equal(app.element('bundle-button').disabled,true);
    assert.equal(app.element('export-button').disabled,true);
    assert.match(app.element('selection-scope-description').textContent,/source or its table selection changed/i);
    app.click('selection-sample-button');assert.equal(app.element('reference-sample-apply').disabled,false);
    app.click('reference-sample-apply');assert.equal(app.element('bundle-button').disabled,false);
  });
  test('reference sample: amount settings retain the row sample, reference interpretation requires resampling',async()=>{
    const app=harness('trial');await openPairedSample(app);app.click('reference-sample-apply');
    app.click('left-import-button');
    assert.match(app.element('import-counts').textContent,/12 rows selected by reference from 30 table rows/);
    app.element('import-amount-format').value='dot';app.click('import-apply');
    assert.equal(app.element('bundle-button').disabled,false,diagnostic(app));
    assert.equal(app.element('metric-exceptions').textContent,'12');
    app.click('left-import-button');app.element('import-reference-rule').value='trim';app.click('import-apply');
    assert.equal(app.element('bundle-button').disabled,true);
    assert.match(app.element('selection-scope-description').textContent,/changed after sampling/);
    app.click('selection-sample-button');
    assert.equal(app.element('reference-sample-apply').disabled,true);
    assert.match(app.element('reference-sample-error').textContent,/exact/i);
  });
  test('reference sample: manual contiguous exclusions remain visible after comparison',async()=>{
    const app=harness('trial');await app.batch([batchFile('invoices.csv',csvRows(30)),batchFile('payments.csv',csvRows(30))]);
    for(let i=0;i<2;i++){app.element('import-end').value='26';app.element('import-end').listeners.change();app.click('import-apply');}
    assert.equal(app.element('metric-matched').textContent,'25');
    assert.equal(app.element('selection-scope').hidden,false);
    assert.match(app.element('selection-scope-description').textContent,/Invoice: 25 rows selected; 5 other nonblank source rows excluded/);
    assert.match(app.element('selection-scope-description').textContent,/Missing records are missing only from this selection/);
  });
}

if(editions.trial){
  test('reference sample: replacement read cannot reuse the old committed source in a new preview',async()=>{
    const app=harness('trial');
    await app.batch([batchFile('old-invoices.csv',csvRows(2)),batchFile('old-payments.csv',csvRows(2))]);
    const replacement=app.pendingUpload('right','replacement-payments.csv');
    await app.upload('left','new-invoices.csv',new TextEncoder().encode(csvRows(30)));
    const disabledWhileReading=app.element('import-sample-button').disabled;
    const scopeDisabledWhileReading=app.element('selection-sample-button').disabled;
    app.click('import-sample-button');
    const openedWhileReading=app.element('reference-sample-dialog').open;
    replacement.finish(csvRows(30));await replacement.reading;
    assert.equal(disabledWhileReading,true,'An old committed source must not hide a current replacement read');
    assert.equal(scopeDisabledWhileReading,true);
    assert.equal(openedWhileReading,false,'The registered open handler must also reject an in-flight source read');
    assert.equal(app.element('import-sample-button').disabled,false,'The readFile finally path must re-enable a ready pair');
    app.click('import-sample-button');
    assert.match(app.element('reference-sample-sources').textContent,/replacement-payments\.csv/);
    assert.doesNotMatch(app.element('reference-sample-sources').textContent,/old-payments\.csv/);
    app.click('reference-sample-apply');
    assert.equal(app.element('right-name').textContent,'replacement-payments.csv');
    assert.equal(app.element('metric-matched').textContent,'25');assert.equal(app.element('metric-exceptions').textContent,'0');
    assert.equal(app.element('metric-rows').textContent,'50 / 50');
    app.click('bundle-button');
    const {metadata}=await bundle(app);assert.equal(metadata.sourceFiles.right.name,'replacement-payments.csv');
    assert.equal(metadata.sourceFiles.right.provenance.sourceRowCount,31);
    assert.equal(metadata.sourceFiles.right.provenance.selection.sourceRows.length,25);
  });
  test('reference sample: paired batch waits for the other current read before enabling preview',async()=>{
    const app=harness('trial');let finishRight;
    const waiting=new Promise(resolve=>{finishRight=resolve;});
    const paymentBytes=new TextEncoder().encode(csvRows(30));
    const reading=app.batch([batchFile('invoices.csv',csvRows(30)),{name:'payments.csv',size:paymentBytes.length,arrayBuffer:()=>waiting}]);
    await new Promise(resolve=>setImmediate(resolve));
    const firstPending=app.element('import-dialog').open;
    const disabled=app.element('import-sample-button').disabled;
    app.click('import-sample-button');const opened=app.element('reference-sample-dialog').open;
    finishRight(paymentBytes.buffer);await reading;
    assert.equal(firstPending,true);assert.equal(disabled,true);assert.equal(opened,false);
    assert.equal(app.element('import-sample-button').disabled,false);
    app.click('import-sample-button');app.click('reference-sample-apply');
    assert.equal(app.element('metric-matched').textContent,'25');assert.equal(app.element('metric-rows').textContent,'50 / 50');
  });
  test('reference sample: pending replacement cannot be overwritten by an already open preview',async()=>{
    const app=harness('trial');
    await app.batch([batchFile('invoices.csv',csvRows(30)),batchFile('payments.csv',csvRows(30))]);
    app.click('import-sample-button');assert.equal(app.element('reference-sample-apply').disabled,false);
    const replacement=app.pendingUpload('right','new-pending-payments.csv');
    app.click('reference-sample-apply');
    const duringRead={left:app.element('left-row-count').textContent,right:app.element('right-row-count').textContent,error:app.element('reference-sample-error').textContent};
    replacement.finish(csvRows(30));await replacement.reading;
    app.click('reference-sample-apply');
    assert.equal(duringRead.left,'No file');assert.equal(duringRead.right,'No file');assert.match(duringRead.error,/source changed/i);
    assert.equal(app.element('left-row-count').textContent,'No file');assert.equal(app.element('right-row-count').textContent,'No file');
    assert.match(app.element('reference-sample-error').textContent,/source changed/i);
    app.click('reference-sample-cancel');app.click('import-sample-button');
    assert.match(app.element('reference-sample-sources').textContent,/new-pending-payments\.csv/);
    app.click('reference-sample-apply');
    assert.equal(app.element('right-name').textContent,'new-pending-payments.csv');assert.equal(app.element('metric-rows').textContent,'50 / 50');
  });
}

if(editions.trial) {
  test('reference sample: losing both paired markers cannot revive stale explicit-row exports',async()=>{
    const app=harness('trial');
    const left=csvRows(30),right=left+'\n'+left.split('\n').slice(1).join('\n');
    await app.batch([batchFile('invoices.csv',left),batchFile('payments.csv',right)]);
    app.click('import-sample-button');app.click('reference-sample-apply');
    assert.equal(app.element('bundle-button').disabled,false);
    for(const side of ['left','right']) {
      app.click(side+'-import-button');
      app.element('import-reference-rule').value='trim';app.click('import-apply');
      assert.equal(app.element('bundle-button').disabled,true);
      assert.equal(app.element('export-button').disabled,true);
      assert.equal(app.element('compare-button').disabled,true);
    }
    assert.match(app.element('selection-scope-description').textContent,/changed after sampling/);
    app.click('compare-button');app.click('bundle-button');
    assert.equal(app.downloads.length,0);
    for(const side of ['left','right']) {
      app.click(side+'-import-button');app.element('import-reference-rule').value='exact';app.click('import-apply');
      assert.equal(app.element('bundle-button').disabled,true,'Restoring exact text alone must not revive an invalidated sample');
    }
    app.click('selection-sample-button');app.click('reference-sample-apply');
    assert.equal(app.element('bundle-button').disabled,false);
    assert.equal(app.element('metric-exceptions').textContent,'12');
  });
}

if(editions.trial) {
  for(const firstSide of ['left','right']) {
    test(`paired workbook preserves the oversized mate after a fitting ${firstSide==='left'?'invoice':'payment'} worksheet`,async()=>{
      const app=harness('trial');
      const counts=firstSide==='left'?[20,40]:[40,20];
      const bytes=new Uint8Array(await vm.runInContext(`(async()=>{
        const workbook=new ExcelJS.Workbook();
        for(const [name,count] of [['Invoices',${counts[0]}],['Payments',${counts[1]}]]) {
          const sheet=workbook.addWorksheet(name);sheet.addRow(['Invoice ID','Amount','Currency']);
          for(let i=0;i<count;i++)sheet.addRow([String(i%20+1),name==='Invoices'?'10.00':'5.00','USD']);
        }
        return workbook.xlsx.writeBuffer();
      })()`,app.context));
      if(firstSide==='left') await app.batch([batchFile('fictional-paired-workbook.xlsx',bytes)]);
      else await app.upload('right','fictional-paired-workbook.xlsx',bytes);
      const other=firstSide==='left'?'right':'left';
      assert.equal(app.element(firstSide+'-row-count').textContent,'20 rows',diagnostic(app));
      assert.equal(app.element(other+'-row-count').textContent,'No file');
      assert.equal(app.element('import-dialog').open,true,'The oversized paired worksheet must remain available in import settings: '+diagnostic(app));
      assert.equal(app.element('import-title').textContent,other==='left'?'Invoice import settings':'Payment import settings');
      assert.match(app.element('import-error').textContent,/40 data rows/);
      assert.equal(app.element('import-limit-offer').hidden,false);
      assert.equal(app.element('import-sample-option').hidden,false);
      assert.equal(app.element('import-sample-button').disabled,false);
      app.click('import-sample-button');
      assert.equal(app.element('reference-sample-dialog').open,true);
      assert.equal(app.element('reference-sample-apply').disabled,false,app.element('reference-sample-error').textContent);
      app.click('reference-sample-apply');
      assert.equal(app.element('metric-matched').textContent,'0');
      assert.equal(app.element('metric-exceptions').textContent,'12');
      assert.equal(app.element('metric-rows').textContent,'36 / 36');
      app.click('bundle-button');
      const {metadata,csv}=await bundle(app);
      const expected=firstSide==='left'?{left:12,right:24}:{left:24,right:12};
      for(const side of ['left','right']) {
        assert.equal(metadata.sourceFiles[side].provenance.sheetName,side==='left'?'Invoices':'Payments');
        assert.equal(metadata.sourceFiles[side].provenance.importedRowCount,expected[side]);
        assert.equal(metadata.sourceFiles[side].provenance.referenceSample.summary.excludedReferenceCount,8);
      }
      assert.equal(csv.rows.length,36);
      const mateLines=csv.rows.filter(row=>field(csv,row,'side')===other).map(row=>Number(field(csv,row,'source_row')));
      assert.equal(mateLines.length,24);
      assert.ok(mateLines.includes(22)&&mateLines.includes(33),'The scattered second rows for the selected duplicate references must survive in exported evidence');
      assert.deepEqual(app.networkCalls,[]);
    });
  }

  test('reference sample: one oversized two-sheet workbook supplies both complete table scopes',async()=>{
    const app=harness('trial');
    // ExcelJS row.values checks Array identity; construct row arrays in its VM
    // realm so this test does not accidentally serialize an empty workbook.
    const bytes=new Uint8Array(await vm.runInContext(`(async()=>{
      const workbook=new ExcelJS.Workbook();
      for(const [name,copies] of [['Invoices',1],['Payments',2]]) {
        const sheet=workbook.addWorksheet(name);sheet.addRow(['Invoice ID','Amount','Currency']);
        for(let copy=0;copy<copies;copy++)for(let i=0;i<30;i++)sheet.addRow(['I'+i,'10.00','USD']);
      }
      return workbook.xlsx.writeBuffer();
    })()`,app.context));
    await app.batch([batchFile('invoice-payment-workbook.xlsx',bytes)]);
    assert.equal(app.element('import-sample-button').disabled,false,diagnostic(app));
    app.click('import-sample-button');
    assert.equal(app.element('reference-sample-apply').disabled,false,app.element('reference-sample-error').textContent);
    assert.match(app.element('reference-sample-sources').textContent,/Invoices/);
    assert.match(app.element('reference-sample-sources').textContent,/Payments/);
    app.click('reference-sample-apply');
    assert.equal(app.element('metric-matched').textContent,'0');
    assert.equal(app.element('metric-exceptions').textContent,'12');
    app.click('bundle-button');const {metadata}=await bundle(app);
    assert.equal(metadata.sourceFiles.left.provenance.sheetName,'Invoices');
    assert.equal(metadata.sourceFiles.right.provenance.sheetName,'Payments');
    assert.equal(metadata.sourceFiles.left.provenance.importedRowCount,12);
    assert.equal(metadata.sourceFiles.right.provenance.importedRowCount,24);
  });
}
