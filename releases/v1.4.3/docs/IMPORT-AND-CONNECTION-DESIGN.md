# Reconcile 1.2: intelligent imports and customer connections

Date: 2026-12-06. Status: **current implementation boundaries plus future architecture**. The Google Sheets reader is implemented separately, not activated or live-authorized. This document makes no sales, adoption, or native-integration claims. For the features delivered in the local app, use the root `README.md` and `IMPORTER_API.md`.

## What is implemented and what is proposed

| Area | Current status |
| --- | --- |
| Local imports | Implemented: bounded XLSX and supported delimited text, title/header candidates, explicit-name column suggestions, optional ranges, formula/ID guards, and original/interpreted evidence. |
| Automatic workflow | Implemented: recognizable tables load without a wizard; completed mappings/currency trigger comparison. Distinct, clearly named invoice/payment worksheets can fill both sides. A zero-shared-ID warning is shown after comparison. |
| Pair-aware value-based mapping | **Proposed, not implemented.** Current suggestions do not optimize column mappings using cross-file value overlap or learned probabilities. |
| Saved import profiles | **Proposed, not implemented.** Current import choices apply to the loaded source and are not persisted as reusable profiles. |
| Currency/locale inference | The local app detects supported decimal text conventions from clear examples. Currency still requires a column or explicit source default; provider-locale/profile-based currency inference below is a proposal. |
| Automatic totals removal | **Not implemented.** Blank rows are skipped with disclosure; total/balance-like rows are retained with warnings and require explicit range selection if they should be excluded. |
| Google Sheets | Standalone reader and mocked tests implemented. No registration, activated app control, live customer authorization, or verified production hosting. |
| QuickBooks/Stripe | **Proposed architecture only.** No functional customer connector, provider registration, token backend, or transaction-allocation adapter is implemented. |

## Decision

Local workbook/delimited-file ingestion is the first implementation step. After its release checks, activate **Google Sheets read-only import** as the first customer connector. It can reuse the table interpretation and comparison pipeline without creating a token-storage backend. QuickBooks offers stronger invoice/payment relationships, but requires a backend and broader permission. Stripe has a legitimate granular-permission route through Stripe Apps; ordinary Connect OAuth is not a generic read-only shortcut.

The 1.2 working tree derives from the standalone 1.1.1 package; its comparison engine is retained while imports, UI orchestration, and evidence exports have changed. The status table above describes the current implementation. No Reconcile OAuth registration, controlled hosting configuration, backend, callback endpoint, or token store was found in the inspected local package. This does not establish what exists elsewhere in the owner's accounts. The itch trial's embedded origin and response headers have not been verified for OAuth.

## Target import behavior — proposals beyond the current status above

The table below is the intended architecture, **not a list of fully implemented features**. In particular, pair-aware mapping, reusable profiles, and provider-semantic interpretation remain future work. Current detection uses deterministic source/header/layout rules; a warning about zero shared IDs is not pair-aware column selection.

All adapters produce the same sequence: **source cells → candidate tables → automatic interpretation with confidence checks → canonical records plus provenance → exact-reference comparison → evidence export**. File acceptance must not imply a new matching capability. The engine still cannot infer pooled payments, fees, credits, or fuzzy references.

| Situation | Automatic behavior | Stop or ask only when necessary |
| --- | --- | --- |
| File format and delimiter | Inspect extension/signature and consistent parsed column counts. Recognize XLSX and supported CSV/TSV/semicolon text. Keep the original bytes/values in memory. | Contradictory encoding/delimiter candidates, encrypted/unsupported files, or size/expansion limits. Do not silently replace damaged characters. |
| Sheets, title rows, headers, multiple tables | Rank populated table candidates using header labels, data types, density, and continuity. Prefer the unique strong candidate; show its sheet/header/range in a compact editable summary. | Several plausible financial tables, hidden candidate sheets, or an incomplete scan. Never assume the first tab is the desired table. |
| Mapping two sources | Score both files together: semantic header names, ID-like values, uniqueness, exact overlap, amount/currency validity, and compatible record populations. Reuse a proven profile when its conditions still hold. | Tied candidates or little/no reference overlap. Do not use amount similarity alone to choose an ID column; a transaction ID and invoice number remain different identifiers. |
| Totals, repeated headings, blank/footer rows | Exclude structurally certain blank rows/repeated headings with a visible count and retained exclusion reasons. Propose totals/subtotal exclusions using multiple signals. | A nonblank row could be a transaction. A value such as “Total” is not sufficient evidence by itself. Preserve ambiguous rows rather than erase them. |
| Formulas | Retain expression, result, display text, and source cell. Use provider-computed Sheets values; for XLSX, identify results as saved/cached. Never execute formulas, macros, or external links. | Missing/error results; money/ID interpretation depends on a formula whose result is unavailable. Cached XLSX results are not proof of current calculation. |
| Locale and currency | Combine numeric cell types, consistent text patterns, explicit currency codes, spreadsheet locale, and a validated saved profile. Keep integer minor-unit comparison and existing supported-currency rules. | `1,234` versus `1.234`, mixed conventions, ambiguous `$`, or absent currency. Do not silently select USD because the user or browser is in the US. Do not round or convert currencies. |
| IDs and formatting | Preserve raw and displayed values. Strong pair evidence can suggest the displayed text for formatted numeric IDs, and retain that choice in provenance. | Lost numeric precision, conflicting zero-padding, or normalization collisions. Never reconstruct lost digits. Trimming/case folding is an explicit, recorded rule, not an invisible fuzzy match. |
| Line items and multiple payments | Recognize repeated references as a warning about granularity. Retain all rows. | Summing, allocating, or choosing gross/net would change the financial meaning. A provider adapter may later use explicit allocation links; generic duplicate rows are not that evidence. |
| Saved import profiles | Store layout fingerprints, chosen columns, locale/currency basis, and explicit rules locally; apply automatically when schema and validation checks still match. | Schema drift, changed amount basis, new collisions, or absent expected reference overlap. Store neither OAuth tokens nor customer row contents in profiles. Offer an editable review summary. |

Confidence thresholds are implementation parameters to calibrate on fixtures, not advertised probabilities. A clean import should proceed without a wizard. The user sees exceptions and can open advanced settings. Never label a preview/sample as the full reconciliation population.

Preserve source name, format, sheet, physical row/cell, raw/displayed/interpreted values, formulas/results, mapping, exclusions, locale, warnings, and each transformation. The trial remains limited to 25 selected data records per source and the paid edition to 10,000; connector physical-cell limits are separate. Fail clearly when limits are exceeded instead of silently truncating and inventing missing records.

## First connector: Google Sheets

### Required setup, not yet performed

Use a controlled, top-level HTTPS origin; for example `https://<owned-domain>` is a placeholder, not an existing deployment. Create a Google Cloud project, enable Sheets API, create an OAuth **Web application** client, and register that exact JavaScript origin. Configure external audience, branding/contact information, authorized domain, homepage/privacy policy, and any required domain ownership checks. Public use of the sensitive scope requires the applicable verification process; testing configuration is not a general customer launch. Workspace administrators may restrict access. [Google setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid), [verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification).

Request only `https://www.googleapis.com/auth/spreadsheets.readonly`. This is provider-enforced read-only access, but the grant covers **all spreadsheets the user can access**, not just the pasted URL or selected tab. `drive.file` is narrower by file but also permits editing/creation/deletion; it is not an equivalent read-only scope. Do not add Drive listing, profile/email, or broad Drive scopes for convenience. [Sheets scopes](https://developers.google.com/workspace/sheets/api/scopes).

Use GIS `initTokenClient`, then `requestAccessToken` directly from a user click. This documented browser-only token model needs no backend or redirect callback URL, and supplies no refresh token. It is **not an authorization-code/PKCE implementation**. Expiry requires another user-driven authorization request; no background refresh is promised. Google recommends its backend code model when that architecture is appropriate. [Token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model), [model comparison](https://developers.google.com/identity/oauth2/web/guides/choose-authorization-model).

Load Google's GIS script before the click. Configure CSP for its documented script/frame/connect endpoints and `https://sheets.googleapis.com`; use `Cross-Origin-Opener-Policy: same-origin-allow-popups` where needed. The public client ID may be shipped; no client secret belongs in the browser. Do not assume local `file://` downloads or the current itch iframe satisfy these hosting conditions. [Google setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid).

### Implemented reader contract

`connectors/google-sheets.js` exposes preparation, user-driven connection, metadata, bounded preview/range reads, status, and disconnect. It keeps tokens in memory, requests no writes, and sends Sheets requests directly from the browser to Google. No Reconcile account or server is used. Disconnect clears local authorization and attempts GIS revocation, reporting failure honestly. [GIS API](https://developers.google.com/identity/oauth2/web/reference/js-reference).

The reader accepts a Google Sheets URL/ID, obtains only metadata first, then requests bounded ranges. It uses `spreadsheets.get` with a field mask and A1 ranges, rather than `values.batchGet`, because grid cells retain raw/effective/displayed values, formulas, and number formats. With a field mask, `includeGridData` is ignored; the mask explicitly requests the grid fields. Row chunking is not a provider pagination cursor. [Read method](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/get), [cell fields](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/cells).

Automatic interpretation consumes the preview, chooses a strong candidate, and requests its complete bounded table. The reader reports unscanned/hidden sheets, never treats a preview as complete, and retains coordinates. Multiple requests are not an atomic snapshot; edits during import can affect the result. Capture read times and disclose this limitation when audit reproducibility matters.

## Later: QuickBooks Online

Create an Intuit developer app with QuickBooks Online Accounting access, separate sandbox/production credentials, and an exact registered HTTPS callback such as `/oauth/quickbooks/callback`. Use authorization code flow, verify unpredictable state, bind the returned `realmId` to the customer session, and exchange codes on a backend using the client secret. Encrypt access/refresh tokens, rotate refresh tokens atomically, isolate companies/users, and support revocation. Production onboarding requirements remain to be completed in Intuit's portal. [OAuth](https://static.developer.intuit.com/output_html/qbo/docs/develop/authentication-and-authorization/oauth-2.0.html).

The listed accounting scope is `com.intuit.quickbooks.accounting`; the official scope list does not offer a separate invoice/payment read-only variant. Enforce a server-side GET allowlist, and describe it as application-enforced read-only behavior rather than a provider-enforced read-only grant. QuickBooks Payments scope is a different API and is unnecessary for reading Accounting Payment entities. [Scopes](https://static.developer.intuit.com/output_html/qbo/docs/learn/scopes.html).

Use `Invoice.Id` within its company as the internal key, with `DocNumber` as a display/external reference only when verified. `Payment.Line.LinkedTxn` can identify the invoice(s) receiving an allocation; `Invoice.LinkedTxn` is a read-only relationship field, not an OAuth permission. Preserve payment lines, credits, unapplied amounts, and links. Never compare a whole `Payment.TotalAmt` against each linked invoice. Fetch all pages and referenced records outside a chosen date window before declaring missing transactions. Mixed or unresolved allocations stay reviewable. [Linked transactions](https://static.developer.intuit.com/output_html/qbo/docs/workflows/manage-linked-transactions.html).

## Later: Stripe

Current Connect documentation says ordinary platforms must use `read_write`; `read_only` is limited to registered extensions. A normal platform requesting read-only can fail authorization. Do not build a generic Connect read-only button or reuse the owner's ChatGPT connection for customers. [Connect OAuth](https://docs.stripe.com/connect/oauth-standard-accounts).

The legitimate granular route is a **public Stripe App using OAuth**: manifest `stripe_api_access_type: "oauth"`, `distribution_type: "public"`, explicit permissions and `allowed_redirect_uris`. Use external testing first; public install links require app publication/review. A backend verifies state and exchanges codes at `/v1/oauth/token` with developer credentials. It must securely store and rotate installation refresh tokens; secrets never enter the static app. This adds hosting, identity/session management, token storage, and review work. [Stripe Apps OAuth](https://docs.stripe.com/stripe-apps/api-authentication/oauth).

Start permissions from the actual read endpoints: `invoice_read`, and only when needed `payment_intent_read`/`charge_read`. `report_runs_and_report_types_read` reads report types/generated reports; it does not justify promising new report-run creation. `balance_transaction_source_read` also implies broader read access, so do not request it by default. Validate the permission set against the pinned API version and installation before release. [Permission reference](https://docs.stripe.com/stripe-apps/reference/permissions).

Use Invoice Payments' explicit invoice/payment allocation relationship for Stripe Billing, instead of assuming every charge is an invoice payment. Payout reports' invoice IDs/numbers apply only when Billing links exist; external invoice references require actual metadata. Payout IDs are batches; gross, fees, and net are different bases. A paid invoice alone is not proof of new cash receipt. [Invoice Payments](https://docs.stripe.com/api/invoice-payment), [payout reconciliation](https://docs.stripe.com/reports/payout-reconciliation).

## Release gates

1. Verify automatic import using a title/header/totals workbook, multiple plausible tables, formatted numeric IDs, missing/error formula results, ambiguous locale/currency, and a real duplicate-reference population. Each affected cell and interpretation must remain in the exported evidence.
2. The Google module's isolated tests cover URL restrictions, bounds/chunks, metadata preservation, denied/expired authorization, cancellation, revocation, and stale popup callbacks. These are simulated tests, not a live provider acceptance test.
3. Activate Google UI only after registered origin/client configuration, required verification, and a real independent-account authorization/read/disconnect test. Demonstrate that no data goes to a Reconcile server and that tokens do not survive reload.
4. Defer QuickBooks/Stripe buttons until real customer authorization and semantic adapter fixtures exist. Keep offline file use independent of any hosted connector.
