# Reconcile 1.2.2 — source settings and repeated-import reliability

This follow-up patch preserves the XLSX namespace compatibility repair released in 1.2.1 and fixes three related import workflows in both application editions.

- Replacing a source or selecting a different worksheet clears the old default currency and refreshes column detection. The replacement must supply its own currency column or receive an explicit default before comparison and export.
- Editing the same unchanged source table preserves confirmed reference/amount mappings and its explicit currency, including when only the selected data-row range changes.
- Clear files followed by a recognizable invoice/payment workbook fills both sides automatically, including repeated clear-and-import cycles. Pending reads, manual table choices and newer selections remain protected from late callbacks and stale settings.

The normal compiled release gate covers 159 tests, including all prior namespace checks and nine reliability regressions. Native currency-replacement, settings-retention and repeated-workbook checks are specified in `docs/NATIVE-QA-v1.2.2.md`; results and publication status are recorded separately after package creation.

The paid edition remains $9 minimum once with 10,000 selected data rows per source; the free trial remains 25. Both retain 5 MiB input and 100 selected-column limits. Matching engine 1.1.1, CSV schema 1.2.0, JSON format 2, local processing and exact-reference matching remain unchanged. No customer-platform connection is activated.

Product: https://idiego612.itch.io/reconcile-csv-review
