# Repeated-reference advisory prototype — development only

**Not part of Reconcile v1.4.1, the live website, or the paid download.** This branch is a read-only experimental sidecar for issue #2. It does not change the released comparison engine.

Given a v1.4.1 result after import evidence and context attachment, `reviewRepeatedReferences` can provide positive movements, negative movements, net, expected amount and signed comparison-minus-reference difference. The caller must confirm the same comparable signed-amount basis. Exactly one reference row and multiple comparison rows, exact original IDs, explicit currencies and safe integer cents are required. Groups remain ambiguous and require review even when the arithmetic agrees; negative movements are not automatically classified as refunds. No allocation, settlement, row deduplication, fuzzy matching, or AI calls.

The implementation indexes source metadata once per side, accepts the actual released delimited format names, uses the released workbook provenance field `sheetName`, and reports selected rows, known excluded-row counts, explicit selections, and no assertion of completeness. It checks declared source row counts and positions against evidence, blocks invalid rows and cached/formula-derived XLSX cells, and preserves the original financial result, CSV and metadata. Exclusion counts refer to recorded source scope; other worksheets and unselected rows are not reviewed.

## Reproduce tests

From the repository root:

```sh
node experiments/repeated-reference-review/test.mjs
node experiments/repeated-reference-review/integration.test.mjs
```

Development verification on December 8, 2026:

- 33 synthetic scenarios passed, including a 5,000-group / 10,000-movement stress case with a check that metadata is not rebuilt per group.
- 15 integration scenarios passed against the **unchanged v1.4.1 source modules** at commit 94bc8246cf0edfa325c27a076c1067e266ffdf48. Real CSV, TSV, semicolon and pipe input bytes traverse openImport, materializeImport, validateMappedImport, interpretSmartSource, reconcile, attachImportEvidence and attachContextReview. Complete-reference sampling and explicit noncontiguous selections preserve original rows and disclose exclusions. Existing CSV and metadata serialization is checked before/after for every successful integration scenario.
- Three XLSX contract scenarios substitute a decoded workbook document at the adapter boundary. They exercise released materialization, mapped-cell validation, interpretation and evidence attachment, including `sheetName`, default formula rejection, and advisory refusal to sum cached formulas. They do **not** exercise real XLSX ZIP decompression or ExcelJS.
- Tests were executed in an isolated JavaScript runtime by loading the pinned module source with its static imports/exports adapted to the harness and a UTF-8-only encoding shim. The published Node integration runner imports the real ESM modules. Native Node rerun, real XLSX browser ingestion, browser UX, safe downloadable sidecar, bundled build and the full production regression gate remain pending.

No production code, release package, price, data-collection setting or public feature promise changed. Do not infer customer adoption from these fictional tests.

## Actual XLSX archive integration — December 9, 2026

8 additional scenarios passed using independently generated standards-based OOXML **ZIP archives**, the unchanged `xlsx-reader.js` and vendored ExcelJS 4.4.0 (`0b07c1ee50eefd56c0f363540750bbcc6225b75b`), the released import/review modules, and the prototype. Tests cover paired worksheets, signed adjustments and shortages, mixed currency refusal, mapped formula rejection including opt-in cached results, complete-group sampling with scattered original worksheet rows and exclusions, duplicate invoice ambiguity, and explicit signed-basis confirmation. Every successful pipeline checks existing CSV, metadata and financial result unchanged.

Run from the repository root:

```sh
node experiments/repeated-reference-review/xlsx.integration.test.mjs
```

Execution evidence: 8 passed / 0 failed in an isolated JavaScript runtime loading the actual vendored parser and actual byte archives (stored ZIP entries only). An initial test-harness failure came from incomplete simulated browser built-ins: supplying the native Array/Symbol and other built-ins to the vendored parser corrected it, without changing Reconcile or counting the failed run as a pass. The harness supplied UTF-8 and scheduling shims and adapted static module imports/exports; native Node runner rerun remains unverified. This closes the decoded-document-only gap for **stored-entry XLSX**. Compressed ZIP/browser decompression, integrated UI/download behavior and full compiled release regression remain pending. No production change or revenue claim.

## Experimental application integration — December 9, 2026

The overlay adds an optional repeated-reference panel to the exact packaged v1.4.1 free trial, retaining the 25-selected-row cap. It requires explicit comparable-signed-amount confirmation for each comparison, invalidates the report on new comparisons/source changes/mapping changes/import-settings operations, displays positive/negative/net/difference columns and original-row navigation, and warns about incomplete selected scope. Existing financial statuses, summary amounts, CSV and review bundle remain unchanged. The separate JSON is labelled experimental and contains selected financial evidence; no network or telemetry is added.

From the repository root:

```sh
node experiments/repeated-reference-review/build-preview.mjs
node experiments/repeated-reference-review/ui.test.mjs
```

Open `experiments/repeated-reference-review/preview-dist/reconcile-experimental-trial.html` locally. The builder checks the released trial SHA-256, applies exact one-occurrence anchors, preserves CSP and row cap, and refuses to overwrite a prior preview. The preview is not a shipping package; no full-edition binary is produced.

18 UI scenarios passed in the isolated JavaScript harness using the actual generated application script with a DOM/download double. Regular CSV and ZIP bytes were compared with the unchanged released trial. Tests cover consent, signed arithmetic, original-row navigation, JSON export, invalidation, blocked currencies, escaped references, trial limits and no network calls. The initial harness attempt used incorrectly escaped fixture line breaks and failed to capture baseline exports; that failed run was not counted. Native rendering, layout/accessibility, native Node rerun and full compiled release regression remain required. The concurrent developer's compressed-workbook test source `actual-workbook.test.mjs` is preserved; this UI harness does not execute that suite.

No paid-package, site, price or production application change. No sale or revenue evidence.
