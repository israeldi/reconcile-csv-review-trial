# Reconcile 1.3.1 — successive file selection repair

The main **Add my records** action previously sent every single-file selection to Invoice records. Selecting an invoice file and then a payment file with that button replaced the invoice and left Payment records empty.

The action now fills the first available source, Invoice records followed by Payment records. Real loaded records, current file reads and pending import settings reserve their side. When both real sources are occupied or reserved, another single-file selection leaves them unchanged and points to the explicit **Choose file** controls or **Clear files**. Built-in fictional sample records do not prevent starting a personal review; the existing sample-retirement behavior remains in force.

Two-file selection retains its filename classification. Selecting a recognizable two-sheet workbook can still fill both empty sources. Explicit source-card selection, paste and drop retain their existing replacement behavior.

Application version is 1.3.1. The comparison engine remains byte-identical at 1.1.1, CSV schema remains 1.3.0, and JSON details format remains 3. JSON application-version metadata identifies 1.3.1. The prepared limits remain 25 selected data rows per source for the free trial and 10,000 for the full edition, with the existing size, column and inspection bounds.

Recorded 1.3.0 examples and exports remain labeled as historical recordings. This repair adds no bank connection, fuzzy matching, allocation, currency conversion or runtime AI. Current verification is documented separately in `VERIFICATION.md`.

## Verification

Both compiled editions passed 194 automated tests. Native Chrome checks over a managed HTTP preview confirmed successive invoice/payment selection and actual downloaded review evidence in both editions. The trial also passed third-file preservation, two-sheet workbook import after Clear files, and the fixed worked-example wrapper check. The evidence CSVs byte-matched the recorded 1.3.0 customer-context example while JSON recorded application version 1.3.1 and the correct edition limits. These checks do not certify other browsers, direct local-file use, public deployment or customer use. See `VERIFICATION.md` and `docs/NATIVE-QA-v1.3.1.json` for the exact scope.
