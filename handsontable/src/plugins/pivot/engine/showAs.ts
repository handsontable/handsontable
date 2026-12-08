import { withoutNoise } from './aggregations';
import type { ColumnLayout } from './columnLayout';
import { ancestorAt, columnAxis, descend, rowAxis, tokensBelow, type Axis, type AxisNode } from './showAsAxis';
import type { BaseItem, FieldDescriptor, PivotConfig, PivotRow, ShowAs } from './types';

type Cell = number | null;

/**
 * The original numbers of one value: `get(row node, column node)`.
 */
type Read = (row: AxisNode, column: AxisNode) => Cell;

/**
 * The base field of a calculation, located on one axis: `depth` is its level there. `at(node, other)`
 * reads the cell at a node of the base axis and a node of the other axis.
 */
interface Base {
  axis: Axis;
  other: Axis;
  depth: number;
  at(node: AxisNode, other: AxisNode): Cell;
}

/**
 * Divides two cells. Returns `null` for a blank operand or a zero divisor.
 */
function ratio(a: Cell, b: Cell): Cell {
  return a === null || b === null || b === 0 ? null : a / b;
}

/**
 * Reads a raw value as a cell: a finite number, or `null`.
 */
function toCell(value: unknown): Cell {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Finds the base field on the row axis, else on the column axis; `null` when it is on neither.
 */
function locateBase(field: string, rows: Axis, columns: Axis, read: Read): Base | null {
  const rowDepth = rows.fields.indexOf(field);

  if (rowDepth >= 0) {
    return { axis: rows, other: columns, depth: rowDepth + 1, at: read };
  }

  const columnDepth = columns.fields.indexOf(field);

  if (columnDepth >= 0) {
    return { axis: columns, other: rows, depth: columnDepth + 1, at: (node, other) => read(other, node) };
  }

  return null;
}

/**
 * Finds the base position of `node` for a base item: the sibling (along the base field) with the base
 * item, at the same position below. `self` when it is the node's own position (the base item itself,
 * or the first sibling with `(previous)`, the last with `(next)`); `null` when it does not exist.
 */
function basePosition(node: AxisNode, base: Base, item: BaseItem): AxisNode | 'self' | null {
  const own = ancestorAt(node, base.depth);
  const siblings = (own.parent as AxisNode).children;
  let target: AxisNode | undefined;

  if (item.kind === 'previous') {
    target = siblings[own.position - 1] ?? own;
  } else if (item.kind === 'next') {
    target = siblings[own.position + 1] ?? own;
  } else {
    target = (own.parent as AxisNode).byToken.get(
      base.axis.itemToken(item.key, base.axis.fields[base.depth - 1] as string)
    );
  }

  if (target === own) {
    return 'self';
  }

  return target ? descend(target, tokensBelow(node, base.depth)) : null;
}

/**
 * % Of, Difference From, % Difference From: the cell against its base cell. Totals of the base field
 * (levels above it) are empty.
 */
function againstBase(
  type: 'percentOf' | 'differenceFrom' | 'percentDifferenceFrom',
  base: Base,
  item: BaseItem,
  write: (node: AxisNode, other: AxisNode, cell: Cell) => void
): void {
  for (const node of base.axis.nodes) {
    const position = node.depth < base.depth ? null : basePosition(node, base, item);

    for (const other of base.other.nodes) {
      const value = base.at(node, other);

      if (position === null || value === null) {
        write(node, other, null);
      } else if (position === 'self') {
        write(node, other, type === 'percentOf' ? 1 : null);
      } else {
        const baseValue = base.at(position, other);

        if (type === 'percentOf') {
          write(node, other, ratio(value, baseValue));
        } else if (type === 'differenceFrom') {
          write(node, other, baseValue === null ? null : value - baseValue);
        } else {
          write(node, other, baseValue === null ? null : ratio(value - baseValue, baseValue));
        }
      }
    }
  }
}

/**
 * Groups the nodes at and below the base field's level into sibling sequences: per parent on the
 * level above, the nodes with the same path below the base field, in the base field's label order.
 */
function sequences(base: Base): AxisNode[][] {
  const result: AxisNode[][] = [];

  for (const parent of base.axis.nodes) {
    if (parent.depth !== base.depth - 1) {
      continue;
    }

    const groups = new Map<string, AxisNode[]>();
    const visit = (node: AxisNode) => {
      const key = JSON.stringify(tokensBelow(node, base.depth));
      let group = groups.get(key);

      if (!group) {
        group = [];
        groups.set(key, group);
        result.push(group);
      }

      group.push(node);
      node.children.forEach(visit);
    };

    parent.children.forEach(visit);
  }

  return result;
}

/**
 * Running Total In, % Running Total In, and the ranks, along each sibling sequence of the base field.
 * Totals of the base field (levels above it) and empty cells stay empty.
 */
function alongSequence(
  type: 'runningTotalIn' | 'percentRunningTotalIn' | 'rankAscending' | 'rankDescending',
  base: Base,
  write: (node: AxisNode, other: AxisNode, cell: Cell) => void
): void {
  for (const node of base.axis.nodes) {
    if (node.depth < base.depth) {
      base.other.nodes.forEach(other => write(node, other, null));
    }
  }

  for (const sequence of sequences(base)) {
    for (const other of base.other.nodes) {
      const values = sequence.map(node => base.at(node, other));

      if (type === 'rankAscending' || type === 'rankDescending') {
        // Rounded first, so values that display equal tie instead of ranking apart on float noise.
        const ranked = values.map(v => (v === null ? null : withoutNoise(v)));
        const sorted = ranked.filter((v): v is number => v !== null).sort((a, b) => a - b);

        sequence.forEach((node, i) => {
          const value = ranked[i] as Cell;

          write(node, other, value === null ? null : rank(sorted, value, type === 'rankDescending'));
        });
      } else {
        const total = values.reduce<number>((sum, v) => sum + (v ?? 0), 0);
        let running = 0;

        sequence.forEach((node, i) => {
          const value = values[i] as Cell;

          running += value ?? 0;

          if (value === null) {
            write(node, other, null);
          } else {
            write(node, other, type === 'runningTotalIn' ? running : ratio(running, total));
          }
        });
      }
    }
  }
}

/**
 * Returns the rank of `value` in the ascending `sorted` list: 1 + the count of smaller (or, descending,
 * larger) values, so ties share a rank (1, 2, 2, 4).
 */
function rank(sorted: number[], value: number, descending: boolean): number {
  let low = 0;
  let high = sorted.length;
  // Ascending: the first index not below `value`; descending: the first index above it.
  const before = descending ? (x: number) => x <= value : (x: number) => x < value;

  while (low < high) {
    const middle = (low + high) >> 1; // eslint-disable-line no-bitwise

    if (before(sorted[middle] as number)) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return descending ? sorted.length - low + 1 : low + 1;
}

/**
 * % of Parent Total: the cell over its ancestor on the base field's level; 100% on that level, empty
 * above it.
 */
function parentTotal(base: Base, write: (node: AxisNode, other: AxisNode, cell: Cell) => void): void {
  for (const node of base.axis.nodes) {
    const ancestor = node.depth < base.depth ? null : ancestorAt(node, base.depth);

    for (const other of base.other.nodes) {
      const value = base.at(node, other);

      if (ancestor === null || value === null) {
        write(node, other, null);
      } else {
        write(node, other, ancestor === node ? 1 : ratio(value, base.at(ancestor, other)));
      }
    }
  }
}

/**
 * Computes the shown cells of one value into `out` (by row index × slot).
 */
function compute(showAs: ShowAs, rows: Axis, columns: Axis, read: Read, out: Cell[]): boolean {
  const slots = columns.nodes.length;
  const writeCell = (row: AxisNode, column: AxisNode, cell: Cell) => {
    out[(row.index * slots) + column.index] = cell;
  };

  switch (showAs.type) {
    case 'percentOfGrandTotal':
    case 'percentOfColumnTotal':
    case 'percentOfRowTotal':
    case 'percentOfParentRowTotal':
    case 'percentOfParentColumnTotal': {
      for (const row of rows.nodes) {
        for (const column of columns.nodes) {
          let divisorRow = row;
          let divisorColumn = column;

          if (showAs.type === 'percentOfGrandTotal' || showAs.type === 'percentOfColumnTotal') {
            divisorRow = rows.root;
          } else if (showAs.type === 'percentOfParentRowTotal') {
            divisorRow = row.parent ?? row;
          }

          if (showAs.type === 'percentOfGrandTotal' || showAs.type === 'percentOfRowTotal') {
            divisorColumn = columns.root;
          } else if (showAs.type === 'percentOfParentColumnTotal') {
            divisorColumn = column.parent ?? column;
          }

          writeCell(row, column, ratio(read(row, column), read(divisorRow, divisorColumn)));
        }
      }

      return true;
    }
    default:
      break;
  }

  const base = locateBase(showAs.field, rows, columns, read);

  if (!base) {
    return false;
  }

  const write = base.axis === rows ? writeCell : (node: AxisNode, other: AxisNode, cell: Cell) => writeCell(
    other, node, cell
  );

  switch (showAs.type) {
    case 'percentOfParentTotal':
      parentTotal(base, write);
      break;
    case 'percentOf':
    case 'differenceFrom':
    case 'percentDifferenceFrom':
      againstBase(showAs.type, base, showAs.item, write);
      break;
    default:
      alongSequence(showAs.type, base, write);
  }

  return true;
}

/**
 * Applies each value's "Show values as" calculation (`ValueSpec.showAs`) to the finished numbers of the
 * pivot, in place. `buildTree` calls it once, between aggregation and sorting, so a sort by a value
 * column sorts by the shown value.
 *
 * It receives:
 * - `tree`: the unsorted row tree, siblings in first-seen order, each row with its `__kind`, `__path`
 *   (the row field keys from the top), `__children`, and every value cell `c1..cN` finalized
 *   (`number | null`, or the stored date string for Min/Max of a date field). The Grand total row is
 *   the last element. The tree is never empty here.
 * - `config`: the config being computed (`config.values` may be empty: the cells are then the implicit
 *   Count of records, `layout.values`).
 * - `layout`: the column layout; `layout.columnKeys[n]` is the key of `cN` (`describeColumnKey` gives
 *   its value, column path, and kind), `layout.values` the values of each slot in order.
 * - `fields`: the source fields.
 *
 * It writes the shown numbers back into `cN` (`null` for an empty cell) and returns nothing. Values
 * without `showAs` keep their cells; without any `showAs` it returns at once. Sibling sequences of a
 * base field (`(previous)`, `(next)`, running totals, ranks) follow the field's label order, never the
 * tree order. A base field on neither axis leaves the value as aggregated (`normalizeConfig` drops such
 * a `showAs`).
 */
export function applyShowAs(
  tree: PivotRow[], config: PivotConfig, layout: ColumnLayout, fields: FieldDescriptor[]
): void {
  const shown = layout.values.flatMap((value, index) => (value.showAs ? [{ showAs: value.showAs, index }] : []));

  if (shown.length === 0) {
    return;
  }

  const columns = columnAxis(layout, config, fields);

  if (!columns) {
    return;
  }

  const { axis: rows, rows: pivotRows } = rowAxis(tree, config, fields);
  const span = layout.values.length;
  const slots = columns.nodes.length;

  for (const { showAs, index } of shown) {
    const prop = (slot: number) => `c${1 + (slot * span) + index}`;
    const read: Read = (row, column) => toCell((pivotRows[row.index] as PivotRow)[prop(column.index)]);
    const out = new Array<Cell>(pivotRows.length * slots).fill(null);

    if (!compute(showAs, rows, columns, read, out)) {
      continue;
    }

    pivotRows.forEach((row, r) => {
      for (let slot = 0; slot < slots; slot += 1) {
        row[prop(slot)] = out[(r * slots) + slot] ?? null;
      }
    });
  }
}
