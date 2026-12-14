# Reconcile v1.4.2 — pasted-table recovery

December 14, 2026

Pasting a table larger than the free trial could leave import controls disabled after parsing finished. The paste handler now refreshes reference-sample readiness after clearing its own reading epoch. When the other source is missing, its add-records action is available immediately. When both tables are ready, the user can preview a complete-reference sample without editing import settings.

The existing epoch guard remains: an older completed paste cannot clear a newer read, and another source still reading prevents sampling. Three compiled workflow regressions cover first-source oversized paste, second-source oversized paste with exported scope, and the opposite-source read guard.

The full and trial applications share this correction. The 25/10,000 selected-row limits, matching engine 1.1.1, ExcelJS parser bytes, 5 MiB input limit, 100-column limit, sample-selection rules, report schemas and licenses remain unchanged. No payment allocation, platform connection or new external service is introduced.

See VERIFICATION.md for the exact automated checks. Historical release records remain under docs/history-v1.4.1/. Publication and native-browser observations are recorded separately by the releasing task.
