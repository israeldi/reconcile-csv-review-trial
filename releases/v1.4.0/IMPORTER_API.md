# Reconcile 1.2 import boundary

The import layer is independent of the byte-identical 1.1.1 matching engine.
It does not connect to a service, calculate spreadsheet formulas, allocate
payments, or guess missing currency values. UI interpretation is implemented
separately in `source/import-review.js` and `source/import-ui.js`.

## Public functions

```js
const doc = await openImport(
  { name: 'Invoices.xlsx', bytes: Uint8Array /* or ArrayBuffer */ },
  { format: 'auto', delimiter: 'auto', limits: {} }
);
const selection = doc.suggestedSelection;
const preview = previewImport(doc, selection, { maxPreviewRows: 8 });
const source = materializeImport(doc, selection, { maxRows: 25, maxColumns: 100 });
const validated = validateMappedImport(source, { id: 0, amount: 1, currency: 2 }, {
  formulaPolicy: 'reject', referenceFormat: 'displayed'
});
// Only validated.parsed should be interpreted and sent to the matching engine.
```

`openImport` is asynchronous. All other functions are synchronous. Errors
have `name: 'ImportError'`, a stable `code`, and an actionable message.

Accepted `format`: `auto`, `csv`, `tsv`, `xlsx`. Accepted `delimiter`: `auto`,
comma, literal tab, semicolon, pipe. Text is decoded with strict UTF-8, or
UTF-16LE/BE when the file has the corresponding byte-order mark. File names
`.csv`, `.tsv`, `.tab`, `.txt`, and `.xlsx` are accepted under automatic format
selection. Legacy XLS/XLSB, macros, encrypted workbooks, PDFs, images and
arbitrary ZIP archives are rejected. XLSX uses vendored ExcelJS 4.4.0; no
runtime CDN is needed.

## Document and detection

```js
{
  kind: 'delimited' | 'xlsx',
  format: 'csv' | 'tsv' | 'semicolon' | 'pipe' | 'xlsx',
  name, delimiter, encoding, byteLength, expandedBytes,
  warnings: ['...'],
  sheets: [{
    id: 0, name, hidden, rowCount, columnCount,
    usedRange: { startRow, endRow, startColumn, endColumn },
    headerCandidates: [{
      row, score, reasons, confident, startColumn, endColumn,
      mapping: {id,amount,currency}, mappingCandidates: {id:[],amount:[],currency:[]}
    }],
    suggestedSelection, suggestedMapping,
    mergedRanges: [], worksheetPart: 'xl/worksheets/sheet1.xml'
  }],
  suggestedSelection, suggestedMapping,
  detection: {
    confident, reasons: [], ambiguousSheets, ambiguousHeaders, delimiterConfident
  }
}
```

`rowCount` counts nonblank source records, including potential titles/headers.
`columnCount` is the last nonempty source column position, not just the number
of mapped fields. Header candidates inspect the first 100 nonblank records.
A confident header requires one explicit reference alias, one explicit amount
alias, unique/nonblank headers, and subsequent rows fitting its width. A score
alone is not authority to import. Multiple plausible headers/sheets and
uncertain delimiters need a choice. A UI may use an explicit worksheet name
such as Invoices/Payments to select among separate, otherwise confident tables.

A document contains private `_sheets` row storage. It is an in-memory inspection
object, not a report format. Do not serialize the entire document into exports.

## Selection and preview

```js
{
  sheet: 0,
  headerRow: 3, startRow: 4, endRow: 17,
  startColumn: 2, endColumn: 5,
  columnsExplicit: false
}
```

All row/column coordinates are **one-based original source coordinates**.
XLSX rows are worksheet rows. Delimited rows are the physical starting text
line of a logical record; quoted newlines do not renumber later source lines.
The sheet index is zero-based. End coordinates are inclusive. The first data
row must follow the header. Explicit row selection can exclude title/footer
records; excluded nonblank rows are counted and disclosed.

For a noncontiguous selection, supply optional `sourceRows`, for example
`{...selection, sourceRows: [4, 12, 17]}`. These are original `row.line`
positions, not zero-based indexes or record ordinals. The list must be nonempty
and contain unique positive integers identifying existing nonblank data records
inside the chosen `startRow`/`endRow` interval. A header row, a line inside a
quoted multiline record, a blank record, and an out-of-range or nonexistent row
are invalid. Invalid lists throw `ROW_SELECTION_INVALID`. The importer returns
the list in original source order without mutating the supplied array.

This mechanism selects records; it does not establish that references are
complete across two tables. A sample planner must inspect and validate the full
configured table scope before selecting whole reference groups. The selected
row count still has to fit the edition cap. Source files are unchanged.

The suggested column span uses the first through last nonempty header cell.
Blank outer columns are not fabricated as unnamed table fields. If selected
data has nonempty cells outside that span, materialization blocks until the
UI broadens the range or sets `columnsExplicit: true` after a deliberate column
choice. Original selected-column positions and exclusions remain in provenance.
Internal blank or duplicate headers are never silently renamed. Merged cells
intersecting the selected header/data table block import; merged titles outside
that region can remain.

Preview returns:

```js
{
  sheet, selection, headers: ['...'],
  rows: [{line, values: ['...'], cells: [cellMetadata]}],
  dataRowCount, totalRowCount, excludedRowCount, blankRowCount,
  truncatedPreview, warnings: [], suggestedMapping,
  hasOutsideColumnData, totalLikeRowCount
}
```

`truncatedPreview` means only the displayed preview is shortened. The full
selected table is always materialized or rejected. Total/balance-like rows are
retained and warned about, never silently removed. Empty lines/rows are skipped
with disclosure. Rows containing formulas without stored values are retained
so mapped-formula validation can reject them; they do not disappear as blanks.

Only when `sourceRows` is supplied, preview and materialized provenance also
contain `scopeDataRowCount`, `samplingExcludedRowCount`, and
`outsideRangeExcludedRowCount`. The first counts all nonblank data records in
the configured interval before the explicit selection; the second counts those
omitted by that selection; the third counts nonblank records outside the
configured header/data interval. Existing `excludedRowCount` equals
`samplingExcludedRowCount + outsideRangeExcludedRowCount`.
`blankRowCount` continues to describe the entire interval, so a sampled-out data
record is never called blank. Warnings distinguish the two kinds of exclusions.
Ordinary contiguous selections retain their existing return shape.

## Materialized source and cell safety

Materialization returns the engine shape plus metadata:

```js
{
  headers: ['...'], rows: [{line, values: ['...']}], warnings: [],
  provenance: {
    format, kind, name, sheetName, sheetIndex, rowMeaning, delimiter, encoding,
    selection, sourceUsedRange, sourceRowCount, importedRowCount, excludedRowCount,
    sourceColumns: [{name,position}], columnRangeExplicit, warnings: []
  },
  cellMetadata: { [originalRowNumber]: [{
    type: 's'|'n'|'d'|'b'|'e'|'o', formula: null|'...', raw, display,
    numberFormat, sourceNumericText, unsafeNumeric, scientific, displayReliable
  }] }
}
```

Text cells are preserved verbatim. Numeric amounts use the underlying numeric
value, never a rounded currency display. A numeric reference is accepted only
when it is a safe integer with at most 15 digits before display padding. Known
integer zero masks and simple quoted literal prefixes/suffixes can preserve
shown text with `referenceFormat: 'displayed'`. The raw underlying value remains
unchanged in the input object and a row/column conversion disclosure is returned.
Scientific notation and unimplemented display formats block mapped numeric IDs.
Display formatting cannot recover digits already lost by a spreadsheet.

`validateMappedImport` returns `{parsed, warnings, disclosures}` without
mutating the supplied parsed source. `parsed` is a row/value clone. The default
formula policy rejects any formula in the mapped reference, amount or currency
columns. `cached-values` accepts only present, non-error stored results, records
the source formula and used value, and warns that the cache may be stale. No
formula is evaluated. Spreadsheet errors, dates/booleans/unsupported values in
reference/amount columns, unsafe numeric amounts and unsafe numeric references
are rejected. Unmapped formulas are retained as source evidence but are not
used for matching.

For noncontiguous materialization, `provenance.selection` retains both the
configured interval and the exact normalized `sourceRows` list. Only selected
records appear in `rows` and `cellMetadata`, with their original positions and
fields. `sourceRowCount` retains its existing nonblank-source-record meaning,
including the header; `importedRowCount` is the selected data count. Merged-cell
checks remain conservative over the entire configured header/data interval.
Record-width and outside-column checks concern selected records, so callers
planning a reference-complete sample must first validate the entire scope.

## Fixed inspection limits

| Limit | Default |
| --- | ---: |
| Input bytes | 5 MiB |
| XLSX actual expanded bytes, all ZIP entries | 32 MiB |
| One actual expanded ZIP entry | 16 MiB |
| ZIP entry count | 1,000 |
| Worksheets | 30 |
| Inspected nonempty records / worksheet row index | 50,000 |
| Inspected column position | 256 |
| Inspected cells, whole document | 250,000 |
| Selected full-edition data rows per source | 10,000 |
| Selected trial data rows per source | 25 |
| Selected columns per source | 100 |

These limits are cumulative: a 10,000 by 100-cell workbook exceeds the cell
inspection cap even though each selected-dimension limit individually fits.
No inspection limit causes automatic slicing. The user must export a smaller
relevant table or explicitly select a permitted region after successful
inspection. Trial subsets must cover the same references on both sides and
include every row for those references, including duplicates.

ZIP preflight checks central/local metadata, encryption/compression support,
duplicate/unsafe names, overlapping entries, declared expansion, actual bounded
streamed expansion and CRC. Bytes are then repacked without compression before
the library parses them. Worksheet cell positions/counts and XML entity/macro
markers are checked before library allocation. This bounds resource use rather
than trusting an archive's declared dimensions. Standard browser
`DecompressionStream('deflate-raw')` is required for compressed XLSX; unsupported
browsers receive a CSV alternative message.

## Verification

Run `node --test tests/importer.test.mjs` for the ingestion hazard suite. Its
base XLSX files were created with independent Python openpyxl, not the parser
under test. The test uses the exact vendored ExcelJS browser bundle and Node's
standard ZIP deflater to construct deliberate malformed archive/XML variants.
`tests/create-import-fixtures.py` documents reproducible fictional fixture
contents. Existing matching-engine/report tests continue to verify unchanged
1.1.1 behavior; UI/export interpretation tests cover the new app boundary.

The Google Sheets connector under `connectors/` is a separate, inactive source
module. Its typed cell response has not been integrated into these functions.
A future adapter must preserve provider value/formula/source metadata rather
than flattening the response through CSV.
