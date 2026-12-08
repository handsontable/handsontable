import { RowHeadersRenderer } from './rowHeaders';
import { ColumnHeaderRowsRenderer } from './columnHeaderRows';
import { ColumnHeadersRenderer } from './columnHeaders';
import { ColGroupRenderer } from './colGroup';
import { RowsRenderer } from './rows';
import type { HeldBand, PersistedRow } from './rows';
import type { HeldRowsMirror } from './heldRows';
import type { HuskBoxSizes } from './huskBoxes';
import { CellsRenderer } from './cells';
import { TableRenderer } from './tableRenderer';
import type { ShouldPaintCell } from './tableRenderer';
import type RowFilter from '../filter/row';
import type ColumnFilter from '../filter/column';
import type RowUtils from '../axisSizing/rowUtils';
import type ColumnUtils from '../axisSizing/columnUtils';
import type { StylesHandler } from '../types';
import type { AriaTreeLayout } from '../overlay/ariaCells';

interface RendererOptions {
  TABLE?: HTMLTableElement;
  THEAD?: HTMLElement;
  COLGROUP?: HTMLElement;
  TBODY?: HTMLElement;
  rowUtils?: RowUtils;
  columnUtils?: ColumnUtils;
  cellRenderer?: Function;
  shouldPaintCell?: ShouldPaintCell;
  stylesHandler?: StylesHandler;
}

/**
 * Content renderer.
 *
 * @class Renderer
 */
class Renderer {
  /**
   * @type {TableRenderer}
   */
  declare renderer: TableRenderer;

  /**
   * Creates a new Renderer instance.
   *
   * @param {RendererOptions} options The renderer configuration options.
   */
  constructor({
    TABLE, THEAD, COLGROUP, TBODY, rowUtils, columnUtils, cellRenderer, shouldPaintCell, stylesHandler
  }: RendererOptions = {}) {
    /**
     * General renderer class used to render Walkontable content on screen.
     *
     * @type {TableRenderer}
     */
    this.renderer = new TableRenderer(TABLE!, { cellRenderer, shouldPaintCell, stylesHandler });
    this.renderer.setRenderers({
      rowHeaders: new RowHeadersRenderer(),
      columnHeaderRows: new ColumnHeaderRowsRenderer(THEAD!),
      columnHeaders: new ColumnHeadersRenderer(),
      colGroup: new ColGroupRenderer(COLGROUP!),
      rows: new RowsRenderer(TBODY!),
      cells: new CellsRenderer(),
    });
    this.renderer.setAxisUtils(rowUtils!, columnUtils!);
  }

  /**
   * Sets the overlay that is currently rendered. If `null` is provided, the master overlay is set.
   *
   * @param {'inline_start'|'inline_end'|'top'|'top_inline_start_corner'|'top_inline_end_corner'|'bottom'|'bottom_inline_start_corner'|'bottom_inline_end_corner'|'master'} overlayName The overlay name.
   * @returns {Renderer}
   */
  setActiveOverlayName(overlayName: string) {
    this.renderer.setActiveOverlayName(overlayName);

    return this;
  }

  /**
   * Sets filter calculators for newly calculated row and column position. The filters are used to transform visual
   * indexes (0 to N) to source indexes provided by Handsontable.
   *
   * @param {RowFilter} rowFilter The row filter instance.
   * @param {ColumnFilter} columnFilter The column filter instance.
   * @returns {Renderer}
   */
  setFilters(rowFilter: RowFilter, columnFilter: ColumnFilter) {
    this.renderer.setFilters(rowFilter, columnFilter);

    return this;
  }

  /**
   * Sets the viewport size of the rendered table.
   *
   * @param {number} rowsCount An amount of rows to render.
   * @param {number} columnsCount An amount of columns to render.
   * @returns {Renderer}
   */
  setViewportSize(rowsCount: number, columnsCount: number) {
    this.renderer.setViewportSize(rowsCount, columnsCount);

    return this;
  }

  /**
   * Sets row and column header functions.
   *
   * @param {Function[]} rowHeaders Row header functions. Factories for creating content for row headers.
   * @param {Function[]} columnHeaders Column header functions. Factories for creating content for column headers.
   * @returns {Renderer}
   */
  setHeaderContentRenderers(rowHeaders: Function[], columnHeaders: Function[]) {
    this.renderer.setHeaderContentRenderers(rowHeaders, columnHeaders);

    return this;
  }

  /**
   * Restricts the next render's cell and row-header repaint to the rows at and after
   * `fromVisibleRow` (see `TableRenderer#setPaintWindow`).
   *
   * @param {number} fromVisibleRow The first visible row index to repaint; `0` repaints the whole band.
   * @returns {Renderer}
   */
  setPaintWindow(fromVisibleRow: number) {
    this.renderer.setPaintWindow(fromVisibleRow);

    return this;
  }

  /**
   * Marks this draw as one where the column-header (THEAD) pass may be skipped when the column render
   * window is unchanged (a pure vertical scroll).
   *
   * @param {boolean} skippable Whether the column-header pass may be skipped for this draw.
   * @returns {Renderer}
   */
  setColumnHeadersRenderSkippable(skippable: boolean) {
    this.renderer.setColumnHeadersRenderSkippable(skippable);

    return this;
  }

  /**
   * Sets whether this draw was entered as a scroll draw.
   *
   * @param {boolean} scrollDriven Whether the draw is scroll-driven.
   * @returns {Renderer}
   */
  setScrollDrivenDraw(scrollDriven: boolean) {
    this.renderer.setScrollDrivenDraw(scrollDriven);

    return this;
  }

  /**
   * Records the host's render epoch this draw started from (see `TableRenderer#renderEpoch`).
   *
   * @param {number} epoch The `renderEpoch` setting at draw start.
   * @returns {Renderer}
   */
  setRenderEpoch(epoch: number) {
    this.renderer.setRenderEpoch(epoch);

    return this;
  }

  /**
   * Sets whether the viewport allows row recycling on this draw.
   *
   * @param {boolean} allowed Whether row recycling is allowed.
   * @returns {Renderer}
   */
  setRowRecyclingAllowed(allowed: boolean) {
    this.renderer.setRowRecyclingAllowed(allowed);

    return this;
  }

  /**
   * Sets the layout of the grid's single accessibility tree for this draw (`Overlays#ariaTreeLayout`).
   *
   * @param {AriaTreeLayout | null} layout The layout, or `null` for a grid that keeps its tables apart.
   * @returns {Renderer}
   */
  setAriaTreeLayout(layout: AriaTreeLayout | null) {
    this.renderer.setAriaTreeLayout(layout);

    return this;
  }

  /**
   * Returns the row that is kept in the TBODY outside the rendered band because it holds the focus
   * (see `RowsRenderer#getPersistedRow`).
   *
   * @returns {PersistedRow | null}
   */
  getPersistedRow(): PersistedRow | null {
    return this.renderer.rows?.getPersistedRow() ?? null;
  }

  /**
   * Tells whether a row element keeps its cells outside the rendered band because it holds the focus
   * (see `RowsRenderer#isRowKeptOutsideBand`).
   *
   * @param {Node | null} TR The row element.
   * @returns {boolean}
   */
  isRowKeptOutsideBand(TR: Node | null): boolean {
    return this.renderer.rows?.isRowKeptOutsideBand(TR) ?? false;
  }

  /**
   * Returns the rows of the row hold in progress, `null` outside one (see `RowsRenderer#getHeldBand`).
   *
   * @returns {HeldBand | null}
   */
  getHeldBand(): HeldBand | null {
    return this.renderer.rows?.getHeldBand() ?? null;
  }

  /**
   * Returns the source row a row element shows during a row hold (see `RowsRenderer#getHeldSourceRow`).
   *
   * @param {Node} TR The row element.
   * @returns {number}
   */
  getHeldSourceRow(TR: Node): number {
    return this.renderer.rows?.getHeldSourceRow(TR) ?? -1;
  }

  /**
   * Returns the rows of the TBODY that hold cells while it holds more than the rendered band
   * (see `RowsRenderer#getTreeRows`).
   *
   * @returns {Array<{ row: HTMLElement, gridRow: number }> | null}
   */
  getTreeRows(): Array<{ row: HTMLElement, gridRow: number }> | null {
    return this.renderer.rows?.getTreeRows() ?? null;
  }

  /**
   * Returns the rows that lost their cells since the last call (see `RowsRenderer#takeEmptiedRows`).
   *
   * @returns {Array<{ row: HTMLElement, gridRow: number }>}
   */
  takeEmptiedRows(): Array<{ row: HTMLElement, gridRow: number }> {
    return this.renderer.rows?.takeEmptiedRows() ?? [];
  }

  /**
   * Returns the husk that stands for a grid row during a row hold (see `RowsRenderer#getHuskRow`).
   *
   * @param {number} gridRow The grid row.
   * @returns {HTMLElement | null}
   */
  getHuskRow(gridRow: number): HTMLElement | null {
    return this.renderer.rows?.getHuskRow(gridRow) ?? null;
  }

  /**
   * Sets how the rows renderer treats the row of the browser focus (see
   * `TableRenderer#setFocusedRowKeeping`).
   *
   * @param {boolean} keepsFocusedRow Whether the row that holds the focus is kept out of row reuse.
   * @param {number} partnerFocusedRow The source row that holds the focus in the partner table.
   * @returns {Renderer}
   */
  setFocusedRowKeeping(keepsFocusedRow: boolean, partnerFocusedRow: number) {
    this.renderer.setFocusedRowKeeping(keepsFocusedRow, partnerFocusedRow);

    return this;
  }

  /**
   * Returns the source row of the row of this table that holds the browser focus
   * (see `RowsRenderer#getFocusedSourceRow`).
   *
   * @returns {number}
   */
  getFocusedSourceRow(): number {
    return this.renderer.getFocusedSourceRow();
  }

  /**
   * Sets whether the next renders hold the rows of the TBODY (see `TableRenderer#setRowHold`).
   *
   * @param {boolean} holdsRows Whether the render holds the rows.
   * @param {boolean} keepsFilledRows Whether the rows that stay filled may be left unpainted.
   * @param {Function} [rowOffset] Answers the offset of a row's top edge.
   * @param {HeldRowsMirror | null} [heldRowsMirror] The rows of the table this one mirrors.
   * @param {HuskBoxSizes} [huskBoxSizes] The sizes of the boxes the husks stand in.
   * @returns {Renderer}
   */
  setRowHold(
    holdsRows: boolean,
    keepsFilledRows: boolean,
    rowOffset?: (row: number) => number,
    heldRowsMirror: HeldRowsMirror | null = null,
    huskBoxSizes?: HuskBoxSizes,
  ) {
    this.renderer.setRowHold(holdsRows, keepsFilledRows, rowOffset, heldRowsMirror, huskBoxSizes);

    return this;
  }

  /**
   * Renders the table.
   */
  render() {
    this.renderer.render();
  }
}

export {
  RowHeadersRenderer,
  ColumnHeaderRowsRenderer,
  ColumnHeadersRenderer,
  ColGroupRenderer,
  RowsRenderer,
  CellsRenderer,
  TableRenderer,
  Renderer,
};
