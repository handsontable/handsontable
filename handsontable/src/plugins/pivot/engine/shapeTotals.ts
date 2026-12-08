import { rowSubtotalMode, totalMark } from './totals';
import { totalsOf, type PivotConfig, type PivotRow, type PivotTotals } from './types';

const CELL = /^c\d+$/;

/**
 * Creates a subtotal row that carries a group's cells.
 */
function totalRow(group: PivotRow, label: string): PivotRow {
  const row: PivotRow = { label, __kind: 'subtotal', __path: group.__path };

  for (const [prop, cell] of Object.entries(group)) {
    if (CELL.test(prop)) {
      row[prop] = cell;
    }
  }

  return row;
}

/**
 * Applies the row subtotal mode of each field to the groups, depth first.
 */
function shapeGroups(rows: PivotRow[], depth: number, config: PivotConfig, totals: PivotTotals, mark: string): void {
  for (const row of rows) {
    if (row.__kind !== 'group' || !row.__children) {
      continue;
    }

    const mode = rowSubtotalMode(totals, config.rows[depth] as string);

    shapeGroups(row.__children, depth + 1, config, totals, mark);

    if (mode === 'top') {
      row.label = `${row.label}${mark}`;
      continue;
    }

    row.__totalsWhen = 'collapsed';

    if (mode === 'bottom') {
      row.__children.push(totalRow(row, `${row.label} Total${mark}`));
    }
  }
}

/**
 * Shapes the row totals of the sorted tree (Grand total row last) in place, after "Show values as"
 * and sorting, so neither sees the settings: marks group rows whose values show only while collapsed
 * (`__totalsWhen: 'collapsed'`, for bottom, off, and custom subtotals), adds a bottom subtotal row
 * ("<label> Total") as a group's last child, marks total labels with `*` while totals include
 * filtered items (a top subtotal marks its group label), and moves the Grand total row to the top or
 * drops it. Without a row field the Grand total row is the only row and stays. Column totals are
 * shaped by the column layout (`ColumnLayout.view`).
 */
export function shapeTotals(tree: PivotRow[], config: PivotConfig): void {
  const totals = totalsOf(config);
  const mark = totalMark(totals);

  if (config.rows.length === 0) {
    return;
  }

  const grand = tree.pop() as PivotRow;

  shapeGroups(tree, 0, config, totals, mark);
  grand.label = `${grand.label}${mark}`;

  if (totals.grandRow === 'top') {
    tree.unshift(grand);
  } else if (totals.grandRow === 'bottom') {
    tree.push(grand);
  }
}
