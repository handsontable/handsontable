import type { RowHeadersRenderer } from './rowHeaders';
import type { ColumnHeaderRowsRenderer } from './columnHeaderRows';
import type { ColumnHeadersRenderer } from './columnHeaders';
import type { ColGroupRenderer } from './colGroup';
import type { RowsRenderer } from './rows';
import type { CellsRenderer } from './cells';
import type { HeldRowsMirror } from './heldRows';
import type RowFilter from '../filter/row';
import type ColumnFilter from '../filter/column';
import type RowUtils from '../axisSizing/rowUtils';
import type ColumnUtils from '../axisSizing/columnUtils';
import type { StylesHandler } from '../types';
import type { HuskBoxSizes } from './huskBoxes';
import { applyRowHeight } from './exactRowHeight';
import { HUSK_BOX_SIZES } from './huskBoxes';
import { firstRowDrawsTopBorder, firstRowTopBorderOutsideHeight } from '../axisSizing/boxModel';
import { CLONE_INLINE_END, CLONE_INLINE_START, INLINE_END_CLONE_TYPES } from '../overlay/constants';
import { getFreezeLineOverlap } from '../settings/fixedColumnsEnd';
import type { AriaTreeLayout } from '../overlay/ariaCells';

/**
 * Asked for every cell in the rendered band before the cell element is reset and painted.
 * Answering `false` leaves the element exactly as the previous draw left it. `band` is the identity
 * of the rendered band (the overlay with its offsets and sizes); `stableBand` is the overlay name
 * alone, offered where the rows recycle so a cell that kept its element across a scroll can read as
 * unchanged, and `null` where it may not be used.
 */
export type ShouldPaintCell = (
  sourceRow: number, sourceColumn: number, TD: HTMLTableCellElement, band: string, stableBand: string | null
) => boolean;

/**
 * TableRenderer class collects all renderers and properties necessary for table creation. It's
 * responsible for adjusting and rendering each renderer.
 *
 * Below is a diagram of the renderers together with an indication of what they are responisble for.
 *   <table>
 *     <colgroup>  \ (root node)
 *       <col>      \
 *       <col>       \___ ColGroupRenderer
 *       <col>       /
 *       <col>      /
 *     </colgroup> /
 *     <thead>     \ (root node)
 *       <tr>       --- ColumnHeaderRowsRenderer
 *         <th>      \
 *         <th>       \__ ColumnHeadersRenderer
 *         <th>       /
 *         <th>      /
 *       </tr>      /
 *     </thead>    /
 *     <tbody>   ¯¯¯¯¯¯¯¯¯¯¯¯¯¯¯¯¯¯¯\ (root node)
 *       <tr>   (root node)          \
 *         <th>  --- RowHeadersRenderer
 *         <td>  \                     \
 *         <td>   -- CellsRenderer      \
 *         <td>  /                       \
 *       </tr>                            \
 *       <tr>   (root node)                \
 *         <th>  --- RowHeadersRenderer     \
 *         <td>  \                           \___ RowsRenderer
 *         <td>   -- CellsRenderer           /
 *         <td>  /                          /
 *       </tr>                             /
 *       <tr>   (root node)               /
 *         <th>  --- RowHeadersRenderer  /
 *         <td>  \                      /
 *         <td>   -- CellsRenderer     /
 *         <td>  /                    /
 *       </tr>                       /
 *     </tbody>  ___________________/
 *   </table>.
 *
 * @class {RowsRenderer}
 */
export class TableRenderer {
  /**
   * Table element which will be used to render the children element.
   *
   * @type {HTMLTableElement}
   */
  declare rootNode: HTMLTableElement;
  /**
   * Document owner of the root node.
   *
   * @type {HTMLDocument}
   */
  declare rootDocument: Document;
  /**
   * Renderer class responsible for rendering row headers.
   *
   * @type {RowHeadersRenderer}
   */
  rowHeaders: RowHeadersRenderer | null = null;
  /**
   * Renderer class responsible for rendering column header rows (TR elements in THEAD).
   *
   * @type {ColumnHeaderRowsRenderer}
   */
  columnHeaderRows: ColumnHeaderRowsRenderer | null = null;
  /**
   * Renderer class responsible for rendering column headers (TH elements in TR).
   *
   * @type {ColumnHeadersRenderer}
   */
  columnHeaders: ColumnHeadersRenderer | null = null;
  /**
   * Renderer class responsible for rendering col in colgroup.
   *
   * @type {ColGroupRenderer}
   */
  colGroup: ColGroupRenderer | null = null;
  /**
   * Renderer class responsible for rendering rows in tbody.
   *
   * @type {RowsRenderer}
   */
  rows: RowsRenderer | null = null;
  /**
   * Renderer class responsible for rendering cells.
   *
   * @type {CellsRenderer}
   */
  cells: CellsRenderer | null = null;
  /**
   * Row filter which contains all necessary information about row index transformation.
   *
   * @type {RowFilter}
   */
  rowFilter: RowFilter | null = null;
  /**
   * Column filter which contains all necessary information about column index transformation.
   *
   * @type {ColumnFilter}
   */
  columnFilter: ColumnFilter | null = null;
  /**
   * Row utils class which contains all necessary information about sizes of the rows.
   *
   * @type {RowUtils}
   */
  rowUtils: RowUtils | null = null;
  /**
   * Column utils class which contains all necessary information about sizes of the columns.
   *
   * @type {ColumnUtils}
   */
  columnUtils: ColumnUtils | null = null;
  /**
   * Indicates how much rows should be rendered to fill whole table viewport.
   *
   * @type {number}
   */
  rowsToRender: number = 0;
  /**
   * Indicates how much columns should be rendered to fill whole table viewport.
   *
   * @type {number}
   */
  columnsToRender: number = 0;
  /**
   * The visible row index the cell and row-header renderers start painting from on this render.
   * The rows before it keep their TR children exactly as the previous render left them: no reset,
   * no `cellRenderer` call, no `shouldPaintCell` question, no header repaint. `0` paints the whole
   * band — the default, and the state after every `render()`. Set per render through
   * `setPaintWindow`; the row-band refill in `table/drawCycle.ts` is the one caller.
   *
   * @type {number}
   */
  paintFromRow: number = 0;
  /**
   * The first visible row of the run the rows renderer keeps unpainted on this render, during a row
   * hold: rows that were filled on the previous render and stay filled. Empty when equal to
   * `keptRowsTo`, which is the state after every `render()`.
   *
   * @type {number}
   */
  keptRowsFrom: number = 0;
  /**
   * The visible row right after the run of kept rows.
   *
   * @type {number}
   */
  keptRowsTo: number = 0;
  /**
   * Whether this render holds the rows of the TBODY: a row that leaves the band becomes a husk and
   * no row element is removed or given another row (see `RowBandHold`).
   *
   * @type {boolean}
   */
  holdsRows: boolean = false;
  /**
   * Whether a holding render may leave the rows that stay filled unpainted: the draw is a scroll
   * draw, in the same column band and index-mapper state as the previous render.
   *
   * @type {boolean}
   */
  keepsFilledRows: boolean = false;
  /**
   * Answers the offset of a row's top edge in the hider, from the heights the row band is placed
   * with (`Viewport#getRowBandStartOffset`). A husk takes its height from it, so the rows around the
   * husks stand where the band's own offset puts them. `null` outside a row hold.
   *
   * @type {Function | null}
   */
  rowOffset: ((row: number) => number) | null = null;
  /**
   * The rows another table holds, for a table whose row hold mirrors it: the inline-start clone keeps
   * one row element for every row element of the master, in the same order. `null` for a table that
   * decides its held rows itself.
   *
   * @type {HeldRowsMirror | null}
   */
  heldRowsMirror: HeldRowsMirror | null = null;
  /**
   * The source row that holds the browser focus in the other table that draws the same grid rows (the
   * inline-start clone for the master, the master for that clone), `-1` when none does. The rows
   * renderer keeps its own row of that grid row with its cells, as it keeps the row that holds the
   * focus itself.
   *
   * @type {number}
   */
  partnerFocusedRow: number = -1;
  /**
   * Whether the rows renderer keeps the row of the browser focus out of row reuse: the master and the
   * inline-start clone, whose rows follow the scroll.
   *
   * @type {boolean}
   */
  keepsFocusedRow: boolean = false;
  /**
   * The sizes of the boxes the husks of a row hold stand in (`HuskBoxes`).
   *
   * @type {HuskBoxSizes}
   */
  huskBoxSizes: HuskBoxSizes = HUSK_BOX_SIZES;
  /**
   * An array of functions to be used as a content factory to row headers.
   *
   * @type {Function[]}
   */
  rowHeaderFunctions: Function[] = [];
  /**
   * Count of the function used to render row headers.
   *
   * @type {number}
   */
  rowHeadersCount: number = 0;
  /**
   * An array of functions to be used as a content factory to column headers.
   *
   * @type {Function[]}
   */
  columnHeaderFunctions: Function[] = [];
  /**
   * Count of the function used to render column headers.
   *
   * @type {number}
   */
  columnHeadersCount: number = 0;
  /**
   * Cell renderer used to render cells content.
   *
   * @type {Function}
   */
  declare cellRenderer: Function;
  /**
   * Tells whether a cell element has to be reset and painted on this draw (see the
   * `shouldPaintCell` setting).
   *
   * @type {Function}
   */
  declare shouldPaintCell: ShouldPaintCell;
  /**
   * Holds the name of the currently active overlay.
   *
   * @type {'inline_start'|'inline_end'|'top'|'top_inline_start_corner'|'top_inline_end_corner'|'bottom'|'bottom_inline_start_corner'|'bottom_inline_end_corner'|'master'}
   */
  declare activeOverlayName: string;
  /**
   * Styles handler instance.
   */
  declare stylesHandler: StylesHandler;
  /**
   * When `true`, the column-header pass (THEAD) may be skipped for this draw if the column render
   * window is unchanged. Set once per draw by the draw cycle; only a pure vertical scroll (no data,
   * settings, selection, or column-window change) enables it. Defaults to `false` so every non-scroll
   * draw renders the headers.
   *
   * @type {boolean}
   */
  #columnHeadersRenderSkippable: boolean = false;
  /**
   * `true` when this draw was entered as a scroll draw (`Overlays#isScrollDrivenDraw`). Set once per
   * draw by the draw cycle; together with `#rowRecyclingAllowed` it decides whether the rows
   * renderer may rotate the TR elements to follow the band.
   *
   * @type {boolean}
   */
  #scrollDrivenDraw: boolean = false;
  /**
   * `true` when the viewport allows row recycling on this draw (`Viewport#allowsRowRecycling`):
   * element-scrolled on both axes. Set once per draw by the draw cycle.
   *
   * @type {boolean}
   */
  #rowRecyclingAllowed: boolean = false;
  /**
   * The layout of the grid's single accessibility tree for this draw, set by the draw cycle.
   *
   * @type {AriaTreeLayout | null}
   */
  #ariaTreeLayout: AriaTreeLayout | null = null;
  /**
   * `true` once the column-header pass has rendered at least once and stored its render window.
   *
   * @type {boolean}
   */
  #hasStoredColumnHeaderWindow: boolean = false;
  /**
   * The first rendered column (column filter offset) captured on the last column-header render.
   *
   * @type {number}
   */
  #prevColumnHeaderOffset: number = -1;
  /**
   * The number of rendered columns captured on the last column-header render.
   *
   * @type {number}
   */
  #prevColumnsToRender: number = -1;
  /**
   * The column headers count captured on the last column-header render.
   *
   * @type {number}
   */
  #prevColumnHeadersCount: number = -1;
  /**
   * The row headers count captured on the last column-header render.
   *
   * @type {number}
   */
  #prevRowHeadersCount: number = -1;
  /**
   * Creates a new TableRenderer instance.
   *
   * @param {HTMLTableElement} rootNode The HTML table element to use as the root node for rendering.
   * @param {object} options The configuration options.
   * @param {Function} [options.cellRenderer] The cell renderer function.
   * @param {Function} [options.shouldPaintCell] The per-cell paint gate.
   * @param {StylesHandler} [options.stylesHandler] The styles handler instance.
   */
  constructor(
    rootNode: HTMLTableElement,
    { cellRenderer, shouldPaintCell, stylesHandler }: {
      cellRenderer?: Function;
      shouldPaintCell?: ShouldPaintCell;
      stylesHandler?: StylesHandler;
    } = {}) {
    this.rootNode = rootNode;
    this.rootDocument = this.rootNode.ownerDocument;
    this.cellRenderer = cellRenderer!;
    this.shouldPaintCell = shouldPaintCell ?? (() => true);
    this.stylesHandler = stylesHandler!;
  }

  /**
   * Sets the overlay that is currently rendered. If `null` is provided, the master overlay is set.
   *
   * @param {'inline_start'|'inline_end'|'top'|'top_inline_start_corner'|'top_inline_end_corner'|'bottom'|'bottom_inline_start_corner'|'bottom_inline_end_corner'|'master'} overlayName The overlay name.
   */
  setActiveOverlayName(overlayName: string) {
    this.activeOverlayName = overlayName;
  }

  /**
   * Set row and column util classes.
   *
   * @param {RowUtils} rowUtils RowUtils instance which provides useful methods related to row sizes.
   * @param {ColumnUtils} columnUtils ColumnUtils instance which provides useful methods related to row sizes.
   */
  setAxisUtils(rowUtils: RowUtils, columnUtils: ColumnUtils) {
    this.rowUtils = rowUtils;
    this.columnUtils = columnUtils;
  }

  /**
   * Sets viewport size of the table.
   *
   * @param {number} rowsCount An amount of rows to render.
   * @param {number} columnsCount An amount of columns to render.
   */
  setViewportSize(rowsCount: number, columnsCount: number) {
    this.rowsToRender = rowsCount;
    this.columnsToRender = columnsCount;
  }

  /**
   * Restricts the next `render()`'s cell and row-header repaint to the rows at and after
   * `fromVisibleRow`. The caller guarantees that every row before it holds the same source row, in
   * the same column band, as on the previous render: the TR nodes are reused in place, so a band
   * whose start row or column band moved re-identifies every element and must repaint everything.
   * The window applies to one render only; `render()` clears it.
   *
   * @param {number} fromVisibleRow The first visible row index to repaint; `0` repaints the whole band.
   * @returns {TableRenderer}
   */
  setPaintWindow(fromVisibleRow: number) {
    this.paintFromRow = Math.max(0, fromVisibleRow);

    return this;
  }

  /**
   * Sets how the rows renderer treats the row of the browser focus on the next renders.
   *
   * @param {boolean} keepsFocusedRow Whether the row that holds the focus is kept out of row reuse.
   * @param {number} partnerFocusedRow The source row that holds the focus in the other table that draws
   *   the same grid rows, `-1` for none.
   * @returns {TableRenderer}
   */
  setFocusedRowKeeping(keepsFocusedRow: boolean, partnerFocusedRow: number) {
    this.keepsFocusedRow = keepsFocusedRow;
    this.partnerFocusedRow = keepsFocusedRow ? partnerFocusedRow : -1;

    return this;
  }

  /**
   * Returns the source row of the row of this table that holds the browser focus
   * (`RowsRenderer#getFocusedSourceRow`).
   *
   * @returns {number}
   */
  getFocusedSourceRow(): number {
    return this.rows?.getFocusedSourceRow() ?? -1;
  }

  /**
   * Sets whether the next renders hold the rows of the TBODY, and whether a holding render may leave
   * the rows that stay filled unpainted.
   *
   * @param {boolean} holdsRows Whether the render holds the rows.
   * @param {boolean} keepsFilledRows Whether the rows that stay filled may be left unpainted.
   * @param {Function} [rowOffset] Answers the offset of a row's top edge, as the row band is placed.
   * @param {HeldRowsMirror | null} [heldRowsMirror] The rows of the table this one mirrors.
   * @param {HuskBoxSizes} [huskBoxSizes] The sizes of the boxes the husks stand in.
   * @returns {TableRenderer}
   */
  setRowHold(
    holdsRows: boolean,
    keepsFilledRows: boolean,
    rowOffset: ((row: number) => number) | null = null,
    heldRowsMirror: HeldRowsMirror | null = null,
    huskBoxSizes: HuskBoxSizes = HUSK_BOX_SIZES,
  ) {
    this.huskBoxSizes = huskBoxSizes;
    this.holdsRows = holdsRows && rowOffset !== null;
    this.keepsFilledRows = this.holdsRows && keepsFilledRows;
    this.rowOffset = rowOffset;
    this.heldRowsMirror = this.holdsRows ? heldRowsMirror : null;

    return this;
  }

  /**
   * Marks this draw as one where the column-header (THEAD) pass may be skipped, provided the column
   * render window is unchanged since the last header render. The draw cycle sets this to `true` only
   * for a pure vertical scroll (nothing but the vertical scroll position changed), and to `false`
   * otherwise, so any data, settings, selection, or column-window change re-renders the headers.
   *
   * @param {boolean} skippable Whether the column-header pass may be skipped for this draw.
   */
  setColumnHeadersRenderSkippable(skippable: boolean) {
    this.#columnHeadersRenderSkippable = skippable;
  }

  /**
   * Records whether this draw was entered as a scroll draw.
   *
   * @param {boolean} scrollDriven Whether the draw is scroll-driven.
   */
  setScrollDrivenDraw(scrollDriven: boolean) {
    this.#scrollDrivenDraw = scrollDriven;
  }

  /**
   * Records whether the viewport allows row recycling on this draw.
   *
   * @param {boolean} allowed Whether row recycling is allowed.
   */
  setRowRecyclingAllowed(allowed: boolean) {
    this.#rowRecyclingAllowed = allowed;
  }

  /**
   * Records the layout of the grid's single accessibility tree for this draw (`Overlays#ariaTreeLayout`,
   * read once per master draw).
   *
   * @param {AriaTreeLayout | null} layout The layout, or `null` for a grid that keeps its tables apart.
   */
  setAriaTreeLayout(layout: AriaTreeLayout | null) {
    this.#ariaTreeLayout = layout;
  }

  /**
   * The host's `renderEpoch` setting as this draw started (`DrawContext#renderEpochAtDrawStart`). The
   * rows renderer records it with the band it rendered: a renderable row index means the same row
   * only within one index-mapper state, so a rotation between two draws is sound only while the
   * epoch did not move in between.
   *
   * @type {number}
   */
  renderEpoch: number = 0;

  /**
   * Records the host's render epoch this draw started from.
   *
   * @param {number} epoch The `renderEpoch` setting at draw start.
   */
  setRenderEpoch(epoch: number) {
    this.renderEpoch = epoch;
  }

  /**
   * Whether the cells renderer may offer the host a stable paint identity for a cell: the overlay name
   * alone instead of the band's offsets and sizes (see `CellsRenderer#render`). `true` for every draw
   * of a table whose rows recycle, scroll-driven or not: the host compares a cell's stamp against the
   * one the previous draw wrote, so the identity has to be the same kind on consecutive draws, or a
   * full draw after a scroll draw would read every cell as changed. The rotation itself is what only
   * a scroll-driven draw performs (`isRowRecyclingAllowed()`). The host still decides per cell,
   * because it knows which cells paint something that depends on where the band starts or ends:
   * MergeCells clamps a merged block's span to the rendered band, and the block's cells keep the
   * full identity.
   *
   * @returns {boolean}
   */
  hasStableCellIdentity(): boolean {
    return this.#rowRecyclingAllowed;
  }

  /**
   * Whether the rows renderer may rotate the TR elements on this draw, so a row that stays in the
   * band keeps its element. Only on a scroll-driven draw (any other draw keeps the band where it is
   * or rebuilds it) and only where the viewport allows it (element-scrolled on both axes).
   *
   * @returns {boolean}
   */
  isRowRecyclingAllowed(): boolean {
    return this.#scrollDrivenDraw && this.#rowRecyclingAllowed;
  }

  /**
   * Sets row and column filter instances.
   *
   * @param {RowFilter} rowFilter Row filter instance which contains all necessary information about row index transformation.
   * @param {ColumnFilter} columnFilter Column filter instance which contains all necessary information about row
   * index transformation.
   */
  setFilters(rowFilter: RowFilter, columnFilter: ColumnFilter) {
    this.rowFilter = rowFilter;
    this.columnFilter = columnFilter;
  }

  /**
   * Sets row and column header functions.
   *
   * @param {Function[]} rowHeaders Row header functions. Factories for creating content for row headers.
   * @param {Function[]} columnHeaders Column header functions. Factories for creating content for column headers.
   */
  setHeaderContentRenderers(rowHeaders: Function[], columnHeaders: Function[]) {
    this.rowHeaderFunctions = rowHeaders;
    this.rowHeadersCount = rowHeaders.length;
    this.columnHeaderFunctions = columnHeaders;
    this.columnHeadersCount = columnHeaders.length;
  }

  /**
   * Sets table renderers.
   *
   * @param {renderers} renderers The renderer units.
   * @param {RowHeadersRenderer} renderers.rowHeaders Row headers renderer.
   * @param {ColumnHeaderRowsRenderer} renderers.columnHeaderRows Column header rows renderer.
   * @param {ColumnHeadersRenderer} renderers.columnHeaders Column headers renderer.
   * @param {ColGroupRenderer} renderers.colGroup Col group renderer.
   * @param {RowsRenderer} renderers.rows Rows renderer.
   * @param {CellsRenderer} renderers.cells Cells renderer.
   */
  setRenderers({ rowHeaders, columnHeaderRows, columnHeaders, colGroup, rows, cells }: {
    rowHeaders: RowHeadersRenderer;
    columnHeaderRows: ColumnHeaderRowsRenderer;
    columnHeaders: ColumnHeadersRenderer;
    colGroup: ColGroupRenderer;
    rows: RowsRenderer;
    cells: CellsRenderer;
  }) {
    rowHeaders.setTable(this);
    columnHeaderRows.setTable(this);
    columnHeaders.setTable(this);
    colGroup.setTable(this);
    rows.setTable(this);
    cells.setTable(this);

    this.rowHeaders = rowHeaders;
    this.columnHeaderRows = columnHeaderRows;
    this.columnHeaders = columnHeaders;
    this.colGroup = colGroup;
    this.rows = rows;
    this.cells = cells;
  }

  /**
   * Transforms visual/rendered row index to source index.
   *
   * @param {number} rowIndex Rendered index.
   * @returns {number}
   */
  renderedRowToSource(rowIndex: number) {
    return this.rowFilter!.renderedToSource(rowIndex);
  }

  /**
   * Transforms visual/rendered column index to source index.
   *
   * @param {number} columnIndex Rendered index.
   * @returns {number}
   */
  renderedColumnToSource(columnIndex: number) {
    return this.columnFilter!.renderedToSource(columnIndex);
  }

  /**
   * Returns `true` if the accessibility-related ARIA tags should be added to the table, `false` otherwise.
   *
   * @returns {boolean}
   */
  isAriaEnabled() {
    return this.rowUtils!.wtSettings.getSetting<boolean>('ariaTags');
  }

  /**
   * Returns the layout the grid's single accessibility tree is built from (`overlay/ariaCells.ts`), or `null`
   * for a grid that keeps its tables apart. The draw cycle reads it once per master draw
   * (`setAriaTreeLayout`), because the settings behind it run hooks and walk the index mappers in core.
   *
   * @returns {AriaTreeLayout | null}
   */
  getAriaTreeLayout(): AriaTreeLayout | null {
    return this.#ariaTreeLayout;
  }

  /**
   * Returns the instance-unique prefix a column-header id is built from (`${prefix}${columnIndex}`),
   * or an empty string when the host supplied no instance id. The column-header renderer stamps the id
   * on the owning overlay's header and the cells renderer points at it through `aria-describedby`, so
   * the header label is announced together with the cell. Keyed by the rendered column index (the
   * Walkontable column, which core has already collapsed from physical to renderable space), the
   * reference stays valid across horizontal scroll and pooled-node reuse; the instance id keeps it
   * unique when several grids share a page. Draw-constant, so both renderers resolve it once per draw
   * and append the column index per element instead of reading the setting on every one.
   *
   * @returns {string}
   */
  getAriaColumnHeaderIdPrefix(): string {
    const guid = this.rowUtils!.wtSettings.getSetting('guid');

    return guid ? `${guid}-colheader-` : '';
  }

  /**
   * Returns the number of frozen start columns. Draw-constant; in core the setting is a function that
   * walks the index mapper, so the column-header renderer reads it once per draw and passes it to
   * `ownsAriaColumnHeaderId` rather than resolving it per header cell.
   *
   * @returns {number}
   */
  getFixedColumnsStart(): number {
    return this.rowUtils!.wtSettings.getSetting<number>('fixedColumnsStart');
  }

  /**
   * Returns the renderable index of the first of the frozen end columns, or `Infinity` when none is
   * frozen. Draw-constant, for the same reason as {@link TableRenderer#getFixedColumnsStart}.
   *
   * @returns {number}
   */
  getFirstFixedEndColumn(): number {
    const { wtSettings } = this.rowUtils!;
    const fixedColumnsEnd = wtSettings.getSetting<number>('fixedColumnsEnd');

    return fixedColumnsEnd > 0 ? wtSettings.getSetting<number>('totalColumns') - fixedColumnsEnd : Infinity;
  }

  /**
   * Returns how many pixels the first column of this table reaches over the freeze line: the end band's
   * overlap (`getFreezeLineOverlap()` in `settings/fixedColumnsEnd.ts`) in the three end clones, `0` in every
   * other table. Draw-constant.
   *
   * @returns {number}
   */
  getFreezeLineOverlap(): number {
    if (!INLINE_END_CLONE_TYPES.includes(this.activeOverlayName)) {
      return 0;
    }

    const { wtSettings } = this.rowUtils!;

    return getFreezeLineOverlap(
      wtSettings.getSetting<number>('fixedColumnsEnd'), wtSettings.getSetting<number>('totalColumns'),
    );
  }

  /**
   * Returns the 1-based `aria-colindex` of a column header cell. A column header names its column by
   * its place in the grid (row headers counted in), exactly as the body cells of that column do, in
   * every table: counted from the table's own first rendered cell, the headers of a scrolled master or
   * top clone, or of an end clone, would all claim the first columns, and a screen reader would meet
   * two headers with different indexes for one column. A row header cell of the header row keeps the
   * position it has in the row.
   *
   * @param {number} visibleColumnIndex The cell's index in the rendered header row (row headers included).
   * @param {number} sourceColumnIndex The rendered (renderable) column index, or a negative number for
   *                                   a row header cell.
   * @returns {number}
   */
  getAriaColumnHeaderIndex(visibleColumnIndex: number, sourceColumnIndex: number): number {
    if (sourceColumnIndex >= 0) {
      const rowHeadersCount = (this.rowUtils?.deps?.getRowHeaders() as Function[])?.length ?? 0;

      return sourceColumnIndex + rowHeadersCount + 1;
    }

    return visibleColumnIndex + 1;
  }

  /**
   * Returns `true` when the currently rendered overlay is the single owner of the `aria-describedby`
   * id for the given column, so exactly one header in the whole grid carries it. A frozen
   * (inline-start) column is owned by the inline-start overlay, which always renders it, and a frozen
   * end column by the inline-end overlay; every other column is owned by the master. The master also
   * renders the frozen columns when the band reaches them, so it must decline them there to avoid a
   * duplicate id; the sticky clones (top, bottom, corners) never own an id - they are duplicate copies
   * of a header the master or an inline overlay already carries.
   *
   * @param {number} sourceColumnIndex The rendered (renderable) column index.
   * @param {number} fixedColumnsStart The number of frozen start columns, read once per draw by the
   *                                   caller - in core it is a function that walks the index mapper, so
   *                                   it must not be read per header cell.
   * @param {number} [firstFixedEndColumn=Infinity] The index of the first frozen end column, read once
   *                                   per draw by the caller (see {@link TableRenderer#getFirstFixedEndColumn}).
   * @returns {boolean}
   */
  ownsAriaColumnHeaderId(
    sourceColumnIndex: number, fixedColumnsStart: number, firstFixedEndColumn = Infinity
  ): boolean {
    const isFrozenStartColumn = sourceColumnIndex < fixedColumnsStart;
    const isFrozenEndColumn = sourceColumnIndex >= firstFixedEndColumn;

    if (this.activeOverlayName === CLONE_INLINE_START) {
      return isFrozenStartColumn;
    }

    if (this.activeOverlayName === CLONE_INLINE_END) {
      return isFrozenEndColumn;
    }

    // 'master' is the master table's own name (`baseTable.ts`); it is not a clone type, so there is no
    // `CLONE_*` constant for it.
    if (this.activeOverlayName === 'master') {
      return !isFrozenStartColumn && !isFrozenEndColumn;
    }

    return false;
  }

  /**
   * Returns `true` when the grid has at least one column-header row. Read grid-wide from the settings
   * rather than from this table's own `columnHeadersCount`, because a clone that renders no header row
   * (the bottom overlays) reports `0` while the grid still has headers its cells should reference.
   *
   * @returns {boolean}
   */
  hasColumnHeaders(): boolean {
    return this.rowUtils!.wtSettings.getSetting<Function[]>('columnHeaders').length > 0;
  }

  /**
   * Returns `true` when the column-header (THEAD) pass can be skipped for this draw because it is a
   * pure vertical scroll and the exact same column render window (offset + counts) was rendered on
   * the previous header render. The THEAD content is then identical to what is already in the DOM.
   *
   * @returns {boolean}
   */
  #canSkipColumnHeadersRender() {
    return this.#columnHeadersRenderSkippable &&
      this.#hasStoredColumnHeaderWindow &&
      this.#prevColumnHeaderOffset === (this.columnFilter ? this.columnFilter.offset : 0) &&
      this.#prevColumnsToRender === this.columnsToRender &&
      this.#prevColumnHeadersCount === this.columnHeadersCount &&
      this.#prevRowHeadersCount === this.rowHeadersCount;
  }

  /**
   * Stores the current column render window so the next draw can detect whether it is unchanged.
   */
  #storeColumnHeaderRenderWindow() {
    this.#hasStoredColumnHeaderWindow = true;
    this.#prevColumnHeaderOffset = this.columnFilter ? this.columnFilter.offset : 0;
    this.#prevColumnsToRender = this.columnsToRender;
    this.#prevColumnHeadersCount = this.columnHeadersCount;
    this.#prevRowHeadersCount = this.rowHeadersCount;
  }

  /**
   * Renders the table.
   */
  render() {
    try {
      // On a pure vertical scroll the THEAD (column header rows + cells) is identical draw-to-draw, so
      // skip re-rendering it. The selection highlight classes on headers are (re)applied by the
      // separate selection pass, and are unchanged while only the vertical scroll position moves.
      if (!this.#canSkipColumnHeadersRender()) {
        this.columnHeaderRows!.render();
        this.columnHeaders!.render();
        this.#storeColumnHeaderRenderWindow();
      }

      // Stationary bands: the TR/TD/TH nodes keep their DOM positions on every draw — the
      // `OrderView`s reuse the children in place and the renderers below overwrite their content.
      // Rows and cells are never inserted or removed while a band merely shifts (the draw cycle keeps
      // both band sizes stable on scroll-driven draws — see `stabilizeRenderedRowsBand`/
      // `stabilizeRenderedColumnsBand`). Structural DOM mutations here would trigger the host page's
      // `:has()` style invalidation on every scroll, at a cost that scales with the host document.
      //
      // The one move: on a scroll-driven draw where row recycling is allowed
      // (`isRowRecyclingAllowed()`) the rows renderer rotates the TR elements by the band's offset
      // delta, so a row that stays in the band keeps its TR and its TDs, and the host can then leave
      // those cells untouched (`renderMode: 'onChange'`, through `shouldPaintCell`). That is one
      // `DocumentFragment` move of `delta` rows per full draw, not a per-frame re-insertion of the
      // band: measured against the `:has()` cost above (a host document of 30,000 nodes and three
      // `:has()` rules) style recalculation stayed flat.
      this.rows!.render();
      this.rowHeaders!.render();
      this.cells!.render();

      // After the cells are rendered calculate columns width to prepare proper values
      // for colGroup renderer (which renders COL elements).
      this.columnUtils!.calculateWidths();
      this.colGroup!.render();

      const { rowsToRender, rows } = this;

      // Fix for multi-line content and for supporting `rowHeights` option. Must stay after
      // `cells.render()`: the cell renderer resets every cell's inline style and class on each draw.
      const rowUtils = this.rowUtils!;
      // Asked once per draw, not once per row: on a grid that never sets the mode this is one
      // constant settings read for the whole band instead of one per rendered row. Kept behind the
      // row count so a table with nothing to render still touches nothing.
      const mayHaveExactRows = rowsToRender > 0 && rowUtils.mayHaveExactRows();
      const firstRowTopBorder = firstRowDrawsTopBorder(this.rootNode.tHead);

      for (let visibleRowIndex = 0; visibleRowIndex < rowsToRender; visibleRowIndex++) {
        const TR = rows!.getRenderedNode(visibleRowIndex);

        if (TR) {
          const sourceRowIndex = this.renderedRowToSource(visibleRowIndex);
          const isExact = mayHaveExactRows && rowUtils.isExact(sourceRowIndex);
          const isBorderBox = this.stylesHandler.areCellsBorderBox();

          applyRowHeight(
            TR,
            rowUtils.getHeightByOverlayName(sourceRowIndex, this.activeOverlayName, isExact),
            isExact,
            isBorderBox,
            rowUtils,
            sourceRowIndex,
            visibleRowIndex === 0 && firstRowTopBorder,
            visibleRowIndex === 0 &&
              firstRowTopBorderOutsideHeight(this.activeOverlayName, this.rootNode.tHead, isBorderBox),
          );
        }
      }
    } finally {
      // One render only — the next draw (or the next refill pass) decides its own window. In a
      // `finally` so a throwing `cellRenderer` (or an `afterRenderer` hook) cannot leave the window
      // armed and make the next render silently skip the top of the band.
      this.paintFromRow = 0;
      this.keptRowsFrom = 0;
      this.keptRowsTo = 0;
    }
  }
}
