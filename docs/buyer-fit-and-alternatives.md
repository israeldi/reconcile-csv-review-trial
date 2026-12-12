# Invoice vs. payment spreadsheets: is exact-reference review the right workflow?

If you are trying to reconcile an invoice register against a payment export, the first question is **whether both exports contain the same usable invoice/reference identifiers**. This determines whether a deterministic comparison can answer your question or whether you need a different kind of cash-application workflow.

This guide is for bookkeepers, finance operations staff and spreadsheet reviewers deciding **what to check before buying or using a tool**. It uses fictional examples; it is not accounting advice, a certification of payment status, or a customer case study.

## Choose by the data you actually have

| Your situation | Appropriate starting approach | Can Reconcile do it? |
| --- | --- | --- |
| Two exports have matching invoice/reference IDs, amounts and usable currency information | Exact-reference comparison, then inspect exceptions and original rows | **Yes**, within supported import/size limits |
| A payment has *no* reference, but its amount resembles one invoice | Remittance, payer, dates and evidence-assisted investigation | **No automatic inference**; the amount alone is not a confirmed match |
| One incoming transfer pays several invoices, or an invoice is paid in installments | Cash application / allocation workflow with explicit review and posting controls | **No** pooled, split or partial-payment allocation |
| Duplicated reference IDs occur in either export | Review all original rows in each reference group before deciding which rows correspond | **Yes**, Reconcile flags these groups; it does **not** automatically pair or sum them |
| Columns or file order vary, but the two tables are still recognizable | Confirm detected source roles, tables, header/data ranges, columns, decimal interpretation and currency | **Yes**, with user inspection; ambiguous inputs can require confirmation |
| You need bank feeds, ledger posting, ERP/QuickBooks/Xero sync, fuzzy matching or PDF extraction | Choose a cash-application/accounting integration or extraction product | **No** live integrations, fuzzy matching or PDF imports |
| You need a defensible review record of what was compared | Preserve originals, selected ranges, mapping choices, exceptional source rows and exported evidence | **Yes**, with CSV and JSON review evidence; it is **not** an audit opinion |

**Rule of thumb:** if the identifiers do not match—or payments must be allocated—do not try to force an exact-reference tool to say “paid.” It cannot establish that.

## What a useful exact-reference review proves

Suppose the invoice list contains **INV-1003, USD 920**, while the payment list contains **INV-1003, USD 900**. A deterministic difference of **−USD 20 (payment minus invoice)** is useful because it tells you **which original rows to investigate**. It does *not* establish whether a bank fee, credit memo, timing difference, partial payment, or entry error explains the difference.

A one-to-one agreement on reference, amount and currency is likewise a statement about **the selected inputs and rules**, not a certificate that money cleared a bank or reached the correct counterparty. Customer-ID flags are context for human review; they do not authenticate an identity.

**Duplicate references** are intentionally flagged rather than summed or guessed into a match. For a reproducible example with 31 rows in each export, see [why selecting the first 25 independently can invent 10 missing-reference groups](../examples/complete-reference-sampling-v1.3.0/README.md). Comparing the same complete reference groups eliminates those selection-induced warnings, but leaves the real duplicate group and USD 20 difference to review. Those are recorded **fictional v1.3.0 example results**, not current customer outcomes.

## Before you run any reconciliation

1. **Keep the original exports unchanged.** Save the export date, filters and population each report covers.
2. **Identify the actual shared key.** Check data types, leading zeros, spaces and any allowable normalization. Do not match on amount alone.
3. **Confirm source roles.** Know which table represents invoices and which payments; check the sign convention before interpreting a difference.
4. **Confirm currency and numeric formats.** A displayed “1,234” can mean different things under different conventions. Do not guess currency or FX conversion.
5. **Compare the same population.** Especially in small trials, keep complete reference groups together on both sides, including every duplicate row. The first 25 rows of differently ordered exports may cover different invoices.
6. **Separate confirmed matches from review groups.** Preserve unsupported, unmatched and ambiguous records. Investigate causes with source evidence before making accounting decisions.
7. **Save what you checked.** Retain source row IDs, mapping/range choices, review exceptions and the corresponding original records. A downloaded report is not proof that someone completed the investigation.

## Free source versus the prepared download

**[Try Reconcile with your own supported files](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/review/)** — supported XLSX workbooks, CSV, TSV and pasted tables, processed in the browser. The free prepared interface permits **25 selected data rows per source** and offers the review/export workflow. This is a **continuing free option**, not a time-limited demo.

The **[current v1.4.1 open-source package](../releases/v1.4.1/README.md)** is published under **Apache-2.0**. Its trial-interface row cap is editable in the source and is **not DRM**. Users capable of rebuilding it do not need to purchase the prepared package.

The **[optional prepared full download](https://idiego612.itch.io/reconcile-csv-review)** costs **at least US$9 once** and permits **up to 10,000 selected rows per source**, without editing the row cap yourself. It is a convenience package, not a licensed monopoly on the underlying comparison logic.

Both offered editions retain limits including **5 MiB per file, 100 selected columns** and bounded workbook inspection; a complex workbook can reach an inspection limit before a selected table is imported. Unsupported legacy/encrypted/macro-enabled workbook formats and PDFs remain outside the product scope. Use the product's current documentation for the complete constraints.

**Do not purchase solely because you need automatic bank matching, fuzzy matching, allocation or accounting-system posting:** Reconcile does not provide those functions. A spreadsheet formula, Power Query, or another suitable free tool may be sufficient when you do not need this particular source-linked review presentation and export package.

[Compare Excel formulas, Power Query, and Reconcile](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/guides/excel-reconciliation-methods/) to choose a starting method for invoice and payment spreadsheets.

## When is the prepared package worth US$9?

It can make sense if **all three** conditions hold:

- You already have two comparable exports with shared references and want to identify source-linked exceptions.
- Your selection exceeds the 25-row prepared free interface but fits the paid limits.
- You prefer the supplied 10,000-row standalone package rather than modifying and rebuilding the free Apache-2.0 version or implementing an equivalent spreadsheet procedure.

It is **not** a purchase recommendation for everyone, a claim that Reconcile is uniquely capable, or a promise of time or money saved. Evaluate the **[free trial](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/review/)** on fictional or non-sensitive representative records first.

## Tell us where a trial did or didn't fit

If you explored the [free Reconcile browser trial](https://reconcile-spreadsheet-review.idiego612.chatgpt.site/try/) with fictional or non-sensitive examples, you can [share what worked or did not fit](https://github.com/israeldi/reconcile-csv-review-trial/issues/new?template=trial-fit.yml) using a short, structured public GitHub issue. The questions distinguish import problems, review gaps and the 25-row trial cap, including whether the optional US$9 prepared edition would actually solve your problem. A reply is entirely optional; no purchase is necessary. **Do not upload real invoices, payments, customer identifiers or other private financial records.** GitHub sign-in is required to open an issue.

---

Created by Israel Diego, Reconcile's creator, with AI assistance. The examples are fictional. Reconcile's comparisons are deterministic and make no runtime AI calls. No bank, accounting system or customer data is used in this document. This is transparent product guidance by its creator, not an independent review.
