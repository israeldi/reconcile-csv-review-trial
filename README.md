# Reconcile — invoice and payment review

**Compare invoice and payment exports, then trace exceptions to their original rows.**
The current hosted product accepts supported Excel workbooks, delimited text
and pasted tables. It reviews exact shared references, amount differences and
customer-ID flags, with customer details, dates and memos available as context.
File contents are processed in your browser.

**[Try the live fictional example](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/walkthrough/)** — open a
preloaded review with four source rows. Inspect the original rows behind a
customer-ID flag and a $20 amount difference. You can export the evidence from
the example without supplying any files.

**[Open the browser trial on GitHub Pages](https://israeldi.github.io/reconcile-csv-review-trial/)** — try the fictional invoice and payment example directly in your browser.

**[Try Reconcile with your own files — free](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/review/)** —
a guided entry to the existing 25-selected-row-per-source browser trial. To open
the import controls directly, [use the standalone trial](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/try/).
The optional prepared full download is US$9 minimum once and supports
10,000 selected rows per source.

**[How to compare invoice and payment spreadsheets](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/guides/compare-invoices-and-payments/)** —
review source scope, duplicate references and original-row evidence before
drawing conclusions from a difference.

If you only have the reference columns, [run the free reference checker](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/tools/reference-check/)
to flag repeated IDs and references without a counterpart. For a flagged group,
[follow the duplicate-reference guide](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/guides/duplicate-invoice-references/)
to keep all rows visible before choosing a matching rule.

**[Is exact-reference review right for you?](docs/buyer-fit-and-alternatives.md)** —
A candid buyer-fit guide: when matching reference IDs and source-linked evidence help,
when another reconciliation workflow is needed, and when the free Apache-2.0 source
is a better choice than the optional US$9 prepared download.

**[Before selecting 25 rows: keep the same complete reference groups](examples/complete-reference-sampling-v1.3.0/README.md)** —
A reproducible fictional example shows how different export ordering creates
10 missing-reference groups in a small selection. The aligned sample keeps
the duplicate-reference warning and USD 20 amount difference visible.

## Current application source — v1.4.3

**[Inspect the current free source and instructions](https://github.com/israeldi/reconcile-csv-review-trial/blob/main/releases/v1.4.3/README.md)** —
Excel workbook, delimited-text and pasted-table import; customer-context review;
readable modules, bundled `index.html`, fictional fixtures, tests and licenses.
The files in `releases/v1.4.3/` are an unchanged copy of the published free
v1.4.3 source package. Its [checksums](https://github.com/israeldi/reconcile-csv-review-trial/blob/main/releases/v1.4.3/SHA256SUMS) and
[verification notes](https://github.com/israeldi/reconcile-csv-review-trial/blob/main/releases/v1.4.3/VERIFICATION.md) travel with the code.
[Download the same source ZIP](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/downloads/reconcile-free-trial-v1.4.3-source.zip).
[Previous v1.4.1 source release](https://github.com/israeldi/reconcile-csv-review-trial/releases/tag/v1.4.1) remains available.

[Follow Reconcile trial releases in your feed reader (Atom)](https://github.com/israeldi/reconcile-csv-review-trial/releases.atom)
for published versions and their release notes.

### Verify the free source download

The project download contains the same files as the versioned source directory. On macOS or Linux, run
the following command in the directory containing the downloaded file.

```sh
shasum -a 256 reconcile-free-trial-v1.4.3-source.zip
```

The expected SHA-256 is `9b22826409cdd15bd700f3d8391d5deb5151db8fc6ada18192345c320d0c57ba`.

The `index.html` checksum in the source package applies to the
[versioned application bundle](https://github.com/israeldi/reconcile-csv-review-trial/blob/main/releases/v1.4.3/index.html). The web host adds
markup when serving the browser trial, so verify a downloaded source copy
against that HTML entry.

**v1.4.3 clarifies import confirmation:** when Reconcile cannot select a table
confidently, it asks you to confirm the header and table range, then select
any unidentified reference or amount columns. A single table with an
unrecognized heading is no longer described as multiple plausible tables.
Detection, mapping, matching and limits are unchanged. The existing compiled
and source gate passed 248 tests with zero failures or skips.

**v1.4.2 repairs pasted-table recovery:** a pasted table above the trial limit
now enables the missing-source action or complete-reference sample as soon as
reading finishes. No manual settings change is required to refresh the controls.
Another source still reading continues to block sampling. The compiled full/trial
gate passed 208 tests with zero failures or skips; matching and limits are unchanged.

**v1.4.1 keeps an oversized paired workbook table available:** when a recognized
invoice sheet fits the free trial but its paired payment sheet is larger, the
payment import settings retain the error and recovery choices. The same applies
when the payment sheet fits first. Use **Choose complete sample** to preview
whole reference groups from both tables. For 26–10,000 selected rows, the existing
optional prepared-full link also remains available. The app does not discard
the second table or silently truncate it; other import checks, edition limits
and matching rules are unchanged.

**v1.4.0 adds an explicit complete-reference sample for the free trial:**
choose both tables and their reference columns, preview the proposed sample,
then apply it. Whole nonblank-reference groups within the chosen table ranges
stay together, including distant duplicates, within both 25-row allowances.
Original row positions and selected/excluded coverage remain in the evidence.
The sample does not validate omitted records or estimate whole-export results.

**v1.3.3 fixes two-file assignment when a filename contains both role words:**
when `invoice-payments.csv` is selected together with `invoices.csv`, the clear
invoice filename takes the invoice side in either selection order. This keeps
payment-minus-invoice differences and exported source roles consistent. Filenames
remain hints: confirm the labeled source cards when names are ambiguous.

**v1.3.2 adds a purchase link inside the trial's row-limit dialog:** it appears
only for a current row-limit error with 26–10,000 selected rows. The existing
price/limits, remaining import checks and editable free source are stated;
smaller complete-reference selections remain available. Other errors and the
full edition do not show the offer.

**The v1.3.1 one-file-at-a-time import fix is retained:** selecting files separately through
**Add my records** now preserves the first file and fills the next available
source. When both sources are occupied, use **Choose file** on the intended side
or **Clear files**. Matching rules, export formats and edition limits are unchanged.

From a checkout, serve the current trial locally with Python 3:

```sh
python3 -m http.server 8000 --directory releases/v1.4.3
```

Then open `http://localhost:8000/` in a desktop browser. The prepared free trial
allows 25 selected data rows per source; its source limit is editable under
Apache-2.0. It needs no paid keys or runtime service. Bundled ExcelJS carries
its MIT license and third-party notices. The optional US$9 minimum prepared
full package supports 10,000 selected rows per source.

The root application files and the instructions below preserve the historical
v1.1.1 CSV trial. Start with the versioned source above for the current product.

## Follow a worked example

**[See how spaces and case affect invoice matching](examples/reference-spaces-and-case/README.md)** —
Compare four fictional pairs under the three reference rules. See the original and
comparison IDs, including the pair that still differs by leading zeros.

**[Keep leading zeros in invoice references when importing a CSV into Excel](examples/reference-leading-zeros/README.md)** —
Try three fictional CSVs to see how `000418` and `418` create two unmatched groups,
then use the original payment export to recover the exact match.

**[Why equal invoice and payment totals still need review](https://israeldi.github.io/reconcile-matching-reference-totals/)**
Compare two fictional six-row files and inspect a repeated reference that totals $100 on each side.

**[Work through a currency mismatch in Reconcile](https://israeldi.github.io/reconcile-currency-mismatch/)**
Compare three fictional invoice and payment pairs in the free browser trial. See why equal digits
in different currencies need review, and trace a same-currency amount difference to its source rows.

**[Trace every reviewed workbook row: a complete-reference sample](examples/workbook-row-trace-v1.4.1/README.md)** —
Inspect all 36 recorded source-row locations from a fictional v1.4.1 workbook review,
including distant repeated payment rows, and try the equivalent fictional CSVs.

**[Three monthly reviews: matching totals are not matching records](examples/repeated-month-control-2026/README.md)** —
Reproduce an engine-only fictional comparison across three months, retaining every
original row and ambiguous repeated-reference group despite equal group totals.

**[The amounts match. Why does this payment still need review? — v1.3.0](https://github.com/israeldi/reconcile-csv-review-trial/blob/main/examples/customer-id-v1.3.0/README.md)**
Two tiny fictional CSVs show a USD 100 invoice and payment with differing
customer-ID text, plus a separate USD 20 amount difference. Copy the inputs,
inspect the actual screenshot and recorded exports, and reproduce the review.
Different IDs prompt investigation; they do not prove different real-world
customers.

**[Try the Excel workbook example for v1.2.2](https://github.com/israeldi/reconcile-csv-review-trial/blob/main/examples/excel-v1.2.2/README.md)** —
Download a fictional two-sheet workbook, trace a USD 20 difference, and inspect
the recorded CSV/JSON evidence and 52-second walkthrough.
[Download all example files as a ZIP](https://github.com/israeldi/reconcile-csv-review-trial/raw/refs/heads/main/examples/excel-v1.2.2/reconcile-excel-walkthrough-v1.2.2.zip).
The example uses its linked v1.2.2 hosted trial. Current source is in
`releases/v1.4.3/`; the root application files preserve v1.1.1.

**[Free Google Sheets walkthrough: do not manufacture missing invoices](examples/google-sheets-reference-population-2026/README.md)** —
A formula-based exercise using fictional 31-row exports. Reproduce misleading first-25-row checks, preserve duplicate groups, and align reference populations without buying software.

**[Month-end reconciliation checklist: missing and duplicate references](examples/month-end-reconciliation/README.md)** —
Free manual Excel exercise with exact-reference count formulas, two fictional CSVs
and seven expected review groups. Use the same inputs in the current browser trial.

## Historical root application source: v1.1.1

The hosted product and versioned examples above describe their stated releases.
The root source and instructions below are the earlier **v1.1.1 CSV trial**.
Use [the current source](https://github.com/israeldi/reconcile-csv-review-trial/blob/main/releases/v1.4.3/README.md) or the linked hosted trial for
XLSX, pasted tables and customer-context review.

This repository contains the complete source and ready-to-open `index.html` for
the free **1.1.1 browser trial**. It starts empty; a fictional sample is available
inside the app. Each input needs a header and 1–25 parsed data rows. The header
does not count toward the cap. Input with a 26th data row is rejected in full;
the app never silently truncates an import.

### When this fits

Use Reconcile when you have an invoice CSV and a payment CSV with the same
reference value on each corresponding record, amounts with at most two decimal
places, and an explicit or selected supported currency. Reference matching preserves case, spaces and
leading zeros. Duplicate references are flagged for manual review rather than
automatically paired or summed. A finding describes only the records you supply.

It does not allocate lump-sum or partial payments, infer missing references, use
fuzzy matching, convert currencies, connect to a bank, or read Excel/PDF files.
It is a manual review tool, not an accounting or payment-status certification.

### Free source and the prepared full edition

| Option | Data rows per input CSV | What you receive |
| --- | ---: | --- |
| Free browser trial / this repository | 25 | The hosted trial, readable source, full column mapping and evidence exports, fictional fixtures, tests and build script. |
| [Prepared full edition — US$9 minimum](https://idiego612.itch.io/reconcile-csv-review/purchase) | 10,000 | The prepared standalone app, source, documentation, samples and tests. |

Both editions limit each CSV to **5 MiB and 100 columns** and use the same
comparison engine. The trial source is **Apache-2.0**: you may use and modify it
under that license, including changing the row cap. The cap is an interface
setting, **not DRM**. Buying the full edition is optional; it provides the
prepared 10,000-row package. This repository does not include that paid package
or its full-edition standalone HTML.

### Source, rebuild and tests

Application files are in `source/`; `index.html` bundles them with the fictional
sample data and license text. No package installation or network access is
required to build or run the tests. From a checkout of this repository, with
Python 3 and Node.js installed:

```sh
python3 build.py
node --test tests/*.test.mjs
```

The build recreates `index.html`, `SHA256SUMS`, and separate browser/source ZIPs.
Generated ZIPs are ignored by Git. To preview the checkout over local HTTP:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000/` in a desktop browser. Direct file opening,
mobile, Safari and Firefox have not been verified; see the precise check scope
in [VERIFICATION.md](VERIFICATION.md). The original technical documentation
continues below.

Created by Israel ([idiego612](https://idiego612.itch.io/)). AI assistance was
used in development, documentation and packaging. The application makes no AI
service calls. [LICENSE](LICENSE) and [NOTICE](NOTICE) preserve the license and
source provenance.

---

## Use the trial

1. Open the hosted trial, or extract the browser ZIP and open `index.html`
   in a modern desktop browser with JavaScript enabled.
2. Choose, drop or paste two UTF-8 comma-separated CSV files, each with a header
   and **1–25 data rows**. The trial begins empty. **Load fictional sample** is
   available if you want to inspect an example first.
3. Confirm the reference, amount and optional currency columns. Select a
   supported default currency if there is no currency column.
4. Compare, inspect the original source rows behind any finding, and download
   either the CSV or **CSV + review details** ZIP.
5. **Clear files** removes working data. Refresh also starts the trial empty.

Reconcile processes your file contents in this browser; it does not upload them.
The application has no analytics, AI runtime, server processing, browser-storage
calls or external resource dependencies. The hosting platform still serves the
page and may handle ordinary visit analytics; that is separate from Reconcile's
file processing. The purchase link opens the store in another tab. Selected
original files are not overwritten. Your device, browser extensions and browser
download/sync settings remain outside this application's control.

## Exact limits and counting

Each source allows **25 parsed data rows, 5 MiB (5,242,880 bytes), and 100
columns**. A UTF-8 BOM is accepted. The header is not a data row. Empty physical
lines outside quoted values are skipped with a parser warning. A quoted
multiline record counts once. A row with an empty reference still counts and
is reviewed as invalid. Headers must be nonblank and unique.

The entire input is rejected if it exceeds the row limit. It is never silently
truncated; any previously loaded sources and review remain intact. An invalid
or header-only CSV is also rejected. After a successful source or mapping
change, the previous review is cleared and both exports remain disabled until
another comparison. Adding personal data clears the opposite fictional source
so real data is not silently compared against the sample.

If you prepare subsets, select records covering the same references from both
sources. Findings describe only the rows you supply. The trial cannot determine
whether the supplied CSVs contain all records from your business.

## Same comparison and exports

The paid 1.1.1 engine is reused byte-for-byte. Nonblank references match exactly,
including case, spaces and leading zeros. Empty or whitespace-only references
are individual invalid records. Amounts use signed integer cents, at most two
decimal places and no rounding. Currency codes are normalized as documented in
the in-app method. No fuzzy matching, payment allocation, exchange conversion,
bank connection, XLSX, PDF or OCR processing is provided. Duplicate references
remain ambiguous groups and are never automatically summed or paired.

Valid trial inputs retain the full mapping, evidence and export workflow. The
CSV keeps schema **1.1.0**, with one evidence row per supplied source row and the
same selected-column/matching-rule/blank-count context as the full app. Repeated
source-level blank counts are **not values to sum across rows**. The CSV uses
UTF-8 with BOM, quoting and protective apostrophes for spreadsheet-sensitive
text. Preserve the original files when reviewing results.

The ZIP pairs `reconcile-evidence-report.csv` with
`reconcile-review-details.json`. JSON adds `applicationEdition`, `trialLimits`
and `inputScope` to the normal 1.1.1 details, making the trial's cap and supplied
input scope explicit. It retains selected header names/positions, counts,
matching rules and the result summary. No business result or payment status is
certified by this software.

## Full edition and license

The paid prepared download accepts up to **10,000 data rows per CSV**, with the
same 5 MiB and 100-column limits. It includes the standalone app, documentation,
source, samples and tests. The price is US$9 minimum; there is no subscription,
account requirement for the application itself, or promised managed service.

The trial remains **Apache-2.0**, with `LICENSE` and `NOTICE`. AI assistance was
used in development and documentation; the app makes no AI calls. The trial cap
is a browser-interface limit, not DRM or an access-control guarantee. The paid
release files were not modified to build this trial.

## Packages, fixtures and rebuilding

The browser ZIP contains root `index.html`, this README, verification notes,
LICENSE and NOTICE.
This repository and the generated source ZIP additionally contain readable
source, tests, examples and the standard-library builder. Neither contains the
paid application ZIP or its full-edition standalone HTML. Previously generated
ZIPs are excluded from this repository; the sample CSV and JSON outputs remain
available as separate files.

In the source package, `samples/trial-25-invoices.csv` and
`samples/trial-25-payments.csv` are fictional 25-row inputs. Expected result:
**24 matched groups, one amount difference, 50 source rows, USD +0.01 known
difference**. `samples/trial-26-invoices.csv` must be rejected completely. The
original fictional nine-row-per-source example remains available in-app.

Only developers rebuilding the source need Python 3 and Node.js:

```sh
python3 build.py
node --test tests/*.test.mjs
```

The builder uses included files only and creates reproducible browser and
source ZIPs with fixed timestamps. `VERIFICATION.md` records the actual check
scope. The trial passed a desktop Chromium check over HTTP, including native file
selection, paste rejection, exports, the 25/26-row boundary and the purchase
link. Direct file:// opening, mobile layouts, Safari and Firefox were not
verified; packaging all assets inline does not itself prove compatibility.


