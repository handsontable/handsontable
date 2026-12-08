import { buildColumnLayout, type ColumnLayout } from './columnLayout';
import { groupFields } from './dateGroups';
import { fallbackSorts } from './normalizeConfig';
import { buildTree } from './tree';
import type { FieldDescriptor, PivotConfig, PivotResult, SourceRow } from './types';

/**
 * Computes the pivot result for a prepared column layout.
 */
function compute(
  sourceRows: SourceRow[],
  config: PivotConfig,
  fields: FieldDescriptor[],
  layout: ColumnLayout,
  totalRows: SourceRow[] | undefined,
): PivotResult {
  const { columns, columnKeys, nestedHeaders, collapsibleColumns } = layout.view;
  const base = { columns, columnKeys, nestedHeaders, collapsibleColumns };

  if (layout.values.length === 0 || sourceRows.length === 0) {
    return { ...base, tree: [], isEmpty: true };
  }

  return { ...base, tree: buildTree(sourceRows, config, fields, layout, totalRows), isEmpty: false };
}

/**
 * Computes the pivot of already-filtered source rows, exactly as configured (date groups applied to
 * `fields` with `groupFields`) (a value sort on a missing
 * column sorts by label; see `resolvePivot` for the sort fallback). `totalRows` (every source row,
 * filtered or not) feeds the subtotal and Grand total cells while `config.totals.includeFiltered` is
 * on; without it, or while that is off, every cell reads `sourceRows`.
 */
export function computePivot(
  sourceRows: SourceRow[],
  config: PivotConfig,
  fields: FieldDescriptor[],
  totalRows?: SourceRow[],
): PivotResult {
  const grouped = grouping(sourceRows, config, fields, totalRows);

  return compute(sourceRows, config, grouped, buildColumnLayout(sourceRows, config, grouped), totalRows);
}

/**
 * Computes the pivot of already-filtered source rows after clearing a value sort whose column the
 * rows do not produce (`fallbackSorts`, checked against the column layout before the tree is built,
 * so the pivot is computed once; hidden total columns count as produced). Returns the result and the
 * config it used: `config` itself when nothing changed, else a copy with `sort: null`. `totalRows` as
 * in `computePivot`.
 */
export function resolvePivot(
  sourceRows: SourceRow[],
  config: PivotConfig,
  fields: FieldDescriptor[],
  totalRows?: SourceRow[],
): { result: PivotResult; config: PivotConfig } {
  const grouped = grouping(sourceRows, config, fields, totalRows);
  const layout = buildColumnLayout(sourceRows, config, grouped);
  const fixed = fallbackSorts(config, layout.columnKeys);

  return { result: compute(sourceRows, fixed, grouped, layout, totalRows), config: fixed };
}

/**
 * Applies the date groups of `config` to `fields`. Fields already grouped (the controller's) keep their
 * blank-date labels; raw fields get them from every row given (`totalRows`, else `sourceRows`).
 */
function grouping(
  sourceRows: SourceRow[], config: PivotConfig, fields: FieldDescriptor[], totalRows: SourceRow[] | undefined
): FieldDescriptor[] {
  const rows = fields.some(f => f.group) ? undefined : totalRows ?? sourceRows;

  return groupFields(fields, config.dateGroups, localeOf(fields), rows);
}

/**
 * Keeps the month-name locale of fields that were already grouped (`groupFields` with a locale).
 */
function localeOf(fields: FieldDescriptor[]): string | undefined {
  return fields.find(f => f.group?.locale)?.group?.locale;
}
