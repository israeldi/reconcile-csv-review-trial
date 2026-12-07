# Reconcile — Invoice & Payment Review

Local file review edition **1.2.2**. The full edition and free browser trial use the same import and comparison workflow; their selected-data-row limits differ.

Version 1.2.2 retains the standard XLSX namespace compatibility repair from 1.2.1. It clears a previous default currency when a different source or worksheet is selected, retains confirmed column choices when editing the same table, and restores automatic two-sheet loading after Clear files. Worksheet coordinates, number formats, formulas and original values remain available. The CSV schema remains 1.2.0 and the comparison engine remains 1.1.1.

## When it is useful

Use Reconcile when two records of the same transactions should agree: for example, an invoice register from one system and a payment list from another. Both sources need a shared invoice/reference ID, an amount with the same meaning, and a currency. Add spreadsheets or exported tables, review differences with the original rows beside them, and save the evidence for follow-up.

For a concrete fictional example, invoice **INV-1003** records **$920.00 USD** while the payment list records **$900.00 USD**. Reconcile reports **−$20.00**, calculated as comparison B minus reference A. The original records help you investigate a fee, credit, timing difference, or entry error; the discrepancy itself does not establish its cause.

The same comparison can review other two-list workflows with stable shared IDs. It does not compare arbitrary documents or decide which source is correct. An absent reference means it is absent from the selected input, not that a payment is necessarily unpaid or unsettled.

## Start with your files

1. **Open the app and add the sources.** Extract the download and open `Reconcile.html` for the full edition or `index.html` for the offline free trial in a recent desktop browser. You can also use the hosted free trial on the product page. Select both files together, add them separately, drop them onto the source cards, or paste a table copied from a spreadsheet. You can load the fictional sample separately to inspect an example.
2. **Let recognizable tables load.** Reconcile detects supported formats/delimiters, looks past title rows for recognizable headers, and suggests reference, amount, and currency columns. A workbook with two different, identifiable tables on clearly named invoice and payment worksheets can fill both sides when the other source is empty. When both inputs have usable mappings and currencies, the comparison starts automatically. Uncertain table or column choices remain available in **Import settings** and the column controls.
3. **Review the exceptions.** Open an exception to see its original source rows, locations, and recorded interpretations. Exact matches, amount differences, currency differences, missing references, duplicate groups, and invalid values are distinguished. A warning appears if the selected reference columns share no exact IDs.
4. **Save the review.** **CSV + review details** downloads an evidence CSV and readable JSON together. **Download CSV** provides the evidence CSV alone. Export before resetting, refreshing, or closing. Keep your original files alongside the report; the review ZIP does not attach them.

If there is no currency column, choose a supported default currency for that source. The app does not infer USD or another currency from your location or from a bare `$` symbol. Imported data and its interpretation remain inspectable; automatic detection is a convenience, not proof that two columns describe the same business event.

## Supported inputs and limits

| Input or limit | Version 1.2 behavior |
| --- | --- |
| Excel | Unencrypted `.xlsx` workbooks, with selectable worksheet/header/data range. The parser is bundled locally. |
| Delimited text | `.csv`, `.tsv`, `.tab`, and `.txt`; comma, tab, semicolon, or pipe delimiters. Quoted fields and embedded newlines are supported. Ambiguous delimiters need a choice. |
| Text encodings | UTF-8, with or without a BOM; UTF-16 little-endian or big-endian when identified by a BOM. Other encodings are rejected rather than silently replaced. |
| Pasted tables | Tabular text, including tab-separated clipboard data from a spreadsheet, through the same delimited-text importer. |
| File size | Up to **5 MiB (5,242,880 bytes) per file** or pasted input. |
| Selected table | Up to **100 columns** and **10,000 data rows per source in the full edition**, or **25 data rows per source in the free trial**. No silent truncation. |
| Inspection bounds | Up to 50,000 delimited records or worksheet row positions, 256 source columns, and 250,000 inspected cells. XLSX also has a 30-sheet cap, 32 MiB total expanded size, 16 MiB per ZIP entry, and 1,000-entry cap. A source can hit these limits before a smaller table is selected. |
| Unsupported inputs | Legacy `.xls`, `.xlsb`, macro-enabled workbooks, password-protected workbooks, PDF, images/OCR, and native accounting/bank connections. Export a supported table from the original system. |

Headers in the selected table must be nonblank and distinct. Title rows outside the selected table can be excluded while their source positions remain recorded. Merged cells intersecting the selected header or data are rejected; merged title cells outside it can remain. Hidden sheets are available for explicit selection and are not automatically preferred.

**Choose complete reference sets.** Optional row/column ranges let you exclude titles, footers, or unrelated sections. The selected data range is contiguous. Total/subtotal/balance-like rows are retained with a warning; the app does not silently remove them. If you narrow a source to fit the trial or another limit, include every row for each selected reference on both sides, including duplicates. An arbitrary first 25 rows can create misleading missing-record results. Exclusion counts and selected ranges are recorded, but excluded row contents are not included in the evidence CSV.

## How values are interpreted

**References.** Exact text is the default, including case, outer spaces, and leading zeros. Optional settings can ignore outer spaces, or outer spaces and case. Those changes are recorded with the original and comparison reference. This is explicit normalization, not fuzzy matching. Repeated references remain grouped for review; they are never automatically paired, summed, netted, or allocated.

For numeric XLSX IDs, supported display formats can preserve zero-padding such as `00007` while retaining the underlying numeric value `7` in the evidence. This does not reproduce every Excel custom format. Unsafe numeric precision, scientific-notation references, and unsupported numeric ID formats are blocked. Changing formatting cannot recover digits already lost by the source system; obtain those identifiers as text.

**Amounts and currencies.** Clear examples can identify decimal-point or decimal-comma text conventions, and you can choose the convention explicitly. Ambiguous values such as a lone `1,234` or `1.234`, or conflicting conventions, need a decision before comparison. Supported separators/signs are normalized with the original and interpreted values retained. Values that do not fit the chosen convention are flagged invalid. Native numeric XLSX cells use their underlying number.

Amounts have an integer part and at most two decimal places and are compared as signed integer cents. There is no rounding or exchange-rate conversion. Supported codes are: AED, AUD, BGN, BRL, CAD, CHF, CNY, CZK, DKK, EUR, GBP, HKD, HUF, IDR, ILS, INR, MXN, MYR, NOK, NZD, PHP, PLN, RON, SAR, SEK, SGD, THB, TRY, TWD, USD, and ZAR. A symbol does not determine the currency. Compare the same amount basis on both sides: invoice total, gross receipt, and net payout are not interchangeable.

**Formulas.** Formulas in mapped XLSX reference, amount, or currency cells are rejected by default. You may explicitly select **Use saved formula results in mapped columns**. The app then uses the saved result without recalculating and records that choice; the saved result may be stale. Missing results, error results, unsafe IDs, and unsuitable mapped value types still fail validation. No formulas, macros, or external workbook links are executed.

Accepting an export does not establish platform compatibility. Bank descriptions without shared references, one payout covering many invoices, installments, credits, and line-item exports can require preparation or manual investigation. Reconcile does not infer those relationships.

## Evidence and exports

Version 1.2 exports CSV report schema **1.2.0** and JSON details format **2**. The underlying comparison engine remains version 1.1.1; the import interpretations and evidence layout are new. The report is not byte-compatible with the old 1.1.x CSV schema.

The review ZIP contains:

- `reconcile-evidence-report.csv`: one evidence row for each row in the selected source tables, regardless of screen filters. It includes source format/sheet/row, original reference/amount, comparison reference/amount, normalized currency, status/errors, recorded changes, and selected original columns.
- `reconcile-review-details.json`: edition/version, mapping/defaults, selected ranges, source/exclusion counts, import settings, warnings, interpretation changes, formula/display disclosures, and mapped XLSX cell metadata.

CSV values that could be treated as spreadsheet formulas receive a protective text prefix; that prefix can affect their appearance when opened in a spreadsheet. Group differences appear once. The displayed known amount difference includes only valid one-to-one, same-currency mismatches; it excludes missing, duplicate, invalid, and cross-currency groups. It is not a total of money recoverable or owed.

Source and interpretation changes invalidate the previous result. A failed read preserves the prior loaded source where possible; inspect any error before using an existing result. Personal inputs are not silently combined with the remaining fictional sample. Empty and whitespace-only references are individual invalid records rather than matches to each other.

## Local operation and platform connections

The delivered HTML performs imports, comparison, and exports on your device. Its parser, application code, styles, and fictional examples are bundled. It requires no installer, account, AI service, external library download, or Reconcile server. Originals are not overwritten. Working data is held in browser memory and clears when the app is reset, refreshed, or closed; download your review first. Your device, browser extensions, and browser download/sync settings remain outside the application's control.

The source package also includes **development code** for a Google Sheets reader under `connectors/`. It is not activated or included in the local app runtime, and there is no live connection button. Provider registration, an appropriate hosted origin, required authorization/verification, and a real account test remain outstanding. QuickBooks/Stripe connection architecture is documented as future work. No native platform connection is promised by this edition. Cross-file value-based mapping and persistent import profiles are also not current product features.

## Browser requirements and support

Use a recent desktop browser supporting JavaScript BigInt, TextEncoder/TextDecoder, Blob downloads, native dialogs, and file selection. XLSX additionally needs streaming raw-deflate decompression (`DecompressionStream` with `deflate-raw`); when unavailable, use a supported text export. Compatibility with every browser, operating system, workbook layout, or locale is not claimed. `VERIFICATION.md` separates automated checks, final build verification, and native browser observations.

For product or defect questions, use the purchase page's contact/comments channel. Do not post private files, customer names, or account details publicly. This is a prepared software download, not managed bookkeeping or a promise of custom integrations, future updates, or a response deadline. The review cannot establish source authenticity, payment settlement, or the correctness of the business records.

## License, source, and rebuilding

Reconcile application code is **Apache-2.0**; read `LICENSE` and `NOTICE`. Bundled **ExcelJS 4.4.0 is MIT-licensed**; its license and provenance are in `vendor/`. Purchase does not add an exclusive-use or no-redistribution restriction. AI assistance was used in development and documentation; the app uses deterministic local code and makes no AI calls.

Readable source is in `source/`; fictional fixtures are in `samples/` and `tests/fixtures/`. The current sample outputs are `samples/expected-report-v1.2.0.csv` and `samples/expected-review-details-v1.2.2.json`. Older expected outputs remain as compatibility fixtures for the unchanged engine, not examples of the current UI export. `source/origin.json` records the original source lineage; the current changes are described in `NOTICE` and this README.

Developers can rebuild and check the source with:

```sh
python3 build.py --edition all
node --test tests/*.test.mjs tests/*.test.js connectors/*.test.mjs
```

Python and Node.js are not required to use the app. The builder reads included files, checks the expected engine/vendor bytes, and generates the paid HTML, trial HTML, release ZIPs, checksums, and `BUILD-MANIFEST.json`. An extracted edition-specific source package builds only its configured edition. The Google connector stays outside both HTML runtimes.

## Workbook value representation

Workbook evidence shows underlying cell values rendered as text. It does not reproduce the workbook layout or every display format. The JSON details retain type, source numeric text, number format, and formula/cache metadata for mapped cells; interpreted references and amounts remain separate from the source values. Keep the original workbook with the exported review.
