# Google Sheets reader — implemented, not activated

This module supports read-only customer authorization through Google Identity Services (GIS). No product button, OAuth registration, live customer authorization, or Google financial-data read has been performed. Existing ChatGPT account connectors are unrelated to this customer-facing module.

## Verification performed

Run from the project directory:

```sh
node --test connectors/google-sheets.test.mjs
```

All 14 isolated tests pass as of 2026-12-06. HTTP/GIS responses are simulated; this is **not** proof of a successful Google OAuth deployment or acceptance of the field mask by the live service. The tests cover hostile URLs, absent configuration, read-only permission, metadata-first reads, bounded chunk coverage, raw/display/formula metadata, limits, token expiry, HTTP errors, abort/timeouts, revocation outcomes, and late authorization callbacks.

## Registration and hosting required

The exact registration, domain, scope, verification, and browser-header requirements are in [the connection design](../docs/IMPORT-AND-CONNECTION-DESIGN.md#first-connector-google-sheets). None has been completed by this module. This implementation uses the **GIS browser token model**, not a PKCE authorization-code implementation; it needs no backend callback URL or refresh-token store.

Scope: `https://www.googleapis.com/auth/spreadsheets.readonly`. It covers all Sheets accessible to the authorizing user, although this application reads only explicitly supplied spreadsheets/ranges. It cannot be described as a provider grant limited to two chosen files or one tab.

Load GIS through `prepare()` before the user clicks Connect. Never add a client secret to this module. The local offline HTML and itch iframe are not verified deployment origins.

Official sources:

- [GIS token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model)
- [OAuth model comparison](https://developers.google.com/identity/oauth2/web/guides/choose-authorization-model)
- [Web client setup and browser headers](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)
- [Sheets scope definitions](https://developers.google.com/workspace/sheets/api/scopes)
- [Sensitive-scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification)

## API

```js
import {GoogleSheetsConnector} from './connectors/google-sheets.js';

const reader = new GoogleSheetsConnector({
  clientId: configuredPublicClientId,
  onAuthStatus(status) { /* status contains no token */ },
});

await reader.prepare(); // Call before enabling an actual Connect control.

// Called directly from a user click, without another await first:
await reader.connect();

const preview = await reader.previewSpreadsheet(pastedUrlOrId, {signal});
// The automatic import interpreter chooses a table from this partial sample.
// Request its complete bounded region, not the preview alone, for comparison.
const imported = await reader.readRanges(pastedUrlOrId, {
  ranges: [{sheetId: 123, startRow: 4, endRow: 104, startColumn: 1, endColumn: 6}],
  signal,
});

const status = reader.getStatus();
const outcome = await reader.disconnect();
// Always locally disconnected; outcome.revoked is true only if GIS confirms it.
```

The example sheet ID/range are placeholders; production interpretation supplies them from actual metadata and validated table detection. The module does not install an event handler or UI.

| Method | Behavior |
| --- | --- |
| `prepare()` | Checks client ID and loads/initializes GIS; does not authorize or read a sheet. |
| `connect({signal, selectAccount})` | Opens authorization from a user gesture; returns token-free status. No silent refresh. |
| `getMetadata(reference,{signal})` | Gets title, locale, time zone, worksheet names/IDs/dimensions; no cell grid. |
| `previewSpreadsheet(reference,{signal})` | Samples visible candidate sheets, or the URL's `gid` sheet; marks the result partial and reports unscanned/hidden sheets. |
| `readRanges(reference,{ranges,signal})` | Metadata first, then complete explicit numeric ranges, split into bounded A1 requests. Ranges use 1-based inclusive coordinates; overlaps and omitted endpoints are rejected. |
| `getStatus()` | Returns `configured`, `connected`, `expiresAt`, and `scope`, never an access token. |
| `disconnect({revoke=true})` | Cancels pending auth/reads, clears the token, attempts actual GIS revocation, and reports whether it succeeded. |

## Importer contract

The result is `{metadata, ranges, partial, readAt}`. Each range has sheet/range coordinates and `rows: [{rowNumber,cells}]`. Every cell retains:

- `kind` and `value`: provider effective scalar/error; `null` for blank/missing formula result, never an invented zero.
- `userEnteredValue`, `effectiveValue`, `displayValue`, `formula`, `formulaResultAvailable`, and `numberFormat: {type,pattern}`.
- `source`: provider, spreadsheet ID, sheet ID/title, 1-based row/column, and A1 address.

`metadata.locale` and `metadata.timeZone` accompany the import. Sheets effective formula values are provider-calculated values, not claims about a saved XLSX cache. Neither formulas nor external links are executed. A numeric ID and its zero-padded display text remain distinct. The shared interpreter must choose/record any transformation and reject unsafe numeric ID precision; this reader does not invent lost digits or guess a currency from `$`.

If adapting to the current local importer, derive `row.line` from `rowNumber`, retain each cell in `cellMetadata`, and map numeric cells to its numeric type marker. Preserve all original metadata in review evidence. Do not route cell arrays through a CSV serialization that loses formulas, display values, or coordinates.

This uses [`spreadsheets.get`](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/get) with a field mask containing [cell metadata](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/cells). `includeGridData` is unnecessary when the field mask requests grid data; Google ignores it when a mask is supplied. `values.batchGet` alone cannot supply this full metadata. Chunking uses explicit row ranges, not a pagination token.

## Limits and lifecycle

Defaults are 24 ranges, 12,000 physical rows per range, 100 columns per range, 250,000 total selected cells, 500 rows/10,000 cells per request, and a 16 MiB response limit. Preview samples at most eight visible sheets, forty rows, and thirty columns each. These are transport safeguards, not the edition's 25/10,000 selected-data-record limits. The importer must enforce its edition limit and must not silently truncate. Narrow nonoverlapping column ranges can reduce reads for a wide table.

Only HTTPS `docs.google.com` spreadsheet links or plain IDs are accepted; requests are constructed against the fixed Sheets API origin. Authorization stays in memory and in the HTTPS Authorization header, never URLs, exports, logs, localStorage, or Reconcile servers. Request timeouts/AbortSignals cancel reads. Expired/401 tokens require a new user gesture. Rate limiting is an explicit error; there is no background polling or refresh.

Disconnect confirms local cleanup even if provider revocation fails/times out; do not tell the user Google access was removed unless `revoked` is true. A missing local token cannot revoke a previously stored Google grant by itself. GIS revocation affects the application's grant, not one spreadsheet. [GIS authorization/revocation API](https://developers.google.com/identity/oauth2/web/reference/js-reference).

Reads spanning multiple requests are not an atomic snapshot. Source edits during import may change later chunks; record read times and use a stable source snapshot when reproducibility is required. No data should be described as a complete company ledger merely because its selected range was read successfully.
