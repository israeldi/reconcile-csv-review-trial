# Check invoice references for spaces and case

Four fictional invoices and four fictional payments have the same amounts and currency. Only one reference matches as written. The others differ in surrounding spaces, letter case, or leading zeros.

## Try the free example

1. Download [invoices.csv](invoices.csv) and [payments.csv](payments.csv). Keep the CSVs unchanged so the spaces and leading zeros reach the trial.
2. Open the [free browser trial](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/try/) and add both files. Check the source cards and map **Reference**, **Amount** and **Currency** if prompted.
3. Run the review with **Preserve exact text**, then open **Import settings** for both sources and choose a different **Reference matching** rule under **Value interpretation**. Apply the settings and rerun. Compare the original and comparison reference in the source-row detail.

| Reference matching rule | Matched groups | Missing invoice | Missing payment |
| --- | ---: | ---: | ---: |
| Preserve exact text | 1 | 3 | 3 |
| Ignore outer spaces | 2 | 2 | 2 |
| Ignore outer spaces and case | 3 | 1 | 1 |

The second rule matches the payment reference with spaces around `INV-200`. The third also matches `inv-300` with `INV-300`. Each rule keeps `000418` and `418` separate. If the zeros were lost during conversion, [inspect the original reference export](../reference-leading-zeros/README.md).

Choose a rule only when it agrees with the source system’s reference conventions. Normalization can group distinct source references together. Reconcile preserves the original values and flags repeated comparison references for review.

Run `node examples/reference-spaces-and-case/verify.mjs` from the repository root to reproduce the counts against the versioned v1.4.3 import and comparison code.

[See the prepared full edition](https://idiego612.itch.io/reconcile-csv-review) if you need larger selections after the free trial establishes that the workflow fits.
