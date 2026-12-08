#!/usr/bin/env python3
"""Build the offline full and free-trial editions using included files only."""
from pathlib import Path
import argparse
import hashlib
import html
import json
import re
import zipfile

ROOT = Path(__file__).resolve().parent
VERSION = '1.4.1'
ENGINE_SHA256 = '753fa9d735c6985e1ac0c7274392e9439208f6503742503941effc388f5957ed'
VENDOR_NAME = 'vendor/exceljs-4.4.0.min.js'
VENDOR_SHA256 = '7e49da68588e250dbb8bba190d2caa8ab3787cc0284bda1d8b2f805c4df742c9'
MODULES = ['source/engine.js','source/xlsx-reader.js','source/importer.js','source/context-review.js','source/import-review.js','source/reference-sample.js','source/import-ui.js','source/reference-sample-ui.js','source/app.js']

def read(name):
    return (ROOT/name).read_text(encoding='utf-8')

def digest(data):
    return hashlib.sha256(data).hexdigest()

def source_script(name):
    code = read(name)
    code = re.sub(r'^import [^\n]+;\n', '', code, flags=re.M)
    return re.sub(r'^export ', '', code, flags=re.M)

def archive(path, files, prefix=''):
    manifest = ''.join(digest(data)+'  '+name+'\n' for name,data in sorted(files.items()))
    files = {**files,'SHA256SUMS':manifest.encode('utf-8')}
    with zipfile.ZipFile(path,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as output:
        for name,data in sorted(files.items()):
            info=zipfile.ZipInfo(prefix+name,date_time=(2026,12,6,0,0,0))
            info.compress_type=zipfile.ZIP_DEFLATED
            info.external_attr=0o644<<16
            output.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
    return digest(path.read_bytes())

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--edition',choices=['all','full','trial'],default='all')
    args=parser.parse_args()
    allowed=json.loads(read('build-config.json'))['editions'] if (ROOT/'build-config.json').exists() else ['full','free-browser-trial']
    editions=[e for e in allowed if args.edition=='all' or (args.edition=='full' and e=='full') or (args.edition=='trial' and e=='free-browser-trial')]
    if not editions: raise ValueError('Requested edition is not configured in this source package')
    if digest((ROOT/'source/engine.js').read_bytes()) != ENGINE_SHA256: raise ValueError('Matching engine differs from the verified 1.1.1 baseline')
    if digest((ROOT/VENDOR_NAME).read_bytes()) != VENDOR_SHA256: raise ValueError('Vendored ExcelJS bytes do not match the official 4.4.0 artifact')
    css=read('source/styles.css')
    body='\n\n'.join(source_script(name) for name in MODULES)
    if re.search(r'\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\s*\(|\bimport\s*\(',body):
        raise ValueError('Unexpected network or runtime module API in application source')
    if '</script' in body.lower() or '</style' in css.lower(): raise ValueError('Unexpected inline closing tag')
    if re.search(r'@import|url\s*\(',css,re.I): raise ValueError('Unexpected stylesheet resource dependency')
    vendor=read(VENDOR_NAME)
    # The official bytes above are checked unchanged. A source-map comment is
    # irrelevant to the standalone artifact and would reference an absent file.
    vendor=re.sub(r'\n?//# sourceMappingURL=[^\n]+','',vendor)
    vendor=re.sub(r'</script',r'<\\/script',vendor,flags=re.I)
    examples={name:read('samples/'+name+'.csv') for name in ['invoices','payments']}
    sample_json=json.dumps(examples,ensure_ascii=True).replace('<','\\u003c')
    common_files={}
    for name in ['README.md','LICENSE','NOTICE','VERIFICATION.md','build.py','package.json','IMPORTER_API.md','INGESTION-QA.json']:
        if (ROOT/name).exists(): common_files[name]=(ROOT/name).read_bytes()
    for folder in ['source','samples','tests','vendor','docs','connectors']:
        for path in sorted((ROOT/folder).rglob('*')):
            if path.is_file() and '__pycache__' not in path.parts: common_files[str(path.relative_to(ROOT))]=path.read_bytes()
    results=[]
    for edition in editions:
        trial=edition=='free-browser-trial'
        config={'version':VERSION,'edition':edition,'maxRows':25 if trial else 10000,'maxColumns':100,'maxBytes':5242880}
        script="(function () {\n'use strict';\nconst EDITION_CONFIG = Object.freeze("+json.dumps(config,separators=(',',':'))+");\nconst SAMPLE_CSV = Object.freeze("+sample_json+");\n"+body+"\n})();\n"
        third_party=read('vendor/THIRD-PARTY-NOTICES.txt') if (ROOT/'vendor/THIRD-PARTY-NOTICES.txt').exists() else ''
        license_content='<p>Reconcile '+VERSION+(' free browser trial.' if trial else ' full local edition.')+' Application code: Apache-2.0. Bundled ExcelJS: MIT. Matching engine remains version 1.1.1.</p><pre>'+html.escape(read('NOTICE')+'\n\n'+read('LICENSE')+'\n\nExcelJS 4.4.0\n'+read('vendor/EXCELJS-LICENSE')+'\n\n'+third_party)+'</pre>'
        template=read('source/index.html')
        if "connect-src 'none'" not in template: raise ValueError('Local-only connection policy missing')
        replacements={'<!-- RECONCILE_INLINE_STYLE -->':'<style>\n'+css+'\n</style>','<!-- RECONCILE_INLINE_SCRIPT -->':'<script>\n'+vendor+'\n</script>\n<script>\n'+script+'</script>','<!-- RECONCILE_LICENSE -->':license_content}
        for marker,value in replacements.items():
            if template.count(marker)!=1: raise ValueError('Expected one marker: '+marker)
            template=template.replace(marker,value)
        filename='index.html' if trial else 'Reconcile.html'
        content=template.encode('utf-8')
        (ROOT/filename).write_bytes(content)
        destination=ROOT/'dist'/('trial' if trial else 'paid');destination.mkdir(parents=True,exist_ok=True)
        (destination/filename).write_bytes(content)
        package_files={**common_files,filename:content,'build-config.json':(json.dumps({'editions':[edition]},indent=2)+'\n').encode()}
        if trial:
            browser_name='reconcile-free-trial-v'+VERSION+'-browser.zip'
            browser_files={filename:content,**{n:package_files[n] for n in ['README.md','LICENSE','NOTICE','VERIFICATION.md'] if n in package_files}}
            for n,data in package_files.items():
                if n.startswith('vendor/') and ('LICENSE' in n or 'NOTICE' in n):browser_files[n]=data
            results.append({'name':browser_name,'sha256':archive(ROOT/browser_name,browser_files),'edition':edition})
            source_name='reconcile-free-trial-v'+VERSION+'-source.zip'
            results.append({'name':source_name,'sha256':archive(ROOT/source_name,package_files,'reconcile-browser-trial-v'+VERSION+'/'),'edition':edition})
        else:
            name='reconcile-manual-v'+VERSION+'.zip'
            results.append({'name':name,'sha256':archive(ROOT/name,package_files,'reconcile-manual-v'+VERSION+'/'),'edition':edition})
        results.append({'name':filename,'sha256':digest(content),'bytes':len(content),'edition':edition})
    (ROOT/'BUILD-MANIFEST.json').write_text(json.dumps({'version':VERSION,'matchingEngineVersion':'1.1.1','engineSha256':ENGINE_SHA256,'vendorSha256':VENDOR_SHA256,'artifacts':results},indent=2)+'\n',encoding='utf-8')
    for item in results:print(item['name']+'  '+item['sha256'])

if __name__=='__main__':main()
