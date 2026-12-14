# Verification scope — version 1.2.0

## Current status

The common 1.2 application passed its final combined automated gate on December 6, 2026: **142 tests passed, 0 failed, 0 skipped**. The command was `node --test tests/*.test.mjs tests/*.test.js connectors/*.test.mjs`; output is retained in the release record. This includes the mocked connector tests, which do not establish a live Google connection. Earlier 1.1.x browser observations remain historical.

No software check establishes a sale, customer acceptance, source authenticity, or payment settlement.

## What changed and what is retained

- The local app adds XLSX and comma/tab/semicolon/pipe text ingestion, BOM-aware text decoding, title/header/table detection, optional source ranges, and automatic comparison for recognizable inputs. Two distinct, clearly named invoice/payment worksheet tables can populate both empty source sides.
- Missing currency columns require an explicit supported source default. Amount interpretation supports selected/detected decimal conventions and preserves originals and changes. Ambiguous conventions pause comparison; incompatible values are invalid.
- Mapped XLSX formulas default to rejection. Explicit saved-result use is disclosed, never recalculated, and still rejects absent/error results. Numeric-reference validation preserves supported zero-padding and blocks unsafe precision, scientific notation, or unsupported ID formatting.
- The comparison engine is retained from the 1.1.1 baseline. Input interpretation can change the values it receives. Duplicates are not summed/allocated, and the core comparison remains exact equality after the recorded interpretation.
- CSV report schema is **1.2.0**; JSON details `formatVersion` is **2**, with application version **1.2.0** and matching engine version **1.1.1**. Historical 1.1.x CSV snapshots are not the current UI export format.
- The free trial accepts the user's own files through the same workflow, capped at 25 selected data rows per source; the full edition permits 10,000. Both cap selected tables at 100 columns and inputs at 5 MiB.
- Application source remains Apache-2.0. The vendored ExcelJS 4.4.0 browser bundle retains its MIT license and provenance. Optional Google connector source is separate from both HTML runtimes and not activated.

The original lineage is commit `a7149febee6112c01a6743a61b462b43fcabfaaf`. The builder checks these baseline bytes before producing artifacts:

| Input | Expected SHA-256 |
| --- | --- |
| `source/engine.js` | `753fa9d735c6985e1ac0c7274392e9439208f6503742503941effc388f5957ed` |
| `vendor/exceljs-4.4.0.min.js` | `7e49da68588e250dbb8bba190d2caa8ab3787cc0284bda1d8b2f805c4df742c9` |

## Rebuild and automated checks

From the source package:

```sh
python3 build.py --edition all
node --test tests/*.test.mjs tests/*.test.js connectors/*.test.mjs
```

The `*.test.js` glob matters: the import-interpretation suite uses that extension. The builder's edition configuration controls which release outputs exist in an extracted source package. These commands use included source/vendor bytes and Node/Python facilities; they do not authorize a provider account or read customer data.

| Check group | Scope | Final release status |
| --- | --- | --- |
| Engine/report compatibility tests | Exact IDs, duplicates, invalid values, integer-cent amounts, blank references, legacy export fixtures and bundle machinery | Included in the final 142-test passing gate |
| Importer/XLSX tests | Supported delimiters/encoding, header positions, ranges, row limits, formula/cache/ID hazards, workbook integrity and expansion/cell bounds | 34 isolated tests reported passed in `INGESTION-QA.json` / `tests/importer-qa.log`; included in the final 142-test passing gate |
| Import interpretation/evidence tests | Decimal decisions, source currency requirement, explicit reference rules, original/interpreted evidence, export metadata | Included in the final 142-test passing gate |
| Bundled application workflow checks | Current compiled handlers, invalidation, automatic import/compare and edition behavior; a DOM double is not a native browser | Included in the final 142-test passing gate |
| Standalone Google reader | URL restrictions, metadata-first bounded chunks, cell metadata, scope/expiry/errors, cancellation, revocation outcomes and late callbacks | **14 mocked tests passed**, included in the final aggregate gate |

Do not combine historical counts with a final count. Record the final command, pass/fail totals, and build manifest together once source changes are complete. A mock GIS/HTTP test is not live OAuth verification or proof that a Google field mask has been accepted by the real service.

## Native browser and package QA

A private draft trial was exercised in the native cloud Chromium browser on December 6, 2026, before replacing the public app. The tested trial HTML was SHA-256 `5f5ad7bd3b6ca6be76848ff7c2973a2220ef7674daf4e5fe90111c360fd8da52`. Subsequent changes added two malformed-workbook guards, representation metadata and wording/notice updates; the final compiled outputs were then covered by the combined automated gate. Final artifact hashes are in `BUILD-MANIFEST.json` in the release record.

Observed native results:

- The trial started with empty sources and displayed the 25-row limit.
- One upload of the independent `two-tables-happy.xlsx` fixture automatically found the titled Invoices sheet (header row 3, columns B:D) and the Payments sheet. It produced 1 match, 1 amount difference of −$20 USD, and covered all 4 source rows. A numeric 7 with a zero mask matched text `00007` through the disclosed displayed-ID interpretation.
- Evidence for reference `00123` showed Invoices worksheet row 4 and Payments worksheet row 2, with underlying amounts 920 and 900. The review ZIP download completed.
- Selecting the semicolon-delimited invoice CSV and tab-delimited payment file together automatically produced 1 match, 1 difference of −€20 and all 4 source rows. The evidence view retained `1.234,56` / `1.214,56` and showed the respective interpretations `1234.56` / `1214.56`.
- Optional import settings showed the detected semicolon delimiter, header/data/column ranges, two selected rows, zero excluded nonblank rows, and the corresponding preview. Cancel preserved the result.

Native download completion is recorded separately from content checks: exact CSV/JSON contents and all-row coverage were inspected by the bundled-app tests. The native downloaded ZIP was not independently reopened in that browser session. Other ambiguity/formula/race/limit cases were covered by automated tests, not all repeated manually in the browser.

Both edition-specific source packages were independently extracted, rebuilt byte-identically and exercised through their appropriate bundled-app tests before the final documentation-only package refresh. The trial-only build did not create a paid HTML file. Final ZIP CRC/member/manifest checks are recorded with the release artifacts.

Direct `file://`, a native file chooser, responsive layout, Safari/Firefox/mobile, and other platforms must be named only if actually tested. A desktop HTTP preview or DOM double does not establish those results. Source/package inspection of local-only operation is distinct from observing network activity in the final browser build.

## Connector and proposed-feature boundaries

No OAuth app/client ID, hosted callback/origin configuration, real customer authorization, or live Google financial-data read was performed for this module. The packaged reader cannot become a production connection merely by including its source. See `connectors/README.md` for configuration and the simulated test boundary.

Cross-file value-based mapping, saved import profiles, and QuickBooks/Stripe semantic transaction adapters remain proposals in `docs/IMPORT-AND-CONNECTION-DESIGN.md`. They are not counted as implemented or tested product features.
