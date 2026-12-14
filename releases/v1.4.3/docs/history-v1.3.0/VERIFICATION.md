# Verification scope — Reconcile 1.3.0

## Current status

**Prepared 1.3.0 release with a completed compiled gate and recorded native Chrome trial checks.** Both compiled editions passed 176 tests. Native checks exercised the exact gated trial HTML in a draft QA upload; no separate full-edition native run is claimed. Public availability is established by separate publication receipts, not by this document or a draft QA upload.

| Evidence | Recorded result |
| --- | --- |
| Published 1.2.2 baseline | Historical gate: 159 tests, zero failures/skips. Original verification is preserved in `docs/history-v1.2.2/VERIFICATION.md`. |
| 1.3.0 compiled gate | 176 tests passed; zero failures, cancellations or skips. `RECONCILE_TEST_SOURCE` was unset, and both built editions were exercised. |
| Added context coverage | Eight context-helper tests and nine integration/coverage tests beyond the baseline, including original source text, UI review membership, both editions' exports, workbook guards and a 10,000-row-per-source duplicate export. |
| HTML and initial package integrity | Prepared full/trial HTML identities, edition limits, ZIP CRCs, complete member checksums and trial package contents passed the automated package check. Final archive identities are recorded after the documentation refresh. |
| Native Chrome | Trial CSV review/filtering/clear scenarios and two-sheet XLSX customer-ID guards passed on the exact gated trial HTML. Actual review bundles were downloaded for both scenarios. |
| Actual native downloads | 250 independent assertions passed across the two ZIPs, with no discrepancy. Both preserved all four selected rows, original values/context coordinates, CSV/JSON flags and unchanged baseline financial statuses/summaries. |
| Public 1.3.0 build and downloads | Determined by separate publication receipts. Internal QA is not a public launch, customer use or paid order. |

The retained automated evidence is `AUTOMATED-CONTEXT-GATE.log` and `AUTOMATED-PACKAGE-QA-v1.3.0.json`. The gate log SHA-256 is `2e93d1782fe99d8b907792b637c6adcd1ff07324837aa6a1c271926d6e91676d`. Package hashes must be taken from the final release manifest and packaging receipt, because documentation changes alter release ZIPs without changing the tested application HTML.

The gate includes 14 mocked Google connector checks carried forward from the baseline. Mocked connector passes do not establish a live customer connection.

## Version and behavior contract

| Component | Required 1.3.0 value or behavior |
| --- | --- |
| Application | `1.3.0` |
| Financial matching engine | Unchanged `1.1.1` |
| Evidence CSV schema | `1.3.0` |
| Review JSON details format | `3` |
| Financial status | Describes selected reference, amount and currency only. |
| Review queue | Financial exceptions plus groups carrying a context flag. |
| UI Matched count/filter | Financial matches with no context flag; not a certification of customer identity. |
| Monetary totals | Unchanged financial arithmetic; context flags do not create or explain money differences. |
| Input and edition limits | Unchanged 5 MiB input, 100 selected columns, free 25/full 10,000 selected data rows per source, and existing inspection bounds. |

The context layer detects explicit header aliases and preserves source fields separately from reference/amount/currency matching. Only header labels are normalized for recognition. Customer-ID values retain original spaces, case and leading zeros. Customer-ID disagreement is advisory because separate systems can assign different IDs to the same customer. Equal ID text is not proof of cross-system identity. Dates, names and memos are original context, not validated facts or explanations of discrepancies.

The flag contract is deliberately narrower than an identity check:

- When both sides contain recognizable customer-ID columns and the group has exactly one row per side, different usable ID text receives `customer_id_differs`.
- In that same one-to-one scope, ambiguous columns, blank IDs, formulas, errors and unsafe or display-formatted numeric IDs receive `customer_id_not_assessed` instead of a successful comparison.
- When one or both sides lack a recognizable ID column, the assessment is `not_assessed` without adding a context flag. A financial match can therefore remain in Matched while customer identity is explicitly unchecked.
- Duplicate or missing-counterpart groups are not paired. Their original fields are retained and the existing financial review status remains in force.

## Completed automated checks

The recorded compiled-edition command was:

```sh
env -u RECONCILE_TEST_SOURCE node --test tests/*.test.mjs tests/*.test.js connectors/*.test.mjs
```

The recorded result is 176 passes, zero failures, zero cancellations and zero skips. Source-mode shortcuts were unset. The completed gate includes both compiled editions; a module-only result was not substituted for those checks. Historical logs retain their original version labels.

The completed coverage includes:

- Financially matched one-to-one rows with different customer IDs: flagged, present in Needs review, excluded from the UI Matched count, with the engine's financial status retained.
- Equal safe customer-ID text: exact agreement recorded without claiming verified identity or validating other fields.
- Missing columns, one-sided fields, blank values, competing candidate columns, formula-derived IDs, spreadsheet errors, unsafe workbook IDs and missing XLSX metadata: explicit assessment reasons and the correct flag/no-flag branch.
- Whitespace, case and leading-zero differences: no hidden customer-ID normalization or fuzzy rule.
- Duplicate references and absent counterpart rows: context retained by source row without pairing duplicates or allocating payments.
- Customer names, invoice dates, payment dates, clearing dates and memos: original values and distinct field meanings; no inferred explanation for money differences.
- Hostile-looking source text: safely escaped UI content, valid JSON and active CSV spreadsheet-formula protection.
- Every selected source row and detected context entry survives both exports regardless of the active result filter. CSV and JSON agree on flags, assessment status, review membership, source rows and version metadata.
- Sample exports use the new CSV/JSON versions without changing baseline financial status counts or amounts.
- Clearing, replacement, remapping and invalidation remove stale context with stale results. Existing 1.2.2 async-import, currency, mapping and workbook-reset regressions remain in the gate.

## Recorded native Chrome checks

Native interaction on **December 6, 2026** used the exact gated **free-trial** HTML hosted in a draft QA project. The full edition has compiled test coverage; it was not separately exercised in a native browser during this verification. All native inputs were fictional fixtures, preserved unchanged under `samples/context-review/` in source packages. Detailed observations are retained in `NATIVE-BROWSER-OBSERVATIONS.md`.

| Scenario | Observed result |
| --- | --- |
| Two context-rich CSV inputs | Automatic comparison showed **0 clean Matched, 2 Needs review, 4 / 4 source rows and −$20.00 USD** known amount difference. |
| `CHECK-002`, source row 3 | Financial reference, amount and currency agreed, but `CUST-A` and `CUST-B` produced **Review customer ID**. The dialog showed the two IDs, customer name, invoice/clearing dates, memo, original headers and row numbers together with the advisory namespace warning. |
| `CONTEXT-001`, source row 2 | The same ID text and different amounts retained the original invoice/clearing dates and “Wire fee noted by sender” memo. The UI warned that a memo does not establish why the amounts differ. |
| Empty Matched filter and actual export | Matched showed zero groups. The review ZIP downloaded from that state contained all four selected rows, with exact original context and source coordinates. CSV and JSON agreed on flags and review membership. |
| Clear files | Both sources and the result were cleared; export controls became disabled. |
| Two-sheet `customer-context-guards.xlsx` | Both sheets were detected automatically. The UI showed **0 clean Matched, 2 Needs review, 4 / 4 source rows and no known amount difference**. |
| `PAD-1` numeric customer ID | Underlying `7` and displayed `00007` were retained; the context comparison remained unassessed and flagged instead of equating the differently formatted values. |
| `FORM-2` customer-ID formula | The uncached formula-derived identifier remained unassessed and flagged; no fabricated cached value or customer identity was reported. |
| Workbook export | The actual ZIP retained all four selected rows, original fields and coordinates, numeric `7` / display `00007` / format `00000`, and the formula with no saved result. Both customer-ID assessments were unassessed and flagged. |

Retained evidence includes `native-customer-id-review.jpg`, `native-context-review.zip` and `native-workbook-context-review.zip`. The screenshot establishes readable side-by-side customer context and the advisory explanation for `CHECK-002`; it does not establish all browser states by itself.

`NATIVE-EXPORT-QA-v1.3.0.json` records **250 passing independent assertions** against the actual downloaded bytes: 124 for the CSV-input bundle and 126 for the workbook-input bundle. Its SHA-256 is `a4de1475058a006b67908b21f50bb259bea27dd7303497008870acc62a617e38`. Both ZIP CRC checks passed. Each export identified application 1.3.0, the free-trial edition, CSV schema 1.3.0 and JSON format 3, and retained all four selected source rows. All original source values and context coordinates were verified, and the CSV/JSON context metadata agreed.

The exported financial statuses and complete financial summaries exactly matched the frozen prior engine on the same fixture values. The CSV scenario retained one financial match plus one amount mismatch and a −2,000-cent USD difference, while the UI correctly had zero clean matches. The workbook scenario retained two financial matches, both separately flagged for unassessed customer IDs. Download verification establishes the bytes; the native browser observation establishes that the first download occurred from the empty Matched filter and that the dialog was usable.

A DOM test double exercises scripts but does not supply native event delivery, layout, focus or download evidence. The recorded native Chrome checks do not establish a native full-edition run, Safari, Firefox, mobile, direct `file://` use, or cross-operating-system compatibility. Blank, ambiguous, duplicate, missing-column and hostile-text cases have automated coverage; this record does not claim separate native runs for every automated case.

## Integrity and scope boundaries

The build retained and checked these immutable dependency identities:

- Matching engine SHA-256: `753fa9d735c6985e1ac0c7274392e9439208f6503742503941effc388f5957ed`.
- Official ExcelJS 4.4.0 bundle SHA-256: `7e49da68588e250dbb8bba190d2caa8ab3787cc0284bda1d8b2f805c4df742c9`.

The tested prepared HTML identities are:

- Full `Reconcile.html` SHA-256: `3bd545797da62f8783efa3e39660ccaac3af0a65ab21a2592a5fac83ccf053ad`.
- Trial `index.html` SHA-256: `2b31d18e12a617113c3921569d5c99c0470d414f26672911df2eda964744b02e`.

The automated package check confirmed ZIP CRCs, complete member-checksum manifests, prepared-HTML identities and edition configurations. The trial source package contained the prepared `index.html` and excluded paid `Reconcile.html`. The documentation refresh changes the release ZIP/checksum records while preserving these tested HTML bytes. Exact final archive hashes belong in `BUILD-MANIFEST.json` and the final packaging receipt, rather than the earlier automated package snapshot.

`NOTICE` is inlined in the HTML and was frozen at SHA-256 `037d35bebedb276e85743ec4fd773973580b2a25ed3eadf4db503a02fc3c81a4`. Its candidate-stage wording records development history. Later documentation updates do not alter it or the application runtime.

No source authenticity, payment settlement, true customer identity, business-record completeness, refund correctness, bank reconciliation, live connector, customer adoption or income is established by these tests. Google Sheets remains inactive development code. No fuzzy matching, duplicate aggregation, cross-system ID translation, payment allocation or exchange-rate conversion is added.

## Preserved history

The prior README, NOTICE and verification scope were copied byte for byte to `docs/history-v1.2.2/` before this edit. Earlier records remain under `docs/history-v1.2.0/` and `docs/history-v1.2.1/`. They describe their own versions and must not be presented as the 1.3.0 verification result. Source lineage remains in `source/origin.json`; the 1.3.0 change scope is in `NOTICE` and `docs/RELEASE-NOTES-v1.3.0.md`.
