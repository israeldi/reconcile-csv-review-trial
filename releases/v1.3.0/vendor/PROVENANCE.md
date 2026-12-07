# Vendored XLSX parser

ExcelJS 4.4.0 browser bundle, obtained from the project's published npm package:
https://registry.npmjs.org/exceljs/-/exceljs-4.4.0.tgz

Official source and browser documentation:
https://github.com/exceljs/exceljs/tree/v4.4.0
https://github.com/exceljs/exceljs/blob/v4.4.0/README.md#browser

Original archive SHA-256:
`8adac13d192ce80e11304732d3ab96708b2c64bb54771b5da4f946e5eea55a18`

`package/dist/exceljs.min.js` is preserved verbatim as `exceljs-4.4.0.min.js`:
`7e49da68588e250dbb8bba190d2caa8ab3787cc0284bda1d8b2f805c4df742c9`

`EXCELJS-LICENSE` is the package's MIT license, verbatim. `EXCELJS-package.json`
is the package metadata, verbatim. Included third-party attribution comments
remain in the official bundle. The standalone build only removes its absent
source-map reference and escapes any HTML script-closing text.

No runtime CDN, package installation or network request is used. The workbook
adapter uses only the library's in-memory XLSX reader. The application CSP
sets `connect-src 'none'`. Macro/binary workbooks are rejected before parsing.
