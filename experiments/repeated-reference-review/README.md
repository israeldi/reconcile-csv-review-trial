# Repeated-reference advisory prototype — development only

**Not part of Reconcile v1.4.1 or the paid download.** This isolated branch implements a candidate for issue #2. It addresses a concrete question about split payments or negative adjustments sharing a stable reference. It does not establish demand or a customer purchase.

The released engine already preserves repeated references as `ambiguous_duplicate`. The prototype accepts its enriched result (after `attachImportEvidence`), produces a separate, read-only JSON advisory sidecar and leaves that result unchanged. No model, network, dependency, parsing, settlement or source mutation.

## Trust boundary

Caller must explicitly confirm amounts are comparable signed values on the same basis (`amountBasis: "comparable_signed_movements", confirmComparableSignedAmounts: true`). There must be exactly one reference row on the left and at least two comparison movements on the right with the same nonblank **original and compared** reference, explicit mapped currency, supported currency, valid integer cents, unique source row positions, exact reference interpretation, and usable provenance. XLSX requires safe mapped metadata for all three columns; mapped formula results are rejected even if the released application permits cached values. Unconfirmed sign conventions, mixed currency, repeated reference rows on the left, errors, unsafe cells, reused rows and missing metadata block arithmetic. Inputs are bounded to 10,000 selected rows per source.

Eligible groups show separate positive, negative and net movement totals, the expected reference amount, and signed comparison-minus-reference difference, in integer-cent strings. Negative movements are not automatically classified as refunds. Repeated amounts are retained, not deduplicated. The original financial status stays ambiguous, and `needsReview` stays true even when the arithmetic agrees. Evidence identifies original and compared references, amounts, source file, sheet, and row. Scope is the selected source rows only: excluded data are not reviewed.

Example (fictional USD): left 100.00, comparison 120.00 and -20.00. Positive 120.00, negative -20.00, net 100.00, difference 0.00. This is a numerical agreement requiring review, not proof that a payment cleared or that each movement belongs to the same invoice.

## Run tests

```sh
node experiments/repeated-reference-review/test.mjs
```

The 28 assertions were executed in the JavaScript development session before publishing this branch, against synthetic v1.4.1-shaped records, including partial shortages, excess, signed movements, repeated amounts, arbitrary-precision cents, mixed currency, row reuse, normalized IDs, invalid data, source provenance and unsafe Excel formula cells. Each scenario checks that inputs remain unchanged. This is not yet an integration run against the actual bundled application; Node rerun, importer integration, UX wording, sidecar/export validation, and full release regression tests remain required. No existing app or release files are edited.

Next decision: confirm the intended business interpretation with a suitable consenting operator; integrate behind an explicit advisory choice only after validating actual importer output and complete-group selection behavior. Do not advertise or deploy this as a shipping feature before release verification.
