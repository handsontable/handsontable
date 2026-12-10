import { A11Y_HIDDEN, A11Y_OWNS } from '../../../../helpers/a11y';
import {
  CLONE_BOTTOM,
  CLONE_BOTTOM_INLINE_END_CORNER,
  CLONE_BOTTOM_INLINE_START_CORNER,
  CLONE_INLINE_END,
  CLONE_INLINE_START,
  CLONE_TOP,
  CLONE_TOP_INLINE_END_CORNER,
  CLONE_TOP_INLINE_START_CORNER,
} from './constants';
import { MASTER_TABLE, resolveOwningOverlay } from './overlayOwnership';
import { takeAttached } from '../utils/attachedRows';
import type { OverlayOwnershipLayout } from './overlayOwnership';

const [HIDDEN, HIDDEN_VALUE] = A11Y_HIDDEN();
const OWNS = A11Y_OWNS('')[0];

/**
 * The band of rows a table draws: the frozen top rows (with the column headers), the frozen bottom rows, or
 * the rows between.
 */
export type RowBand = 'top' | 'middle' | 'bottom';

/**
 * The segment of columns a table owns: the frozen start columns (with the row headers), the frozen end
 * columns, or the columns between.
 */
export type ColumnSegment = 'start' | 'main' | 'end';

const ROW_BANDS: Readonly<Record<string, RowBand>> = {
  [CLONE_TOP]: 'top',
  [CLONE_TOP_INLINE_START_CORNER]: 'top',
  [CLONE_TOP_INLINE_END_CORNER]: 'top',
  [CLONE_BOTTOM]: 'bottom',
  [CLONE_BOTTOM_INLINE_START_CORNER]: 'bottom',
  [CLONE_BOTTOM_INLINE_END_CORNER]: 'bottom',
  [CLONE_INLINE_START]: 'middle',
  [CLONE_INLINE_END]: 'middle',
  [MASTER_TABLE]: 'middle',
};
const COLUMN_SEGMENTS: Readonly<Record<string, ColumnSegment>> = {
  [CLONE_INLINE_START]: 'start',
  [CLONE_TOP_INLINE_START_CORNER]: 'start',
  [CLONE_BOTTOM_INLINE_START_CORNER]: 'start',
  [CLONE_INLINE_END]: 'end',
  [CLONE_TOP_INLINE_END_CORNER]: 'end',
  [CLONE_BOTTOM_INLINE_END_CORNER]: 'end',
  [CLONE_TOP]: 'main',
  [CLONE_BOTTOM]: 'main',
  [MASTER_TABLE]: 'main',
};
// The tables of each row band, in reading order: from the inline start to the inline end.
const BAND_TABLES: Readonly<Record<RowBand, readonly string[]>> = {
  top: [CLONE_TOP_INLINE_START_CORNER, CLONE_TOP, CLONE_TOP_INLINE_END_CORNER],
  middle: [CLONE_INLINE_START, MASTER_TABLE, CLONE_INLINE_END],
  bottom: [CLONE_BOTTOM_INLINE_START_CORNER, CLONE_BOTTOM, CLONE_BOTTOM_INLINE_END_CORNER],
};
// The head sections the stylesheet hides (`visibility: hidden`): they are not in the accessibility tree.
const HIDDEN_HEADS: ReadonlySet<string> = new Set([MASTER_TABLE, CLONE_INLINE_START, CLONE_INLINE_END]);
// A cell of the section itself that spans rows or columns.
const OWN_SPANNING_CELL = ':scope > tr > td[rowspan], :scope > tr > td[colspan]';
// A cell of the row itself that spans rows or columns.
const OWN_SPANNING_CELL_OF_ROW = ':scope > td[rowspan], :scope > td[colspan]';

/**
 * The cells this module hid from assistive technology. The renderers keep the attribute on them
 * (`isHiddenByAriaTree`), and the pass removes it only from a cell that is in the set, so an `aria-hidden` a
 * cell renderer wrote itself is neither kept across a repaint nor removed by the pass.
 */
const hiddenCells = new WeakSet<Element>();
// For a header part the pass hid, the part it left exposed for the same header (`getExposedCopy`).
const exposedHeaderCopies = new WeakMap<Element, Element>();
// The cells each row was last given (`aria-owns`) with the ids they were listed under, so an unchanged list
// costs no id lookup, no string and no DOM write.
const ownedByRow = new WeakMap<Element, OwnedCells>();
// The ids this module gave to cells, per element: a cell keeps its id while its element lives.
const cellIds = new WeakMap<Element, string>();
let cellIdSequence = 0;

/**
 * The frozen layout with the number of row header columns: what decides which table owns a cell and which
 * table's row stands for a grid row.
 */
export interface AriaTreeLayout extends OverlayOwnershipLayout {
  rowHeadersCount: number;
}

/**
 * The table of an overlay (or the master table), as the pass reads it.
 */
export interface AriaCellsTable {
  name: string;
  THEAD: HTMLElement | null;
  TBODY: HTMLElement | null;
  rowFilter: { renderedToSource(index: number): number } | null;
  columnFilter: { renderedToSource(index: number): number } | null;
  /**
   * Returns the body rows that hold cells, with their grid rows, while the body holds more than the
   * rendered band (the husks of a row hold, a row kept for the focus); `null` when the body's children
   * are the band.
   */
  getTreeRows?(): Array<{ row: HTMLElement, gridRow: number }> | null;
  /**
   * Returns the body rows that lost their cells since the last call (the rows that became husks of a row
   * hold), with their grid rows.
   */
  takeEmptiedRows?(): Array<{ row: HTMLElement, gridRow: number }>;
  /**
   * Returns the husk that stands for a grid row during a row hold, `null` when the body holds none for it.
   */
  getHuskRow?(gridRow: number): HTMLElement | null;
}

/**
 * Returns the band of rows the given table draws.
 *
 * @param {string} tableName The table's name: `master` or a clone type.
 * @returns {RowBand}
 */
export function getTableRowBand(tableName: string): RowBand {
  return ROW_BANDS[tableName] ?? 'middle';
}

/**
 * Returns the band a row belongs to. A column header (a negative row) belongs to the top band.
 *
 * @param {OverlayOwnershipLayout} layout The frozen layout.
 * @param {number} row The renderable row index, negative for a column header.
 * @returns {RowBand}
 */
export function getRowBand(layout: OverlayOwnershipLayout, row: number): RowBand {
  if (row < layout.fixedRowsTop) {
    return 'top';
  }

  return row < layout.totalRows && row >= layout.totalRows - layout.fixedRowsBottom ? 'bottom' : 'middle';
}

/**
 * Returns the column segment whose tables carry the grid's rows: their rows take the cells of the other
 * segments (`aria-owns`). The columns between the frozen ones lead whenever the grid has any, so the main
 * table's row stands for the grid row and most cells stay its natural children. The frozen start segment
 * leads only when every column not frozen at the end is frozen at the start (or there are none, and the
 * grid has row headers), and the end segment only when every column is a frozen end column.
 *
 * Firefox reads a cell's position and the table's size from the HTML table that holds the row standing
 * for the grid row, whatever `aria-owns` and `aria-colindex` say (measured with VoiceOver in Firefox 159,
 * and the same model reaches NVDA). With the row-header clone leading, that table has one column, so every
 * cell read as "column 1" ("cell, B 1" in NVDA). With the main table leading, the cells it draws read
 * their column.
 *
 * @param {AriaTreeLayout} layout The layout.
 * @returns {ColumnSegment}
 */
export function getLeadingSegment(layout: AriaTreeLayout): ColumnSegment {
  const fixedStart = Math.min(layout.fixedColumnsStart, layout.totalColumns);
  const fixedEnd = Math.min(layout.fixedColumnsEnd, layout.totalColumns - fixedStart);

  if (layout.totalColumns - fixedStart - fixedEnd > 0) {
    return 'main';
  }
  if (layout.rowHeadersCount > 0 || fixedStart > 0) {
    return 'start';
  }

  return 'end';
}

/**
 * Checks whether a table's row is the one that stands for the grid row in the accessibility tree: the table
 * draws the row's band (a frozen top row is a row of the top tables, not of the master, which draws a copy
 * of it underneath), and it belongs to the leading column segment (`getLeadingSegment`): with a column
 * between the frozen ones, the master, the top clone and the bottom clone.
 *
 * @param {string} tableName The table's name: `master` or a clone type.
 * @param {AriaTreeLayout} layout The layout.
 * @param {number} row The renderable row index, negative for a column header.
 * @returns {boolean}
 */
export function isGridRowOfTable(tableName: string, layout: AriaTreeLayout, row: number): boolean {
  return getTableRowBand(tableName) === getRowBand(layout, row) &&
    COLUMN_SEGMENTS[tableName] === getLeadingSegment(layout);
}

/**
 * Checks whether the pass hid the given cell. The renderers ask before they clear a recycled element's
 * accessibility attributes, so the attribute is not removed and written again on every paint.
 *
 * @param {Element} element The cell or header.
 * @returns {boolean}
 */
export function isHiddenByAriaTree(element: Element): boolean {
  return hiddenCells.has(element);
}

/**
 * Returns the copy of a cell that the pass left exposed: the cell itself, or, for a part of a column header
 * that spans columns across a freeze line (`readHeaderSpans`), the part that stands for the header. A body
 * cell's exposed copy is the topmost one (the table that owns the cell), but a header's is not always: the
 * part a frozen start corner draws is clamped to the frozen columns, and another table draws the header
 * wider. The focus goes to the exposed copy, so a screen reader never lands on a hidden one.
 *
 * @param {Element} element The cell or header.
 * @returns {Element}
 */
export function getExposedCopy(element: Element): Element {
  return exposedHeaderCopies.get(element) ?? element;
}

/**
 * Checks whether the given id is one the pass gave to this cell. The column header renderer asks before it
 * removes a header's id.
 *
 * @param {Element} element The cell or header.
 * @returns {boolean}
 */
export function hasAriaTreeId(element: Element): boolean {
  const id = cellIds.get(element);

  return id !== undefined && element.id === id;
}

/**
 * Hides a covered copy of a cell, or exposes the copy that owns it.
 *
 * @param {Element} cell The cell or header.
 * @param {boolean} isCovered Whether another table owns the cell.
 */
function syncHidden(cell: Element, isCovered: boolean): void {
  if (isCovered === hiddenCells.has(cell)) {
    return;
  }

  if (isCovered) {
    hiddenCells.add(cell);
    cell.setAttribute(HIDDEN, HIDDEN_VALUE);
  } else {
    hiddenCells.delete(cell);
    cell.removeAttribute(HIDDEN);
  }
}

/**
 * Checks whether an id a renderer wrote names this cell: a renderer paints every copy of a cell, so the
 * copies share the id, and a reference by id (`aria-owns`) resolves to the first of them in the document,
 * which can be a copy the pass hid.
 *
 * @param {Element} cell The cell or header.
 * @returns {boolean}
 */
function isFirstWithItsId(cell: Element): boolean {
  const root = cell.getRootNode() as Partial<Pick<Document, 'getElementById'>>;

  // A cell outside a document or a shadow root has no other copy to be mistaken for.
  return typeof root.getElementById !== 'function' || root.getElementById(cell.id) === cell;
}

/**
 * Returns the id of a cell, giving it one when it has none. An id a renderer wrote is kept and used while it
 * names this copy of the cell; a copy that shares its id with an earlier one gets the pass's own id.
 *
 * @param {Element} cell The cell or header.
 * @param {string} guid The grid's instance id.
 * @returns {string}
 */
function ensureCellId(cell: Element, guid: string): string {
  let id = cellIds.get(cell);

  if (cell.id === '' || (cell.id !== id && !isFirstWithItsId(cell))) {
    if (id === undefined) {
      cellIdSequence += 1;
      id = `${guid}-cell-${cellIdSequence}`;
      cellIds.set(cell, id);
    }
    cell.id = id;
  }

  return cell.id;
}

/**
 * The cells a row takes from the other tables, in column order, with the id each was listed under.
 */
interface OwnedCells {
  cells: Element[];
  ids: string[];
}

/**
 * Removes the list of cells the pass gave to a row.
 *
 * @param {Element} row The row.
 */
function dropOwned(row: Element): void {
  if (ownedByRow.delete(row)) {
    row.removeAttribute(OWNS);
  }
}

/**
 * One rendered row of one table: its element, and the cells of it the table owns, in column order.
 */
interface RowSlice {
  row: HTMLElement;
  ownCells: Element[];
}

/**
 * The block a cell belongs to: the coordinates of its first and of its last cell.
 */
export type CellBlock = [row: number, column: number, lastRow: number, lastColumn: number];

/**
 * Answers which block a cell belongs to, or `null` for a cell that belongs to none. The host knows (merged
 * cells); the engine only sees that some cell spans.
 */
export type BlockResolver = (row: number, column: number) => CellBlock | null;

/**
 * The rows and columns a table drew, as grid indexes.
 */
interface DrawnRange {
  firstRow: number;
  lastRow: number;
  firstColumn: number;
  lastColumn: number;
}

/**
 * Answers which column the header over a column starts in, on one header level (`0` is the level farthest
 * from the cells): the column itself for a header of one column and for the first column of a header that
 * spans columns. The host knows (nested headers); the engine sees only the part of a header each table draws,
 * and a part one column wide carries no `colspan`.
 */
export type HeaderStartResolver = (headerLevel: number, column: number) => number;

/**
 * The drawn part of a header that stands for it in the tree.
 */
interface ExposedHeaderPart {
  cell: Element;
  span: number;
  isOwned: boolean;
}

/**
 * The column headers the tables drew: the column each drawn header cell's header starts in, and the one
 * drawn part that stands for each header (`readHeaderSpans`).
 */
interface HeaderSpans {
  starts: Map<string, number>;
  exposed: Map<string, ExposedHeaderPart>;
}

/**
 * What a section is reconciled with: the layout and, for a grid that draws a spanning cell, the host's
 * answer for the blocks (kept per cell for the pass, see `readBlock`), what each table drew, and the
 * column headers the tables drew, for a host that answers where a header starts (`readHeaderSpans`).
 */
interface ReconcileContext {
  layout: AriaTreeLayout;
  getBlock: BlockResolver | null;
  blocks: Map<number, CellBlock | null>;
  headerSpans: HeaderSpans | null;
  drawnRanges: Map<string, DrawnRange | null>;
  tables: Map<string, AriaCellsTable>;
}

/**
 * Returns the rows and columns a table drew, or `null` for a table that drew no cell.
 *
 * @param {AriaCellsTable | undefined} table The table.
 * @param {number} rowHeadersCount The number of row header columns.
 * @returns {DrawnRange | null}
 */
function readDrawnRange(table: AriaCellsTable | undefined, rowHeadersCount: number): DrawnRange | null {
  const rows = table?.TBODY?.children;

  if (!table || !rows || rows.length === 0 || table.rowFilter === null || table.columnFilter === null) {
    return null;
  }

  const headers = COLUMN_SEGMENTS[table.name] === 'end' ? 0 : rowHeadersCount;
  const columns = rows[0].children.length - headers;

  if (columns <= 0) {
    return null;
  }

  return {
    firstRow: table.rowFilter.renderedToSource(0),
    lastRow: table.rowFilter.renderedToSource(rows.length - 1),
    firstColumn: table.columnFilter.renderedToSource(0),
    lastColumn: table.columnFilter.renderedToSource(columns - 1),
  };
}

/**
 * Checks whether a table drew any cell of a block.
 *
 * @param {string} tableName The table's name.
 * @param {CellBlock} block The block.
 * @param {ReconcileContext} context The layout, the block resolver, and what each table drew.
 * @returns {boolean}
 */
function drawsPartOfBlock(tableName: string, block: CellBlock, context: ReconcileContext): boolean {
  let range = context.drawnRanges.get(tableName);

  if (range === undefined) {
    range = readDrawnRange(context.tables.get(tableName), context.layout.rowHeadersCount);
    context.drawnRanges.set(tableName, range);
  }

  return range !== null &&
    block[0] <= range.lastRow && block[2] >= range.firstRow &&
    block[1] <= range.lastColumn && block[3] >= range.firstColumn;
}

/**
 * Returns the block a cell belongs to, asking the host once per cell in a pass. Up to four tables draw a
 * frozen cell, and each answer costs the host its index translations and a hook run.
 *
 * @param {number} gridRow The cell's grid row.
 * @param {number} gridColumn The cell's grid column.
 * @param {ReconcileContext} context The layout, the block resolver, and what each table drew.
 * @returns {CellBlock | null}
 */
function readBlock(gridRow: number, gridColumn: number, context: ReconcileContext): CellBlock | null {
  if (context.getBlock === null || gridRow < 0 || gridColumn < 0) {
    return null;
  }

  const key = (gridRow * context.layout.totalColumns) + gridColumn;
  let block = context.blocks.get(key);

  if (block === undefined) {
    block = context.getBlock(gridRow, gridColumn);
    context.blocks.set(key, block);
  }

  return block;
}

/**
 * Reads the column headers the three top tables drew and picks, for each header, the one drawn part that
 * stands for it. A header that spans columns across a freeze line (a nested header) is drawn in parts, as a
 * merged block is: each table draws the columns of it that the table renders, as a header cell of its own,
 * and a part one column wide looks like any other header. So the host is asked where the header over each
 * drawn cell starts, and the cells that share a start are one header. In a table, the first of them is the
 * part the table draws (it carries the `colspan`), and the rest are the columns that part spans.
 *
 * The part that stands for the header is the widest one. Chromium places the cells of a row by counting
 * each cell's own `colspan`, and ignores `aria-colspan` on a native cell, so a part narrower than the
 * header shifts every header after it in the row onto the wrong column. The frozen start corner clamps its
 * part to the frozen columns, and the top table draws the same header as wide as it renders it. Between
 * parts of one width, the part whose table owns its first column wins, and then the first in column order.
 *
 * @param {Map<string, AriaCellsTable>} tables The tables, by name.
 * @param {AriaTreeLayout} layout The layout.
 * @param {number} columnHeadersCount The number of column header rows.
 * @param {HeaderStartResolver} getHeaderStart Answers which column the header over a column starts in.
 * @returns {HeaderSpans}
 */
function readHeaderSpans(
  tables: Map<string, AriaCellsTable>, layout: AriaTreeLayout, columnHeadersCount: number,
  getHeaderStart: HeaderStartResolver,
): HeaderSpans {
  const starts = new Map<string, number>();
  const exposed = new Map<string, ExposedHeaderPart>();

  BAND_TABLES.top.forEach((tableName) => {
    const table = tables.get(tableName);

    if (!table?.THEAD || table.columnFilter === null) {
      return;
    }

    const headers = COLUMN_SEGMENTS[tableName] === 'end' ? 0 : layout.rowHeadersCount;

    Array.from(table.THEAD.children).forEach((row, headerLevel) => {
      const gridRow = headerLevel - columnHeadersCount;
      let previousStart: number | null = null;

      for (let cellIndex = headers; cellIndex < row.children.length; cellIndex++) {
        const cell = row.children[cellIndex] as HTMLTableCellElement;
        const gridColumn = table.columnFilter!.renderedToSource(cellIndex - headers);
        const cellKey = `${gridRow}:${gridColumn}`;
        let start = starts.get(cellKey);

        if (start === undefined) {
          start = getHeaderStart(headerLevel, gridColumn);
          starts.set(cellKey, start);
        }

        // A cell after a part of the same header, in the same table, is a column that part spans.
        if (start !== previousStart) {
          const headerKey = `${gridRow}:${start}`;
          const current = exposed.get(headerKey);
          const part: ExposedHeaderPart = {
            cell,
            span: cell.colSpan,
            isOwned: resolveOwningOverlay(layout, gridRow, gridColumn) === tableName,
          };

          if (
            current === undefined || part.span > current.span ||
            (part.span === current.span && part.isOwned && !current.isOwned)
          ) {
            exposed.set(headerKey, part);
          }
        }

        previousStart = start;
      }
    });
  });

  return { starts, exposed };
}

/**
 * Returns the part that stands for the header a header cell belongs to: the cell itself when it is that
 * part, or another cell, of which this one is a copy, however much of the header this table draws. Returns
 * `null` for a body cell and for a grid whose host does not answer where headers start.
 *
 * @param {Element} cell The header cell.
 * @param {number} gridRow The header's row, negative.
 * @param {number} gridColumn The header's column.
 * @param {ReconcileContext} context The layout and the column headers the tables drew.
 * @returns {Element | null}
 */
function findExposedHeaderPart(
  cell: Element, gridRow: number, gridColumn: number, context: ReconcileContext,
): Element | null {
  const { headerSpans } = context;

  if (headerSpans === null || gridRow >= 0 || gridColumn < 0) {
    return null;
  }

  const start = headerSpans.starts.get(`${gridRow}:${gridColumn}`);

  return (start === undefined ? undefined : headerSpans.exposed.get(`${gridRow}:${start}`)?.cell) ?? null;
}

/**
 * Checks whether a table's copy of a cell is covered: another table owns the cell. A cell of a block (merged
 * cells) is judged by the block's first cell, because a block that crosses a freeze line is drawn in slices:
 * the table that holds the block's first cell owns the whole block, and a slice another table draws (the
 * frozen bottom rows' part of it, which can be a plain 1 by 1 cell) is a copy of the same cell. That holds
 * while the owning table draws some part of the block. When it draws none (the block starts in rows scrolled
 * out of the master, and reaches into the frozen bottom rows), the slice is the only copy on screen and is
 * judged as a cell of its own. A header that spans columns across a freeze line follows its own rule: the
 * widest drawn part stands for it, and every other part is a copy (`readHeaderSpans`).
 *
 * @param {Element} cell The table's copy of the cell.
 * @param {string} tableName The table's name.
 * @param {number} gridRow The cell's grid row.
 * @param {number} gridColumn The cell's grid column.
 * @param {ReconcileContext} context The layout, the block resolver, and what each table drew.
 * @returns {boolean}
 */
function isCoveredCopy(
  cell: Element, tableName: string, gridRow: number, gridColumn: number, context: ReconcileContext,
): boolean {
  const { layout } = context;
  const exposedPart = findExposedHeaderPart(cell, gridRow, gridColumn, context);

  if (exposedPart !== null && exposedPart !== cell) {
    exposedHeaderCopies.set(cell, exposedPart);

    return true;
  }

  exposedHeaderCopies.delete(cell);

  // The part that stands for a header is exposed whichever table owns its first column (`readHeaderSpans`).
  if (exposedPart === cell) {
    return false;
  }

  const block = readBlock(gridRow, gridColumn, context);

  if (block !== null) {
    const blockOwner = resolveOwningOverlay(layout, block[0], block[1]);

    if (blockOwner === tableName) {
      return false;
    }

    if (drawsPartOfBlock(blockOwner, block, context)) {
      return true;
    }
  }

  return resolveOwningOverlay(layout, gridRow, gridColumn) !== tableName;
}

/**
 * Walks the rows of one section, hides the cells another table owns, and returns the rows by their grid
 * row index.
 *
 * @param {AriaCellsTable} table The table.
 * @param {HTMLElement} section The THEAD or TBODY element.
 * @param {ReconcileContext} context The layout, the block resolver, and what each table drew.
 * @param {Function} toGridRow Maps a row's index in the section to the grid row index.
 * @returns {Map<number, RowSlice>}
 */
function reconcileSection(
  table: AriaCellsTable, section: HTMLElement, context: ReconcileContext, toGridRow: (index: number) => number,
): Map<number, RowSlice> {
  const { layout } = context;
  const slices = new Map<number, RowSlice>();
  const treeRows = section === table.TBODY ? table.getTreeRows?.() ?? null : null;
  const rows = section.children;
  const rowsCount = treeRows === null ? rows.length : treeRows.length;
  const { rowHeadersCount } = layout;
  const hasRowHeaders = COLUMN_SEGMENTS[table.name] !== 'end';

  for (let rowIndex = 0; rowIndex < rowsCount; rowIndex++) {
    const row = treeRows === null ? rows[rowIndex] as HTMLElement : treeRows[rowIndex].row;
    const gridRow = treeRows === null ? toGridRow(rowIndex) : treeRows[rowIndex].gridRow;
    const cells = row.children;
    const headers = hasRowHeaders ? Math.min(rowHeadersCount, cells.length) : 0;
    const ownCells: Element[] = [];

    for (let cellIndex = 0; cellIndex < cells.length; cellIndex++) {
      const cell = cells[cellIndex] as HTMLTableCellElement;
      const gridColumn = cellIndex < headers
        ? cellIndex - headers
        : table.columnFilter!.renderedToSource(cellIndex - headers);
      // The master's own row headers are hidden by the stylesheet, as its head section is.
      const isOutOfTree = table.name === MASTER_TABLE && cellIndex < headers;

      if (!isOutOfTree) {
        const isCovered = isCoveredCopy(cell, table.name, gridRow, gridColumn, context);

        syncHidden(cell, isCovered);

        // A cell a block covers is not displayed (`display: none`), so no row lists it. Only such a cell
        // carries an inline style here, and reading `style` on a cell without one makes the browser create
        // a style declaration that lives as long as the pooled element.
        if (!isCovered && (!cell.hasAttribute('style') || cell.style.display !== 'none')) {
          ownCells.push(cell);
        }
      }
    }

    slices.set(gridRow, { row, ownCells });
  }

  return slices;
}

/**
 * The cells a grid row lists, and whether a renderer put one of its rows into a table since the last pass.
 */
interface BandRow {
  owned: Element[][];
  wasAttached: boolean;
}

/**
 * Reads what the row of the leading table lists for one grid row: its own cells and the cells the other
 * tables of the band own, in reading order. The record of an attached row is taken from every table's row.
 *
 * @param {Array<Map<number, RowSlice> | undefined>} tables The rows of the band's tables, in reading order.
 * @param {number} leading The index of the leading table.
 * @param {number} gridRow The grid row.
 * @returns {BandRow}
 */
function readBandRow(tables: Array<Map<number, RowSlice> | undefined>, leading: number, gridRow: number): BandRow {
  const lists: Element[][] = [];
  let takesCells = false;
  let wasAttached = false;

  // The tables stand in reading order, so their order is the column order whichever of them leads. The
  // row's own cells are listed too: WebKit drops the natural children of a row that owns others
  // (measured in WebKit 18.2), and a full list reads the same in Chromium and Firefox.
  for (let index = 0; index < tables.length; index++) {
    const slice = tables[index]?.get(gridRow);

    if (slice !== undefined) {
      wasAttached = takeAttached(slice.row) || wasAttached;

      if (slice.ownCells.length > 0) {
        lists.push(slice.ownCells);
        takesCells = takesCells || index !== leading;
      }
    }
  }

  // A row that takes no cell from another table needs no list.
  return { owned: takesCells ? lists : [], wasAttached };
}

/**
 * Joins the rows of one band: the row of the leading table takes the cells the other tables of the band own.
 *
 * A list is written when it changed, and written again, unchanged, when a renderer put the row or the row
 * of a listed cell into a table since the last pass (`noteAttached`): assistive technology resolves the
 * list when the attribute is written, and it does not resolve it again for an element that left its place
 * and came back. A pass over rows that no renderer attached writes nothing. The record of a row that stands
 * for no grid row is dropped here too, so it cannot make a later pass write.
 *
 * @param {Array<Map<number, RowSlice> | undefined>} tables The rows of the band's tables, in reading order.
 * @param {number} leading The index of the leading table.
 * @param {string} guid The grid's instance id.
 */
function joinBandRows(tables: Array<Map<number, RowSlice> | undefined>, leading: number, guid: string): void {
  tables[leading]?.forEach((slice, gridRow) => {
    const { owned, wasAttached } = readBandRow(tables, leading, gridRow);

    if (wasAttached || !isOwnedListCurrent(slice.row, owned)) {
      writeOwned(slice.row, owned, guid, wasAttached);
    }
  });

  tables.forEach((rows, index) => {
    if (index !== leading) {
      // A row that does not stand for a grid row takes no cells.
      rows?.forEach((slice) => {
        dropOwned(slice.row);
        takeAttached(slice.row);
      });
    }
  });
}

/**
 * Joins the rows that became husks of a row hold since the last pass. A husk is not among the rows a table
 * lists (`getTreeRows`), so it is joined here, once, when it loses its cells: the husk of the leading table
 * stays the grid row and takes the cells the husks of the other tables keep (the inline-start clone's husk
 * keeps its row headers), and no other husk lists a cell.
 *
 * @param {Array<AriaCellsTable | undefined>} tables The tables of the band, in reading order.
 * @param {number} leading The index of the leading table.
 * @param {string} guid The grid's instance id.
 */
function joinEmptiedRows(tables: Array<AriaCellsTable | undefined>, leading: number, guid: string): void {
  const emptied = new Map<number, HTMLElement | null>();

  tables.forEach((table, index) => {
    table?.takeEmptiedRows?.().forEach(({ row, gridRow }) => {
      if (index === leading) {
        emptied.set(gridRow, row);

      } else {
        dropOwned(row);
        emptied.set(gridRow, emptied.get(gridRow) ?? null);
      }
    });
  });

  emptied.forEach((emptiedRow, gridRow) => {
    const husk = emptiedRow ?? tables[leading]?.getHuskRow?.(gridRow) ?? null;

    if (husk !== null) {
      takeAttached(husk);
      writeOwned(husk, readKeptHuskCells(tables, leading, gridRow), guid, true);
    }
  });
}

/**
 * Returns the cells the husks of the tables beside the leading one keep for a grid row, per table, in
 * reading order.
 *
 * @param {Array<AriaCellsTable | undefined>} tables The tables of the band, in reading order.
 * @param {number} leading The index of the leading table.
 * @param {number} gridRow The grid row.
 * @returns {Element[][]}
 */
function readKeptHuskCells(tables: Array<AriaCellsTable | undefined>, leading: number, gridRow: number): Element[][] {
  const kept: Element[][] = [];

  tables.forEach((table, index) => {
    const husk = index === leading ? null : table?.getHuskRow?.(gridRow) ?? null;
    const cells = husk === null ? [] : Array.from(husk.children).filter(cell => !hiddenCells.has(cell));

    if (cells.length > 0) {
      kept.push(cells);
    }
  });

  return kept;
}

/**
 * Checks whether a row already lists exactly the given cells, each under the id it still carries. On a draw
 * that changed nothing (the common one) this is all the pass does for a row: no id is looked up and no
 * string is built.
 *
 * @param {Element} row The row.
 * @param {Element[][]} others The cells the row takes, per table, in reading order.
 * @returns {boolean}
 */
function isOwnedListCurrent(row: Element, others: Element[][]): boolean {
  const previous = ownedByRow.get(row);
  let count = 0;

  for (let index = 0; index < others.length; index++) {
    const cells = others[index];

    if (previous === undefined) {
      return false;
    }

    for (let cellIndex = 0; cellIndex < cells.length; cellIndex++) {
      const cell = cells[cellIndex];

      if (previous.cells[count] !== cell || previous.ids[count] !== cell.id) {
        return false;
      }
      // An id a renderer wrote can be taken by a copy drawn earlier in the document after the list was
      // written (the master renders the row again on a scroll back), and the reference then resolves there.
      if (cellIds.get(cell) !== cell.id && !isFirstWithItsId(cell)) {
        return false;
      }
      count += 1;
    }
  }

  return previous === undefined || previous.cells.length === count;
}

/**
 * Writes the list of cells a row takes from the other tables, or removes a list the pass wrote.
 *
 * @param {Element} row The row.
 * @param {Element[][]} others The cells the row takes, per table, in reading order.
 * @param {string} guid The grid's instance id.
 * @param {boolean} [rewrite] Whether to write the list again when it did not change: the attribute is
 * removed and set in the same step, which makes assistive technology resolve the list again.
 */
function writeOwned(row: Element, others: Element[][], guid: string, rewrite = false): void {
  const cells = others.flat();

  if (cells.length === 0) {
    dropOwned(row);

    return;
  }

  const ids = cells.map(cell => ensureCellId(cell, guid));
  const owned = ids.join(' ');

  ownedByRow.set(row, { cells, ids });

  // A renderer that writes its own id on every paint changes the ids back and forth, not the list.
  if (row.getAttribute(OWNS) !== owned) {
    row.setAttribute(OWNS, owned);

  } else if (rewrite) {
    row.removeAttribute(OWNS);
    row.setAttribute(OWNS, owned);
  }
}

/**
 * Tells whether the body of a table draws a cell of its own that spans rows or columns.
 *
 * A selector query on the body visits every descendant of the body. While the body holds more than
 * the rendered band (the husks of a row hold), that is every husk, on every draw. The rows that hold
 * cells are then asked one by one, so the cost follows the band and not the husks.
 *
 * @param {AriaCellsTable} table The table.
 * @returns {boolean}
 */
export function drawsSpanningCell(table: AriaCellsTable): boolean {
  if (!table.TBODY) {
    return false;
  }

  const treeRows = table.getTreeRows?.() ?? null;

  if (treeRows === null) {
    return table.TBODY.querySelector(OWN_SPANNING_CELL) !== null;
  }

  return treeRows.some(({ row }) => row.querySelector(OWN_SPANNING_CELL_OF_ROW) !== null);
}

/**
 * Makes the grid one tree of rows for assistive technology, after every table was drawn.
 *
 * A cell can be drawn by up to four tables at once (the master and the overlay clones over it). The pass
 * leaves exactly one copy of each cell exposed: the one in the table that owns it, which is the copy the
 * user sees and the one that takes the focus (`resolveOwningOverlay`); every other copy gets `aria-hidden`.
 * It then joins each grid row, whose cells are spread over up to three tables, into one row: the row of the
 * leading table (`isGridRowOfTable`, which the row renderers use to give it the `row` role; the master and
 * the top and bottom clones whenever a column stands between the frozen ones, `getLeadingSegment`) takes the
 * cells the other tables own (`aria-owns`, in column order: row headers, frozen start columns, the columns
 * between, frozen end columns).
 *
 * The pass is the only writer of both attributes, and it runs for every rendered row whatever the cell
 * renderers painted: a cell that kept its content (`renderMode: 'onChange'`) can still change its owner,
 * when a row is added under frozen bottom rows or a column is frozen.
 *
 * @param {AriaCellsTable[]} tables The master table and the overlay clones' tables, in any order.
 * @param {AriaTreeLayout} layout The layout.
 * @param {number} columnHeadersCount The number of column header rows.
 * @param {string} guid The grid's instance id, which makes the cells' ids unique on a page.
 * @param {BlockResolver} [getBlock] Answers which block a cell belongs to.
 * @param {HeaderStartResolver} [getHeaderStart] Answers which column the header over a column starts in.
 */
export function reconcileAriaCells(
  tables: AriaCellsTable[], layout: AriaTreeLayout, columnHeadersCount: number, guid: string,
  getBlock: BlockResolver | null = null, getHeaderStart: HeaderStartResolver | null = null,
): void {
  // The host is asked about blocks only when a body draws a spanning cell: one question per cell per draw is
  // a cost a grid without merged cells should not pay. Only the body's own cells count, not a table a cell
  // renderer drew inside one of them (a nested grid with merged cells).
  const drawsBlocks = getBlock !== null && tables.some(drawsSpanningCell);
  const byName = new Map(tables.map(table => [table.name, table]));
  const context: ReconcileContext = {
    layout,
    getBlock: drawsBlocks ? getBlock : null,
    blocks: new Map(),
    headerSpans: getHeaderStart === null
      ? null
      : readHeaderSpans(byName, layout, columnHeadersCount, getHeaderStart),
    drawnRanges: new Map(),
    tables: byName,
  };
  const leading = ['start', 'main', 'end'].indexOf(getLeadingSegment(layout));

  (Object.keys(BAND_TABLES) as RowBand[]).forEach((band) => {
    const heads: Array<Map<number, RowSlice> | undefined> = [];
    const bodies: Array<Map<number, RowSlice> | undefined> = [];
    const bandTables = BAND_TABLES[band].map(tableName => byName.get(tableName));

    joinEmptiedRows(bandTables, leading, guid);

    bandTables.forEach((table, tableIndex) => {
      const tableName = BAND_TABLES[band][tableIndex];
      const isDrawn = table !== undefined && table.columnFilter !== null && table.rowFilter !== null;

      heads.push(isDrawn && table.THEAD && !HIDDEN_HEADS.has(tableName)
        ? reconcileSection(table, table.THEAD, context, index => index - columnHeadersCount)
        : undefined);
      bodies.push(isDrawn && table.TBODY
        ? reconcileSection(table, table.TBODY, context, index => table.rowFilter!.renderedToSource(index))
        : undefined);
    });

    joinBandRows(heads, leading, guid);
    joinBandRows(bodies, leading, guid);
  });
}

/**
 * The settings the layout is read from.
 */
interface AriaTreeSettings {
  getSetting(key: string, ...args: unknown[]): unknown;
}

/**
 * Reads the layout the single tree is built from, or returns `null` for a grid that keeps the tables apart:
 * one that writes no accessibility attributes, or one with no instance id to build the cells' ids from (a
 * Walkontable used on its own).
 *
 * @param {AriaTreeSettings} wtSettings The settings.
 * @returns {AriaTreeLayout | null}
 */
export function readAriaTreeLayout(wtSettings: AriaTreeSettings): AriaTreeLayout | null {
  if (!wtSettings.getSetting('ariaTags') || !wtSettings.getSetting('guid')) {
    return null;
  }

  return {
    totalRows: wtSettings.getSetting('totalRows') as number,
    totalColumns: wtSettings.getSetting('totalColumns') as number,
    fixedRowsTop: wtSettings.getSetting('fixedRowsTop') as number,
    fixedRowsBottom: wtSettings.getSetting('fixedRowsBottom') as number,
    fixedColumnsStart: wtSettings.getSetting('fixedColumnsStart') as number,
    fixedColumnsEnd: wtSettings.getSetting('fixedColumnsEnd') as number,
    rowHeadersCount: (wtSettings.getSetting('rowHeaders') as unknown[]).length,
  };
}

/**
 * Runs the pass for a grid with the layout its tables were drawn with (`reconcileAriaCells`).
 *
 * @param {AriaTreeSettings} wtSettings The settings.
 * @param {AriaCellsTable[]} tables The master table and the overlay clones' tables.
 * @param {AriaTreeLayout | null} layout The layout of this draw (`readAriaTreeLayout`), or `null` for a grid
 * that keeps the tables apart.
 */
export function reconcileAriaTree(
  wtSettings: AriaTreeSettings, tables: AriaCellsTable[], layout: AriaTreeLayout | null,
): void {
  if (layout) {
    reconcileAriaCells(
      tables,
      layout,
      (wtSettings.getSetting('columnHeaders') as unknown[]).length,
      wtSettings.getSetting('guid') as string,
      (row, column) => {
        // The `meta` source answers with the whole block, whatever part of it the tables render.
        const block = wtSettings.getSetting('onModifyGetCellCoords', row, column, false, 'meta');

        if (!Array.isArray(block) || !Number.isInteger(block[0]) || !Number.isInteger(block[1])) {
          return null;
        }

        // A host that answers with the first cell only names a block of one cell.
        return [
          block[0],
          block[1],
          Number.isInteger(block[2]) ? block[2] : block[0],
          Number.isInteger(block[3]) ? block[3] : block[1],
        ];
      },
      wtSettings.getSetting('hasColumnHeaderStarts')
        ? (headerLevel: number, column: number) => (
          wtSettings.getSetting('columnHeaderStart', headerLevel, column) as number
        )
        : null,
    );
  }
}
