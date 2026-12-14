# Reconcile — Invoice & Payment Review

Local file review edition **1.4.3** clarifies the import confirmation message. When a table cannot be selected confidently, the dialog asks you to confirm the header row and table range, then choose any unidentified reference or amount columns in **Detected columns and comparison settings**. It no longer assumes the file contains multiple tables. Table detection, automatic column choices and required confirmations are unchanged.

The retained v1.4.2 repair addresses readiness after pasting a table larger than the free trial. Once reading finishes, **Add payment records** (or its invoice counterpart) becomes available when a source is missing, and **Choose complete sample** becomes available when both source tables are ready. No row-range edit is needed to refresh these controls. Sampling still requires an explicit preview and confirmation and remains blocked while another source is reading.

The retained v1.4.1 repair addresses recovery when one recognized workbook table fits the free trial and its paired table exceeds the limit. For example, a workbook with 20 invoice rows and 40 payment rows now retains the payment table in **Import settings**, where its row-limit message, **Choose complete sample** action and eligible full-edition link remain available. The same recovery works when the payment table fits first. Sources are never silently truncated, and sampling still requires an explicit preview and confirmation.

Version 1.4.0 introduced an explicit **complete reference sample** for the free trial. Large exports can be inspected without manually copying scattered reference rows into new files. Choose both tables, confirm their reference columns, preview the proposed sample, then use it. No source changes before that confirmation.

The sample includes every row for each chosen nonblank reference **within the two chosen table ranges**, including distant duplicates. It considers references in alternating source-row order and includes a whole group only if it fits the remaining 25-row allowance on each side. One-sided references are eligible; amounts, currencies and comparison outcomes do not influence selection. A large or late group can be excluded. This is a practical test sample, not a statistical estimate of the rest of the records.

The preview and persistent scope notice show selected and excluded groups/rows, blank-ID exclusions, and rows outside the chosen ranges. The CSV identifies sampled reviews and includes exclusion counts; the JSON retains exact original row positions, table bounds, reference choices and sampling rules. Changing a source, reference column or reference interpretation requires a fresh sample before comparison/export. Exact text and safely displayed numeric XLSX IDs are supported; formula-derived reference IDs and non-exact reference rules cannot be sampled. All existing file, column, inspection and selected-row limits still apply.

The v1.3.3 filename-role repair is retained: a unique invoice-only or payment-only filename clue takes priority over a filename containing both clues. Filename detection does not prove what a file contains.

The v1.3.2 conditional row-limit offer remains unchanged. A free-trial selection above 25 data rows and no larger than 10,000 can link to the optional prepared full edition at the existing US$9 minimum one-time price, with the same 5 MiB input and 100-column limits. Other import checks still apply; the explicit complete-reference sample and editable Apache-2.0 source remain alternatives. The offer is an explicit link, not an automatic checkout or a promise that the file will import.

The v1.3.1 successive-file repair is also retained: each new single file through **Add my records** fills the next available source, and a completed pair is retained unless explicitly replaced. Full and trial editions keep the same comparison workflow, with 10,000 and 25 selected data rows per source respectively. `VERIFICATION.md` separates this patch's focused compiled checks from historical gates and any later native or publication receipts.

Version 1.3.0 adds a side-by-side review of recognizable customer IDs, customer names, dates and memos. Separate customer-ID flags can require review even when the selected reference, amount and currency agree. The earlier XLSX namespace and repeated-import repairs are retained. Ordinary contiguous reviews retain CSV schema **1.3.0**; explicit row samples use schema **1.4.0** with scope columns. JSON details format is **3**, and the underlying comparison engine remains **1.1.1**.

## When it is useful

Use Reconcile when two records of the same transactions should agree: for example, an invoice register from one system and a payment list from another. Both sources need a shared invoice/reference ID, an amount with the same meaning, and a currency. Add spreadsheets or exported tables, review differences with the original rows beside them, and save the evidence for follow-up.

For a concrete fictional example, invoice **INV-1003** records **$920.00 USD** while the payment list records **$900.00 USD**. Reconcile reports **−$20.00**, calculated as comparison B minus reference A. The original records help you investigate a fee, credit, timing difference, or entry error; the discrepancy itself does not establish its cause.

The same comparison can review other two-list workflows with stable shared IDs. It does not compare arbitrary documents or decide which source is correct. An absent reference means it is absent from the selected input, not that a payment is necessarily unpaid or unsettled.

## Start with your files

1. **Open the app and add the sources.** Extract the download and open `Reconcile.html` for the full edition or `index.html` for the offline free trial in a recent desktop browser. You can also use the hosted free trial on the product page. Select both files together, or use **Add my records** first for your invoice file and then for your payment file. To choose or replace a specific side, use **Choose file**, drop a file onto that source card, or paste a table there. A built-in fictional sample is available separately.
2. **Let recognizable tables load.** Reconcile detects supported formats/delimiters, looks past title rows for recognizable headers, and suggests reference, amount, and currency columns. A workbook with two different, identifiable tables on clearly named invoice and payment worksheets can fill both sides when the other source is empty. When both inputs have usable mappings and currencies, the comparison starts automatically. Uncertain table or column choices remain available in **Import settings** and the column controls.
3. **Review the exceptions and context.** Open an exception to see its original source rows, locations, and recorded interpretations. Recognizable customer IDs, names, dates and memos appear together. Customer-ID flags are included in **Needs review**, including groups whose financial values otherwise match. Amount differences, currency differences, missing references, duplicate groups, and invalid values remain distinct. A warning appears if the selected reference columns share no exact IDs.
4. **Save the review.** **CSV + review details** downloads an evidence CSV and readable JSON together. **Download CSV** provides the evidence CSV alone. Export before resetting, refreshing, or closing. Keep your original files alongside the report; the review ZIP does not attach them.

### Trying exports larger than 25 rows

1. Use **Add my records** to choose both exports. If you add one large file first, use **Add payment records** or **Add invoice records** in its import settings to add the other source. A workbook with uniquely recognized Invoice and Payment worksheets can make both tables available.
2. In import settings, select **Choose complete sample**. Confirm both reference columns. The table bounds shown are the scope inspected for complete groups; fix those bounds first if they exclude relevant records.
3. Review the selected references and their per-source row counts, excluded groups, blank-ID rows and outside-range rows. Select **Use this sample** to import both sources together. It keeps whole groups; it never fills the last spaces by splitting a duplicate group.
4. Review the exceptions and save **CSV + review details**. Keep the original files separately. The sample does not review excluded records or other worksheets. A matched sample does not establish that the remaining records match.

If a reference group alone exceeds 25 rows on either side, it is excluded rather than split. If no usable sample leaves at least one row on each side, the app explains the limitation instead of importing a partial group. A bounded input can still fail structural or identifier-safety checks before sampling; the feature does not bypass them.

When selecting two files together, confirm the source cards show the intended invoice/reference file on A and payment/comparison file on B. Filename clues can assist assignment but cannot establish the business meaning of either table.

If there is no currency column, choose a supported default currency for that source. The app does not infer USD or another currency from your location or from a bare `$` symbol. Imported data and its interpretation remain inspectable; automatic detection is a convenience, not proof that two columns describe the same business event.

## Supported inputs and limits

| Input or limit | Current behavior |
| --- | --- |
| Excel | Unencrypted `.xlsx` workbooks, with selectable worksheet/header/data range. The parser is bundled locally. |
| Delimited text | `.csv`, `.tsv`, `.tab`, and `.txt`; comma, tab, semicolon, or pipe delimiters. Quoted fields and embedded newlines are supported. Ambiguous delimiters need a choice. |
| Text encodings | UTF-8, with or without a BOM; UTF-16 little-endian or big-endian when identified by a BOM. Other encodings are rejected rather than silently replaced. |
| Pasted tables | Tabular text, including tab-separated clipboard data from a spreadsheet, through the same delimited-text importer. |
| File size | Up to **5 MiB (5,242,880 bytes) per file** or pasted input. |
| Selected table | Up to **100 columns** and **10,000 data rows per source in the full edition**, or **25 data rows per source in the free trial**. No silent truncation; complete-reference sampling is an explicit trial choice. |
| Inspection bounds | Up to 50,000 delimited records or worksheet row positions, 256 source columns, and 250,000 inspected cells. XLSX also has a 30-sheet cap, 32 MiB total expanded size, 16 MiB per ZIP entry, and 1,000-entry cap. A source can hit these limits before a smaller table is selected. |
| Unsupported inputs | Legacy `.xls`, `.xlsb`, macro-enabled workbooks, password-protected workbooks, PDF, images/OCR, and native accounting/bank connections. Export a supported table from the original system. |

Headers in the selected table must be nonblank and distinct. Title rows outside the selected table can be excluded while their source positions remain recorded. Merged cells intersecting the selected header or data are rejected; merged title cells outside it can remain. Hidden sheets are available for explicit selection and are not automatically preferred.

**Choose complete reference sets.** Optional row/column ranges let you exclude titles, footers, or unrelated sections. The ordinary selected data range is contiguous. The explicit complete-reference sample can select scattered original row positions within that base range. Total/subtotal/balance-like rows are retained with a warning; the app does not silently remove them. If you narrow a source to fit the trial or another limit, include every row for each selected reference on both sides, including duplicates. An arbitrary first 25 rows can create misleading missing-record results or omit a duplicate that changes a group’s review status. The explicit sample inspects the entire chosen base ranges to retain all rows for its selected IDs. Exclusion counts and selected ranges are recorded, but excluded row contents are not included in the evidence CSV.

## How values are interpreted

**References.** Exact text is the default, including case, outer spaces, and leading zeros. Optional settings can ignore outer spaces, or outer spaces and case. Those changes are recorded with the original and comparison reference. This is explicit normalization, not fuzzy matching. Repeated references remain grouped for review; they are never automatically paired, summed, netted, or allocated.

For numeric XLSX IDs, supported display formats can preserve zero-padding such as `00007` while retaining the underlying numeric value `7` in the evidence. This does not reproduce every Excel custom format. Unsafe numeric precision, scientific-notation references, and unsupported numeric ID formats are blocked. Changing formatting cannot recover digits already lost by the source system; obtain those identifiers as text.

**Amounts and currencies.** Clear examples can identify decimal-point or decimal-comma text conventions, and you can choose the convention explicitly. Ambiguous values such as a lone `1,234` or `1.234`, or conflicting conventions, need a decision before comparison. Supported separators/signs are normalized with the original and interpreted values retained. Values that do not fit the chosen convention are flagged invalid. Native numeric XLSX cells use their underlying number.

Amounts have an integer part and at most two decimal places and are compared as signed integer cents. There is no rounding or exchange-rate conversion. Supported codes are: AED, AUD, BGN, BRL, CAD, CHF, CNY, CZK, DKK, EUR, GBP, HKD, HUF, IDR, ILS, INR, MXN, MYR, NOK, NZD, PHP, PLN, RON, SAR, SEK, SGD, THB, TRY, TWD, USD, and ZAR. A symbol does not determine the currency. Compare the same amount basis on both sides: invoice total, gross receipt, and net payout are not interchangeable.

**Formulas.** Formulas in mapped XLSX reference, amount, or currency cells are rejected by default. You may explicitly select **Use saved formula results in mapped columns**. The app then uses the saved result without recalculating and records that choice; the saved result may be stale. Missing results, error results, unsafe IDs, and unsuitable mapped value types still fail validation. No formulas, macros, or external workbook links are executed.

Accepting an export does not establish platform compatibility. Bank descriptions without shared references, one payout covering many invoices, installments, credits, and line-item exports can require preparation or manual investigation. Reconcile does not infer those relationships.

## What matched means, and how context is reviewed

The financial comparison still uses the selected reference, amount and currency. A one-to-one group receives the engine's `matched` status when those values agree under the recorded import rules. Version 1.3 adds a separate context assessment; it does not change reference grouping, monetary arithmetic, or payment allocation.

The **Matched** count and filter in the app include only financial matches with **no context review flag**. **Needs review** includes every financial exception plus any group carrying a context flag. A financially matched group with a customer-ID flag appears as **Review customer ID**. A missing flag is not a certification that the customer, dates, payment status or business records are correct.

When the selected tables contain recognizable context headers, the evidence dialog shows customer IDs, customer names, invoice dates, payment dates, clearing dates and memos together, with their original headers and source rows. The complete original selected rows remain available below this summary. A column that is not recognized by the context rules still appears in that original-row evidence.

Customer-ID comparison is limited to a one-to-one reference group with unambiguous, usable customer-ID fields. It compares exact original field text; it does not apply a customer-name match, cross-system ID lookup or a new customer-ID normalization rule. Different values create an advisory review flag. Two systems can legitimately assign different IDs to the same customer, so the flag alone does not establish that the payment belongs to the wrong customer. Equal ID text also does not establish identity across different ID systems.

When both sides have recognizable customer-ID columns in a one-to-one group, blank values, ambiguous column candidates, formula-derived identifiers, spreadsheet errors and unsafe or display-formatted numeric IDs receive an unassessed-context review flag. When one or both sides lack a recognizable ID column, the assessment is unassessed without adding a flag; a financial match can remain in Matched, with customer identity unchecked. Formula results used in the financial mapping do not authorize a formula-derived customer ID as a verified identifier. Repeated references retain their source-row groups without selecting or inventing customer pairs.

Names, invoice/payment/clearing dates and memos are **displayed context**, not automated validations. Different field meanings are retained separately: an invoice date is not a clearing date. A memo mentioning a fee or credit does not prove why an amount differs. Keep checking that the shared reference identifies the same business record in both sources, particularly when invoice numbers are reused across customers.

## Evidence and exports

Version 1.3 exports CSV report schema **1.3.0** and JSON details format **3**. The underlying comparison engine remains version **1.1.1**. Consumers of older reports must recognize the new schema and context fields; current output is not byte-compatible with earlier 1.1.x or 1.2.x exports.

The review ZIP contains:

- `reconcile-evidence-report.csv`: one evidence row for each row in the selected source tables, regardless of screen filters. It includes source format/sheet/row, original reference/amount, comparison reference/amount, normalized currency, financial status/errors, recorded changes, and selected original columns. The added `needs_review`, `context_flags`, `customer_id_assessment` and `context_fields` columns preserve the review decision and recognized original context. Flags and context-field details use JSON text inside CSV cells.
- `reconcile-review-details.json`: edition/version, mapping/defaults, selected ranges, source/exclusion counts, import settings, warnings, interpretation changes, formula/display disclosures, and mapped XLSX cell metadata. Its `contextReview` section records detected columns, summary counts, assessment rules, and per-group original fields, flags and assessment reasons.

The CSV `status` and JSON financial summary retain the underlying engine's financial status. A row may therefore have `status=matched` and `needs_review=true` when a customer-ID flag applies. Use `needs_review` and the context fields when reconstructing the app's review queue; the financial matched total alone is not the app's clean Matched count. Context flags do not add a monetary difference or establish money owed or recoverable.

CSV values that could be treated as spreadsheet formulas receive a protective text prefix; that prefix can affect their appearance when opened in a spreadsheet. Group differences appear once. The displayed known amount difference includes only valid one-to-one, same-currency mismatches; it excludes missing, duplicate, invalid, and cross-currency groups. It is not a total of money recoverable or owed.

Source and interpretation changes invalidate the previous result. A failed read preserves the prior loaded source where possible; inspect any error before using an existing result. Personal inputs are not silently combined with the remaining fictional sample. Empty and whitespace-only references are individual invalid records rather than matches to each other.

## Try the fictional context examples

Source packages include three fictional fixtures under `samples/context-review/`. Add `customer-context-invoices.csv` and `customer-context-payments.csv` together: the expected result is **0 clean Matched, 2 Needs review, 4 / 4 source rows and −$20.00 USD** known amount difference. `CHECK-002` has equal financial values but different customer IDs; `CONTEXT-001` has a $20 difference and a source memo that does not prove its cause.

After clearing the inputs, add `customer-context-guards.xlsx` once. Its Invoices and Payments sheets load automatically, with **0 clean Matched, 2 Needs review, 4 / 4 rows and no known monetary difference**. `PAD-1` retains underlying numeric ID `7` with display `00007`; `FORM-2` retains an uncached formula-derived ID. Both require review instead of an automatic customer-ID match. These optional fixtures do not replace the app's existing embedded sample.

## Local operation and platform connections

The delivered HTML performs imports, comparison, and exports on your device. Its parser, application code, styles, and fictional examples are bundled. It requires no installer, account, AI service, external library download, or Reconcile server. Originals are not overwritten. Working data is held in browser memory and clears when the app is reset, refreshed, or closed; download your review first. Your device, browser extensions, and browser download/sync settings remain outside the application's control.

The source package also includes **development code** for a Google Sheets reader under `connectors/`. It is not activated or included in the local app runtime, and there is no live connection button. Provider registration, an appropriate hosted origin, required authorization/verification, and a real account test remain outstanding. QuickBooks/Stripe connection architecture is documented as future work. No native platform connection is promised by this edition. Cross-file value-based mapping and persistent import profiles are also not current product features.

## Browser requirements and support

Use a recent desktop browser supporting JavaScript BigInt, TextEncoder/TextDecoder, Blob downloads, native dialogs, and file selection. XLSX additionally needs streaming raw-deflate decompression (`DecompressionStream` with `deflate-raw`); when unavailable, use a supported text export. Compatibility with every browser, operating system, workbook layout, or locale is not claimed. `VERIFICATION.md` separates automated checks, final build verification, and native browser observations.

The historical 1.3.0 compiled gate passed **176 tests with zero failures or skips**, including full/trial context review, escaped source text, exports, original-row retention and a 10,000-row-per-source duplicate group. Its native Chrome checks and 250 export assertions are preserved in `docs/history-v1.3.0/VERIFICATION.md`; they do not certify the new 1.4.3 bytes. The current release's automated and native verification status is recorded in `VERIFICATION.md`. Internal QA does not represent a customer order or a public release.

For product or defect questions, use the purchase page's contact/comments channel. Do not post private files, customer names, or account details publicly. This is a prepared software download, not managed bookkeeping or a promise of custom integrations, future updates, or a response deadline. The review cannot establish source authenticity, payment settlement, or the correctness of the business records.

## License, source, and rebuilding

Reconcile application code is **Apache-2.0**; read `LICENSE` and `NOTICE`. Bundled **ExcelJS 4.4.0 is MIT-licensed**; its license and provenance are in `vendor/`. Purchase does not add an exclusive-use or no-redistribution restriction. AI assistance was used in development and documentation; the app uses deterministic local code and makes no AI calls.

Readable source is in `source/`; fictional fixtures are in `samples/` and `tests/fixtures/`. The recorded 1.3.0 sample outputs are `samples/expected-report-v1.3.0.csv`, `samples/expected-review-details-v1.3.0.json` and `samples/expected-review-bundle-v1.3.0.zip`. Ordinary v1.4.3 reviews retain the historical sample CSV format and comparison results; new JSON exports identify application version 1.4.3. Explicit row samples add the CSV 1.4.0 scope columns. Older expected outputs remain as compatibility fixtures for the unchanged engine. The unversioned `samples/expected-review-bundle.zip` is a preserved historical 1.1.1 fixture. Prior README, NOTICE and verification records are preserved under `docs/history-v1.2.2/`, `docs/history-v1.3.0/`, `docs/history-v1.3.1/`, `docs/history-v1.3.2/`, `docs/history-v1.3.3/`, `docs/history-v1.4.0/`, `docs/history-v1.4.1/` and `docs/history-v1.4.2/`. `source/origin.json` records the original source lineage; the release is described in `NOTICE` and `docs/RELEASE-NOTES-v1.4.3.md`.

Developers can rebuild and check the source with:

```sh
python3 build.py --edition all
env -u RECONCILE_TEST_SOURCE node --test tests/*.test.mjs tests/*.test.js connectors/*.test.mjs
```

Python and Node.js are not required to use the app. The builder reads included files, checks the expected engine/vendor bytes, and generates the paid HTML, trial HTML, release ZIPs, checksums, and `BUILD-MANIFEST.json`. An extracted edition-specific source package builds only its configured edition. The Google connector stays outside both HTML runtimes.

## Workbook value representation

Workbook evidence shows underlying cell values rendered as text. It does not reproduce the workbook layout or every display format. The JSON details retain type, source numeric text, number format, and formula/cache metadata for mapped cells; interpreted references and amounts remain separate from the source values. Keep the original workbook with the exported review.
