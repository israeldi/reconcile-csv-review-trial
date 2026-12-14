# Reconcile 1.4.1 — paired workbook import recovery

A recognized workbook can contain one table that fits the free trial and a paired table that exceeds its 25-row limit. Previously, when the first table imported successfully, failure to import the paired table could discard it and leave only a generic request for another source.

The app now keeps that paired table available and opens its import settings. Its actual error remains visible. For a 26–10,000-row selection that fails the trial row limit, the existing explicit full-edition link and **Choose complete sample** option remain accessible. The other source is already available for the sample preview. Both invoice-first and payment-first recovery use the same behavior.

The motivating fictional fixture has 20 invoice rows and 40 payment rows, with the repeated payment references separated by 20 rows. After confirmation, a complete sample contains 12 invoice rows and all 24 corresponding payment rows. It retains their original worksheet positions, reports 12 duplicate-reference groups for review, and discloses the 8 excluded reference groups. The symmetric payment-first case retains 24 invoice rows and 12 payment rows. These are QA examples, not customer outcomes.

No rows are silently truncated and no sample is imported without the user's confirmation. The 25-row trial and 10,000-row full limits, file/column/inspection limits, comparison engine 1.1.1, ordinary CSV schema 1.3.0, sampled CSV schema 1.4.0, JSON format 3, US$9 minimum one-time prepared-download price and Apache-2.0 source rights are unchanged. Existing loaded, pending or still-reading sources remain protected from automatic workbook replacement.

See `VERIFICATION.md` for the checks actually run against this release. Public deployment, native browser validation and customer activity are separate results; the build alone does not establish any of them.
