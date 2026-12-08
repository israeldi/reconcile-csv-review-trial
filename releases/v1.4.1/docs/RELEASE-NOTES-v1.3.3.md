# Reconcile 1.3.3 — two-file filename priority

## Corrected behavior

When two files were chosen together, the first filename containing an invoice word previously became source A even if it also contained a payment word. Selecting `invoice-payments.csv` before `invoices.csv` could therefore place the payment table on A and the invoice table on B, reversing the signed difference. Reversing selection order could change the result's sign without changing any file contents.

A unique invoice-only or payment-only filename signal now wins before the existing fallback. The exact pair above assigns `invoices.csv` to A and `invoice-payments.csv` to B in either order. The symmetric case with `payments.csv` and a mixed-signal invoice filename is handled the same way. This changes source assignment, not monetary arithmetic.

## Preserved behavior and limits

Ordinary invoice/payment names, successive single-file imports and single-workbook auto-import retain their previous handling. When no unique exclusive role exists, the original fallback remains: first invoice signal, otherwise opposite the first payment signal, otherwise first selected file on A. Filename words are clues only; confirm the source roles and selected columns before relying on a result.

Parsing, customer context, exact-reference rules, duplicate handling and all data limits remain unchanged. Full edition: up to 10,000 selected data rows per source. Free trial: up to 25. Both retain 5 MiB input and 100 selected-column limits. No new platform integrations, payment allocation, AI service or matching features were added.

## Verification and rebuilding

`VERIFICATION.md` records the actual compiled 18-test focused gate and the two expected failures against released v1.3.2. The event regression checks both file orders and the exported source amounts, signed delta, version and edition limits. Public/native delivery is recorded separately by the release owner.

Run `python3 build.py --edition all` in the canonical both-edition tree. Each distributed source ZIP restricts its own `build-config.json` to that edition. Rebuilding requires only the documented local Python/Node setup; no new dependencies are installed by this repair. The CSV schema remains 1.3.0, JSON details format remains 3, and the comparison engine remains 1.1.1.
