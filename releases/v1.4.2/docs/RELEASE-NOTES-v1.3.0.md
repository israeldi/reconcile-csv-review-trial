# Reconcile 1.3.0 — review customer context beside financial differences

**Prepared 1.3.0 release.** Both compiled editions passed the 176-test automated gate, and native Chrome checks passed for the exact gated trial HTML. The tested scope is recorded below and in `VERIFICATION.md`. A draft QA upload is not a public release; separate package and publication receipts identify the downloadable artifacts and their availability.

## What changes

Recognizable customer IDs, customer names, invoice dates, payment dates, clearing dates and memos are presented together in the evidence dialog, with original headers and source rows. The full original selected rows remain available. This makes it easier to inspect whether a shared reference actually identifies the same business record.

Customer-ID comparison is a separate advisory assessment. A one-to-one reference group with usable, unambiguous customer-ID columns is checked for exact original text agreement. Different IDs require review even when the selected reference, amount and currency agree. Different systems can assign different IDs to the same customer; neither a difference nor equal ID text establishes real-world identity.

When both sides have recognizable ID columns in that one-to-one scope, ambiguity, blanks, formulas, errors and unsafe or display-formatted numeric IDs receive a context-review flag instead of a successful comparison. If one or both sides lack a recognizable ID column, customer identity remains unassessed without adding a flag. A financially matched group can then remain in the Matched filter, with no identity validation implied.

Duplicate groups preserve each source row without choosing pairs. Names, dates and memos are displayed for inspection; the application does not validate date relationships or infer that a memo explains a financial difference. Header recognition tolerates supported label variations; customer-ID values are not trimmed, case-folded or padded.

## Review queue and counts

- **Needs review** includes financial exceptions and context-flagged groups.
- **Matched** includes financial matches with no context flag.
- A financial match with a context flag is labeled **Review customer ID**.
- Financial engine status and monetary calculations remain unchanged. Context flags do not add money to the known amount difference or prove recoverable funds.

The absence of a context flag does not certify customer identity, dates, completeness or settlement. Check the same-business-record assumption, especially when multiple customers reuse invoice-number sequences.

## Export compatibility

| Component | New release |
| --- | --- |
| Application version | `1.3.0` |
| Financial engine | `1.1.1`, unchanged |
| Evidence CSV schema | `1.3.0` |
| JSON details format | `3` |

The CSV adds `needs_review`, `context_flags`, `customer_id_assessment` and `context_fields`; its `status` column still describes the financial comparison. A `matched` financial row can therefore require review. JSON's `contextReview` section records detected columns, original context, per-group flags, reasons and review membership. The financial summary stays separate from context-review counts.

Both exports retain every selected source row regardless of the active screen filter. Existing source-coordinate, original/interpreted value, formula and formatting evidence is retained. Consumers of previous exports must handle the new schemas rather than assume identical columns or JSON shape.

## Preserved behavior

The 1.2.2 XLSX namespace repair, source-replacement currency reset, same-table mapping retention, repeated Clear-and-workbook loading and stale-read guards remain. Exact reference grouping, integer-cent arithmetic, supported currency rules, local processing and original-file preservation are unchanged.

The free trial remains 25 selected data rows per source. The prepared full edition remains US$9 minimum once and 10,000 selected rows per source. Both retain 5 MiB input and 100 selected-column limits plus existing inspection bounds. No active Google Sheets, accounting-platform or bank connection, runtime AI, fuzzy matching, customer-ID translation, duplicate summation or payment allocation is added.

## Documentation and verification

The compiled gate passed **176 tests, with zero failures, cancellations or skips**. It includes eight context-helper tests and nine added integration/coverage tests beyond the 159-test baseline. Both compiled editions exercise the review queue, source-text escaping, exports and workbook customer-ID guards. A maximum-size duplicate case checks all 10,000 rows from each source without pairing customer IDs or mixing their context. Historical sample fixture bytes, financial counts and monetary differences remain unchanged.

Native Chrome checks used the gated trial HTML in a draft QA upload. The CSV scenario automatically produced zero clean matches, two groups needing review, four of four source rows and a known difference of −$20.00 USD. The financially matched group with different customer IDs appeared in review with readable side-by-side fields and original row numbers. The amount-difference group retained invoice/clearing dates and the source memo without treating that memo as proof of a cause. The empty Matched filter did not limit the actual review-bundle download, and Clear files removed both inputs/results and disabled exports.

A second native scenario automatically loaded both sheets of an independently authored XLSX workbook. The numeric customer ID with a different zero-padded display and the uncached formula-derived ID remained unassessed and flagged. The UI showed zero clean matches, two groups needing review, four of four rows and no known monetary difference; original values were retained. The full edition is covered by the compiled gate, not a separate native run. Other browsers, mobile devices, operating systems and direct local-file execution are outside this recorded native scope.

Independent inspection of the two actual browser-downloaded ZIPs passed **250 assertions with no discrepancy**. Both bundles retained all four selected rows, original customer/date/memo fields and source coordinates, correct CSV/JSON versions, and matching context metadata. Financial statuses and complete financial summaries were unchanged from the frozen prior engine on those source values. The three fictional native fixtures are included under `samples/context-review/` in source packages, with expected results explained in the README; the embedded sample is unchanged.

The prior README, NOTICE and verification scope are preserved under `docs/history-v1.2.2/`. Current behavior and limitations are in `README.md`; observed automated/native evidence and its limits are in `VERIFICATION.md`. `NOTICE` retains its candidate-stage statement as development history and remains unchanged from the tested HTML. Final build and publication receipts determine the artifact identities and actual released status. These internal checks do not establish a sale, customer adoption or income.

Product: https://idiego612.itch.io/reconcile-csv-review
