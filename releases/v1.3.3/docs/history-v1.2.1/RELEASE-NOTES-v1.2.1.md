# Reconcile 1.2.1 — XLSX compatibility repair

This patch fixes imports of standard XLSX workbooks whose XML elements use explicit namespace prefixes. The same repair applies to the free browser trial, free offline source download, and prepared full edition.

The parser now recognizes the namespaces used by workbook metadata, worksheets, styles and relationships. It preserves original worksheet positions, literal cell text, saved formulas/results, numeric source text and supported displayed IDs. Ambiguous namespace configurations fail explicitly instead of silently losing rows.

The regression gate passed 150 tests with zero failures or skips. The independent prefixed workbook produces one match, one USD20 difference, and all four source rows in both compiled editions. Native verification and publication are recorded separately after package creation.

The paid edition remains $9 minimum once with 10,000 selected data rows per source; the free trial remains 25. Both retain 5 MiB input and 100 selected-column limits. Comparison engine 1.1.1, CSV schema 1.2.0, JSON format2, local processing, and exact-reference matching remain unchanged. No customer-platform connection is activated.

The current product destination is https://idiego612.itch.io/reconcile-csv-review . No publication, reach, independent trial, sale or payout follows merely from this release artifact.
