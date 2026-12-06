#!/usr/bin/env python3
"""Rebuild the standalone HTML and reproducible ZIP with Python 3 only.

This script does not fetch packages or use the network. It reads the included
source files; no access to the original repository is needed.
"""
from pathlib import Path
import hashlib
import html
import json
import re
import zipfile

ROOT = Path(__file__).resolve().parent
HTML_NAME = "index.html"
VERSION = "1.1.1"
BROWSER_ZIP_NAME = "reconcile-free-trial-v" + VERSION + "-browser.zip"
SOURCE_ZIP_NAME = "reconcile-free-trial-v" + VERSION + "-source.zip"

def read(name):
    return (ROOT / name).read_text(encoding="utf-8")

def main():
    template = read("source/index.html")
    css = read("source/styles.css")
    engine = re.sub(r"^export ", "", read("source/engine.js"), flags=re.M)
    app = read("source/app.js")
    examples = {name: read("samples/" + name + ".csv") for name in ("invoices", "payments")}
    sample_json = json.dumps(examples, ensure_ascii=True).replace("<", "\\u003c")
    script = "(function () {\n'use strict';\nconst SAMPLE_CSV = Object.freeze(" + sample_json + ");\n" + engine + "\n" + app + "\n})();\n"
    if re.search(r"\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b|\bimport\s*(?:\(|[\s{*])", script):
        raise ValueError("Unexpected network or module-loading API in the standalone script")
    if "</script" in script.lower() or "</style" in css.lower():
        raise ValueError("Unexpected closing tag in an inline asset")
    if re.search(r"@import|url\s*\(", css, re.I):
        raise ValueError("Unexpected stylesheet resource dependency")
    license_content = "<p>Free 25-row browser trial of Reconcile " + VERSION + ". Licensed under Apache-2.0. Trial source and a reproducible build script are provided separately.</p><pre>" + html.escape(read("NOTICE") + "\n\n" + read("LICENSE")) + "</pre>"
    replacements = {
        "<!-- RECONCILE_INLINE_STYLE -->": "<style>\n" + css + "\n</style>",
        "<!-- RECONCILE_INLINE_SCRIPT -->": "<script>\n" + script + "</script>",
        "<!-- RECONCILE_LICENSE -->": license_content,
    }
    for marker, value in replacements.items():
        if template.count(marker) != 1:
            raise ValueError("Expected exactly one marker: " + marker)
        template = template.replace(marker, value)
    (ROOT / HTML_NAME).write_text(template, encoding="utf-8", newline="\n")
    filenames = [HTML_NAME, "README.md", "LICENSE", "NOTICE", "VERIFICATION.md", "build.py", "package.json", "paid-baseline-hashes.json"]
    filenames += [str(path.relative_to(ROOT)) for folder in ("source", "samples", "tests") for path in sorted((ROOT / folder).rglob("*")) if path.is_file()]
    filenames = sorted(filenames)
    manifest = "".join(hashlib.sha256((ROOT / name).read_bytes()).hexdigest() + "  " + name + "\n" for name in filenames)
    (ROOT / "SHA256SUMS").write_text(manifest, encoding="utf-8", newline="\n")
    filenames.append("SHA256SUMS")
    packages = [
        (BROWSER_ZIP_NAME, [HTML_NAME, "README.md", "LICENSE", "NOTICE", "VERIFICATION.md"], ""),
        (SOURCE_ZIP_NAME, filenames, "reconcile-browser-trial-v" + VERSION + "/"),
    ]
    for archive_name, members, prefix in packages:
        with zipfile.ZipFile(ROOT / archive_name, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for name in sorted(members):
                info = zipfile.ZipInfo(prefix + name, date_time=(2026, 12, 6, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o644 << 16
                archive.writestr(info, (ROOT / name).read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        print(archive_name + " SHA-256: " + hashlib.sha256((ROOT / archive_name).read_bytes()).hexdigest())
    print("HTML SHA-256: " + hashlib.sha256((ROOT / HTML_NAME).read_bytes()).hexdigest())

if __name__ == "__main__":
    main()
