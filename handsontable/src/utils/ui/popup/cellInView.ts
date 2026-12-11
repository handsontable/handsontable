import { getScrollbarWidth } from '../../../helpers/dom/element';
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
 * One axis of the grid's viewport with the bounds of the scrolled part it shows whole, and whether the cell
 * checked on it is larger than the room the scrolled part has, so it can never be shown whole.
 */
export interface WholeViewAxisBand extends ViewAxisBand {
  fullyFirst: number | null;
  fullyLast: number | null;
  oversized: boolean;
}

/**
 * What the check reads from the grid.
 */
interface CellInViewHost {
  rootDocument: Document;
  rowIndexMapper: { getRenderableFromVisualIndex(index: number): number | null };
  columnIndexMapper: { getRenderableFromVisualIndex(index: number): number | null };
  countRows(): number;
  countCols(): number;
  getCell(row: number, col: number, topmost?: boolean): HTMLTableCellElement | null;
  view: {
    getFirstPartiallyVisibleRow(): number | null;
    getLastPartiallyVisibleRow(): number | null;
    getFirstPartiallyVisibleColumn(): number | null;
    getLastPartiallyVisibleColumn(): number | null;
    getFirstFullyVisibleRow(): number | null;
    getLastFullyVisibleRow(): number | null;
    getFirstFullyVisibleColumn(): number | null;
    getLastFullyVisibleColumn(): number | null;
    getViewportHeight(): number;
    getViewportWidth(): number;
    hasHorizontalScroll(): boolean;
    hasVerticalScroll(): boolean;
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
 * Returns whether a visual index sits whole in the part of an axis the viewport shows: in a frozen band, or
 * between the first and the last fully visible index of the scrolled part. A header or a frozen band covers part
 * of an index outside those bounds. An index larger than the room of the scrolled part (`oversized`) is never
 * shown whole, so it counts as in view between the partially visible bounds, as `isIndexInView()` counts it.
 *
 * @param {number} index The visual index.
 * @param {WholeViewAxisBand} band The axis.
 * @returns {boolean}
 */
export function isIndexWhollyInView(index: number, band: WholeViewAxisBand): boolean {
  if (band.oversized) {
    return isIndexInView(index, band);
  }

  if (index < band.fixedStart || index >= band.count - band.fixedEnd) {
    return true;
  }

  return band.fullyFirst !== null && band.fullyLast !== null &&
    index >= band.fullyFirst && index <= band.fullyLast;
}

/**
 * Sums the sizes of the rendered cells of a frozen band on one axis, measured on the line of the checked cell.
 * A hidden or unrendered cell adds nothing.
 *
 * @param {CellInViewHost} hot The Handsontable instance.
 * @param {number[]} indexes The visual indexes of the band.
 * @param {Function} toCell Turns an index of the band into a cell on the checked cell's line.
 * @param {'height'|'width'} size The size to read.
 * @returns {number}
 */
function measureFrozenBand(
  hot: CellInViewHost,
  indexes: number[],
  toCell: (index: number) => PopupCell,
  size: 'height' | 'width',
): number {
  return indexes.reduce((sum, index) => {
    const TD = getRenderedPopupCell(hot, toCell(index));

    return sum + (TD ? TD.getBoundingClientRect()[size] : 0);
  }, 0);
}

/**
 * Lists the visual indexes of the two frozen bands of an axis.
 *
 * @param {number} fixedStart The size of the start band.
 * @param {number} fixedEnd The size of the end band.
 * @param {number} count The number of indexes of the axis.
 * @returns {number[]}
 */
function listFrozenIndexes(fixedStart: number, fixedEnd: number, count: number): number[] {
  const indexes: number[] = [];

  for (let index = 0; index < Math.min(fixedStart, count); index++) {
    indexes.push(index);
  }

  for (let index = Math.max(count - fixedEnd, fixedStart); index < count; index++) {
    indexes.push(index);
  }

  return indexes;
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
 * Checks whether a cell is rendered and in the part of both axes the grid's viewport shows, whole or in part. A
 * scroll of the window does not change the answer.
 *
 * @param {CellInViewHost} hot The Handsontable instance.
 * @param {PopupCell} cell The cell, by visual coordinates.
 * @returns {boolean}
 */
export function isPopupCellPartlyInGridView(hot: CellInViewHost, cell: PopupCell): boolean {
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
 * Checks whether a cell is rendered and whole in the part of both axes the grid's viewport shows: a cell a column
 * header, a row header, or a frozen row or column partly covers is not. A frozen cell is always in view, since it
 * cannot slide under a header. On an axis where the cell is larger than the room of the scrolled part (the
 * viewport less the frozen bands and the scrollbar), it can never be shown whole, so it counts as in view while
 * any part of it is. A scroll of the window does not change the answer.
 *
 * @param {CellInViewHost} hot The Handsontable instance.
 * @param {PopupCell} cell The cell, by visual coordinates.
 * @returns {boolean}
 */
export function isPopupCellInGridView(hot: CellInViewHost, cell: PopupCell): boolean {
  const TD = getRenderedPopupCell(hot, cell);

  if (!TD) {
    return false;
  }

  const { view } = hot;
  const rect = TD.getBoundingClientRect();
  const rowCount = hot.countRows();
  const colCount = hot.countCols();
  const fixedTop = view.countFixedRowsTop();
  const fixedBottom = view.countFixedRowsBottom();
  const fixedStart = view.countFixedColumnsStart();
  const fixedEnd = view.countFixedColumnsEnd();
  const scrollbar = (hasScroll: boolean) => (hasScroll ? getScrollbarWidth(hot.rootDocument) : 0);
  const rowRoom = view.getViewportHeight() - scrollbar(view.hasHorizontalScroll()) - measureFrozenBand(
    hot, listFrozenIndexes(fixedTop, fixedBottom, rowCount), row => ({ row, col: cell.col }), 'height');
  const colRoom = view.getViewportWidth() - scrollbar(view.hasVerticalScroll()) - measureFrozenBand(
    hot, listFrozenIndexes(fixedStart, fixedEnd, colCount), col => ({ row: cell.row, col }), 'width');

  return isIndexWhollyInView(cell.row, {
    first: view.getFirstPartiallyVisibleRow(),
    last: view.getLastPartiallyVisibleRow(),
    fullyFirst: view.getFirstFullyVisibleRow(),
    fullyLast: view.getLastFullyVisibleRow(),
    fixedStart: fixedTop,
    fixedEnd: fixedBottom,
    count: rowCount,
    oversized: rect.height > rowRoom,
  }) && isIndexWhollyInView(cell.col, {
    first: view.getFirstPartiallyVisibleColumn(),
    last: view.getLastPartiallyVisibleColumn(),
    fullyFirst: view.getFirstFullyVisibleColumn(),
    fullyLast: view.getLastFullyVisibleColumn(),
    fixedStart,
    fixedEnd,
    count: colCount,
    oversized: rect.width > colRoom,
  });
}

/**
 * Checks whether a cell a popup is shown for is in the view: rendered, whole in the part of both axes the grid's
 * viewport shows (`isPopupCellInGridView()`), and inside the window's viewport. The shared scroll rule of the cell
 * popups hides a popup the selection or an edit opened while this answers `false`, and shows it again once it
 * answers `true`.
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
