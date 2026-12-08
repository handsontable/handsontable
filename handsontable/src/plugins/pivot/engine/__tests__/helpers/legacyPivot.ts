/**
 * The pivot engine as it was before the single-pass rewrite (October 2026), kept verbatim as a test
 * oracle: `equivalence.test.ts` checks that `computePivot` still produces exactly the same results.
 * Never import it from engine code.
 */
import { accumulate, createAccumulator, finalize, type Accumulator } from '../../aggregations';
import { encodeColumnKey, valueLabel, type ColumnKeyKind } from '../../columnKeys';
import { BLANK, compareLabelKeys, displayLabel, toLabelKey, type LabelKey } from '../../labels';
import { effectiveSort } from '../../normalizeConfig';
import {
  RECORDS_FIELD,
  type CollapsibleHeader, type ColumnKey, type FieldDescriptor, type HeaderCell,
  type PivotColumn, type PivotConfig, type PivotResult, type PivotRow, type SourceRow, type ValueSpec,
} from '../../types';

interface ColumnLayout {
  columns: PivotColumn[];
  columnKeys: ColumnKey[];
  nestedHeaders: (string | HeaderCell)[][];
  collapsibleColumns: CollapsibleHeader[];
  values: ValueSpec[];
  /**
   * The number of slots. A slot is one column group (leaf, total, or Grand total) with one column per value.
   */
  slotCount: number;
  /**
   * The slots a source row is aggregated into, as indexes in visual order.
   */
  slotsOf(row: SourceRow): number[];
}

const ROW_LABELS = 'Row labels';

/**
 * Returns the values to aggregate; with rows but no values, falls back to Count of records.
 */
function effectiveValues(config: PivotConfig): ValueSpec[] {
  if (config.values.length > 0) {
    return config.values;
  }

  return config.rows.length > 0 ? [{ field: RECORDS_FIELD, aggregation: 'count' }] : [];
}

const FRACTION_FORMAT: Intl.NumberFormatOptions = {
  useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 2
};
const WHOLE_FORMAT: Intl.NumberFormatOptions = { useGrouping: true, maximumFractionDigits: 0 };

/**
 * Returns the fields among `values` that have a finite non-integer value in any source row (single pass).
 */
function fieldsWithFractions(sourceRows: SourceRow[], values: ValueSpec[]): Set<string> {
  const pending = new Set(values.filter(v => v.aggregation !== 'avg' && v.aggregation !== 'count').map(v => v.field));
  const found = new Set<string>();

  for (const row of sourceRows) {
    if (pending.size === 0) {
      break;
    }

    for (const field of pending) {
      const cell = row[field];

      if (typeof cell === 'number' && Number.isFinite(cell) && !Number.isInteger(cell)) {
        found.add(field);
        pending.delete(field);
      }
    }
  }

  return found;
}

/**
 *
 */
function numberFormat(value: ValueSpec, fractional: Set<string>): Intl.NumberFormatOptions {
  if (value.aggregation === 'avg') {
    return FRACTION_FORMAT;
  }

  if (value.aggregation === 'count') {
    return WHOLE_FORMAT;
  }

  return fractional.has(value.field) ? FRACTION_FORMAT : WHOLE_FORMAT;
}

interface ColumnNode {
  key: LabelKey;
  label: string;
  path: string[];
  children: ColumnNode[];
}

/**
 * Sorts column values A–Z (numbers and dates by value), `(blank)` last.
 */
function sortKeys(keys: LabelKey[], kind: FieldDescriptor['kind']): LabelKey[] {
  return keys.sort((a, b) => compareLabelKeys(a, b, kind));
}

/**
 * Groups rows by the column field at `depth`, recursing into deeper fields. Each level is sorted
 * A–Z within its parent.
 */
function buildColumnNodes(
  rows: SourceRow[],
  depth: number,
  columnFields: FieldDescriptor[],
  parent: ColumnNode | null,
): ColumnNode[] {
  const field = columnFields[depth] as FieldDescriptor;
  // Grouped by display label (2026-10-20 decision: `2023` and `'2023'` make one column); `BLANK` or a
  // number orders a label that also occurs as text.
  const groups = new Map<string, { key: LabelKey; rows: SourceRow[] }>();

  for (const row of rows) {
    const key = toLabelKey(row[field.key]);
    const label = displayLabel(key);
    const group = groups.get(label);

    if (group) {
      group.rows.push(row);

      if (typeof group.key === 'string') {
        group.key = key;
      }
    } else {
      groups.set(label, { key, rows: [row] });
    }
  }

  return sortKeys([...groups.values()].map(g => g.key), field.kind).map((key) => {
    const label = displayLabel(key);
    const node: ColumnNode = { key, label, path: parent ? [...parent.path, label] : [label], children: [] };

    if (depth + 1 < columnFields.length) {
      node.children = buildColumnNodes(groups.get(label)?.rows ?? [], depth + 1, columnFields, node);
    }

    return node;
  });
}

/**
 *
 */
function slotsUnder(node: ColumnNode): number {
  return node.children.length === 0 ? 1 : node.children.reduce((sum, child) => sum + slotsUnder(child), 1);
}

interface SlotLookup {
  slot: number;
  children: Map<LabelKey, SlotLookup>;
}

/**
 * Returns a lookup of the slots a source row falls in: Grand total plus one column group per column
 * field level, found by walking the column groups key by key.
 */
function slotResolver(columnFields: string[], root: Map<LabelKey, SlotLookup>, grandSlot: number): (
  row: SourceRow
) => number[] {
  return (row) => {
    const slots = [grandSlot];
    let level = root;

    for (const field of columnFields) {
      const entry = level.get(displayLabel(toLabelKey(row[field])));

      if (!entry) {
        break;
      }

      slots.push(entry.slot);
      level = entry.children;
    }

    return slots;
  };
}

/**
 * Builds the pivot grid columns, their keys, and headers.
 */
function buildColumnLayout(
  sourceRows: SourceRow[],
  config: PivotConfig,
  fields: FieldDescriptor[],
): ColumnLayout {
  const values = effectiveValues(config);
  const columnFields = values.length === 0 ? [] : config.columns
    .map(key => fields.find(f => f.key === key))
    .filter((f): f is FieldDescriptor => f !== undefined);
  const nodes = columnFields.length > 0 ? buildColumnNodes(sourceRows, 0, columnFields, null) : [];
  const root = new Map<LabelKey, SlotLookup>();
  const fractional = fieldsWithFractions(sourceRows, values);
  const columns: PivotColumn[] = [{ data: 'label', type: 'text' }];
  const columnKeys: ColumnKey[] = ['label'];
  let slotCount = 0;
  const span = values.length;
  const depthCount = columnFields.length;
  const levels = depthCount === 0 ? 1 : 1 + depthCount + (span > 1 ? 1 : 0);
  const headers: (string | HeaderCell)[][] = Array.from(
    { length: levels }, (_, level) => [level === levels - 1 ? ROW_LABELS : '']
  );
  const collapsibleColumns: CollapsibleHeader[] = [];
  const labels = values.map(v => valueLabel(v, fields));

  const addSlot = (path: string[], kind: ColumnKeyKind): number => {
    slotCount += 1;

    for (const value of values) {
      columns.push({ data: `c${columns.length}`, type: 'numeric', numericFormat: numberFormat(value, fractional) });
      columnKeys.push(encodeColumnKey(value, path, kind));
    }

    // The value labels get their own level under the column groups only with several values.
    if (span > 1 || depthCount === 0) {
      headers[levels - 1]?.push(...labels);
    }

    return slotCount - 1;
  };
  const emit = (node: ColumnNode, depth: number, lookup: Map<LabelKey, SlotLookup>) => {
    const startColumn = columns.length;
    const children = new Map<LabelKey, SlotLookup>();

    if (node.children.length === 0) {
      headers[depth + 1]?.push({ label: node.label, colspan: span });
      lookup.set(node.label, { slot: addSlot(node.path, 'leaf'), children });

      return;
    }

    headers[depth + 1]?.push({ label: node.label, colspan: slotsUnder(node) * span });

    collapsibleColumns.push({ row: depth + 1 - levels, col: startColumn, collapsible: true });
    node.children.forEach(child => emit(child, depth + 1, children));

    const rowspan = depthCount - (depth + 1);

    headers[depth + 2]?.push({
      label: `${node.label} Total`, colspan: span, ...(rowspan > 1 ? { rowspan } : {}), visibleWhen: 'always'
    });
    lookup.set(node.label, { slot: addSlot(node.path, 'total'), children });
  };

  if (depthCount === 0) {
    addSlot([], 'grand');

    return { columns, columnKeys, nestedHeaders: headers, collapsibleColumns, values, slotCount, slotsOf: () => [0] };
  }

  const top = {
    label: columnFields.map(f => f.label).join(' › '),
    colspan: (nodes.reduce((sum, n) => sum + slotsUnder(n), 0) + 1) * span,
  };

  headers[0]?.push(top);
  collapsibleColumns.push({ row: -levels, col: 1, collapsible: true });
  nodes.forEach(node => emit(node, 0, root));
  headers[1]?.push(
    { label: 'Grand total', colspan: span, ...(depthCount > 1 ? { rowspan: depthCount } : {}), visibleWhen: 'always' }
  );
  const grandSlot = addSlot([], 'grand');

  return {
    columns,
    columnKeys,
    nestedHeaders: headers,
    collapsibleColumns,
    values,
    slotCount,
    slotsOf: slotResolver(columnFields.map(f => f.key), root, grandSlot),
  };
}

interface TreeNode {
  key: LabelKey;
  row: PivotRow;
  children: TreeNode[];
}

/**
 *
 */
function siblingComparator(config: PivotConfig, field: FieldDescriptor, layout: ColumnLayout) {
  const sort = effectiveSort(config);
  const columnIndex = sort.by === 'value' ? layout.columnKeys.indexOf(sort.column) : -1;
  const prop = columnIndex > 0 ? `c${columnIndex}` : null;
  const direction = sort.order === 'desc' ? -1 : 1;

  return (a: TreeNode, b: TreeNode): number => {
    if (a.key === BLANK || b.key === BLANK) {
      return compareLabelKeys(a.key, b.key, field.kind);
    }

    const byLabel = compareLabelKeys(a.key, b.key, field.kind);

    if (prop === null) {
      return direction * byLabel;
    }

    const va = a.row[prop] as number | null;
    const vb = b.row[prop] as number | null;

    if (va === null || vb === null) {
      if (va === vb) {
        return byLabel;
      }

      return va === null ? 1 : -1;
    }

    return va === vb ? byLabel : direction * (va - vb);
  };
}

/**
 * Computes the value cells (`c1..cN`) of one group from its source rows. Every column group,
 * subtotals and Grand total included, aggregates its source rows directly.
 */
function aggregateCells(rows: SourceRow[], layout: ColumnLayout): Record<string, number | null> {
  const buckets: (Accumulator[] | undefined)[] = new Array(layout.slotCount);

  for (const row of rows) {
    const slots = layout.slotsOf(row);

    layout.values.forEach((value, i) => {
      const cell = row[value.field];

      for (const slot of slots) {
        const bucket = buckets[slot] ?? (buckets[slot] = layout.values.map(() => createAccumulator()));

        accumulate(bucket[i] as Accumulator, cell);
      }
    });
  }

  const cells: Record<string, number | null> = {};
  let index = 1;

  for (let slot = 0; slot < layout.slotCount; slot += 1) {
    const accs = buckets[slot];

    for (let i = 0; i < layout.values.length; i += 1) {
      const value = layout.values[i] as ValueSpec;

      cells[`c${index}`] = finalize(accs?.[i], value.aggregation, value.field);
      index += 1;
    }
  }

  return cells;
}

/**
 * Groups rows by the row field at `depth`, recursing into deeper fields. `parentPath` holds the row
 * field keys above `depth`; each row gets its own path as `__path`.
 */
function buildNodes(
  rows: SourceRow[],
  depth: number,
  config: PivotConfig,
  fields: FieldDescriptor[],
  layout: ColumnLayout,
  parentPath: LabelKey[] = [],
): TreeNode[] {
  const fieldKey = config.rows[depth];

  if (fieldKey === undefined) {
    return [];
  }

  const field = fields.find(f => f.key === fieldKey) as FieldDescriptor;
  const groups = new Map<LabelKey, SourceRow[]>();

  for (const row of rows) {
    const key = toLabelKey(row[fieldKey]);
    const list = groups.get(key);

    if (list) {
      list.push(row);
    } else {
      groups.set(key, [row]);
    }
  }

  const isLeafLevel = depth === config.rows.length - 1;
  const nodes: TreeNode[] = [];

  for (const [key, groupRows] of groups) {
    const path: LabelKey[] = [...parentPath, key];

    nodes.push({
      key,
      row: {
        label: displayLabel(key),
        __kind: isLeafLevel ? 'leaf' : 'group',
        __path: path,
        ...aggregateCells(groupRows, layout),
      },
      children: buildNodes(groupRows, depth + 1, config, fields, layout, path),
    });
  }

  nodes.sort(siblingComparator(config, field, layout));

  return nodes;
}

/**
 * Converts nodes to nestedRows data, attaching `__children` only where children exist.
 */
function toRows(nodes: TreeNode[]): PivotRow[] {
  return nodes.map(node => (node.children.length > 0 ? { ...node.row, __children: toRows(node.children) } : node.row));
}

/**
 * Computes the pivot the way the engine did before the single-pass rewrite.
 */
export function legacyComputePivot(
  sourceRows: SourceRow[], config: PivotConfig, fields: FieldDescriptor[]
): PivotResult {
  const layout = buildColumnLayout(sourceRows, config, fields);
  const base = {
    columns: layout.columns,
    columnKeys: layout.columnKeys,
    nestedHeaders: layout.nestedHeaders,
    collapsibleColumns: layout.collapsibleColumns,
  };

  if (layout.values.length === 0 || sourceRows.length === 0) {
    return { ...base, tree: [], isEmpty: true };
  }

  const nodes = buildNodes(sourceRows, 0, config, fields, layout);
  const grandTotal = {
    label: 'Grand total', __kind: 'grandTotal' as const, __path: [], ...aggregateCells(sourceRows, layout)
  };

  return { ...base, tree: [...toRows(nodes), grandTotal], isEmpty: false };
}
