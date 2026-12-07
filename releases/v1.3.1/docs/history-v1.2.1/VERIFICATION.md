# Verification scope — Reconcile 1.2.1

## Current automated result

The combined release gate passed **150 tests, 0 failures, 0 skips** on December 6, 2026. The command was:

```sh
node --test tests/*.test.mjs tests/*.test.js connectors/*.test.mjs
```

The complete output is included at `docs/verification-v1.2.1-tests.log`. The count includes the existing 14 mocked Google connector checks; no live customer connection is enabled or claimed.

## Repair and regression scope

The unchanged ExcelJS 4.4.0 browser parser dispatches on literal XML names. A standard workbook serialized with namespace prefixes failed with an undefined `company` parser error before this change. Reconcile now resolves names by their namespace URI and local scope before passing a bounded parser-only copy to ExcelJS. Original field values and worksheet locations remain available; the source file is not modified.

Six new importer regressions cover the complete prefixed workbook (including metadata and styles), worksheet-scoped relationship aliases, foreign namespace content and sibling scope restoration, literal markup-like CDATA and quoted delimiters, prefixed formulas with explicit cached-result policy, and explicit rejection of conflicting reserved aliases. CDATA becomes equivalent escaped text only in the parser copy, because the vendor otherwise ignores its contents. Namespace nesting is limited to 256 levels, and normalized entries retain the existing per-entry and aggregate XML byte caps.

Two additional tests exercise the actual compiled full and trial applications. The same prefixed fixture automatically selects Invoices and Payments, covers all four source records, produces one match and one USD20 difference, and exports the original worksheet rows (Invoices 4/5, Payments 2/3). Both edition limits and local-only operation remain in force.

The underlying comparison engine remains 1.1.1. Application metadata is 1.2.1, CSV schema remains 1.2.0, and JSON details format remains 2. The existing fictional sample CSV is byte-identical to the 1.2.0 output. No matching rule, row limit, amount interpretation, price, or platform connection was added or changed.

## Immutable dependencies and runtime hashes

- Matching engine SHA-256: `753fa9d735c6985e1ac0c7274392e9439208f6503742503941effc388f5957ed`.
- Official ExcelJS bundle SHA-256: `7e49da68588e250dbb8bba190d2caa8ab3787cc0284bda1d8b2f805c4df742c9`.
- Trial HTML SHA-256: `dfde2b4a84faa68495bdcd285abc0def0d4385c20a13697876765ec8528c78a3`.
- Full HTML SHA-256: `fca7b8de8dd4ff3e80086a26523a076a081272fc627f3bd917e20bcef78ad89d`.

## Native and publication evidence

The parent publication workflow reproduced the failure natively in the existing v1.2.0 hosted trial using `tests/fixtures/namespace-prefixed-two-tables.xlsx`. Native validation of these exact 1.2.1 HTML bytes and publication happen after the package was prepared; their results belong to the accompanying publication receipt. This package does not infer native browser compatibility, deployment, customer activity, income, or payment from the automated tests.

A DOM double exercises the actual scripts, but it is not a native browser. Safari, Firefox, mobile, direct file:// use and cross-operating-system behavior are not newly claimed by this repair. The optional Google connector remains inactive.

## Package verification and history

Each current ZIP contains its own SHA256SUMS manifest. The final package record accompanies the complete release archive. Full and trial source packages are edition-restricted; the trial includes prepared index.html and does not include the paid Reconcile.html.

The previous 1.2.0 release documentation, publication receipt, storefront copy and testing records are retained under `docs/history-v1.2.0/`. They are historical evidence, not the status of the current repair. Current source lineage is recorded in `source/origin.json`.
