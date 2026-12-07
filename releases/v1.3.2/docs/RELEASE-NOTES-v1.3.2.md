# Reconcile v1.3.2 — row-limit purchase path

This patch adds a direct, optional purchase link to the free-trial import dialog when the current error is `ROW_LIMIT` and the selection contains 26–10,000 data rows. A person who wants the prepared larger edition can reach checkout without first cancelling the import dialog.

The offer remains hidden for selections at or below 25, above 10,000, unrelated errors, and the full edition. Eligibility is recomputed from the current preview count and error code. Closing or changing the import clears stale eligibility; a queued close event cannot hide a newly opened eligible source. An initial row-limit notice is superseded by the current preview error, avoiding stale counts after range edits.

The text states US$9 minimum paid once, up to 10,000 selected rows per source, the same 5 MiB input/100-column limits, and that other import checks still apply. Users can keep testing with complete shared reference sets including duplicates, and the Apache-2.0 source and cap remain editable. The link opens the existing checkout; no payment or network request occurs automatically.

Application version is 1.3.2. Matching engine 1.1.1, CSV schema 1.3.0, JSON details format 3, parser/customer-context behavior, prepared limits, styles, licenses and the v1.3.1 successive-import repair remain unchanged. Historical verification is preserved under `docs/history-v1.3.1/`.

See `VERIFICATION.md` for the actual focused compiled checks and their limits. Native browser and public-delivery verification are recorded separately. This release does not establish customer use, a purchase or income.
