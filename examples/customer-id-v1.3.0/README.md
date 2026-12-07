# The amounts match. Why does this payment still need review?

An invoice and a payment can share a reference, amount and currency while their customer IDs differ. This small fictional example shows what to inspect before treating the pair as reconciled.

**Try it:** open the [current free Reconcile trial](https://idiego612.itch.io/reconcile-csv-review), then load the two tiny CSVs below. This walkthrough records **Reconcile v1.3.0** results from December 6, 2026. For that exact release, use the [v1.3.0 standalone trial](https://html-classic.itch.zone/html/21163371/index.html?v=1796593509).

[Watch the 43-second demonstration](https://www.youtube.com/shorts/uKzbPlkYGkc) or [read the illustrated tutorial](https://idiego612.itch.io/reconcile-csv-review/devlog/1838889/reconcile-v13-equal-amounts-can-still-need-review). Both follow the fictional v1.3.0 example below.

## The two decisions

| Reference | Invoice | Payment | Customer-ID text | Recorded outcome |
| --- | ---: | ---: | --- | --- |
| CHECK-002 | USD 100.00 | USD 100.00 | CUST-A / CUST-B | Financial values match; review the customer IDs. |
| CONTEXT-001 | USD 920.00 | USD 900.00 | CUST-A / CUST-A | Amount difference of −USD 20.00; inspect the original records. |

For CHECK-002, the differing IDs are a reason to investigate. The sources might use different ID systems, so this finding does not prove that the payment belongs to someone else. For CONTEXT-001, the payment memo mentions a wire fee, but that text does not establish why the amounts differ.

![Actual v1.3.0 review dialog showing fictional CUST-A and CUST-B values, the original dates, source rows and payment memo.](customer-id-review.jpg)

## Copy or download the sample records

All names, dates, references, amounts and memos in these files are fictional. Each file has one header and two data rows.

**[Download invoice CSV](customer-context-invoices.csv)**

```csv
reference,amount,currency,invoice_date,customer_id,customer_name
CONTEXT-001,920.00,USD,2026-11-30,CUST-A,Fictional North
CHECK-002,100.00,USD,2026-12-01,CUST-A,Fictional North
```

**[Download payment CSV](customer-context-payments.csv)**

```csv
reference,amount,currency,clearing_date,customer_id,memo
CONTEXT-001,900.00,USD,2026-12-03,CUST-A,Wire fee noted by sender
CHECK-002,100.00,USD,2026-12-04,CUST-B,Customer identifier intentionally different
```

On GitHub, open a linked CSV and use **Download raw file**; alternatively, save each complete code block under its displayed filename. Keep the header row.

## Reproduce the review

1. Open the hosted trial linked above. Load the invoice file as source A and the payment file as source B.
2. Confirm that `reference`, `amount` and `currency` are the comparison columns. These sample amounts use a decimal point. Keep the original customer fields in the imported tables.
3. Review the comparison. The recorded v1.3.0 interface shows **2 groups needing review, 0 clean matched groups, all 4 source rows, and −USD 20.00** in known amount differences.
4. Open CHECK-002. Read CUST-A and CUST-B beside their original headers and row numbers, and check the invoice date, clearing date and memo.
5. Open CONTEXT-001. Trace 920.00 and 900.00 back to row 2 of their respective files. Investigate the difference using the original business records; the memo alone cannot resolve it.
6. Download the CSV or CSV + review-details ZIP to retain the review evidence. The supplied example outputs below are the actual recorded public-trial exports.

This example needs the hosted v1.3.0 trial. The application source at this repository's root remains the earlier v1.1.1 CSV trial and does not implement this customer-context view.

## Inspect the recorded outputs

- [Evidence CSV](reconcile-evidence-report.csv): four evidence rows, one for every imported source row, including original source fields and review flags.
- [Review-details JSON](reconcile-review-details.json): selected columns, source provenance, financial summary, customer assessments and review counts.
- [SHA-256 checksums](SHA256SUMS): byte identities for this guide, its inputs, recorded outputs and screenshot.

The following table reproduces selected fields from the recorded JSON:

| JSON field | CHECK-002 | CONTEXT-001 |
| --- | --- | --- |
| `financialStatus` | `matched` | `amount_mismatch` |
| `needsReview` | `true` | `true` |
| `customerIdAssessment.status` | `different` | `same` |
| Context flag | `customer_id_differs` | None |

The financial summary contains **one matched financial group and one amount mismatch**. The review summary contains **two review groups and zero clean matched groups**. Both are correct: a financial match can still require customer-context review. Software reading the export should retain `needsReview` instead of interpreting `financialStatus: matched` alone as a cleared item.

The difference is payment B minus invoice A: 900.00 − 920.00 = −20.00. The CSV records each group difference once. Its spreadsheet-sensitive text has protective leading apostrophes; the JSON preserves the recorded structured values.

## What this check can establish

Customer-ID assessment compares recognizable, unambiguous original ID text in one-to-one groups. It preserves spaces, case and leading zeros. Equal text does not validate identity; different text may reflect different source systems. When one or both sources lack a recognizable customer-ID column, identity remains unassessed without an added flag. Unsafe or ambiguous IDs require their own review.

Names, dates and memos are review context. Reconcile does not validate them, infer fee causes, choose pairs from duplicate-reference groups, allocate combined payments or establish that the supplied records are complete. It does not connect to a bank or accounting platform. The review is a comparison aid and does not certify payment status or accounting accuracy.

## Use your own files

The current hosted product accepts supported XLSX workbooks, delimited text and pasted tables. The free trial allows **25 selected data rows per source**. The optional [prepared full download](https://idiego612.itch.io/reconcile-csv-review/purchase) costs **US$9 minimum, paid once**, and allows **10,000 selected rows per source**. Both retain the 5 MiB input and 100 selected-column limits. Choose corresponding subsets when trying real records so the comparison covers the same references on each side.

File contents are processed in your browser. Keep your original files and review exceptions before acting on the results.

Created by Israel Diego Guerra with AI assistance. This is a fictional worked example with recorded application output, not a customer testimonial or a claimed business result. The existing repository license and notices apply.
