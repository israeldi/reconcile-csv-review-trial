# Excel example: trace a USD 20 difference

**Fictional records, recorded with Reconcile v1.2.2 on December 6, 2026.**

**Working with your own spreadsheet?** [Open the current free browser trial](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/try/) to review an XLSX or CSV file. For the prepared download, open the [Reconcile product page](https://idiego612.itch.io/reconcile-csv-review). You can also [subscribe to product release updates](https://israeldi.github.io/portfolio-release-feed/products/).

Download the [example workbook](namespace-prefixed-two-tables.xlsx), then open the
[frozen v1.2.2 browser trial](https://html-classic.itch.zone/html/21156658/index.html?v=1796579330).
On GitHub, use **Download raw file** to save the workbook. If you downloaded the
complete example ZIP, unzip it first.

For reference **00123**, the invoice is **USD 920** and the payment is **USD 900**.
The expected difference is **−USD 20**, calculated as payment minus invoice.

## Run the example

1. Start with an empty review; use **Clear files** if records are already loaded.
2. Choose **Add my records** and select the workbook once. Its recognizable
   **Invoices** and **Payments** worksheets populate both sides automatically.
3. Expect **1 matched group, 1 group to review, and all 4 source rows covered**.
4. Open **00123** to inspect **Invoices worksheet row 4** (920 USD) and
   **Payments worksheet row 2** (900 USD).
5. Choose **CSV + review details** to download your review.

[Watch the existing 52-second walkthrough](https://www.youtube.com/shorts/Mc5rJf0ISZ0).

**Version boundary:** this repository's application and source remain the
**v1.1.1 CSV trial**, which cannot import XLSX. Use the linked browser trial for
this workbook. This example adds data and documentation; it changes no app code.

## Selected cells and the other match

| Worksheet | Header cells | Selected data cells | Columns |
| --- | --- | --- | --- |
| Invoices | B3:D3 | B4:D5 | Reference B, amount C, currency D |
| Payments | A1:C1 | A2:C3 | Reference A, amount B, currency C |

Only two data rows from each worksheet are compared. The title above the invoice
table is outside the selection.

The other group has an invoice reference stored as numeric **7**, displayed as
**00007**, and a payment reference stored as text **00007**. Both amounts are
**USD 12.50**. Reconcile records the conversion from raw 7 to displayed 00007;
the JSON preserves that interpretation rather than presenting the stored value
as original text.

## Inspect the reference output

- [Evidence CSV](reconcile-evidence-report.csv): the four supplied source rows.
- [Review-details JSON](reconcile-review-details.json): application version,
  selections, original values, recorded interpretations and result summary.
- [SHA-256 checksums](SHA256SUMS): file-integrity values for this example.
- [Source-row screenshot](source-evidence.jpg): the fictional 920/900 comparison.

![Fictional Reconcile v1.2.2 evidence: invoice 00123 at Invoices row 4 is USD 920; payment 00123 at Payments row 2 is USD 900.](source-evidence.jpg)

The CSV and JSON are the unchanged files from the actual v1.2.2 browser export.
Later releases may change export metadata or structure; this guide does not
promise identical export bytes from later versions.

## What the finding means

A matched group reflects the selected reference, amount and currency. Dates,
customer identity and memo fields remain review context; they are not validated.
The shared reference must identify the same business record in both populations.
A difference does not establish its cause, money owed or payment status.
Repeated references and partial or pooled payments require manual review.

This four-row example fits the free trial's 25 selected data rows per source.
It demonstrates this workbook, not universal spreadsheet compatibility.

The workbook is copied unchanged from the published v1.2.2 free-source fixture.
The export and screenshot were captured from that version's public browser trial.
The included [LICENSE](LICENSE) and [NOTICE](NOTICE) are retained unchanged from
the public repository; NOTICE describes its v1.1.1 source history.

Creator: Israel Diego. AI assistance was used in development and in adapting this
guide and example package. The application's comparison rules are deterministic.
