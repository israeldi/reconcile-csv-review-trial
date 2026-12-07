# How to reconcile invoice and payment spreadsheets at month-end

A practical, duplicate-aware review for two exports that share invoice or reference IDs. The walkthrough uses entirely fictional data and works as a manual Excel exercise without buying software.

## 1. Check whether the two exports should agree

- Use the same business population and cutoff; a later clearing date may explain a difference, but does not prove its cause.
- Compare the same amount basis: an invoice total is not automatically comparable with a net processor payout after fees.
- Keep IDs as text, including case, spaces and leading zeros. Import ID columns as text rather than allowing Excel to infer numbers.
- Preserve currency and original source rows. Do not add USD and EUR values together.
- Keep all rows belonging to selected references on both sides. Do not take an arbitrary first 25 rows from each list.

This workflow flags exceptions for a reviewer. It does not post entries, allocate installments, determine settlement, or certify the books.

## 2. Try the fictional input files

- [Invoice register](invoices.csv) — seven records.
- [Payment register](payments.csv) — six records.

Open each with its own worksheet in a workbook. Name the worksheets **Invoices** and **Payments**. The example has headers in row 1, references in column A, amounts in B, currencies in C and customer IDs in D.

## 3. Count occurrences before looking up any amount

A first-match lookup can hide repeated reference values. In Excel, add two helper columns to the Invoices sheet:

| New column | Formula in row 2 |
| --- | --- |
| G: rows in invoice register | `=SUMPRODUCT(--EXACT(A2,$A$2:$A$8))` |
| H: rows in payment register | `=SUMPRODUCT(--EXACT(A2,Payments!$A$2:$A$7))` |

Copy down to row 8. The EXACT comparison is intentional: ordinary COUNTIF and lookup comparisons can be case-insensitive. These ranges are specific to this small example; adapt them to the actual data extent and locale's formula separators. Reject blank references before interpreting counts.

On Payments, reverse the check to find references absent from Invoices:

`=SUMPRODUCT(--EXACT(A2,Invoices!$A$2:$A$8))`

Copy down to row 7. A zero count means absent from the selected data, not necessarily unpaid.

Only compare amount, currency and customer ID directly after confirming exactly one row on each side. Investigate duplicates without assuming they are erroneous or automatically summing them. Compare monetary values only when currency and amount basis agree. A different customer ID can be legitimate if two systems use different identifier schemes.

## 4. Expected exception review

| Reference | Invoice rows | Payment rows | Review result |
| --- | ---: | ---: | --- |
| INV-101 | 1 | 1 | Clean match |
| INV-102 | 1 | 1 | Amount difference — payment minus invoice = USD -20.00 |
| INV-103 | 1 | 0 | Invoice only |
| INV-104 | 2 | 1 | Repeated reference |
| INV-105 | 1 | 1 | Customer-ID review |
| INV-106 | 1 | 1 | Currency difference |
| INV-107 | 0 | 1 | Payment only |

There are seven reference groups, one clean match, six groups needing review, and 13 source rows. The known amount difference for comparable one-to-one USD records is **USD -20.00**. Do not net missing records, duplicate groups or cross-currency differences into that amount. The example's expected outcomes were independently derived by grouping the supplied CSV text; the Excel formulas and this newly authored fixture have not been executed in Excel or the hosted app.

## 5. Use Reconcile for the same workflow

[Open Reconcile's free browser trial](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/try/) and add the two original CSV files. Recognizable fields can load automatically. Review the exceptions and original rows, then export CSV plus JSON review details. Upload the original inputs, not the worksheet helper formulas.

The trial supports up to 25 selected data rows per source. The optional [prepared full download](https://idiego612.itch.io/reconcile-csv-review/purchase) is **US$9 minimum once** and supports up to 10,000 selected rows per source. Both editions have 5 MiB/file, 100 selected columns and workbook inspection bounds. The [free v1.3.0 application source](../../releases/v1.3.0/README.md) is editable under Apache-2.0. No active bank or accounting-system connection, fuzzy matching or automated payment allocation is included. File comparison runs locally in the browser.

For a previously verified example, see the [customer-ID review walkthrough](../customer-id-v1.3.0/README.md) and its recorded exports.

Created by Israel Diego, Reconcile's creator, with AI assistance. This is an educational fictional example, not an independent customer result or accounting advice.
