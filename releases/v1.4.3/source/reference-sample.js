/** Complete-reference sampling within two explicitly chosen table/range scopes.
 * Apache-2.0. This module plans row selection; it never compares amounts,
 * commits application state, or certifies completeness outside those scopes.
 */
import {ImportError, materializeImport, validateMappedImport} from './importer.js';

function sampleSourceScope(source, side, maxColumns) {
  const label = side === 'left' ? 'Invoice/reference source' : 'Payment/comparison source';
  if (!source?.doc) throw new ImportError('Choose both source tables before creating a complete-reference sample.', 'SAMPLE_SOURCES', {side});
  if ((source.settings?.referenceRule ?? 'exact') !== 'exact') {
    throw new ImportError(`${label}: complete-reference sampling requires Exact reference comparison. Change the reference rule and create a new preview.`, 'SAMPLE_REFERENCE_RULE', {side});
  }
  // A previous sample is not the universe for the next plan. Retain its chosen
  // base table/range but inspect all rows in that scope again.
  const {sourceRows: ignoredRows, ...selection} = source.selection ?? source.doc.suggestedSelection;
  const inspectionRows = source.doc.limits?.maxDocumentRows;
  if (!Number.isSafeInteger(inspectionRows) || inspectionRows < 1) {
    throw new ImportError(`${label}: the inspected document bounds are unavailable. Reopen this source before sampling.`, 'SAMPLE_DOCUMENT_BOUNDS', {side});
  }
  try {
    const parsed = materializeImport(source.doc, selection, {maxRows: inspectionRows, maxColumns});
    const column = source.referenceColumn;
    if (!Number.isSafeInteger(column) || column < 0 || column >= parsed.headers.length) {
      throw new ImportError('Choose one reference column in this source table.', 'SAMPLE_REFERENCE_COLUMN');
    }
    // Inspect every reference, including rows that would not fit in the sample.
    // No amount or currency column is validated or used to choose references.
    // Formula-derived identifiers are deliberately blocked even if a normal
    // import previously opted into cached formula results.
    const validated = validateMappedImport(parsed, {id: column, amount: -1, currency: -1}, {
      formulaPolicy: 'reject',
      referenceFormat: source.settings?.referenceFormat ?? (source.doc.kind === 'xlsx' ? 'displayed' : 'raw'),
    });
    return {parsed, rows: validated.parsed.rows, column, selection: {...parsed.provenance.selection}};
  } catch (error) {
    if (!(error instanceof ImportError)) throw error;
    throw new ImportError(`${label}: ${error.message}`, error.code, {side, sourceLine: error.line, sourceColumn: error.column});
  }
}

/** Return a deterministic, whole-group sample without mutating either input.
 * referenceColumn is a zero-based position within the selected table columns.
 * references[].leftRows/rightRows are counts; selections[].sourceRows contain
 * the original worksheet row / physical starting-text-line positions.
 */
export function planCompleteReferenceSample({left, right}, {maxRows = 25, maxColumns = 100} = {}) {
  for (const [name, value] of Object.entries({maxRows, maxColumns})) {
    if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`${name} must be a positive safe integer.`);
  }
  const scopes = {
    left: sampleSourceScope(left, 'left', maxColumns),
    right: sampleSourceScope(right, 'right', maxColumns),
  };
  const groups = new Map();
  const blankReferenceRows = {left: 0, right: 0};
  const longest = Math.max(scopes.left.rows.length, scopes.right.rows.length);
  // Interleaving preserves encounter order without placing all one-sided
  // references from the second source after the first source's entire table.
  for (let index = 0; index < longest; index++) {
    for (const side of ['left', 'right']) {
      const row = scopes[side].rows[index];
      if (!row) continue;
      const reference = row.values[scopes[side].column];
      if (!reference.trim()) { blankReferenceRows[side]++; continue; }
      if (!groups.has(reference)) groups.set(reference, {reference, left: [], right: []});
      groups.get(reference)[side].push(row.line);
    }
  }
  const chosenRows = {left: [], right: []};
  const references = [];
  let oversizedReferenceCount = 0;
  let capacityExcludedReferenceCount = 0;
  for (const group of groups.values()) {
    if (group.left.length > maxRows || group.right.length > maxRows) {
      oversizedReferenceCount++;
      continue;
    }
    if (chosenRows.left.length + group.left.length > maxRows || chosenRows.right.length + group.right.length > maxRows) {
      capacityExcludedReferenceCount++;
      continue;
    }
    references.push({reference: group.reference, leftRows: group.left.length, rightRows: group.right.length});
    chosenRows.left.push(...group.left);
    chosenRows.right.push(...group.right);
  }
  // The selection API and evidence retain original source order, not group order.
  chosenRows.left.sort((a, b) => a - b);
  chosenRows.right.sort((a, b) => a - b);
  const summary = {
    strategy: 'whole-reference-groups-in-interleaved-source-order',
    selectedReferenceCount: references.length,
    totalReferenceCount: groups.size,
    excludedReferenceCount: groups.size - references.length,
    oversizedReferenceCount,
    capacityExcludedReferenceCount,
    blankReferenceRows,
    selectedRows: {left: chosenRows.left.length, right: chosenRows.right.length},
    tableRows: {left: scopes.left.rows.length, right: scopes.right.rows.length},
    outsideRangeRows: {
      left: scopes.left.parsed.provenance.excludedRowCount,
      right: scopes.right.parsed.provenance.excludedRowCount,
    },
    scope: 'Complete only within the chosen table/range; other rows and sheets were not reviewed. Blank-reference rows are excluded, not reviewed.',
  };
  if (!chosenRows.left.length || !chosenRows.right.length) {
    throw new ImportError('No usable two-source sample was selected within this row limit. Complete reference groups must leave at least one row from each source; groups are never split. Review the chosen ranges, blank references and oversized groups.', 'SAMPLE_EMPTY', {summary});
  }
  return {
    selections: {
      left: {...scopes.left.selection, sourceRows: chosenRows.left},
      right: {...scopes.right.selection, sourceRows: chosenRows.right},
    },
    references,
    summary,
  };
}
