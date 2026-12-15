# Keep leading zeros in invoice references when importing a CSV into Excel

An invoice reference such as `000418` may be stored as text in a CSV. If Excel converts that field to a number, the next export can contain `418`. Reconcile compares the reference text from both inputs, so that change can produce a missing payment and a payment without a matching invoice, even when both show $100.

[Run the Python notebook on Kaggle](https://www.kaggle.com/code/israeldiegoguerra/keep-leading-zeros-in-invoice-references) to compare the two reference values with standard-library Python and see which amount differences stay the same.

## Reproduce the difference in the free browser trial

1. Download the [fictional invoice CSV](invoices.csv) and the [payment CSV after conversion](payments-after-conversion.csv) using each file’s **Raw** download. Keep the CSV contents as supplied.
2. Open the [free browser trial](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/try/), choose **Add my records**, and put `invoices.csv` on the invoice side and `payments-after-conversion.csv` on the payment side. Confirm the `Reference`, `Amount`, and `Currency` columns if asked.
3. Compare the three invoice rows with the three payment rows. Open the source evidence for `000418` and `418` to see the exact text Reconcile read. Then replace the payment input with the [fictional original payment CSV](payments-original.csv) and compare again.

| Reference | After automatic conversion | With the original payment export |
| --- | --- | --- |
| `000418` and `418` | Two unmatched reference groups, each with a $100 source row | `000418` matches at $100 |
| `000419` | Matches at $75 | Matches at $75 |
| `000420` | $50 invoice and $45 payment, a $5 difference | The same $5 difference remains |

The v1.4.3 engine reproduced all three outcomes with the supplied files. This example represents a known conversion in a fictional export. For a real unmatched reference, verify the value against the original export or the source system before deciding how to match it.

## Preserve the reference column as text

In Excel, import with **Data → From Text/CSV**, choose **Transform Data**, and set the reference column to **Text** before it is converted to a number. If the query has already cast that column to a number, return to the original import and correct the type at that step. Compare the new export with the original before rerunning the review. A display format that adds zeros may change what the worksheet shows while leaving its stored numeric value unchanged. [Microsoft’s guide to keeping leading zeros](https://support.microsoft.com/en-us/excel/keeping-leading-zeros-and-large-numbers)
