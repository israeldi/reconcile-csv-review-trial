# Free trial verification — version 1.1.1

The sections below retain the original trial release verification record. The
public repository contains the same application bytes and separate sample CSV
and JSON outputs, but omits previously generated ZIPs. The build instructions
in this document refer to the files included here. Historical archive checks below refer to the
original release packages, not additional files committed to this repository.

## Paid baseline preserved

The paid v1.1.1 source is preserved separately. `paid-baseline-hashes.json`
records its files before the isolated trial copy was created. The trial engine
is byte-identical to the paid engine, SHA-256:
`753fa9d735c6985e1ac0c7274392e9439208f6503742503941effc388f5957ed`.

Only application import limits, startup, JSON edition context, visible trial
copy and packaging differ. The trial source/archive contains no paid ZIP or
full-edition standalone HTML. The source is Apache-2.0; its browser UI limit is
not DRM or a guarantee against someone modifying their own copy.

## Automated checks

**43 tests passed:** 19 engine checks, 17 checks against the actual inline
application, four CSV-context checks and three detailed export checks.

```sh
python3 build.py
node --test tests/*.test.mjs
```

The six additional trial checks verify:

- Empty startup, disabled compare/exports, upfront limit/privacy text, the
  purchase destination and unchanged paid-engine hash.
- Exactly 25 parsed data records load through paste, including a quoted
  multiline field and skipped blank physical lines. The header is excluded.
- Record 26 is rejected through paste, file selection and drop. Previously
  accepted source names, mappings, review results and downloadable bytes remain
  intact; no prefix of the rejected input is substituted.
- Header-only and over-limit imports leave an initially empty trial empty.
- A successful replacement invalidates the old result and both downloads.
- A custom mapped fixture with empty/whitespace IDs, distinct leading-zero and
  space-bearing references, and a selected default currency has the same CSV
  bytes and base metadata as the unchanged paid engine. JSON adds only the
  truthful applicationEdition, trialLimits and supplied-input scope fields.

Inherited checks continue to cover exact monetary rules, CSV quoting and
spreadsheet-formula protection, sample retirement, failed-import preservation,
concurrent file reads, mapping invalidation, stale evidence closure, full-row
exports and the published CSV schema. The script has no networking or browser
storage APIs, no external resource dependencies, no AI configuration, and a
content policy containing connect-src none.

These inline checks use a Node.js DOM double, not a real browser. They do not
establish file chooser usability, browser layout, hosted embedding behavior or
direct file:// compatibility.

## Independent read-only review

A second reviewer found no concrete code defect. Seven focused inline tests
independently passed for 25/26-row boundaries across paste/file/drop, retaining
old reviews after rejection, empty-start rejection, export parity/trial JSON,
and no network dependencies. All 27 recorded paid baseline files still matched
their hashes, and the engine remained byte-identical. A documentation phrase
was corrected to call the paid HTML full-edition rather than unrestricted,
because the paid application also retains file/row/column limits.

## Example integrity

The trial sample bundle is generated with the actual trial metadata wrapper and
the unchanged engine/ZIP writer. Its sample CSV remains exactly 7,718 bytes,
30 columns and 18 evidence rows, SHA-256:
`53898b7d586a40c91b5e5b6a29278b3522ab41a901987cf87cfc25345cb6cdca`.

The 25-row fictional input pair in samples/trial-25-*.csv has 24 matched groups,
one amount difference, 50 source rows and a +1-cent USD known difference.
The companion 26-row invoice file is for rejection checks only.

## Live browser verification — desktop Chromium over HTTP

The exact trial HTML passed a live check through a supported Sites HTTP
preview. Tested HTML SHA-256:
`eea5809e11535bed313cac7cb08f5f2202fc9803c055162d6d736f2d8796b1a1`.

Observed results:

- The native file chooser imported two fictional four-row CSV files with
  unusual headers. Six mapping selectors were manually set. The result was
  **one matched group, four groups needing review, 8/8 source rows, and a
  known USD -20.00 amount difference**.
- Evidence for reference `0007` preserved its leading zeros, original values
  and physical source line 2.
- Both the direct CSV and CSV + review details ZIP were actually downloaded.
  Python's standard ZIP reader passed the bundle CRC check and confirmed that
  its CSV bytes matched the direct download. The custom report had 3,381 bytes,
  28 columns and eight evidence rows, SHA-256:
  `3f2636633e3717be7c62804b71d94459e29ad05ac85496d5b51434cc0b7919fa`.
- The downloaded JSON recorded the trial's 25-row cap, actual DocRef/Received
  mappings, the fixture's one whitespace-only blank ID, and the -2000-cent
  amount difference.
- A native 26-row file import and a pasted 26-row input were rejected. The
  accepted four-row sources, previous review and both enabled exports remained
  intact.
- A native 25-row pair loaded successfully and invalidated the old exports.
  Comparing the new sources then produced **25 matched groups and 50 covered
  source rows**.
- The purchase link opened the existing US$9 full-edition 1.1.1 purchase page
  in another tab. The desktop layout was inspected.

The live 25-row matching fixture differs from the included trial-25 sample
pair, which intentionally has one one-cent mismatch. Drag and drop, quoted
multiline record counting and the inherited concurrency/sample safeguards were
covered by automated checks; they are not claimed as separate live-browser
exercises in this trial check.

**Not verified:** direct file:// opening/double-click use, mobile layouts,
Safari, Firefox or every operating system. The HTTP preview check does not
independently establish direct-file compatibility.

## Package verification

Python standard-library ZIP checks passed for the browser, source and sample
archives. The browser ZIP has index.html at its root and contains no paid
package. Two consecutive final builds produced identical ZIP bytes. All 27
recorded paid baseline file hashes remain unchanged.

These checks do not establish customer acceptance, payment status, source
authenticity, accounting certification or a sale.
