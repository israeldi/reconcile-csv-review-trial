# Reconcile 1.4.1 verification

## Final compiled gate

The relevant regression gate passed **205 tests, zero failures, zero cancellations and zero skips** against the compiled full and trial HTML plus the source modules. It covers bounded imports, complete-reference sampling, import interpretation/evidence, customer-context review and registered UI handlers in both packaged editions. The unchanged standalone engine/legacy export/connector suites were not separately rerun; the builder verifies the comparison engine and vendored parser bytes against their recorded hashes.

```sh
python3 build.py --edition all
env -u RECONCILE_TEST_SOURCE node --test --test-reporter=tap tests/importer.test.mjs tests/reference-sample.test.mjs tests/import-review.test.js tests/bundle.test.mjs tests/context-review.test.mjs
```

Gate log: `docs/PAIRED-WORKBOOK-GATE-v1.4.1.log`.
Log SHA-256: `1810528361fdbe442bfba1bde97320ecfb4761207bf6fdbd96d7d06b333b499a`.

| Tested compiled artifact | SHA-256 |
| --- | --- |
| Free `index.html` | `6fa31dd5435cd2f9361e04cb50747a5a73751a01ffef832674ea29ec307bfff3` |
| Full `Reconcile.html` | `4f7be1ef93620c7d2f19da27df6994268f88e26a1fcbec2d05f4d82e2ec53f2d` |

Documentation-only packaging preserves these exact HTML bytes. `BUILD-MANIFEST.json` records the final archive identities outside the archives to avoid recursive checksum claims.

## Reproduced failure and checked recovery

The recovered pre-fix regression receipt records two failing cases: a 20-row invoice table paired with a 40-row payment table, and the symmetric payment-first case. The fitting table loaded, but the paired oversized table had no import dialog and the remaining feedback asked for another source. That receipt is preserved at `docs/PAIRED-WORKBOOK-BASELINE-v1.4.0.log` (SHA-256 `f6d95931c75b5bcd6c85c4dabba3415e32ed7a39bf8bc9f94d9596e94fae7871`).

Both focused source-mode cases pass after the repair; `docs/PAIRED-WORKBOOK-SOURCE-v1.4.1.log` records the initial 2/2 result. They also pass in the final compiled gate. Their registered file-input handlers verify that the fitting source remains loaded, the other table opens in the correct import settings, its 40-row error and eligible full-edition link are visible, and the complete-sample action is enabled once reading finishes.

Each case explicitly previews and applies the sample. The invoice-first fixture retains 12 invoice rows and 24 payment rows; the payment-first fixture retains 24 invoice rows and 12 payment rows. All 12 selected reference groups remain ambiguous duplicates, eight reference groups remain excluded, and the exported CSV contains 36 evidence rows. JSON retains the worksheet identities and row counts. Export checks confirm that scattered second rows, including original worksheet rows 22 and 33, survive. The application makes no network call in the harness.

The same gate retains coverage for existing sources, reads in flight, pending choices, reset and stale settings, sample cancellation/application, replacing a source during preview, and invalidated reference samples. An existing loaded, pending or still-reading source is not replaced by workbook auto-fill. The fixture workbooks are constructed in the same VM as the bundled ExcelJS parser so their rows are populated correctly.

## Scope and preserved behavior

Only paired-workbook pending-import recovery changes runtime behavior. Application/version metadata, release documentation and focused regression coverage are updated to 1.4.1. The free edition still allows 25 selected rows per source and the prepared full edition 10,000. The 5 MiB input cap, 100-column cap and document/XLSX inspection bounds are unchanged. Ordinary CSV remains schema 1.3.0; explicit sampled rows remain CSV 1.4.0; JSON remains format 3. Matching engine 1.1.1, parser bytes, reference grouping, monetary arithmetic, duplicate review, context assessment, sample selection rules and licenses are unchanged.

A complete reference sample includes every row for its selected nonblank references only within the chosen base tables and reference interpretation. Excluded references, blank-ID rows, out-of-range rows and other worksheets remain unreviewed. The user must preview and confirm a sample; no automatic truncation or payment occurs.

## Native and publication boundary

This file records automated checks against the packaged HTML. Final native browser checks, download delivery and public publication are separate receipts owned by the releasing task. Historical native observations and the previous gate remain in `docs/history-v1.4.0/VERIFICATION.md`; they do not certify the new bytes. These automated checks do not establish every browser or operating system, customer use, purchases, independent reach or income.
