import { encodeColumnKey, valueLabels, valueOccurrences, type ColumnKeyKind } from './columnKeys';
import { compareFieldKeys, fieldLabel, fieldReader } from './dateGroups';
import { toLabelKey, type LabelKey } from './labels';
import { columnSubtotalMode, totalMark, type ColumnSubtotalMode } from './totals';
import {
  AGGREGATION_LABELS, RECORDS_FIELD, totalsOf,
  type Aggregation, type ShowAs, type CollapsibleHeader, type ColumnKey, type FieldDescriptor, type HeaderCell,
  type PivotColumn, type PivotConfig, type SourceRow, type ValueSpec,
} from './types';

/**
 * What the pivot grid shows: the columns in visual order with their keys and headers. Totals the
 * settings hide are left out, and the Grand total column group sits where `grandColumn` puts it.
 */
export interface ColumnView {
  columns: PivotColumn[];
  columnKeys: ColumnKey[];
  nestedHeaders: (string | HeaderCell)[][];
  collapsibleColumns: CollapsibleHeader[];
}

/**
 * The kind of a slot, and the function of a custom subtotal slot.
 */
export interface SlotInfo {
  kind: ColumnKeyKind;
  aggregation?: Aggregation;
}

export interface ColumnLayout {
  /**
   * Every value column, hidden totals included, by data prop: `columns[n]` is `cN`.
   */
  columns: PivotColumn[];
  /**
   * The key of every value column by data prop: `columnKeys[n]` is the key of `cN`. Sorting and
   * "Show values as" read these, so they work on hidden totals too.
   */
  columnKeys: ColumnKey[];
  /**
   * The shown columns (`ColumnView`).
   */
  view: ColumnView;
  values: ValueSpec[];
  /**
   * The number of slots. A slot is one column group (leaf, total, or Grand total) with one column per
   * value; slot `s` holds `c(1 + s * values.length)` onward.
   */
  slotCount: number;
  /**
   * The number of regular slots (every slot but the custom subtotal slots, which come after them).
   */
  baseSlotCount: number;
  /**
   * The kind of every slot.
   */
  slots: SlotInfo[];
  /**
   * The slots the source row at `index` (in the rows the layout was built from) is aggregated into:
   * Grand total, then one column group per column field level, outermost first. Regular slots only.
   */
  slotsAt(index: number): readonly number[];
  /**
   * The slots any source row falls into, custom subtotal slots included, matched by its column
   * labels: Grand total, then each column group level down to the first label the layout lacks.
   */
  slotsFor(row: SourceRow): number[];
}

const ROW_LABELS = 'Row labels';

/**
 * Returns the values to aggregate; with rows but no values, falls back to Count of records.
 */
export function effectiveValues(config: PivotConfig): ValueSpec[] {
  if (config.values.length > 0) {
    return config.values;
  }

  return config.rows.length > 0 ? [{ field: RECORDS_FIELD, aggregation: 'count' }] : [];
}

const FRACTION_FORMAT: Intl.NumberFormatOptions = {
  useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 2
};
const WHOLE_FORMAT: Intl.NumberFormatOptions = { useGrouping: true, maximumFractionDigits: 0 };
const PERCENT_FORMAT: Intl.NumberFormatOptions = {
  style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2
};
/**
 * Aggregations shown as whole numbers, as fractions, or in the field's own format (whole, or two
 * decimals when the field has a fractional value).
 */
const WHOLE_AGGREGATIONS = new Set<Aggregation>(['count', 'distinctCount', 'countNumbers']);
const FRACTION_AGGREGATIONS = new Set<Aggregation>(['avg', 'median', 'stdDev', 'stdDevP', 'var', 'varP']);
const PERCENT_SHOW_AS = new Set<ShowAs['type']>([
  'percentOfGrandTotal', 'percentOfColumnTotal', 'percentOfRowTotal', 'percentOfParentRowTotal',
  'percentOfParentColumnTotal', 'percentOfParentTotal', 'percentOf', 'percentDifferenceFrom', 'percentRunningTotalIn',
]);
const RANK_SHOW_AS = new Set<ShowAs['type']>(['rankAscending', 'rankDescending']);

/**
 * Tells whether a value shows a date: Min or Max of a date field, without "Show values as". Its cells
 * hold the winning row's stored date string.
 */
function isDateValue(value: ValueSpec, fields: FieldDescriptor[]): boolean {
  return (value.aggregation === 'min' || value.aggregation === 'max')
    && value.showAs === undefined
    && fields.find(f => f.key === value.field)?.kind === 'date';
}

/**
 * Tells whether a value is shown in its field's own format.
 */
function usesFieldFormat(value: ValueSpec): boolean {
  const type = value.showAs?.type;

  return (type === undefined || (!PERCENT_SHOW_AS.has(type) && !RANK_SHOW_AS.has(type)))
    && !WHOLE_AGGREGATIONS.has(value.aggregation) && !FRACTION_AGGREGATIONS.has(value.aggregation);
}

/**
 * Returns the fields among `values` that have a finite non-integer value in any source row (single pass).
 */
function fieldsWithFractions(sourceRows: SourceRow[], values: ValueSpec[]): Set<string> {
  const pending = new Set(values.filter(usesFieldFormat).map(v => v.field));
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
 * Returns the number format of a value column: percentages for the `percent*` "Show values as" types,
 * whole numbers for ranks and counts, two decimals for averages, medians, and the deviations and
 * variances; everything else (sum, product, min, max, differences, running totals) in the format of the
 * aggregation underneath, which for those is the field's own format.
 */
function numberFormat(value: ValueSpec, fractional: Set<string>): Intl.NumberFormatOptions {
  const type = value.showAs?.type;

  if (type !== undefined && PERCENT_SHOW_AS.has(type)) {
    return PERCENT_FORMAT;
  }

  if ((type !== undefined && RANK_SHOW_AS.has(type)) || WHOLE_AGGREGATIONS.has(value.aggregation)) {
    return WHOLE_FORMAT;
  }

  if (FRACTION_AGGREGATIONS.has(value.aggregation)) {
    return FRACTION_FORMAT;
  }

  return fractional.has(value.field) ? FRACTION_FORMAT : WHOLE_FORMAT;
}

/**
 * Builds the pivot grid column of one value cell.
 */
function valueColumn(data: string, value: ValueSpec, fields: FieldDescriptor[], fractional: Set<string>): PivotColumn {
  return isDateValue(value, fields)
    ? { data, type: 'text' }
    : { data, type: 'numeric', numericFormat: numberFormat(value, fractional) };
}

/**
 * One trie level: its entries by display label (one entry per label, in first-seen order), and every
 * key seen so far pointing at the entry of its label, so a row costs one lookup per level.
 */
interface ColumnLevel {
  byLabel: Map<string, ColumnEntry>;
  byKey: Map<LabelKey, ColumnEntry>;
}

/**
 * Creates an empty level of the column tree index.
 */
function createLevel(): ColumnLevel {
  return { byLabel: new Map(), byKey: new Map() };
}

/**
 * One distinct column label at one column field level, in the trie of the combinations that occur.
 * Keys with the same label (`2023` and `'2023'`, `BLANK` and `'(blank)'`) share the entry: the
 * column keys hold labels only, so they must make one column.
 */
interface ColumnEntry {
  /**
   * The key that orders the column among its siblings: `BLANK` or the number when the label has one,
   * else the text.
   */
  key: LabelKey;
  children: ColumnLevel;
  /**
   * The leaf combination id (innermost level only), else -1.
   */
  leafId: number;
  /**
   * The slot of this column group, set when the layout is emitted.
   */
  slot: number;
}

interface ColumnNode {
  entry: ColumnEntry;
  label: string;
  path: string[];
  children: ColumnNode[];
}

/**
 * Walks every row once through a trie of the column fields' labels. Returns the trie and each row's
 * leaf combination id.
 */
function collectColumnKeys(rows: SourceRow[], columnFields: FieldDescriptor[]): {
  root: ColumnLevel; leafIds: Int32Array; leafCount: number
} {
  const root = createLevel();
  const readers = columnFields.map(field => fieldReader(field, field.key));
  const leafIds = new Int32Array(rows.length);
  const last = columnFields.length - 1;
  let leafCount = 0;

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index] as SourceRow;
    let level = root;
    let entry: ColumnEntry | undefined;

    for (let depth = 0; depth <= last; depth += 1) {
      const key = toLabelKey((readers[depth] as (row: SourceRow) => unknown)(row));

      entry = level.byKey.get(key);

      if (!entry) {
        const label = fieldLabel(columnFields[depth], key);

        entry = level.byLabel.get(label);

        if (!entry) {
          let leafId = -1;

          if (depth === last) {
            leafId = leafCount;
            leafCount += 1;
          }

          entry = { key, children: createLevel(), leafId, slot: -1 };
          level.byLabel.set(label, entry);
        } else if (typeof entry.key === 'string') {
          // `BLANK` or a number orders the label (blank last, numbers numerically), whatever came first.
          entry.key = key;
        }

        level.byKey.set(key, entry);
      }

      level = entry.children;
    }

    leafIds[index] = (entry as ColumnEntry).leafId;
  }

  return { root, leafIds, leafCount };
}

/**
 * Turns one trie level into column nodes, each level sorted A–Z within its parent.
 */
function buildColumnNodes(
  level: ColumnLevel, depth: number, columnFields: FieldDescriptor[], parent: ColumnNode | null
): ColumnNode[] {
  const field = columnFields[depth] as FieldDescriptor;
  const compare = compareFieldKeys(field);

  return [...level.byLabel.values()]
    .sort((a, b) => compare(a.key, b.key))
    .map((entry) => {
      const label = fieldLabel(field, entry.key);
      const node: ColumnNode = { entry, label, path: parent ? [...parent.path, label] : [label], children: [] };

      if (depth + 1 < columnFields.length) {
        node.children = buildColumnNodes(entry.children, depth + 1, columnFields, node);
      }

      return node;
    });
}

/**
 * Counts the slots a column node takes: its leaves plus one total per group under it and its own.
 */
function slotsUnder(node: ColumnNode): number {
  return node.children.length === 0 ? 1 : node.children.reduce((sum, child) => sum + slotsUnder(child), 1);
}

/**
 * Fills `byLeaf[leafId]` with the slots of every leaf combination: Grand total, then the slot of
 * each level from the outermost down.
 */
function collectLeafSlots(level: ColumnLevel, chain: number[], byLeaf: (readonly number[])[]): void {
  for (const entry of level.byLabel.values()) {
    const slots = [...chain, entry.slot];

    if (entry.leafId >= 0) {
      byLeaf[entry.leafId] = slots;
    } else {
      collectLeafSlots(entry.children, slots, byLeaf);
    }
  }
}

/**
 * A shown column group, in visual order; `slot` is set once every slot exists.
 */
interface Placed {
  slot: number;
}

/**
 * Counts the shown slots under a column node: its leaves, plus its total (one) or custom subtotals.
 */
function shownSlotsUnder(node: ColumnNode, modes: ColumnSubtotalMode[], depth: number): number {
  if (node.children.length === 0) {
    return 1;
  }

  const mode = modes[depth] as ColumnSubtotalMode;
  const totals = Array.isArray(mode) ? mode.length : 1;

  return node.children.reduce((sum, child) => sum + shownSlotsUnder(child, modes, depth + 1), totals);
}

/**
 * Builds the pivot grid columns, their keys, and headers. Every total slot exists whatever the totals
 * settings (`config.totals`), so sorting and "Show values as" see them all; `view` holds what the
 * settings show. Custom subtotal slots come after the regular ones.
 */
export function buildColumnLayout(
  sourceRows: SourceRow[],
  config: PivotConfig,
  fields: FieldDescriptor[],
): ColumnLayout {
  const totals = totalsOf(config);
  const mark = totalMark(totals);
  const values = effectiveValues(config);
  const columnFields = values.length === 0 ? [] : config.columns
    .map(key => fields.find(f => f.key === key))
    .filter((f): f is FieldDescriptor => f !== undefined);
  const modes = columnFields.map(f => columnSubtotalMode(totals, f.key));
  const trie = columnFields.length > 0 ? collectColumnKeys(sourceRows, columnFields) : null;
  const nodes = trie ? buildColumnNodes(trie.root, 0, columnFields, null) : [];
  const fractional = fieldsWithFractions(sourceRows, values);
  const columns: PivotColumn[] = [{ data: 'label', type: 'text' }];
  const columnKeys: ColumnKey[] = ['label'];
  const slots: SlotInfo[] = [];
  const span = values.length;
  const depthCount = columnFields.length;
  const levels = depthCount === 0 ? 1 : 1 + depthCount + (span > 1 ? 1 : 0);
  const headers: (string | HeaderCell)[][] = Array.from(
    { length: levels }, (_, level) => [level === levels - 1 ? ROW_LABELS : '']
  );
  const collapsibleColumns: CollapsibleHeader[] = [];
  const labels = valueLabels(values, fields);
  const occurrences = valueOccurrences(values);
  const order: Placed[] = [];
  const pending: { placed: Placed; path: string[]; aggregation: Aggregation; total: number }[] = [];
  const customSlots = new Map<number, number[]>();

  const addSlot = (path: string[], kind: ColumnKeyKind, aggregation?: Aggregation): number => {
    slots.push(aggregation ? { kind, aggregation } : { kind });
    values.forEach((value, i) => {
      columns.push(valueColumn(`c${columns.length}`, value, fields, fractional));
      columnKeys.push(encodeColumnKey(value, path, kind, occurrences[i], aggregation));
    });

    return slots.length - 1;
  };
  const place = (placed: Placed): Placed => {
    order.push(placed);

    return placed;
  };
  const shownColumns = () => 1 + (order.length * span);
  const emit = (node: ColumnNode, depth: number) => {
    const startColumn = shownColumns();

    if (node.children.length === 0) {
      headers[depth + 1]?.push({ label: node.label, colspan: span });
      node.entry.slot = place({ slot: addSlot(node.path, 'leaf') }).slot;

      return;
    }

    headers[depth + 1]?.push({ label: node.label, colspan: shownSlotsUnder(node, modes, depth) * span });

    collapsibleColumns.push({ row: depth + 1 - levels, col: startColumn, collapsible: true });
    node.children.forEach(child => emit(child, depth + 1));

    const rowspan = depthCount - (depth + 1);
    const cell = (label: string, visibleWhen: HeaderCell['visibleWhen']): HeaderCell => (
      { label, colspan: span, ...(rowspan > 1 ? { rowspan } : {}), visibleWhen }
    );
    const mode = modes[depth] as ColumnSubtotalMode;
    const total = addSlot(node.path, 'total');

    node.entry.slot = total;

    if (Array.isArray(mode)) {
      for (const aggregation of mode) {
        headers[depth + 2]?.push(cell(`${node.label} ${AGGREGATION_LABELS[aggregation]}${mark}`, 'always'));
        pending.push({ placed: place({ slot: -1 }), path: node.path, aggregation, total });
      }

      return;
    }

    headers[depth + 2]?.push(cell(`${node.label} Total${mark}`, mode));
    place({ slot: total });
  };

  if (depthCount === 0) {
    place({ slot: addSlot([], 'grand') });
    headers[levels - 1]?.push(...labels);

    const all: readonly number[] = [0];
    const view = { columns, columnKeys, nestedHeaders: headers, collapsibleColumns };

    return {
      columns, columnKeys, view, values, slotCount: 1, baseSlotCount: 1, slots, slotsAt: () => all, slotsFor: () => [0]
    };
  }

  const showGrand = totals.grandColumn !== 'off';
  const grand: Placed = { slot: -1 };
  const grandHeader = (): HeaderCell => ({
    label: `Grand total${mark}`,
    colspan: span,
    ...(depthCount > 1 ? { rowspan: depthCount } : {}),
    visibleWhen: 'always'
  });
  const top = {
    label: columnFields.map(f => f.label).join(' › '),
    colspan: (nodes.reduce((sum, n) => sum + shownSlotsUnder(n, modes, 0), 0) + (showGrand ? 1 : 0)) * span,
  };

  headers[0]?.push(top);

  if (showGrand) {
    collapsibleColumns.push({ row: -levels, col: 1, collapsible: true });
  }

  if (totals.grandColumn === 'start') {
    headers[1]?.push(grandHeader());
    place(grand);
  }

  nodes.forEach(node => emit(node, 0));

  if (totals.grandColumn === 'end') {
    headers[1]?.push(grandHeader());
    place(grand);
  }

  grand.slot = addSlot([], 'grand');

  const baseSlotCount = slots.length;

  for (const { placed, path, aggregation, total } of pending) {
    placed.slot = addSlot(path, 'total', aggregation);
    customSlots.set(total, [...(customSlots.get(total) ?? []), placed.slot]);
  }

  const view: ColumnView = {
    columns: [columns[0] as PivotColumn], columnKeys: ['label'], nestedHeaders: headers, collapsibleColumns
  };

  for (const { slot } of order) {
    for (let n = 1 + (slot * span); n < 1 + ((slot + 1) * span); n += 1) {
      view.columns.push(columns[n] as PivotColumn);
      view.columnKeys.push(columnKeys[n] as ColumnKey);
    }

    // The value labels get their own level under the column groups only with several values.
    if (span > 1) {
      headers[levels - 1]?.push(...labels);
    }
  }

  const { root, leafIds, leafCount } = trie as NonNullable<typeof trie>;
  const leafSlots = new Array<readonly number[]>(leafCount);

  collectLeafSlots(root, [grand.slot], leafSlots);

  const columnReaders = columnFields.map(field => fieldReader(field, field.key));
  const slotsFor = (row: SourceRow): number[] => {
    const found = [grand.slot];
    let level = root;

    for (let depth = 0; depth < columnFields.length; depth += 1) {
      const field = columnFields[depth] as FieldDescriptor;
      const key = toLabelKey((columnReaders[depth] as (row: SourceRow) => unknown)(row));
      const entry = level.byKey.get(key) ?? level.byLabel.get(fieldLabel(field, key));

      if (!entry) {
        break;
      }

      found.push(entry.slot, ...(customSlots.get(entry.slot) ?? []));
      level = entry.children;
    }

    return found;
  };

  return {
    columns,
    columnKeys,
    view,
    values,
    slotCount: slots.length,
    baseSlotCount,
    slots,
    slotsAt: index => leafSlots[leafIds[index] as number] as readonly number[],
    slotsFor,
  };
}
