# Reconcile 1.3.2 verification

## Scope and status

The v1.3.2 candidate adds a conditional purchase callout inside the existing free-trial row-limit dialog, and clears the stale initial row-limit message when the current preview supersedes it. It changes no parsing, matching, customer-context assessment, limit or price. Application version is 1.3.2; matching engine is 1.1.1, CSV schema is 1.3.0 and JSON details format is 3.

The focused gate passed **17 tests, zero failures, zero cancellations and zero skips** against the actual compiled full and free-trial HTML. Eight tests cover the new callout and its lifecycle; nine retained checks cover relevant import/export behavior. The released v1.3.1 complete gate and native observations are preserved in `docs/history-v1.3.1/VERIFICATION.md`; those historical results do not certify these new HTML bytes. Native browser checks and public delivery of v1.3.2 are pending separate receipts.

## Focused compiled checks

The release check uses the actual compiled vendor/application scripts in both configured editions with the existing small DOM double. It covers current row-limit eligibility, changes and dismissal, the full edition, checkout-link placement, and retained successive imports/sample exports. It is not a browser-layout or checkout-payment test.

```sh
python3 build.py --edition all
env -u RECONCILE_TEST_SOURCE node --test --test-reporter=tap --test-name-pattern='row-limit offer:|successive main-picker selections|main-picker table awaiting confirmation|standalone local vendor/app|empty startup and explicitly loaded sample|bundle CSV equals standalone CSV' tests/bundle.test.mjs
```

The relevant new behavior checks cover 25/26 and 10,000/10,001 selected-row boundaries; range/header errors; a delimiter re-read failure; Cancel/Escape/native close/Clear files; valid settings reopened after an earlier failure; the next pending source and delayed close events; and the paid edition remaining free of an upgrade offer. The retained workflow checks cover sequential input selection, ambiguous pending tables, local CSP/vendor bundling, sample source/evidence and CSV/JSON exports with the new application version.

Recorded log: `docs/ROW-LIMIT-FOCUSED-v1.3.2.log`

Log SHA-256: `80d7afc782f13e4827992cc96795cb28ed1d6035047fd2e9452ed446e54c004a`.

| Tested compiled artifact | SHA-256 |
| --- | --- |
| Free `index.html` | `f47540599398f742f746eabeb80d9a3f48b72305b900047a8df0426fef30a33b` |
| Full `Reconcile.html` | `7cf0a49c201a4c22a520ebecdac56883463d71fde30cdc87ef6194bc3ed51db1` |

Final documentation packaging retains these exact HTML bytes.

## Preserved code and packaging

Build-time hashes guard the original matching engine and bundled ExcelJS. A separate source comparison checks that parser, workbook reader, customer-context logic, styles, samples and connectors are byte-identical to v1.3.1, and that the original release directory is unchanged. Final artifact identities belong in `BUILD-MANIFEST.json` and the separate packaging receipt.

The paid archive contains only its prepared `Reconcile.html`; the free source package contains only the trial `index.html` and a trial-only build configuration. The browser ZIP opens at its root `index.html`. Archives include internal checksums, licenses and source notices as appropriate.

## Limits

The focused DOM-double checks do not establish native layout, direct file:// behavior, Safari/Firefox/mobile support, payment completion, customer use or income. The unchanged full engine/importer/connector suites are available with the documented full test command but are not repeated solely for this conditional dialog change. Mocked connector checks never establish an active connection.
