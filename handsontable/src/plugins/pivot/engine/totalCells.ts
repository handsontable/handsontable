import { accumulate, createAccumulator, finalize, type Accumulator } from './aggregations';
import type { ColumnLayout } from './columnLayout';
import { fieldReader, valueReader } from './dateGroups';
import { toLabelKey, type LabelKey } from './labels';
import { rowSubtotalMode, totalMark } from './totals';
import {
  AGGREGATION_LABELS, RECORDS_FIELD, allowsAggregation, totalsOf,
  type Aggregation, type FieldDescriptor, type PivotConfig, type PivotRow, type SourceRow,
} from './types';
import { addToEntry, createEntry, finalizeEntry, storeKindOf, type StoreEntry, type StoreKind } from './valueStore';

/**
 * A pivot row with its child rows by grouping key, to find the rows a source row belongs to.
 */
interface RowNode {
  row: PivotRow;
  children: Map<LabelKey, RowNode>;
  /**
   * The custom subtotal rows of a group row (one per function), else empty.
   */
  custom: PivotRow[];
}

/**
 * One cell group to recompute: a row's cells in one slot, with the aggregation of each value (`null`:
 * leave the cell as it is).
 */
interface Target {
  row: PivotRow;
  slot: number;
  aggregations: (Aggregation | null)[];
  accumulators: (Accumulator | undefined)[];
  entries: (StoreEntry | undefined)[];
  kinds: (StoreKind | null)[];
}

/**
 * Indexes the row tree by label key at each depth.
 */
function indexRows(rows: PivotRow[], depth: number): Map<LabelKey, RowNode> {
  const map = new Map<LabelKey, RowNode>();

  for (const row of rows) {
    map.set(row.__path[depth] as LabelKey, { row, children: indexRows(row.__children ?? [], depth + 1), custom: [] });
  }

  return map;
}

/**
 * Tells whether a custom function can run on a value's field: Count only for the implicit Count of
 * records, else what the field kind accepts (`allowsAggregation`).
 */
function accepts(field: string, aggregation: Aggregation, fields: FieldDescriptor[]): boolean {
  if (field === RECORDS_FIELD) {
    return aggregation === 'count';
  }

  const descriptor = fields.find(f => f.key === field);

  return descriptor !== undefined && allowsAggregation(descriptor.kind, aggregation);
}

/**
 * Fills the totals the main aggregation pass cannot: custom subtotal rows (returned per group row, not
 * yet in the tree, so "Show values as" never sees them), custom subtotal slots, and, while
 * `includeFiltered` is on and `totalRows` are given, every subtotal and Grand total cell recomputed
 * from `totalRows` on the same row and column path. Body cells and values with "Show values as" keep
 * their filtered cells; on custom rows and slots those values stay empty, as does a function the
 * value's field cannot take. Groups and column slots still follow the filtered rows the tree and
 * layout were built from. Runs on the unsorted tree (Grand total row last) and writes in place.
 */
export function fillTotals(
  tree: PivotRow[],
  sourceRows: SourceRow[],
  totalRows: SourceRow[] | undefined,
  config: PivotConfig,
  fields: FieldDescriptor[],
  layout: ColumnLayout,
): Map<PivotRow, PivotRow[]> {
  const totals = totalsOf(config);
  const custom = new Map<PivotRow, PivotRow[]>();
  const rowFns = config.rows.slice(0, -1).map((field) => {
    const mode = rowSubtotalMode(totals, field);

    return Array.isArray(mode) ? mode : null;
  });
  const recompute = totals.includeFiltered && totalRows !== undefined;

  if (!recompute && layout.slotCount === layout.baseSlotCount && rowFns.every(fns => fns === null)) {
    return custom;
  }

  const { values, slots } = layout;
  const span = values.length;
  const mark = totalMark(totals);
  const grand: RowNode = {
    row: tree[tree.length - 1] as PivotRow, children: indexRows(tree.slice(0, -1), 0), custom: []
  };
  const hasRows = config.rows.length > 0;
  const hasColumns = slots.length > 1;
  const targets = new Map<RowNode, Map<number, Target[]>>();
  const addTarget = (node: RowNode, row: PivotRow, slot: number, aggregations: (Aggregation | null)[]) => {
    if (aggregations.every(aggregation => aggregation === null)) {
      return;
    }

    const bySlot = targets.get(node) ?? new Map<number, Target[]>();
    const kinds = aggregations.map((aggregation, i) => (aggregation === null
      ? null
      : storeKindOf({ field: (values[i] as { field: string }).field, aggregation }, fields)));

    targets.set(node, bySlot);
    bySlot.set(slot, [...(bySlot.get(slot) ?? []), { row, slot, aggregations, accumulators: [], entries: [], kinds }]);
  };
  const customCells = (aggregation: Aggregation) => values.map(
    value => (value.showAs || !accepts(value.field, aggregation, fields) ? null : aggregation)
  );

  const plan = (node: RowNode, depth: number) => {
    const isTotalRow = node.row.__kind === 'group' || (node.row.__kind === 'grandTotal' && hasRows);
    const fns = depth > 0 ? rowFns[depth - 1] ?? null : null;

    slots.forEach((info, slot) => {
      const isTotalSlot = info.kind === 'total' || (info.kind === 'grand' && hasColumns);

      if (info.aggregation) {
        addTarget(node, node.row, slot, customCells(info.aggregation));
      } else if (recompute && (isTotalRow || isTotalSlot)) {
        addTarget(node, node.row, slot, values.map(value => (value.showAs ? null : value.aggregation)));
      }
    });

    for (const aggregation of fns ?? []) {
      const row: PivotRow = {
        label: `${node.row.label} ${AGGREGATION_LABELS[aggregation]}${mark}`,
        __kind: 'subtotal',
        __path: node.row.__path
      };

      for (let n = 1; n <= slots.length * span; n += 1) {
        row[`c${n}`] = null;
      }

      node.custom.push(row);
      slots.forEach((_, slot) => addTarget(node, row, slot, customCells(aggregation)));
    }

    if (node.custom.length > 0) {
      custom.set(node.row, node.custom);
    }

    for (const child of node.children.values()) {
      plan(child, depth + 1);
    }
  };

  plan(grand, 0);

  const readRow = config.rows.map(key => fieldReader(fields.find(f => f.key === key), key));
  const readValue = values.map(value => valueReader(fields.find(f => f.key === value.field), value.field));

  for (const source of (recompute ? totalRows : undefined) ?? sourceRows) {
    const chain = [grand];

    for (let depth = 0, node = grand; depth < config.rows.length; depth += 1) {
      const child = node.children.get(toLabelKey((readRow[depth] as (row: SourceRow) => unknown)(source)));

      if (!child) {
        break;
      }

      chain.push(child);
      node = child;
    }

    const rowSlots = layout.slotsFor(source);

    for (const node of chain) {
      const bySlot = targets.get(node);

      if (!bySlot) {
        continue;
      }

      for (const slot of rowSlots) {
        for (const target of bySlot.get(slot) ?? []) {
          target.aggregations.forEach((aggregation, i) => {
            if (aggregation === null) {
              return;
            }

            const cell = (readValue[i] as (row: SourceRow) => unknown)(source);
            const kind = target.kinds[i] as StoreKind | null;
            const accumulator = target.accumulators[i] ?? createAccumulator();

            target.accumulators[i] = accumulator;
            accumulate(accumulator, cell);

            if (kind !== null) {
              const entry = target.entries[i] ?? createEntry(kind);

              target.entries[i] = entry;
              addToEntry(entry, kind, cell);
            }
          });
        }
      }
    }
  }

  for (const bySlot of targets.values()) {
    for (const list of bySlot.values()) {
      for (const target of list) {
        target.aggregations.forEach((aggregation, i) => {
          if (aggregation === null) {
            return;
          }

          const kind = target.kinds[i] as StoreKind | null;
          const field = (values[i] as { field: string }).field;

          target.row[`c${1 + (target.slot * span) + i}`] = kind === null
            ? finalize(target.accumulators[i], aggregation, field)
            : finalizeEntry(target.entries[i], kind, aggregation);
        });
      }
    }
  }

  return custom;
}

