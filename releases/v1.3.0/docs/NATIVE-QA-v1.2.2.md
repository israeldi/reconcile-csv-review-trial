# Native browser verification: Reconcile 1.2.2

Use the consolidated candidate HTML, identified by its build-manifest hash.
These checks use only fictional data. They require no account connection,
payment, customer records or external upload destination beyond the app's
local file inputs. Confirm the application version is 1.2.2 and record the exact candidate HTML hash.

Fixtures are under:
`tests/fixtures/reliability/`

There are four files. The two `invoices.csv` files deliberately have the same
filename and headers but different amounts. The workbook is the parser owner's
existing namespace-prefixed fixture, copied without alteration.

## 1. Establish manual choices, then retain them through settings edits

1. Start with an empty candidate. In Invoice records, choose
   `first/invoices.csv`. In Payment records, choose `payments.csv`.
2. Open **Detected columns and comparison settings**. For invoices, set
   **Reference** to `alternate` and leave **Amount** at `amount`. For payments,
   use `id` and `amount`. Neither file contains a currency column: select/use
   a default of **EUR** for both.
3. The comparison should start with **2 matched groups**, **0 groups to review**,
   **4 / 4 source rows** and no nonzero amount difference.
4. Open invoice **Import settings**. Set **Amount format** to **Decimal point**.
   Leave the worksheet/header/column selection unchanged and apply.
5. The app should still show **2 matches**. The invoice Reference choice must
   remain `alternate`, and both explicit currencies must remain EUR.
6. Reopen invoice Import settings, set **Last data row** to `2`, and apply.
   Expected: **1 matched group**, **1 group to review** (INV-002 only in payment
   records), and **3 / 3 source rows**. The invoice Reference must still be
   `alternate` and its currency EUR. This checks that changing only the data
   row range does not erase confirmed column meaning.
7. Download **CSV + review details**. In JSON, verify invoice reference column
   `{position: 2, name: "alternate"}`, currency `{mode: "default", value: "EUR"}`,
   amountConvention `dot`, and invoice dataRowCount `1`. The payment source
   remains two rows with default EUR.

## 2. Replace with another source without inheriting its currency

Continue from check 1.

1. In Invoice records, choose `replacement/invoices.csv`. The browser should
   show the same filename `invoices.csv`, but this is a new file selection.
2. Expected: invoice count becomes **2 rows**; invoice default currency is
   **blank**; comparison and both report-download buttons are disabled. The
   prior result is cleared. The payment default remains EUR because that source
   was not replaced. The invoice columns are freshly detected, so Reference
   may return to `id` rather than inheriting the manual `alternate` choice.
3. Explicitly set invoice Reference back to `alternate` and invoice currency
   to EUR. Expected: **0 matched**, **2 amount differences**, **4 / 4 rows**, and
   **−€20.00** total known difference (payments minus invoices).
4. A downloaded review should use the replacement invoice amounts **20.00**
   and **22.00**, never the old 10.00/12.00 values. This confirms that the new
   source became authoritative only after its own required choices were made.

## 3. Clear, load a workbook, clear, then load it again

1. Click **Clear files**. Both source cards must show **No file** and exports
   must be disabled.
2. Use **Add my records** or the Invoice records file input to choose
   `namespace-prefixed-two-tables.xlsx`.
3. Expected: both source cards are filled from the workbook; the selected
   worksheets are **Invoices** and **Payments**. There are **1 matched group**,
   **1 group to review**, **4 / 4 rows**, and **−$20.00** known difference.
4. Click **Clear files** and select the same workbook again.
5. The same two-side automatic fill and results must recur. No refresh and no
   manual payment-file selection should be needed.
6. Download the review. Verify four CSV evidence rows; invoice worksheet rows
   **4 and 5**; payment worksheet rows **2 and 3**; source worksheet names
   Invoices/Payments; for the zero-padded numeric invoice ID, raw source reference
   `7` and comparison reference `00007` when inspecting the corresponding
   evidence. The JSON must retain the selected edition's
   row limit (25 in trial, 10,000 in full), application version from the
   consolidated build, matchingEngineVersion `1.1.1`, and CSV schema `1.2.0`.

## Recording the result

Record the candidate HTML hash, tested surface (hosted trial or downloaded
full HTML), pass/fail for each numbered section, and hashes of downloaded
review files. A screenshot should show the final workbook's two populated
source cards and four-row result. Native completion means all assertions above
were observed; successful upload alone is not completion.

The asynchronous edge cases—old reads finishing after reset, newer pending
sources, pending table choices, and stale settings dialogs—are covered by the
focused automated regressions and the normal compiled gate. No timed manual
race exercise is required for this native check.
