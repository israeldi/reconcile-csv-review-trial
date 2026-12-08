# Reconcile 1.4.0 — complete reference samples

The free trial can now select whole nonblank reference groups from larger chosen tables, including duplicates scattered through a file. The user confirms both reference columns and previews all selected reference counts before importing both sampled sources together. Each source remains capped at 25 selected rows.

This fixes a concrete preparation limitation: with 30 invoices and 60 payment records whose repeated references are 30 rows apart, no complete payment reference fits any 25-row continuous interval. The new sample can retain 12 complete references (12 invoice rows and 24 payment rows), revealing all 12 as duplicate-review groups. These are fictional QA inputs, not customer records or observed demand.

Selection uses reference identity and whole-group sizes, never matching outcomes. One-sided references remain eligible. Exact text and safe displayed XLSX identifiers are supported; blank-ID rows are explicitly excluded, formula-derived references are blocked, and non-exact matching requires returning to ordinary import or restoring exact rules. Oversized groups are never split.

The results view keeps scope visible. Sample CSV schema 1.4.0 includes scope/exclusion columns; JSON format 3 adds exact selected source positions and sampling context. Ordinary reviews keep their existing CSV schema. Replacing a source or changing its reference mapping/interpretation invalidates the paired sample until a new preview is confirmed.

The comparison engine, amount arithmetic, manual duplicate-review behavior, customer-context assessment, 5 MiB input cap, 100-column cap, full-edition 10,000-row cap, US$9 minimum one-time prepared-download price and Apache-2.0 source license remain unchanged. The sample is complete only within the chosen table ranges, not the whole business record set, and is not a statistical estimate.

See VERIFICATION.md and release-evidence receipts for the actual validation/publication status. Automated QA, owner browser checks and downloads do not establish customer use, outreach reach or income.
