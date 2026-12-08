# Reconcile 1.4.0 verification

## Final compiled gate

The relevant regression gate passed **203 tests, zero failures, zero cancellations and zero skips** against the final compiled full and trial HTML plus the source modules. The test suite covers bounded importer behavior, the new reference planner, import interpretation/evidence, customer-context review and the actual registered UI handlers in both packaged editions. The unchanged standalone engine/legacy export/connector suites were not separately rerun; the comparison engine and vendored parser bytes are verified by the builder.

```sh
python3 build.py --edition all
env -u RECONCILE_TEST_SOURCE node --test --test-reporter=tap tests/importer.test.mjs tests/reference-sample.test.mjs tests/import-review.test.js tests/bundle.test.mjs tests/context-review.test.mjs
```

Gate log: `docs/COMPLETE-SAMPLE-GATE-v1.4.0.log`.
Log SHA-256: `fb151df523887031c166fd18d897cab7bc189e6f84fdfeadbc10eb5b7b0a1ecd`.

| Tested compiled artifact | SHA-256 |
| --- | --- |
| Free `index.html` | `79f3bd3f8458241d7fce69a42d654ed10103332aebc92df026015f0601ae80d5` |
| Full `Reconcile.html` | `647b2e2e2b0dad7cf683f2c1bb9d35b187c4d78f09d94012d3a2251b9174004f` |

Documentation-only packaging preserves these exact HTML bytes. `BUILD-MANIFEST.json` records the final archive identities outside the archives to avoid recursive checksum claims.

## Meaningful coverage

The motivating fictional case has 30 invoice rows and 60 payment rows, with each repeated payment reference appearing 30 rows later. The prior continuous-range trial cannot select even one complete payment group within 25 contiguous rows, while choosing the first 25 rows on both sides yields an incomplete 25-matched review. The new explicit sample retains 12 invoice rows and 24 payment rows and reports all 12 groups as ambiguous duplicates. A reversed-order 30-row pair produces 25 matched sampled groups, not missing records created by independent leading slices.

Tests also cover explicit original row positions, invalid/header/nonexistent/duplicate positions, actual multiline CSV positions, safe displayed XLSX identifiers, unsafe and formula-derived IDs anywhere in the full chosen scope, blank-ID counts, one-sided groups, oversized groups, capacity exclusions, structural errors outside the eventual sample, and bounded inspection above 10,000 rows. Neither amounts nor currencies affect sample selection. Ordinary contiguous preview/materialization output was compared with the released baseline for representative fixtures.

Registered-handler checks cover explicit preview/apply, one-file-at-a-time preparation, cancel/reset, a single oversized two-sheet workbook, paired-source application, unchanged amount settings, changes to one or both reference settings, replacing a source during preview, a pending replacement that leaves the old committed source visible, and reads in flight. Invalidating both paired markers cannot revive stale sampled exports. Generic explicit-row reports do not claim complete reference groups. Current output scope and original positions are checked in CSV and JSON; historical ordinary sample CSV/JSON expectations remain preserved except for the current application version/edition.

The workbook fixture is constructed inside the same VM as ExcelJS. An initial test-only attempt passed host-realm arrays into the VM library and created empty rows; correcting the fixture required no parser or application change. Its passing focused receipt is `docs/COMPLETE-SAMPLE-WORKBOOK-v1.4.0.log`, and the corrected case is included in the 203-test final gate.

## Native prepublication observations

Native cloud Chrome file choosers loaded the fictional 30/60 duplicate pair and the 30/30 reversed pair through the actual app. The preview showed selected/excluded counts, the duplicate evidence retained original payment lines 2 and 32, and actual CSV/JSON bundles downloaded. Their extracted rows, statuses, original positions and scope counts were verified: 36 evidence rows for the duplicate sample and 50 for the reversed sample. Both fixed Site examples reached their expected ready states: customer context 0 matched/2 review/4 rows; equal totals 1 matched/2 review/6 rows/USD0 net. The Excel lesson link remained present.

These observations used trial SHA `b6737b7e651f4063f6b7bca53c8e287d744b4bf633446a423169146abeaebb21`. The final trial differs only in two visible scope clarifications: the comparison feedback now says selected source rows, and the coverage card is labelled Selected source rows covered. A byte comparison confirms those are the only HTML changes after native preflight; the final 203-test gate runs the final bytes above. Final public deployment and native observations are recorded separately in release-evidence, not inferred by this package.

## Preserved constraints and limitations

The free edition retains 25 selected rows per source; the prepared full edition retains 10,000. Both retain 5 MiB inputs, 100 selected columns and existing document/XLSX inspection bounds. Ordinary CSV remains schema 1.3.0; explicit sampled rows use CSV 1.4.0 with scope markers. JSON remains format 3 with additive sampling provenance. The matching engine remains 1.1.1, with no changes to arithmetic, duplicate handling, payment allocation or context assessment.

A complete reference sample is complete only within the chosen base tables/ranges and reference interpretation. Blank-ID rows, excluded references, out-of-range rows and other worksheets are unreviewed. It is not a statistical estimate or proof of complete business records. Formula-derived references cannot be sampled even when stored formula results were accepted for ordinary comparison. No original file is changed, and no file contents are sent to a server by the app.

These checks do not establish Safari/Firefox/mobile compatibility, direct file:// behavior on every system, customer use, purchases, independent reach or income. Native preflight was an owner QA action using fictional data.
