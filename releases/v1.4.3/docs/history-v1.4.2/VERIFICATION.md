# Reconcile 1.4.2 verification

## Baseline reconstruction

The complete published v1.4.1 source was copied into an isolated owner-controlled workspace and explicitly configured for both existing editions. Before patching, the rebuilt full/trial HTML and all three archive hashes matched the published v1.4.1 identities exactly. The source baseline is preserved under docs/history-v1.4.1/.

## Current compiled gate

The relevant regression gate passed **208 tests, zero failures, zero cancellations and zero skips** against the compiled full/trial HTML and source modules. It covers bounded imports, complete-reference sampling, import interpretation/evidence, customer-context review and registered UI handlers in both editions. The unchanged standalone engine/legacy export/connector suites were not separately rerun; the builder verifies the comparison engine and vendored parser bytes against their recorded hashes.

```sh
python3 build.py --edition all
env -u RECONCILE_TEST_SOURCE node --test --test-reporter=tap tests/importer.test.mjs tests/reference-sample.test.mjs tests/import-review.test.js tests/bundle.test.mjs tests/context-review.test.mjs
```

Gate log: docs/PASTE-RECOVERY-GATE-v1.4.2.log
Log SHA-256: b27bf821d4ed081b4a80e4fe69f2a54209b6012682be55cd651136684327641a

| Tested compiled artifact | SHA-256 |
| --- | --- |
| Free index.html | cc9e182e8e315ce62de3b4041e4a960a3a8b00feee0aaedce5208f8dfd733a57 |
| Full Reconcile.html | ab1e347778e9b60967acb35458506c32c06146e42afb0d4c0af7b2705ddc74d6 |

Documentation-only final packaging preserves these exact HTML bytes. BUILD-MANIFEST.json records final archive identities outside the archives to avoid recursive checksum claims.

## Reproduced failure and checked recovery

The first-source and second-source paste regressions fail against the shipped v1.4.1 compiled application at the disabled-control assertions. The repair adds the missing readiness refresh after the paste handler clears its own reading epoch; the epoch condition is unchanged.

A first pasted 26-row invoice source now enables Add payment records while keeping normal import and sample preview blocked until an eligible choice exists. A 25-row first paste followed by a 26-row second paste enables Choose complete sample immediately. Explicitly applying that sample yields 25 matched groups, 50 selected evidence rows, original table sizes 25/26, and exclusions 0/1 in JSON. A third regression preserves the guard while an opposite-source replacement is still reading, then previews the replacement after its read completes. Existing same-source epochs, stale previews, resets, batch reads, workbook-pair recovery and cancellations remain covered by the gate.

## Scope and boundaries

The only runtime behavior change is refreshing reference-sample readiness after pasted-table reading finishes. Source-epoch guards, matching engine 1.1.1, ExcelJS parser bytes, sample-selection rules, report formats, licenses and all input limits remain unchanged. Free/full limits remain 25/10,000 selected rows per source, 5 MiB per input and 100 columns, with existing workbook inspection bounds. Complete-reference sampling is explicit and limited to the selected source tables; it does not establish completeness beyond them.

Native-browser checks, delivered downloads and public publication are recorded separately by the releasing task. Internal QA does not establish compatibility with every browser, customer use, independent reach, purchases or income. Historical verification does not certify this release.
