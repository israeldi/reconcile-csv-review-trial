# Reconcile 1.4.3 verification

## Change and baseline

This release changes the fallback import-confirmation sentence and application-version metadata. The instruction now asks the user to confirm the header row and table range, then choose any unidentified reference or amount columns in **Detected columns and comparison settings**. It does not infer that multiple tables exist.

The isolated working copy was based on the published full v1.4.2 archive, SHA-256 `59fb43c90f5f004ad814eff9daac985848d33e3574be1e134d4521c1e5f1dded`. All 137 checked archive payloads matched the corresponding baseline working files; the archive checksum manifest and edition-specific build configuration were excluded from that payload comparison. The working configuration permits both existing editions. The original files were not modified. Prior README, NOTICE and verification bytes are preserved under `docs/history-v1.4.2/`.

The only source-file differences are the literal instruction in `source/import-ui.js` and the application-version constant in `source/import-review.js`. No detection condition, header alias, automatic mapping, parser, matching rule, sampling rule, export schema or input limit changed. Three existing expected-version assertions were updated to 1.4.3; no new tests were added for the message text.

## Current compiled and source gate

The existing full gate passed **248 tests, zero failures, zero cancellations and zero skips**. It includes the compiled full/trial workflow checks, bounded imports, complete-reference sampling, interpretation/evidence, customer-context review, engine, legacy exports and the inactive connector's unit checks.

```sh
python3 build.py --edition all
env -u RECONCILE_TEST_SOURCE node --test --test-reporter=tap tests/*.test.mjs tests/*.test.js connectors/*.test.mjs
```

Gate log: `docs/IMPORT-GUIDANCE-GATE-v1.4.3.log`  
Log SHA-256: `fa078975879220c01937df3efd65b32bbc4fa44dfc3044e126f2436516c09c53`

| Tested compiled artifact | SHA-256 |
| --- | --- |
| Free index.html | `4f3c0e647caab12a5eda29e64c4ceb27d4d25829ff5e3259b9b0cdaa01c29bac` |
| Full Reconcile.html | `dbcf32834ecf51245d539348fcf2edf670aa7f1d5b5de7ccd138c7c2f8cc5a5b` |

The final documentation-and-log packaging preserves these tested HTML bytes. `BUILD-MANIFEST.json` records final archive identities outside the archives to avoid recursive checksum claims. Each archive contains its own per-file `SHA256SUMS`.

The comparison engine remains byte-for-byte at SHA-256 `753fa9d735c6985e1ac0c7274392e9439208f6503742503941effc388f5957ed`. The unchanged bundled ExcelJS artifact is SHA-256 `7e49da68588e250dbb8bba190d2caa8ab3787cc0284bda1d8b2f805c4df742c9`; the builder enforces both identities.

## Observed problem and retained safeguards

In the live v1.4.2 app, a three-row CSV headed `Invoice,Customer,Amount,Currency` displayed the multiple-table warning on both sources. Its actual suggested header and range were correct. The importer reported one sheet, a confident delimiter, no ambiguous worksheets or headers, and no confidently identified reference header. After the explicit table confirmations and selecting **Invoice** as each source's reference, the fictional inputs produced two matches and the expected USD 20 difference with original values retained. This demonstrated a misleading explanation, not a failure of the comparison engine.

The corrected instruction applies to the same existing confirmation cases, including unfamiliar column names, uncertain delimiters and ambiguous table/header choices. Manual confirmation remains required; recognizable imports still follow their existing automatic path. Row-limit, paired-workbook and sample-readiness recovery are unchanged. Free/full limits remain 25/10,000 selected data rows per source, 5 MiB per input and 100 columns, with existing workbook inspection bounds.

## Verification boundaries

The automated gate checks source functions and compiled application behavior in the existing test harness. It does not certify a native browser's filesystem download, every browser/operating system, or every workbook layout. Native-browser checks of v1.4.3 and publication/download receipts are recorded separately by the releasing task. The earlier live v1.4.2 review is the observed baseline, not a native acceptance test of new bytes. Internal QA is not customer use, reach, a purchase or income.
