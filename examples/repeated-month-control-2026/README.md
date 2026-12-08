# Three monthly reconciliation reviews: matching totals are not matching records

**Try the free [Reconcile own-file review](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/review/).** This worked example is for operators who must preserve repeated references and original source rows for investigation, not automatically clear a group because its amounts add up.

## Try this example without code

**Start with the free six-row sample.** Download both fictional CSVs, then open the [free desktop-browser trial](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/review/). No installation, account or purchase is needed for the trial.

- [Download invoice CSV](https://raw.githubusercontent.com/israeldi/reconcile-csv-review-trial/main/examples/repeated-month-control-2026/samples/free-six-row/invoices.csv) · [Download payment CSV](https://raw.githubusercontent.com/israeldi/reconcile-csv-review-trial/main/examples/repeated-month-control-2026/samples/free-six-row/payments.csv)
- Select both files through **Add my records**. Confirm the reference, amount and currency columns and the intended invoice/payment sides. If your browser displays the CSV instead of downloading it, save the raw file or use the linked [GitHub sample folder](samples/free-six-row/) and its Download raw file controls.
- Expected comparison: two one-to-one matches, one ambiguous duplicate group with four original rows, one USD -20 amount difference (payment minus invoice), and two missing-reference groups (one on each side). All 12 source rows are retained by the tested engine. This was independently checked with the same engine blob identified below; it is not a new browser-level test or customer review.

This six-row-per-source example is a deliberately selected subset of September: the first two matched references and every row from the final four source records on each side. It retains complete reference groups and all four exception groups from that particular synthetic month. It is not a representative sample of real invoices or evidence about omitted records.

**Download the original complete monthly files (32 data rows per source):**

| Month | Invoice CSV | Payment CSV |
| --- | --- | --- |
| 2026-09 | [Download](https://raw.githubusercontent.com/israeldi/reconcile-csv-review-trial/main/examples/repeated-month-control-2026/samples/2026-09/invoices.csv) | [Download](https://raw.githubusercontent.com/israeldi/reconcile-csv-review-trial/main/examples/repeated-month-control-2026/samples/2026-09/payments.csv) |
| 2026-10 | [Download](https://raw.githubusercontent.com/israeldi/reconcile-csv-review-trial/main/examples/repeated-month-control-2026/samples/2026-10/invoices.csv) | [Download](https://raw.githubusercontent.com/israeldi/reconcile-csv-review-trial/main/examples/repeated-month-control-2026/samples/2026-10/payments.csv) |
| 2026-11 | [Download](https://raw.githubusercontent.com/israeldi/reconcile-csv-review-trial/main/examples/repeated-month-control-2026/samples/2026-11/invoices.csv) | [Download](https://raw.githubusercontent.com/israeldi/reconcile-csv-review-trial/main/examples/repeated-month-control-2026/samples/2026-11/payments.csv) |

The original six monthly CSVs are byte-identical to the recorded test inputs. The 32-row files exceed the free interface's 25-selected-row allowance. Use its explicit complete-reference sample option where suitable, or an eligible full edition; the free six-row example above fits without sampling. All fixtures are fictional. Do not post private financial records when sharing feedback.

## Why review the group?

Fictional September example; all amounts are USD.

| Reference | Invoice rows | Payment rows | Group totals | Result |
| --- | --- | --- | --- | --- |
| 2026-09-DUP-001 | 60.00 + 40.00 | 70.00 + 30.00 | 100.00 / 100.00 | Ambiguous duplicate; inspect all four rows |
| 2026-09-DIFF-001 | 920.00 | 900.00 | 920.00 / 900.00 | -20.00 difference (payment minus invoice) |

An equal aggregate may be appropriate for a legitimate installment or other documented group. The comparison engine does not establish that relationship or settle a payment. The repeated-reference status is deliberately review-only. This is not a claim that aggregation is inherently wrong.

## Recorded engine-only results

Three fictional months each contain 32 invoice rows and 32 payment rows. Each month has 28 one-to-one financial matches, one ambiguous repeated-reference group, one amount mismatch, one reference present only in the invoice source, and one only in the payment source.

| Month | Duplicate-group total on either side | Original rows preserved in evidence | Report generated identically on repeat |
| --- | ---: | ---: | --- |
| September | USD 100.00 | 64 | Yes |
| October | USD 120.00 | 64 | Yes |
| November | USD 140.00 | 64 | Yes |

In the December 8, 2026 synthetic test, all 192 source rows were retained; six engine executions (two per month) generated identical reports within each month. A follow-up fixture generator regenerated all 12 original input/evidence/result files byte-for-byte. The source engine Git blob SHA-1 was `8dc330b3001c01d24c8865b335b9afa0b540871a`, matching the published [v1.4.1 release source at commit 94bc8246](https://github.com/israeldi/reconcile-csv-review-trial/blob/94bc8246cf0edfa325c27a076c1067e266ffdf48/releases/v1.4.1/source/engine.js).

## Reproduce the test and generate the six CSV inputs

From the repository root, using Node.js 22, run:

```sh
node examples/repeated-month-control-2026/verify.mjs releases/v1.4.1/source/engine.js ./monthly-example-output
```

The [verification script](verify.mjs) checks the exact engine blob, generates the six fictional invoice/payment CSVs, compares them, checks every original source row and the expected group statuses, and verifies the evidence CSV SHA-256 from the recorded run. It writes the input CSVs and engine-generated CSV/JSON into a new output directory; existing output files are not overwritten. Choose a fresh output directory on a repeat run.

This is a developer reproduction, **not** a test of the current browser UI, workbook parser, current app-level export bundle, offline standalone packaging, performance, payment processing, or a real customer workflow. The current application adds context and import controls not exercised here.

## Review your own compatible files

If the reference, comparable amount and currency are available in both exports, start with the [free browser trial](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/review/). Files are processed locally according to the current product documentation. The free interface allows 25 selected data rows per source. These 32-row fixtures exceed that limit; use explicit complete-reference sampling when appropriate rather than independently truncating the inputs. A sample does not establish the status of omitted records. The optional [prepared full standalone download](https://idiego612.itch.io/reconcile-csv-review) starts at USD 9 once and supports up to 10,000 selected rows per source. Both editions have 5 MiB input, 100 selected-column and workbook-inspection limits. Editable Apache-2.0 source is free.

Repeated references require manual review; Reconcile does not allocate pooled payments, establish settlement, or connect to bank/accounting systems in v1.4.1. See the [current release documentation](../../releases/v1.4.1/README.md) and [buyer-fit guide](../../docs/buyer-fit-and-alternatives.md). Please share feedback through the [trial-fit issue template](https://github.com/israeldi/reconcile-csv-review-trial/issues/new?template=trial-fit.yml) using only fictional or non-sensitive descriptions; do not post private financial records.

Creator and seller: Israel Diego Guerra. AI assisted development, documentation and the fictional example. The application comparison uses deterministic rules. No customer adoption, savings or purchase is claimed by this test.
