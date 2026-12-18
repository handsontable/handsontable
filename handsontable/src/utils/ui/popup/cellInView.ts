import type { PopupCell } from './cellSources';

/**
 * One axis of the grid's viewport: the scrolled part it shows and its frozen bands.
 */
export interface ViewAxisBand {
  first: number | null;
  last: number | null;
  fixedStart: number;
  fixedEnd: number;
  count: number;
}

/**
 * What the check reads from one axis's index mapper.
 */
export interface CellInViewIndexMapper {
  getRenderableFromVisualIndex(index: number): number | null;
  getNearestNotHiddenIndex(index: number, searchDirection: 1 | -1, searchAlsoOtherWayAround?: boolean): number | null;
}

/**
 * What a popup does when the row or the column of its cell is hidden: `close`, or `anchor` to the nearest
 * visible cell before it, or to the grid's first visible one when none is before it (`resolvePopupAnchorCell()`).
 */
export type PopupHiddenCellRule = 'anchor' | 'close';

/**
 * What the check reads from the grid.
 */
export interface CellInViewHost {
  rootDocument: Document;
  rowIndexMapper: CellInViewIndexMapper;
  columnIndexMapper: CellInViewIndexMapper;
  countRows(): number;
  countCols(): number;
  getCell(row: number, col: number, topmost?: boolean): HTMLTableCellElement | null;
  view: {
    getFirstPartiallyVisibleRow(): number | null;
    getLastPartiallyVisibleRow(): number | null;
    getFirstPartiallyVisibleColumn(): number | null;
    getLastPartiallyVisibleColumn(): number | null;
    countFixedRowsTop(): number;
    countFixedRowsBottom(): number;
    countFixedColumnsStart(): number;
    countFixedColumnsEnd(): number;
  };
}

/**
 * Returns whether a visual index sits in the part of an axis the viewport shows: in a frozen band, or between
 * the first and the last partially visible index of the scrolled part.
 *
 * @param {number} index The visual index.
 * @param {ViewAxisBand} band The axis.
 * @returns {boolean}
 */
export function isIndexInView(index: number, band: ViewAxisBand): boolean {
  if (index < band.fixedStart || index >= band.count - band.fixedEnd) {
    return true;
  }

  return band.first !== null && band.last !== null && index >= band.first && index <= band.last;
}

/**
 * Returns the cell element the grid renders now for a cell, or `null` when its row or column is hidden or not
 * rendered. The grid reuses its cell elements, so a cell is looked up again on every call, never kept.
 *
 * @param {CellInViewHost} hot The Handsontable instance.
 * @param {PopupCell} cell The cell, by visual coordinates.
 * @returns {HTMLTableCellElement|null}
 */
export function getRenderedPopupCell(hot: CellInViewHost, cell: PopupCell): HTMLTableCellElement | null {
  if (hot.rowIndexMapper.getRenderableFromVisualIndex(cell.row) === null ||
      hot.columnIndexMapper.getRenderableFromVisualIndex(cell.col) === null) {
    return null;
  }

  return hot.getCell(cell.row, cell.col, true);
}

/**
 * Returns the cell a popup stands at under its hidden-cell rule: the cell itself under `close`, and under
 * `anchor` the nearest visible cell before it on each axis whose index is hidden. An axis with no visible index
 * before the cell anchors at its first visible index, the grid's start, as the comment's `showAtCell()` does.
 * Returns `null` when an axis has no visible index at all.
 *
 * @param {CellInViewHost} hot The Handsontable instance.
 * @param {PopupCell} cell The cell, by visual coordinates.
 * @param {PopupHiddenCellRule} rule The popup's hidden-cell rule.
 * @returns {PopupCell|null}
 */
export function resolvePopupAnchorCell(hot: CellInViewHost, cell: PopupCell, rule: PopupHiddenCellRule):
  PopupCell | null {
  if (rule === 'close') {
    return cell;
  }

  const row = hot.rowIndexMapper.getNearestNotHiddenIndex(cell.row, -1, true);
  const col = hot.columnIndexMapper.getNearestNotHiddenIndex(cell.col, -1, true);

  return row === null || col === null ? null : { row, col };
}

/**
 * Checks whether a cell is rendered and in the part of both axes the grid's viewport shows. A scroll of the
 * window does not change the answer.
 *
 * @param {CellInViewHost} hot The Handsontable instance.
 * @param {PopupCell} cell The cell, by visual coordinates.
 * @returns {boolean}
 */
export function isPopupCellInGridView(hot: CellInViewHost, cell: PopupCell): boolean {
  if (!getRenderedPopupCell(hot, cell)) {
    return false;
  }

  const { view } = hot;

  return isIndexInView(cell.row, {
    first: view.getFirstPartiallyVisibleRow(),
    last: view.getLastPartiallyVisibleRow(),
    fixedStart: view.countFixedRowsTop(),
    fixedEnd: view.countFixedRowsBottom(),
    count: hot.countRows(),
  }) && isIndexInView(cell.col, {
    first: view.getFirstPartiallyVisibleColumn(),
    last: view.getLastPartiallyVisibleColumn(),
    fixedStart: view.countFixedColumnsStart(),
    fixedEnd: view.countFixedColumnsEnd(),
    count: hot.countCols(),
  });
}

/**
 * Checks whether a cell a popup is shown for is in the view: rendered, in the part of both axes the grid's
 * viewport shows, and inside the window's viewport. The shared scroll rule of the cell popups closes a popup the
 * selection or an edit opened once this answers `false`.
 *
 * @param {CellInViewHost} hot The Handsontable instance.
 * @param {PopupCell} cell The cell, by visual coordinates.
 * @returns {boolean}
 */
export function isPopupCellInView(hot: CellInViewHost, cell: PopupCell): boolean {
  if (!isPopupCellInGridView(hot, cell)) {
    return false;
  }

  const rect = getRenderedPopupCell(hot, cell)!.getBoundingClientRect();
  const { documentElement } = hot.rootDocument;

  return rect.bottom > 0 && rect.right > 0 &&
    rect.top < documentElement.clientHeight && rect.left < documentElement.clientWidth;
}
