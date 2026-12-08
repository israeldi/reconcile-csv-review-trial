# Reconcile 1.3.3 verification

## Scope and status

This patch changes only the priority used to assign two simultaneously selected files to source A and source B. A unique invoice-only or payment-only filename signal now takes precedence over a filename containing both signals. The previous fallback remains when neither role is unique and exclusive. Application version is 1.3.3; comparison engine is 1.1.1, CSV schema is 1.3.0 and JSON details format is 3.

The focused gate passed **18 tests, zero failures, zero cancellations and zero skips** against the actual compiled full and trial HTML. Four tests cover the new role priority and fallback, with repeated cases inside each; fourteen retained checks cover ordinary two-file assignment, successive single-file imports, single-workbook auto-import and the existing row-limit offer. The unchanged wider engine/parser/context suites were not rerun. Historical observations do not certify new build bytes.

Native browser verification and public delivery of this candidate are not claimed by this package. The release owner records those separately after checking the exact artifact hashes below. No customer purchase or income is established by these tests.

## Meaningful regression and focused compiled gate

The existing DOM double executes the actual registered `batch-files` change listener and compiled application/vendor scripts. The new regression uses `invoices.csv` and `invoice-payments.csv` in both selection orders. In each case source A must hold 920.00 USD and source B 900.00 USD for the shared reference; the displayed difference is -20.00 USD, and the downloaded CSV and JSON must retain those roles and amounts, four source rows and a -2000-cent signed difference. A symmetric invoice/payment mixed-name case checks unique payment-only precedence. Both full and trial exports must identify the current application version and their existing row limits.

The same source-role regression was run against the unchanged released v1.3.2 compiled HTML and failed in **both editions** at the intended assertion: the old left source was `invoice-payments.csv`, while `invoices.csv` was expected. The prior fallback cases passed there. This is an event-level regression, not a test of a standalone filename predicate. Receipt: `docs/FILENAME-PRIORITY-BASELINE-v1.3.2.json`.

Compatibility cases retain the prior behavior for two mixed-signal names, two neutral names, two invoice-only names, two payment-only names, and a mixed-signal name paired with a neutral name in either order. These cases document an unchanged heuristic, not proof that filename fallback establishes the correct accounting role.

```sh
python3 build.py --edition all
env -u RECONCILE_TEST_SOURCE node --test --test-reporter=tap --test-name-pattern='filename priority|a two-file main-picker selection|a single two-sheet workbook|successive main-picker selections|row-limit offer:' tests/bundle.test.mjs
```

Recorded log: `docs/FILENAME-PRIORITY-FOCUSED-v1.3.3.log`.

Log SHA-256: `0722275f90e33216ea123e636555f73b5951f4152e3400676af2b6b63eb3001e`.

| Tested compiled artifact | SHA-256 |
| --- | --- |
| Free `index.html` | `c5e356b7d3b544ab540ac0b166997b9f7d01b441d37f178ca69fdd1ee85d155c` |
| Full `Reconcile.html` | `c02a75cdf19972a6f6aaf82da15edfb2b2d5e8b582ea13b0fef2b2175142ee89` |

Final documentation packaging retains these exact HTML bytes.

## Preserved code and packaging

The builder verifies the unchanged comparison engine and vendored ExcelJS digests. The release comparison also checks that the importer, workbook reader, customer-context logic, styles, fixtures, samples and connectors remain byte-identical to the released v1.3.2 basis. Version labels and two application-version test expectations change consistently; the report-format versions do not change.

The paid archive contains its prepared `Reconcile.html` and a full-only build configuration. The free source archive contains the trial `index.html` and a trial-only build configuration. The browser ZIP opens at its root `index.html`. The row limits remain 10,000/full and 25/trial, with 5 MiB per input and 100 selected columns. Archives include internal checksums and required licenses/notices. Artifact identities and independent archive checks are supplied with the release, outside the ZIPs to avoid recursive checksum claims.

## Limits

These checks do not establish native layout, direct file:// behavior, Safari/Firefox/mobile support, payment completion or customer use. Filename signals remain heuristic; inspect the source cards and column mappings. Ambiguous names are not newly interpreted or blocked. The comparison engine, parsing rules, worksheet detection, duplicate grouping, financial arithmetic and allocation limitations are unchanged. The row-limit offer's presence does not establish that any particular larger input will pass all import checks. Connector tests or development files do not establish active accounting-platform connections.
