/** Experimental read-only sidecar for v1.4.1 enriched results. No runtime AI, no network, no changes to authoritative statuses. */
export function reviewRepeatedReferences(result, options = {}) {
  const supported = new Set("AED AUD BGN BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF IDR ILS INR MXN MYR NOK NZD PHP PLN RON SAR SEK SGD THB TWD USD ZAR".split(" "));
  const sides = ["left", "right"];
  if (!Array.isArray(result?.records) || result.records.length > 20000) throw new TypeError("Expected a bounded v1.4.1 reconciliation result.");
  const counts = {left: 0, right: 0};
  const uses = {left: new Map(), right: new Map()};
  for (const record of result.records) for (const side of sides) {
    if (!Array.isArray(record?.[side])) throw new TypeError("Invalid evidence group.");
    counts[side] += record[side].length;
    if (counts[side] > 10000) throw new RangeError("Prototype supports at most 10,000 selected rows per source.");
    for (const row of record[side]) {
      const key = row?.line;
      uses[side].set(key, (uses[side].get(key) ?? 0) + 1);
    }
  }
  const scope = "Selected source rows only; excluded rows and other sheets are unreviewed. No payment allocation or settlement assertion.";
  // Index source metadata once, not once per ambiguous group.
  const indexes = {};
  const sourceScope = {};
  for (const side of sides) {
    const imported = result.imports?.[side];
    const provenance = imported?.provenance;
    const format = provenance?.format;
    // v1.4.1 materializeImport records the workbook name in sheetName.
    const sheet = typeof provenance?.sheetName === "string" ? provenance.sheetName : null;
    const problems = new Set();
    if (!imported || !["csv","tsv","semicolon","pipe","paste","text","delimited","xlsx"].includes(format)) problems.add("missing_or_unsupported_import_provenance");
    if (imported?.settings?.referenceRule !== "exact") problems.add("nonliteral_reference_interpretation");
    if (result.reviewDetails?.[side]?.selectedColumns?.currency?.mode !== "column") problems.add("explicit_currency_column_required");
    const mappedRows = new Map();
    if (format === "xlsx") {
      if (!sheet) problems.add("missing_worksheet_identity");
      if (!Array.isArray(imported?.mappedCellMetadata)) problems.add("missing_mapped_cell_metadata");
      if (Array.isArray(imported?.mappedCellMetadata) && imported.mappedCellMetadata.length > 10000) throw new RangeError("Mapped source metadata exceeds the prototype row cap.");
      for (const item of (Array.isArray(imported?.mappedCellMetadata) ? imported.mappedCellMetadata : [])) {
        if (mappedRows.has(item?.row)) problems.add("duplicate_mapped_row_metadata");
        mappedRows.set(item?.row, item?.cells);
      }
    }
    if (!Array.isArray(imported?.rowErrors)) problems.add("missing_import_error_evidence");
    const importedErrors = new Set((Array.isArray(imported?.rowErrors) ? imported.rowErrors : []).map(x => x?.row));
    const declaredCount = provenance?.importedRowCount;
    if (declaredCount !== undefined && declaredCount !== counts[side]) problems.add("selected_row_count_disagrees");
    const explicit = provenance?.selection?.sourceRows;
    if (explicit !== undefined) {
      if (!Array.isArray(explicit) || explicit.length !== counts[side] || new Set(explicit).size !== explicit.length || explicit.some(n => !Number.isSafeInteger(n) || n < 1 || !uses[side].has(n))) problems.add("selected_row_positions_disagree");
    }
    const excluded = Number.isSafeInteger(provenance?.excludedRowCount) && provenance.excludedRowCount >= 0 ? provenance.excludedRowCount : null;
    sourceScope[side] = {format:format ?? null,sheet,selectedRowCount:counts[side],excludedRowCount:excluded,explicitRowSelection:Array.isArray(explicit),completenessEstablished:false};
    indexes[side] = {imported,format,sheet,mappedRows,importedErrors,problems};
  }
  const rows = [];
  const configured = options.amountBasis === "comparable_signed_movements" && options.confirmComparableSignedAmounts === true;
  for (const [index, record] of result.records.entries()) {
    if (record.status !== "ambiguous_duplicate") continue;
    const notes = new Set(), evidence = [];
    const reject = reason => notes.add(reason);
    const block = () => ({record: index + 1, reference: typeof record.id === "string" ? record.id : null, financialStatus: record.status, needsReview: true, advisoryStatus: "blocked", reasons: [...notes].sort(), scope, evidence, amounts: null});
    if (!configured) reject("signed_amount_basis_unconfirmed");
    if (typeof record.id !== "string" || !record.id.trim()) reject("blank_or_invalid_reference");
    if (record.left.length !== 1 || record.right.length < 2) reject("requires_one_reference_row_and_multiple_comparison_rows");
    const parsed = {left: [], right: []};
    const currencies = new Set();
    for (const side of sides) {
      const {imported,format,sheet,mappedRows,importedErrors,problems} = indexes[side];
      for (const problem of problems) reject(problem);
      for (const row of record[side]) {
        const line = row?.line;
        evidence.push({side, source: typeof imported?.name === "string" ? imported.name : "", format: typeof format === "string" ? format : null, sheet, sourceRow: Number.isSafeInteger(line) ? line : null, originalReference: typeof row?.originalReference === "string" ? row.originalReference : null, comparedReference: typeof row?.id === "string" ? row.id : null, originalAmount: typeof row?.originalAmount === "string" ? row.originalAmount : null, amountCents: typeof row?.amountCents === "string" ? row.amountCents : null, currency: typeof row?.currency === "string" ? row.currency : null});
        if (!Number.isSafeInteger(line) || line < 1 || uses[side].get(line) !== 1) reject("missing_or_reused_source_row");
        if (row?.id !== record.id || row?.originalReference !== record.id || row?.comparedReference !== record.id) reject("reference_evidence_disagrees");
        if (!Array.isArray(row?.errors) || row.errors.length || importedErrors.has(line) || typeof row?.originalAmount !== "string" || !row.originalAmount.trim()) reject("invalid_or_unsafe_source_row");
        if (typeof row?.amountCents !== "string" || !/^-?(0|[1-9]\d{0,99})$/.test(row.amountCents)) reject("invalid_integer_cent_amount");
        else parsed[side].push(BigInt(row.amountCents));
        if (!supported.has(row?.currency) || typeof row?.rawCurrency !== "string" || row.rawCurrency.trim().toUpperCase() !== row.currency) reject("currency_missing_unsupported_or_inconsistent");
        else currencies.add(row.currency);
        if (format === "xlsx") {
          const cells = mappedRows.get(line);
          if (!Array.isArray(cells) || cells.length !== 3 || !["id","amount","currency"].every(role => cells.filter(c=>c?.role===role).length===1)) reject("incomplete_mapped_cell_metadata");
          else if (cells.some(c => c.formula != null || c.unsafeNumeric === true || !["s","n"].includes(c.type) || !Number.isSafeInteger(c.column) || c.column < 1)) reject("formula_derived_or_unsafe_mapped_cell");
        }
      }
    }
    if (currencies.size !== 1) reject("mixed_or_unknown_currency");
    if (notes.size) {rows.push(block());continue;}
    const a = parsed.left[0], movements = parsed.right;
    const positive = movements.reduce((s,x)=>s+(x>0n?x:0n),0n);
    const negative = movements.reduce((s,x)=>s+(x<0n?x:0n),0n);
    const net = positive + negative, delta = net - a;
    const repeatedAmounts = new Set(movements.map(String)).size < movements.length;
    const flags = ["repeated_reference_requires_review","payment_uniqueness_not_verified","not_payment_settlement"];
    if (movements.some(x=>x<0n) || a<0n) flags.push("signed_negative_movements_not_automatically_classified_as_refunds");
    if (movements.some(x=>x===0n)) flags.push("zero_value_movement_present");
    if (repeatedAmounts) flags.push("repeated_amounts_are_not_deduplicated");
    if (sides.some(side=>sourceScope[side].excludedRowCount>0)) flags.push("source_has_excluded_rows");
    if (sides.some(side=>sourceScope[side].excludedRowCount===null)) flags.push("excluded_row_count_unavailable");
    rows.push({record:index+1,reference:record.id,financialStatus:record.status,needsReview:true,advisoryStatus:"subtotal_for_review",reasons:flags,scope,evidence,amounts:{currency:[...currencies][0],expectedCents:String(a),positiveMovementCents:String(positive),negativeMovementCents:String(negative),netMovementCents:String(net),deltaCentsRightMinusLeft:String(delta),arithmeticAgreement:delta===0n,comparisonRowCount:movements.length}});
  }
  return {format:"reconcile-repeated-reference-advisory",version:1,amountBasisConfirmed:configured,scope,selectedRows:counts,sourceScope,records:rows,limitation:"Advisory arithmetic only. Existing financial statuses, totals and evidence are unchanged. No row pairing, removal, allocation, currency conversion or determination that money cleared."};
}
