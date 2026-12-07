# Independent import interpretation and bundled-app QA

Checked December 6, 2026, at 10:36 a.m. America/Detroit (15:36 UTC).

## Result

The review module's 48 checks and the bundled application's 20 tests pass.
The combined command first passed 67 checks; the final required full-edition
10,000/10,001-row boundary test was then added and passed separately. No source
module, matching engine, sample data, price or live upload was changed by this QA
work. Version 1.2.0 remains a local release candidate at this checkpoint.

Commands used:

```sh
node --test tests/import-review.test.js tests/bundle.test.mjs
node --test --test-name-pattern='exactly 10,000' tests/bundle.test.mjs
```

The parent release gate should run the complete suite after the final build.
The newly supplied notices are included by the builder on that final build.

## Meaningful coverage

- Ambiguous solitary three-digit separators require an explicit convention,
  including signs before or after currency symbols. Clear dot/comma examples
  establish a convention; conflicting or unsupported precision stays invalid.
- Invalid selected formats cannot fall through to the legacy amount parser.
  Numeric workbook amounts are not treated as localized text or rounded.
  Currency-symbol contradictions, malformed signs and formula-like amounts
  remain invalid. Exact integer-cent arithmetic and negative signs are checked.
- Original IDs, amounts and complete source rows survive trim/case and numeric
  interpretation. Raw row arrays and nested provenance are snapshots. Formula
  cache permission and displayed numeric-reference choices are disclosed.
- Duplicated references remain manual-review groups; leading zeros, case and
  whitespace stay significant in exact mode. No allocation or partial-payment
  matching is introduced.
- CSV formula prefixes are escaped. Every selected row, including blank IDs,
  duplicates, invalid rows and unmatched rows, is exported exactly once.
  Worksheet coordinates and physical starting text lines remain identifiable.
- The actual full and trial HTML execute both inline scripts: bundled ExcelJS
  plus the application. Both start empty; samples require an explicit action.
  Recognizable pasted tables compare automatically only with a currency column
  or an explicitly supplied default. Unknown headers can be confirmed and mapped.
- Import settings preserve original evidence, successful personal imports retire
  opposite fictional sample data, and concurrent reads do not overwrite a later
  selection. Reset invalidates pending reads; failed imports preserve prior results.
- Mapping changes invalidate stale reports, valid settings recompute their context,
  and CSV/bundle exports contain all source rows regardless of filter or search.
  Standalone CSV bytes equal the CSV inside the same review bundle.
- Trial 25-row acceptance/26-row rejection and full 10,000-row acceptance/10,001-row
  rejection are checked through the actual bundled UI, preserving prior imports.
- A two-sheet workbook with explicit Invoices/Payments names fills both initially
  empty sources, records original worksheet evidence, and does not overwrite an
  existing or still-loading separately selected payment source.

## Defects found and resolved by the source owner

1. Auto interpretation silently accepted solitary `1.234`/`1,234` as grouped
   thousands. Auto now requests a choice unless other clear amounts establish it.
2. Explicit-format rejection returned the original string, allowing the legacy
   parser to reinterpret a contradictory amount. Invalid rows now remain invalid
   with the original amount and a specific format error preserved.
3. The ambiguity guard missed currency-then-sign forms such as `€-1.234`.
   Sign normalization is now consistent with the classifier.
4. Original row arrays and nested import provenance could alias mutable input.
   They are now copied for stable report evidence.

## Limits of this evidence

The app tests use Node's VM and a small DOM double; this is not a native-browser,
visual, accessibility or file-download compatibility claim. Runtime network APIs
are blocked and no network call occurs during tested flows; application source
and CSP checks also reject external runtime connections. Independent workbook
parser/hazard tests are owned separately. The workbook integration fixture here
is made in memory with the bundled ExcelJS writer, so it verifies UI dispatch and
report evidence rather than independently establishing XLSX format correctness.

License notices reproduce upstream package texts for components explicitly named
in the official bundle's retained attribution comments. This is a bounded notice
assembly, not an exhaustive transitive-license audit. The ExcelJS bundle is
unchanged; its SHA is enforced by the builder. JSZip's offered MIT option is used.

No test, artifact or publication is evidence of customer income.

## Exact files at this QA checkpoint

| File | SHA-256 |
| --- | --- |
| tests/import-review.test.js | c2aecf86a7a3397c901a1c1f0ef374bd37116c8a72577f355f236261e0953e25 |
| tests/bundle.test.mjs | c37495656a171f048e5740dac765aa503fd64536dd2f0de2d30280edddb0095c |
| source/engine.js | 753fa9d735c6985e1ac0c7274392e9439208f6503742503941effc388f5957ed |
| source/import-review.js | 611655085de57ebc3a0710ef9b1aef1bb61226bb40f6ef7e18511c4f28f4c791 |
| source/importer.js | 751e22471fbadc535e27801e501387a9a88d64015e555d40a11ce00f1bb69ecb |
| source/import-ui.js | fb9f4204ff959fe7a983145096a3afdad8312d8679775e780ebdc70d49a33579 |
| source/app.js | 740a9ab77449d0a0d157f559944dd5279529664d4edb974fad1cceb0bc70a7de |
| source/xlsx-reader.js | 781c65fc3afb048561c19d05b0f2699071bc423b3cb87bd43916d6ec48d2dfd6 |
| Reconcile.html | 1fe73bbabf213466f34b52af05f51de4d2f4b76559f05a02472701e51f18bfae |
| index.html | 5f5ad7bd3b6ca6be76848ff7c2973a2220ef7674daf4e5fe90111c360fd8da52 |
| vendor/exceljs-4.4.0.min.js | 7e49da68588e250dbb8bba190d2caa8ab3787cc0284bda1d8b2f805c4df742c9 |
| vendor/THIRD-PARTY-NOTICES.txt | 046eaadbed468d1850d05f0b4ec435f622f5419f144fed3ac2cd08c07dd47eba |
