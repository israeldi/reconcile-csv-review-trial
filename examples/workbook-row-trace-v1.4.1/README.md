# Trace every reviewed invoice and payment row to the original workbook

Equal invoice and payment totals do not tell you which individual payment rows correspond to an invoice. If the same reference occurs more than once, a reviewer may need every original row rather than an automatically allocated match.

This **fictional Reconcile v1.4.1 workbook example** documents a previously recorded free-trial review and a separate source-row verification performed December 8, 2026. It is not a customer case study or an accounting opinion.

## Inspect the recorded result

| Scope | Invoice rows | Payment rows | Shared reference groups | Total on each side |
| --- | ---: | ---: | ---: | ---: |
| Complete fictional input tables | 20 | 40 | 20 | USD 200.00 |
| Explicit complete-reference sample | 12 | 24 | 12 | USD 120.00 |
| Outside the selected sample | 8 | 16 | 8 | USD 80.00 |

Each reference has an invoice of USD 10.00 and two payment rows of USD 5.00. The second payment occurrence is separated from the first by 20 rows. The recorded free-trial review selected references 1 through 12, retaining both payment occurrences for each one. All 12 selected groups required review; none were clean one-to-one matches. The other eight groups were not reviewed.

For reference 1, the trace is:

- Invoices worksheet row 2: USD 10.00.
- Payments worksheet row 2: USD 5.00.
- Payments worksheet row 22: USD 5.00.
- Recorded status: ambiguous_duplicate (manual review).

The equal amounts are consistent with two legitimate partial payments, but the review does not allocate them, certify settlement, or say that a duplicate payment occurred.

**[Download the complete recorded selected-reference row trace (CSV)](source-row-trace.csv)** — all 12 groups and all 36 selected source-row locations, independently reconstructed from the original workbook.

## Try the workflow using the supplied fictional data

The following two CSVs reproduce the text cell values and order of the original workbook's two data tables. They are **derived fixtures**, not the original XLSX file.

- [Invoice source (20 rows)](invoices.csv)
- [Payment source (40 rows)](payments.csv)

1. Save both CSVs, then open the [free own-file review](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/review/). Import the invoice and payment sources, checking the source roles.
2. Confirm Invoice ID, Amount and Currency for each source, and exact reference matching.
3. The payment table exceeds the prepared free interface's 25-selected-row limit. Choose the explicit complete-reference sample in Import settings, inspect the proposed selected and excluded row counts, and apply it. Do not simply truncate the payment list to its first 25 rows.
4. Compare the selected reference groups and inspect the two payment rows behind each repeated reference. Export the CSV and review details before leaving the page.

Expected for this fixture's ordering and exact matching: references 1–12 selected, 12 invoice rows, 24 payment rows, 8 invoice rows and 16 payment rows excluded, 12 ambiguous groups. These are expectations derived from the **recorded XLSX test**, not a claim that this new CSV reproduction has been independently executed in the live browser. For a workbook exercise, place the two unchanged tables in separate worksheets named Invoices and Payments; the recorded workbook locations include the header at row 1.

## Verification scope and reproducibility

The original release QA used the free v1.4.1 browser interface. A separate Python standard-library verifier rechecked the recorded XLSX and app-export ZIP against source cells, reference-group completeness, exact original row coordinates, mapped amounts/currency, scope metadata and group statuses. The recheck passed **207 checks** and rejected four deliberately modified in-memory reports:

| Negative control | Rejected because |
| --- | --- |
| Duplicated physical row while preserving row count | Repeated physical worksheet row |
| Omitted distant payment row | Evidence row count |
| Altered source amount | Original source cells and provenance |
| Incorrect excluded-payment count | JSON scope totals and exclusions |

The original XLSX and app-export ZIP had these SHA-256 values:

```
cd93832406d489380648d414084c04f6251d20986893a3a9fe385111e2d1ebe0  fictional-invoices20-payments40.xlsx
b6146e0da31a4637001579d3c7534efa9f69d1ef9942fa98e5e6bb9f8b1fde75  verified-review-export.zip
```

This public example contains the derived input CSVs and the exact row-trace CSV, not the private original archive or its full verifier. The recorded checks are fixture-specific; the public reproduction exercise does not establish universal accuracy, competitor superiority, paid-edition delivery or actual customer adoption. No customer identity assessment was possible in these three-column tables.

## Use your own compatible exports

[Try your own invoice and payment records free](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/review/) using the current documented [v1.4.1 source](../../releases/v1.4.1/README.md). If you have a larger compatible selection and prefer a prepared application rather than editing the Apache-2.0 source, the documented optional full download starts at US$9 once and allows up to 10,000 selected rows per source. Other file, column and workbook-inspection limits apply. The free prepared interface allows 25 selected rows per source. Reconcile does not automatically allocate pooled or partial payments.

[Read the buyer-fit guide](../../docs/buyer-fit-and-alternatives.md) and, if useful, share non-sensitive feedback through the existing [trial-fit form](https://github.com/israeldi/reconcile-csv-review-trial/issues/new?template=trial-fit.yml). Do not submit actual financial records or private identifiers.

Created by Israel Diego, Reconcile's creator. AI assistance was used for the fixture verification and documentation. All data shown here are fictional; Reconcile's comparison is deterministic and does not use a runtime AI service.
