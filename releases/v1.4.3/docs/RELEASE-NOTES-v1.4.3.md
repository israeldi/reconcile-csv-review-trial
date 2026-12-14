# Reconcile v1.4.3 — clearer import confirmation

December 14, 2026

A single-table import with an unrecognized reference header could be described as containing more than one plausible table. For example, a table headed `Invoice,Customer,Amount,Currency` needs the user to select its reference column, but its original message incorrectly attributed that confirmation to multiple tables.

The import dialog now asks the user to confirm the header row and table range, then select any unidentified reference or amount columns in **Detected columns and comparison settings**. This instruction applies whenever the existing automatic selection requires confirmation; it does not infer a specific cause.

The full and trial applications share this wording correction. Table/header detection, aliases, automatic mappings, confirmation requirements, parsing, matching, reference sampling, exports and limits are unchanged. Application version metadata identifies v1.4.3. No additional matching capability or platform connection is introduced.

See `VERIFICATION.md` for the automated check scope. The prior release records are preserved under `docs/history-v1.4.2/`. Publication and any native-browser verification of the new release are recorded separately by the releasing task.
