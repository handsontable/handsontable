import { finalize, isEmptyValue, toNumber, withoutNoise } from './aggregations';
import type { ColumnLayout } from './columnLayout';
import { compareFieldKeys, fieldLabel, fieldReader, valueReader } from './dateGroups';
import { BLANK, toLabelKey, type LabelKey } from './labels';
import { effectiveSort } from './normalizeConfig';
import { shapeTotals } from './shapeTotals';
import { applyShowAs } from './showAs';
import { fillTotals } from './totalCells';
import type { FieldDescriptor, PivotConfig, PivotRow, SourceRow, ValueSpec } from './types';
import { dateTime, finalizeEntry, RowStore, type StoreEntry, type StoreKind } from './valueStore';

/**
 * One row group (or Grand total) while the source rows are aggregated.
 */
interface Group {
  key: LabelKey;
  path: LabelKey[];
  /**
   * The groups of the next row field, in first-seen order; `null` on the innermost level.
   */
  children: Map<LabelKey, Group> | null;
  /**
   * Per slot the group's rows touch (sparse), one flat accumulator per value: `FIELDS` numbers each,
   * in the order of `Accumulator` (records, nonEmpty, numeric, sum, min, max).
   */
  buckets: (Float64Array | undefined)[];
  /**
   * Per slot (sparse, created with the slot's bucket), one store entry per stored value (Distinct
   * Count, Median, Min/Max of a date field, Product, StdDev, Var; `RowStore`), in value order. Never
   * filled when no value needs a store.
   */
  stores: (StoreEntry[] | undefined)[];
}

interface SortNode {
  key: LabelKey;
  row: PivotRow;
  /**
   * What the node sorts by when the table sort is by a value (`sortValue`), else `null`.
   */
  value: number | null;
}

/**
 * The number a value cell sorts by: the number rounded to 12 significant digits (`withoutNoise`, so
 * values that display equal tie and fall back to the label), or the time of a date Min/Max cell (its
 * stored date string, in `dateTime` order); null (sorted last) for an empty or unparseable cell.
 */
function sortValue(cell: unknown): number | null {
  if (typeof cell === 'number') {
    return withoutNoise(cell);
  }

  return typeof cell === 'string' ? dateTime(cell) : null;
}

/**
 * Returns the data prop of the value column the table sort is by, or `null` for a label sort.
 */
function sortProp(config: PivotConfig, layout: ColumnLayout): string | null {
  const sort = effectiveSort(config);
  const columnIndex = sort.by === 'value' ? layout.columnKeys.indexOf(sort.column) : -1;

  return columnIndex > 0 ? `c${columnIndex}` : null;
}

/**
 * Creates the comparator that sorts sibling groups: by label, or by a value column.
 */
function siblingComparator(config: PivotConfig, field: FieldDescriptor | undefined, prop: string | null) {
  const direction = effectiveSort(config).order === 'desc' ? -1 : 1;
  const compare = compareFieldKeys(field);
  // `(blank)` stays last in every sort; a grouped date's blank dates (`<1/3/2022`) are an item like any
  // other: first A–Z, last Z–A.
  const pinBlank = field?.group === undefined;

  return (a: SortNode, b: SortNode): number => {
    if (pinBlank && (a.key === BLANK || b.key === BLANK)) {
      return compare(a.key, b.key);
    }

    const byLabel = compare(a.key, b.key);

    if (prop === null) {
      return direction * byLabel;
    }

    const va = a.value;
    const vb = b.value;

    if (va === null || vb === null) {
      if (va === vb) {
        return byLabel;
      }

      return va === null ? 1 : -1;
    }

    return va === vb ? byLabel : direction * (va - vb);
  };
}

const FIELDS = 6;

/**
 * Creates the flat accumulator of one slot, with the min and max of every value preset.
 */
function createBucket(valueCount: number): Float64Array {
  const bucket = new Float64Array(valueCount * FIELDS);

  for (let base = 0; base < bucket.length; base += FIELDS) {
    bucket[base + 4] = Infinity;
    bucket[base + 5] = -Infinity;
  }

  return bucket;
}

/**
 * Creates an empty group of the row tree.
 */
function createGroup(key: LabelKey, path: LabelKey[], hasChildren: boolean): Group {
  return { key, path, children: hasChildren ? new Map() : null, buckets: [], stores: [] };
}

/**
 * Reads the value cells (`c1..cN`) of a group: one per slot and value, in visual column order.
 */
function cellsOf(group: Group, layout: ColumnLayout, kinds: (StoreKind | null)[], row: PivotRow): PivotRow {
  let index = 1;

  for (let slot = 0; slot < layout.slotCount; slot += 1) {
    const bucket = group.buckets[slot];
    const stores = group.stores[slot];
    let stored = 0;

    for (let i = 0; i < layout.values.length; i += 1) {
      const value = layout.values[i] as ValueSpec;
      const kind = kinds[i] as StoreKind | null;

      if (kind !== null) {
        row[`c${index}`] = finalizeEntry(stores?.[stored], kind, value.aggregation);
        stored += 1;
        index += 1;

        continue;
      }

      const base = i * FIELDS;
      const acc = bucket && {
        records: bucket[base] as number,
        nonEmpty: bucket[base + 1] as number,
        numeric: bucket[base + 2] as number,
        sum: bucket[base + 3] as number,
        min: bucket[base + 4] as number,
        max: bucket[base + 5] as number,
      };

      row[`c${index}`] = finalize(acc, value.aggregation, value.field);
      index += 1;
    }
  }

  return row;
}

/**
 * Finalizes the child groups of one level into pivot rows in first-seen order, recursing into deeper
 * levels.
 */
function toRows(
  level: Map<LabelKey, Group>,
  depth: number,
  depthCount: number,
  layout: ColumnLayout,
  kinds: (StoreKind | null)[],
  rowFields: (FieldDescriptor | undefined)[],
): PivotRow[] {
  const kind = depth === depthCount - 1 ? 'leaf' : 'group';
  const field = rowFields[depth];
  const rows: PivotRow[] = [];

  for (const group of level.values()) {
    const row = cellsOf(
      group, layout, kinds, { label: fieldLabel(field, group.key), __kind: kind, __path: group.path }
    );

    if (group.children) {
      row.__children = toRows(group.children, depth + 1, depthCount, layout, kinds, rowFields);
    }

    rows.push(row);
  }

  return rows;
}

/**
 * Sorts the sibling rows of one level in place by the table sort, recursing into deeper levels. Reads
 * the `cN` values as they are, so it sorts by the shown values after `applyShowAs`. Subtotal rows stay
 * last, in their order.
 */
function sortRows(
  rows: PivotRow[], depth: number, config: PivotConfig, fields: FieldDescriptor[], layout: ColumnLayout
): void {
  const field = fields.find(f => f.key === config.rows[depth]) as FieldDescriptor;
  const prop = sortProp(config, layout);
  const nodes: SortNode[] = rows
    .filter(row => row.__kind !== 'subtotal')
    .map(row => ({ key: row.__path[depth] as LabelKey, row, value: prop === null ? null : sortValue(row[prop]) }));
  const subtotals = rows.filter(row => row.__kind === 'subtotal');

  nodes.sort(siblingComparator(config, field, prop));
  nodes.forEach((node, index) => {
    rows[index] = node.row;

    if (node.row.__children) {
      sortRows(node.row.__children, depth + 1, config, fields, layout);
    }
  });
  subtotals.forEach((row, index) => {
    rows[nodes.length + index] = row;
  });
}

/**
 * Sorts the row tree in place by the table sort; Grand total (the last row) stays last.
 */
function sortTree(tree: PivotRow[], config: PivotConfig, fields: FieldDescriptor[], layout: ColumnLayout): void {
  const grand = tree.pop() as PivotRow;

  sortRows(tree, 0, config, fields, layout);
  tree.push(grand);
}

/**
 * Aggregates the source rows in one pass: each row's slots and value cells are read once, and the row
 * is added to Grand total and to every row group on its path. Every group, subtotals and totals
 * included, aggregates its own source rows. Returns the unsorted row tree (first-seen order) followed
 * by the Grand total row, with every `cN` value finalized.
 */
function aggregateTree(
  sourceRows: SourceRow[], config: PivotConfig, fields: FieldDescriptor[], layout: ColumnLayout
): PivotRow[] {
  const { values } = layout;
  const valueCount = values.length;
  const rowFields = config.rows;
  const depthCount = rowFields.length;
  const grand = createGroup(BLANK, [], depthCount > 0);
  const chain = new Array<Group>(depthCount + 1);
  const nonEmpty = new Float64Array(valueCount);
  const isNumber = new Uint8Array(valueCount);
  const numbers = new Float64Array(valueCount);
  // Only for values the flat accumulator cannot answer; null otherwise, so those configs skip it.
  const store = RowStore.for(values, fields);
  const kinds = store ? store.kinds : values.map(() => null);
  const rowDescriptors = rowFields.map(key => fields.find(f => f.key === key));
  const readRow = rowFields.map((key, depth) => fieldReader(rowDescriptors[depth], key));
  const readValue = values.map(value => valueReader(fields.find(f => f.key === value.field), value.field));

  chain[0] = grand;

  for (let index = 0; index < sourceRows.length; index += 1) {
    const sourceRow = sourceRows[index] as SourceRow;

    for (let i = 0; i < valueCount; i += 1) {
      const cell = (readValue[i] as (row: SourceRow) => unknown)(sourceRow);

      const n = toNumber(cell);

      nonEmpty[i] = isEmptyValue(cell) ? 0 : 1;
      isNumber[i] = n === null ? 0 : 1;
      numbers[i] = n ?? 0;
    }

    if (store) {
      store.readRow(sourceRow);
    }

    let parent = grand;

    for (let depth = 0; depth < depthCount; depth += 1) {
      const key = toLabelKey((readRow[depth] as (row: SourceRow) => unknown)(sourceRow));
      const level = parent.children as Map<LabelKey, Group>;
      let group = level.get(key);

      if (!group) {
        group = createGroup(key, [...parent.path, key], depth + 1 < depthCount);
        level.set(key, group);
      }

      chain[depth + 1] = group;
      parent = group;
    }

    const slots = layout.slotsAt(index);

    for (let c = 0; c <= depthCount; c += 1) {
      const group = chain[c] as Group;
      const buckets = group.buckets;

      for (const slot of slots) {
        let bucket = buckets[slot];

        if (!bucket) {
          bucket = createBucket(valueCount);
          buckets[slot] = bucket;

          if (store) {
            group.stores[slot] = store.createEntries();
          }
        }

        // The same steps as `accumulate` (aggregations.ts), on a flat accumulator.
        for (let i = 0, base = 0; i < valueCount; i += 1, base += FIELDS) {
          bucket[base] = (bucket[base] as number) + 1;
          bucket[base + 1] = (bucket[base + 1] as number) + (nonEmpty[i] as number);

          if (isNumber[i] === 1) {
            const n = numbers[i] as number;

            bucket[base + 2] = (bucket[base + 2] as number) + 1;
            bucket[base + 3] = (bucket[base + 3] as number) + n;
            bucket[base + 4] = Math.min(bucket[base + 4] as number, n);
            bucket[base + 5] = Math.max(bucket[base + 5] as number, n);
          }
        }

        if (store) {
          store.addRow(group.stores[slot] as StoreEntry[]);
        }
      }
    }
  }

  const tree = grand.children ? toRows(grand.children, 0, depthCount, layout, kinds, rowDescriptors) : [];

  tree.push(cellsOf(grand, layout, kinds, { label: 'Grand total', __kind: 'grandTotal', __path: [] }));

  return tree;
}

/**
 * Builds the pivot row tree (nestedRows data) with its Grand total row: aggregate, fill the totals the
 * main pass cannot (`fillTotals`: custom subtotals, totals over `totalRows`), `applyShowAs` on the
 * finished, unsorted tree, add the custom subtotal rows, sort by the shown values, then shape the
 * totals (`shapeTotals`).
 */
export function buildTree(
  sourceRows: SourceRow[],
  config: PivotConfig,
  fields: FieldDescriptor[],
  layout: ColumnLayout,
  totalRows?: SourceRow[],
): PivotRow[] {
  const tree = aggregateTree(sourceRows, config, fields, layout);
  const custom = fillTotals(tree, sourceRows, totalRows, config, fields, layout);

  applyShowAs(tree, config, layout, fields);

  for (const [group, rows] of custom) {
    group.__children?.push(...rows);
  }

  sortTree(tree, config, fields, layout);
  shapeTotals(tree, config);

  return tree;
}
