# Reconcile 1.3.1 verification

## Status

The compiled gate passed **194 tests, zero failures, zero cancellations and zero skips** across the full and free-trial editions. Native Chrome checks of the exact compiled HTML completed in a managed internal HTTP preview by **2026-12-07 05:22:07 UTC**. Both editions retained sequentially selected invoice and payment files and produced downloaded review ZIPs. Public deployment is established by separate publication receipts. Historical 1.3.0 verification remains preserved in `docs/history-v1.3.0/VERIFICATION.md`.

## Scope

The only workflow change is the target chosen for a single file added through the main **Add my records** control. Existing real sources, current-epoch reads and pending import settings reserve their source; built-in fictional sample sources can be replaced. A third single-file selection cannot silently replace a completed pair. Explicit source-card selection and two-file classification retain their established behavior.

The engine and vendored ExcelJS bytes remain unchanged. Application version is 1.3.1; CSV schema is 1.3.0 and JSON details format is 3. Limits remain 25/10,000 selected rows per source, 5 MiB per input, 100 selected columns and the existing inspection bounds.

## Compiled regression gate

Eighteen added tests dispatch the registered main file-input event in the actual compiled trial and full editions. They inspect original source retention, review counts and exported CSV/JSON, including successive selections, the first empty source, both in-flight completion orders, pending table confirmation, invalid-input recovery, sample retirement, explicit replacement, two-file filename classification and two-sheet workbook auto-fill. They do not merely test an extracted routing predicate.

The retained gate includes the prior engine, importer, context, export, edition-limit and mocked connector tests. Mocked Google connector results do not establish a live customer connection.

```sh
python3 build.py --edition all
env -u RECONCILE_TEST_SOURCE node --test --test-reporter=tap tests/*.test.mjs tests/*.test.js connectors/*.test.mjs
```

Recorded log: `docs/REPAIR-GATE-v1.3.1.log`

Log SHA-256: `66a7f03abe4e473b5dd22753d70496aff043620723b6fe87c848ed62212c923e`

| Compiled artifact | SHA-256 |
| --- | --- |
| Free `index.html` | `9af82cbe1b7cf1e717f8695e5a843e0fd7e35e186ab2698dd96cb622dd9e172d` |
| Full `Reconcile.html` | `b629b7cbb66f1e379ef8a801bf019eb96b8c92426edb766e34654a7d79970f9a` |

Documentation/package refreshes may change ZIP checksums while retaining these exact tested HTML bytes. Final archive identities belong in `BUILD-MANIFEST.json` and the packaging receipt.

## Native Chrome over HTTP

The independent native observations are recorded in `docs/NATIVE-QA-v1.3.1.json`. They used the same HTML hashes listed above, with fictional records and actual native file selection.

| Scenario | Verified scope and result |
| --- | --- |
| Sequential single-file selection | Both trial and full: Add my records for invoice CSV, then payment CSV retained both sources; 4/4 source rows, 0 groups clear of review flags, 2 review groups and a known difference of −USD20. |
| Downloaded review evidence | Actual trial and full review ZIPs were downloaded and inspected. Each CSV byte-matched the recorded 1.3.0 example. JSON identified application 1.3.1, CSV schema 1.3.0, the respective 25/10,000-row limit, original filenames and original amounts. |
| Third single-file selection | Trial: implicit replacement was blocked with source-card instructions; the first pair and enabled export controls were retained. |
| One two-sheet workbook | Trial after Clear files: the main picker loaded both Invoices and Payments worksheets; 4/4 rows, 1 matched group, 1 review group and −USD20. |
| Fixed worked-example wrapper | Its version-guard-updated private preview reached Example ready with the expected fictional records and 4/4 rows, 0 matched groups and 2 review groups. This is a wrapper integration check, not public-site deployment evidence. |

Two mouse-dispatch timeouts were recovered through native keyboard activation. No application error or safeguard bypass was observed. The initial export QA assertion incorrectly assumed input-row order; correcting it to compare reference-and-side values confirmed the result. The CSV also matched the previously recorded export byte for byte. No product code was changed to satisfy that assertion.

## Limits of this verification

Native coverage is limited to the managed Chrome HTTP preview and the scenarios above. It does not establish Safari, Firefox, mobile, direct `file://` behavior or cross-operating-system compatibility. The full edition's native check covered sequential selection and export; the third-file, workbook and wrapper scenarios were observed in the trial. Automated coverage of additional cases is listed separately above.

This internal verification does not establish public deployment, independent customer use, a purchase, payment correctness or revenue. Historical examples retain their original version labels. The 194-test compiled gate was not rerun after documentation-only packaging; exact HTML identity was checked instead.
