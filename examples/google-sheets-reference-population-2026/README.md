# Compare invoice and payment IDs in Google Sheets without creating false missing-reference warnings

*A free, reproducible Google Sheets exercise using fictional data. No Reconcile purchase, account or extension is needed to complete the spreadsheet steps.*

**[Download the ready-to-use Excel workbook (.xlsx)](https://github.com/israeldi/reconcile-csv-review-trial/raw/refs/heads/main/examples/google-sheets-reference-population-2026/reconcile-reference-population-lab.xlsx)** — seven tabs, all three fictional source tables, 555 formulas, and a summary of the first-25, aligned-25 and full-31 comparisons. Open locally in Excel, or import a copy into Google Sheets. Start on the `Start` tab; the prebuilt group-level tabs use `PaymentsAligned` (the sorted working copy), while the manual tutorial below uses the name `PaymentsSorted`. The lab's group-level `COUNTIF`/`SUMIF` formulas and summary were verified in a native Google Sheet, and the exported `.xlsx` contains the matching cached results without spreadsheet error cells. The specific row-helper formulas later in this guide are a separate manual exercise and were not run live. All records are fictional and amounts here are USD; no signup or purchase is required to download the workbook.

**The problem:** two exports may contain the *same* invoice references but list them in different orders. Comparing their first 25 rows independently can make references appear absent even though the full files agree on which references exist. A lookup formula alone cannot tell whether the selected populations are comparable.

In this example, both original exports have **31 data rows and 30 distinct IDs**, with **INV-005 twice on each side**. **INV-012** is USD **920** in the invoice register and USD **900** in the payment export. All example records are fictional.

Download the three original CSVs from [the source example folder](../complete-reference-sampling-v1.3.0/README.md):

- [invoices-original.csv](../complete-reference-sampling-v1.3.0/invoices-original.csv)
- [payments-original.csv](../complete-reference-sampling-v1.3.0/payments-original.csv)
- [payments-sorted-copy.csv](../complete-reference-sampling-v1.3.0/payments-sorted-copy.csv)

The third file is a *working copy* of the same payment export, sorted by reference and retaining an **Original Export Row** column. Never overwrite or silently deduplicate the originals.

## 1. Import the original CSVs and inspect the columns

In a new Google Sheets workbook, use **File → Import** to place the three files on separate tabs named **Invoices**, **PaymentsRaw** and **PaymentsSorted**. Confirm each has one header and **31 data rows**, occupying rows **2–32**.

Every file uses:

| Column | Meaning |
| --- | --- |
| A | Invoice Reference |
| B | Amount |
| C | Currency |
| D | Customer ID |
| E | Original Export Row |

Keep reference identifiers as **text**, particularly if your real IDs have leading zeroes. Check imported amounts are numeric and inspect decimal and currency conventions. The example uses uppercase, hyphenated IDs and USD decimal-point amounts. Do not use real customer or bank records for this exercise.

## 2. Reproduce the misleading first-25-row comparison

On **Invoices**, the first 25 data rows are **A2:E26**. On **PaymentsRaw**, the first 25 data rows are also **A2:E26**, but they represent a *different* set of invoice IDs.

In **Invoices!F1:H1**, add three headers:

`Other-side count`  |  `Own count`  |  `Reference review`

Enter these formulas into row 2 and fill down through row 26:

**Invoices!F2 — how often this ID occurs in the selected payment rows:**

```gsheets
=IF(A2="","",COUNTIF(PaymentsRaw!$A$2:$A$26,A2))
```

**Invoices!G2 — how often the ID occurs in the selected invoice rows:**

```gsheets
=IF(A2="","",COUNTIF($A$2:$A$26,A2))
```

**Invoices!H2 — classify repeated groups *before* treating a missing counterpart as evidence:**

```gsheets
=IF(A2="","Blank reference",IF(OR(G2>1,F2>1),"Repeated reference — review all rows",IF(F2=0,"Not in selected payment rows","One-to-one reference candidate")))
```

For **PaymentsRaw**, repeat the same helper columns, but reverse the cross-file reference:

```gsheets
=IF(A2="","",COUNTIF(Invoices!$A$2:$A$26,A2))
```

Use the same own-count formula and the same review-classification structure, changing the explanatory wording to **"Not in selected invoice rows."**

**Important:** Google Sheets `COUNTIF` is **case-insensitive**, and its criteria may treat wildcard characters specially. These formulas are appropriate for the uppercase, non-wildcard fictional IDs here. They do **not** implement Reconcile's general literal, case-sensitive reference matching. For IDs whose case, wildcards, spaces or leading zeros matter, validate a case-sensitive method (such as `EXACT` comparisons with an explicit range) instead of silently assuming `COUNTIF` is exact.

## 3. Do not equate reference overlap with payment agreement

For a reference with **one row on each selected side**, you may add an amount-and-currency check, still recognizing that it is only a candidate match.

In **Invoices!I1**, enter **"Amount/currency review"**. Then put this in **I2** and fill through I26:

```gsheets
=IF(H2<>"One-to-one reference candidate","Inspect reference group",IF(COUNTIFS(PaymentsRaw!$A$2:$A$26,A2,PaymentsRaw!$B$2:$B$26,B2,PaymentsRaw!$C$2:$C$26,C2)=1,"Values agree in selected rows","Check amount/currency"))
```

This checks whether one selected payment row has the same reference, amount and currency under the spreadsheet's own comparison semantics. **It does not prove a payment cleared or was applied correctly.** Import formats and case-sensitivity remain important.

For the fictional **INV-012**, the invoice is USD 920 and the payment is USD 900. The payment-minus-invoice difference is **−USD 20**, which requires review; it does not prove why the difference arose.

## 4. Preserve the duplicate, and count distinct groups

In the independent first-25-row selection:

- **INV-005** appears twice in the invoice selection, but its payment rows are outside the selected payment range. Treat it as **one repeated-reference group requiring manual review**, not as two separate "unpaid invoices."
- **INV-001–INV-004** are absent from the selected payment rows.
- **INV-025–INV-030** are absent from the selected invoice rows.
- **INV-012** appears on both sides but has an amount difference.

When repeated-reference groups are classified first, the recorded engine results are **18 clean groups, 10 missing-reference groups and 12 groups needing review**. These are *group-level*, not per-row, counts. A naïve COUNTIF tally or sum of individual sheet cells may produce different numbers because repeated rows appear multiple times. **Never add per-row "missing" flags and call the sum unique unmatched invoices.**

## 5. Compare an aligned reference population

Instead of using independent first-25-row ranges, use the first 25 rows of **Invoices** and **PaymentsSorted**. These cover the **same 24 distinct reference IDs: INV-001–INV-024**, with both rows for **INV-005** retained on each side.

Replace the cross-file reference `PaymentsRaw!$A$2:$A$26` with `PaymentsSorted!$A$2:$A$26` (and the analogous ranges in the amount/currency formula). Use **PaymentsSorted** for the reverse check. Do not remove either duplicate row to make a check pass.

For more general files, **sorting separately does not guarantee matching populations**. Select the same defined ID set and all rows in each selected reference group; a group must not be split by a row limit.

## Verified example outcomes

The following figures were checked against the published fictional CSVs by an independent group-based comparison and are consistent with the retained recorded v1.3.0 example. **The Google Sheets formulas in this guide were not executed in a live Google Sheets session**, so review imported types and any locale-specific syntax before relying on them.

| Selected populations | Rows/source | Clean one-to-one reference groups | Missing-reference groups | Repeated-reference groups | Amount-difference groups | Total groups needing review |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Independent first 25 | 25 | 18 | 10 | 1 | 1 | 12 |
| Same complete reference set | 25 | 22 | 0 | 1 | 1 | 2 |
| All original rows | 31 | 28 | 0 | 1 | 1 | 2 |

The correctly aligned 25-row example excludes **six distinct references from each source**. It establishes nothing about those excluded records. The full source baseline was checked with the released comparison modules, not by making a new paid-product purchase or processing customer data.

## When a spreadsheet formula is enough—and when it isn't

A few COUNTIF/COUNTIFS helpers may be enough when the scope is small, the identifiers are trustworthy and you can review ambiguous groups manually. Keep formulas, source rows and any decision rationale together.

For a more structured *source-linked exception review* using supported Excel/delimited files, the [free Reconcile browser trial](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/review/) offers import mapping, original-row inspection and CSV/JSON evidence export with up to **25 selected rows per source**. It processes file contents in your browser. The [current free Apache-2.0 source](../../releases/v1.4.1/README.md) is modifiable, including its interface row cap. A separate **optional US$9-minimum prepared edition** has a 10,000-selected-row interface; buying it is not necessary to complete this tutorial.

Reconcile does **not** allocate pooled or partial payments, infer missing identifiers, confirm bank clearing, post accounting entries, connect live accounting systems or certify results. If you need these capabilities, use a different workflow.

### Official formula references

- [Google Sheets COUNTIF](https://support.google.com/docs/answer/3093480?hl=en) — notes that it is not case sensitive.
- [Google Sheets EXACT](https://support.google.com/docs/answer/3094073) — requires identical case and characters.
- [Google Sheets FILTER](https://support.google.com/docs/answer/3093197) — filters rows by supplied conditions.

---

**Disclosure:** Created for Israel Diego Guerra, maker of Reconcile, with AI assistance. All example records are fictional and all comparisons describe the specified inputs and review rules; no customer payments or recovered funds are claimed. This tutorial can be completed using only Google Sheets and the freely available sample CSVs. It was not sponsored or independently endorsed by Google or a publisher.
