import { BaseRenderer } from './_base';
import { warn } from '../../../../helpers/console';
import { toSingleLine } from '../../../../helpers/templateLiteralTag';
import { OrderView } from '../utils/orderView';
import {
  addClass,
  getDeepActiveElement,
  getShadowHostChain,
  hasClass,
  removeClass,
  setAttribute
} from '../../../../helpers/dom/element';
import {
  A11Y_ROW,
  A11Y_ROWINDEX,
  rebuildAccessibilityObject
} from '../../../../helpers/a11y';
import { dropRowGroupRole, dropRowRole, giveRowGroupRole } from './ariaAttributes';
import { isGridRowOfTable } from '../overlay/ariaCells';
import { PERSISTED_ROW_CLASSNAME, planKeptRow } from './persistedRow';
import type { KeptRowPlan, RowGroupChange } from './persistedRow';
import {
  BAND_FIRST_ROW_CLASSNAME,
  BAND_LAST_ROW_CLASSNAME,
  HELD_ROW_CLASSNAME,
  isEmptyRange,
  isRowPaintSkipped,
  planHeldRows,
  planHeldRowsMirrorTrim,
} from './heldRows';
import { HuskBoxes } from './huskBoxes';
import { noteAttached } from '../utils/attachedRows';
import type { HeldRowRange, HeldRowsPlan } from './heldRows';

const ROW_CLASSNAMES = {
  rowEven: 'ht__row_even',
  rowOdd: 'ht__row_odd',
};
let performanceWarningAppeared = false;

/**
 * A row kept in the TBODY while its source row is outside the rendered band.
 */
export interface PersistedRow {
  /** The TR element. */
  element: HTMLElement;
  /** The source row the element shows. */
  sourceRow: number;
  /** Whether the element stands before the band's rows (`false`: after them). */
  leading: boolean;
}

/**
 * The state of a row hold. A row leaves the filled band by losing its cells (a husk) and comes back
 * by getting new ones, in the same element. A husk stands in a box (`HuskBoxes`), in row order among
 * the rows of the TBODY; a row that holds cells never moves.
 */
interface HeldRows {
  /**
   * The source row of the first element.
   */
  start: number;
  /**
   * Every row element of the hold, in row order.
   */
  rows: HTMLElement[];
  /**
   * The height each row had when it left the filled band; `0` for a row inside it.
   */
  heights: number[];
  /**
   * The first source row of the filled band.
   */
  filledStart: number;
  /**
   * The last source row of the filled band.
   */
  filledEnd: number;
  /**
   * The summed height of the rows before the filled band.
   */
  leadingHeight: number;
  /**
   * The summed height of the rows after the filled band.
   */
  trailingHeight: number;
  /**
   * The inline height a row element carried before it became a husk, to give back with its cells.
   */
  pins: Map<HTMLElement, string>;
  /**
   * The row elements that are husks. A husk of a mirroring table keeps its row headers, so its
   * children do not tell it from a filled row.
   */
  husks: WeakSet<HTMLElement>;
}

/**
 * The rows of the TBODY during a row hold, as their readers see them.
 */
export type HeldBand = Readonly<HeldRows>;

/**
 * How far, in pixels, the summed husk heights may be from the row band's offsets before the husks
 * count as stale. Sums of fractional heights differ from a prefix sum by rounding only.
 */
const HELD_HEIGHT_TOLERANCE = 0.01;

/**
 * Sums a slice of a list of numbers.
 *
 * @param {number[]} values The list.
 * @param {number} from The first index.
 * @param {number} to The index after the last one.
 * @returns {number}
 */
function sumSlice(values: number[], from: number, to: number): number {
  let sum = 0;

  for (let i = Math.max(0, from); i < Math.min(values.length, to); i++) {
    sum += values[i];
  }

  return sum;
}

/**
 * Rows renderer responsible for managing (inserting, tracking, rendering) TR elements belongs to TBODY.
 *
 *   <tbody> (root node)
 *     ├ <tr>   \
 *     ├ <tr>    \
 *     ├ <tr>     - RowsRenderer
 *     ├ <tr>    /
 *     └ <tr>   /.
 *
 * @class {RowsRenderer}
 */
export class RowsRenderer extends BaseRenderer {
  /**
   * Cache for OrderView classes connected to specified node.
   *
   * @type {WeakMap}
   */
  declare orderView: OrderView;
  /**
   * The source row the first TR held after the last render. `-1` until the first render, which is
   * what tells the rotation there is no previous band to rotate.
   *
   * @type {number}
   */
  #lastOffset: number = -1;
  /**
   * The number of TR elements the last render left in the root node.
   *
   * @type {number}
   */
  #lastSize: number = 0;
  /**
   * The host's render epoch the previous render recorded with `#lastOffset` (see
   * `TableRenderer#renderEpoch`).
   */
  #lastEpoch = 0;

  /**
   * The number of column header rows the rows' `aria-rowindex` was counted from on the last draw, `null` before
   * the first one and for a grid that writes no ARIA.
   */
  #lastColumnHeadersCount: number | null = null;

  /**
   * The row that held the focus on the last render, `null` when no row of this TBODY did or the
   * render could not tell which source row it shows.
   *
   * @type {HTMLElement | null}
   */
  #keptRow: HTMLElement | null = null;

  /**
   * The source row `#keptRow` shows.
   *
   * @type {number}
   */
  #keptSourceRow = -1;

  /**
   * Whether `#keptRow` is outside the rendered band: a persisted row.
   *
   * @type {boolean}
   */
  #keptOutOfBand = false;

  /**
   * For a persisted row: whether it stands before the band's rows.
   *
   * @type {boolean}
   */
  #keptLeading = false;

  /**
   * The kept row as its readers see it while it is outside the band, `null` otherwise.
   *
   * @type {PersistedRow | null}
   */
  #persistedRow: PersistedRow | null = null;

  /**
   * The rows of a row hold in progress, `null` outside one.
   *
   * @type {HeldRows | null}
   */
  #held: HeldRows | null = null;

  /**
   * The row that carries the first-row class since the last draw, `null` when none does.
   *
   * @type {HTMLElement | null}
   */
  #firstBandRow: HTMLElement | null = null;

  /**
   * The row that carries the last-row class since the last draw, `null` when none does.
   *
   * @type {HTMLElement | null}
   */
  #lastBandRow: HTMLElement | null = null;

  /**
   * The rows that became husks since the accessibility pass last asked (`takeEmptiedRows`), with the
   * grid row each one stands for.
   *
   * @type {Array<{ row: HTMLElement, gridRow: number }>}
   */
  #emptiedRows: Array<{ row: HTMLElement, gridRow: number }> = [];

  /**
   * The boxes the husks of a row hold stand in.
   *
   * @type {HuskBoxes}
   */
  #huskBoxes: HuskBoxes;

  /**
   * Creates a new RowsRenderer instance.
   *
   * @param {HTMLElement} rootNode - The root node (TBODY element) for managing TR elements.
   */
  constructor(rootNode: HTMLElement) {
    super('TR', rootNode);

    this.orderView = new OrderView(
      rootNode,
      () => this.nodesPool!.obtain() as HTMLElement,
      this.nodeType!,
    );
    this.#huskBoxes = new HuskBoxes(
      rootNode, () => this.table.isAriaEnabled(), () => this.table.huskBoxSizes);
  }

  /**
   * Returns currently rendered node.
   *
   * @param {string} visualIndex Visual index of the rendered node (it always goeas from 0 to N).
   * @returns {HTMLTableRowElement}
   */
  getRenderedNode(visualIndex: number) {
    const held = this.#held;

    if (held !== null) {
      return held.rows[held.filledStart - held.start + visualIndex] ?? null;
    }

    return this.orderView.getNode(visualIndex);
  }

  /**
   * Returns the rows of the row hold in progress, `null` outside one. Every reader that resolves a
   * row element from its index in the TBODY has to go through it while it is set: the filled band is
   * a slice of the TBODY then, not the whole of it.
   *
   * @returns {HeldBand | null}
   */
  getHeldBand(): HeldBand | null {
    return this.#held;
  }

  /**
   * Returns the source row a row element of the TBODY shows during a row hold. The filled band is
   * searched first, so the lookup of a rendered cell does not depend on the number of husks.
   *
   * @param {Node} TR The row element.
   * @returns {number} The source row, `-1` when the element is no row of the hold.
   */
  getHeldSourceRow(TR: Node): number {
    const held = this.#held;

    if (held === null) {
      return -1;
    }

    if (TR === this.#keptRow) {
      return this.#keptSourceRow;
    }

    const bandIndex = held.filledStart - held.start;
    const bandEnd = held.filledEnd - held.start;

    for (let index = bandIndex; index <= bandEnd; index++) {
      if (held.rows[index] === TR) {
        return held.start + index;
      }
    }

    const index = held.rows.indexOf(TR as HTMLElement);

    return index < 0 ? -1 : held.start + index;
  }

  /**
   * Tells whether a row element keeps its cells outside the rendered band because it holds the browser
   * focus: a row of a row hold that the band left, or the persisted row. The selection pass keeps
   * what it wrote on such a row, because the cells are not painted again while the row is out of the
   * band, and a state taken off the focused cell is a change a screen reader announces.
   *
   * @param {Node | null} TR The row element.
   * @returns {boolean}
   */
  isRowKeptOutsideBand(TR: Node | null): boolean {
    return TR !== null && TR === this.#keptRow && this.#keptOutOfBand;
  }

  /**
   * Returns the row that is kept in the TBODY outside the rendered band because it holds the focus.
   * Every reader that resolves a row element from its index in the TBODY has to skip it.
   *
   * @returns {PersistedRow | null}
   */
  getPersistedRow(): PersistedRow | null {
    return this.#persistedRow;
  }

  /**
   * Returns the rows of this TBODY that hold cells, with the grid row each one shows, while the TBODY
   * holds more than the rendered band: the band's rows, then the row kept outside the band for the
   * focus. The pass that joins the tables into one accessibility tree (`overlay/ariaCells.ts`) reads
   * the rows from here then, because a child index of the TBODY is no band index.
   *
   * @returns {Array<{ row: HTMLElement, gridRow: number }> | null} The rows, `null` when the TBODY holds
   *   exactly the band.
   */
  getTreeRows(): Array<{ row: HTMLElement, gridRow: number }> | null {
    if (this.#held === null && this.#persistedRow === null) {
      return null;
    }

    const rows: Array<{ row: HTMLElement, gridRow: number }> = [];

    for (let index = 0; index < this.#lastSize; index++) {
      const row = this.getRenderedNode(index);

      if (row) {
        rows.push({ row, gridRow: this.#lastOffset + index });
      }
    }

    if (this.#keptRow !== null && this.#keptOutOfBand) {
      rows.push({ row: this.#keptRow, gridRow: this.#keptSourceRow });
    }

    return rows;
  }

  /**
   * Returns the rows that lost their cells since the last call, with the grid row each one stands for,
   * and forgets them. The pass that joins the tables into one accessibility tree takes the cells that
   * are gone off such a row.
   *
   * @returns {Array<{ row: HTMLElement, gridRow: number }>}
   */
  takeEmptiedRows(): Array<{ row: HTMLElement, gridRow: number }> {
    const rows = this.#emptiedRows;

    this.#emptiedRows = [];

    return rows;
  }

  /**
   * Returns the husk that stands for a grid row during a row hold: the row element that lost its cells
   * (a husk of a table that mirrors the master keeps its row headers).
   *
   * @param {number} gridRow The grid row.
   * @returns {HTMLElement | null} The husk, `null` when the table holds no husk for that row.
   */
  getHuskRow(gridRow: number): HTMLElement | null {
    const held = this.#held;
    const row = held === null ? undefined : held.rows[gridRow - held.start];

    return row !== undefined && held!.husks.has(row) ? row : null;
  }

  /**
   * Tells whether the number of column header rows changed since the last draw that painted rows. The first draw,
   * a draw with no rows (the change waits for the draw that shows them), and a grid that writes no ARIA, answer
   * `false`.
   *
   * @returns {boolean}
   */
  #hasColumnHeadersCountChanged(): boolean {
    if (!this.table.isAriaEnabled()) {
      this.#lastColumnHeadersCount = null;

      return false;
    }

    if (this.table.rowsToRender === 0) {
      return false;
    }

    const { columnHeadersCount } = this.table;
    const hasChanged = this.#lastColumnHeadersCount !== null && this.#lastColumnHeadersCount !== columnHeadersCount;

    this.#lastColumnHeadersCount = columnHeadersCount;

    return hasChanged;
  }

  /**
   * Renders the cells.
   */
  render() {
    const { rowsToRender } = this.table;

    if (!performanceWarningAppeared && rowsToRender > 1000) {
      performanceWarningAppeared = true;
      warn(toSingleLine`Performance tip: Handsontable rendered more than 1000 visible rows.\x20
        Consider limiting the number of rendered rows by specifying the table height and/or\x20
        turning off the "renderAllRows" option.`);
    }

    // A row is a `row`, and its section a `rowgroup`, only while the row holds a cell: a side clone that was
    // turned off is drawn one last time with the master's rows and none of its columns.
    const rowsHoldCells = this.table.columnsToRender + this.table.rowHeadersCount > 0;
    const ariaEnabled = this.table.isAriaEnabled();
    // In a grid that joins its tables into one tree, a grid row is a `row` in one table only: the one that
    // draws the row's band and belongs to the leading column segment (`isGridRowOfTable`).
    const treeLayout = ariaEnabled ? this.table.getAriaTreeLayout() : null;
    let gridRows = 0;

    // A reader keeps the position it learned for a row. When the column headers that shift every row's index
    // appear or go, each row gets a new accessibility object, once, so the reader counts again.
    const rebuildAllRows = this.#hasColumnHeadersCountChanged();
    const nextOffset = rowsToRender > 0 ? this.table.renderedRowToSource(0) : 0;
    const holds = this.table.holdsRows && rowsToRender > 0 && rowsHoldCells;

    if (this.#held !== null && !holds) {
      this.#releaseHeldRows();
    }

    const held = holds && this.#holdRows(nextOffset, rowsToRender);
    const focusedElement = held ? null : this.#arrangeBandRows(nextOffset, rowsToRender);

    // Recorded right after the elements were rotated and the band was sized, so the record describes
    // the TBODY from here on whatever a later pass does with it. The epoch says which index-mapper
    // state the offset belongs to.
    this.#lastOffset = nextOffset;
    this.#lastSize = rowsToRender;
    this.#lastEpoch = this.table.renderEpoch;

    let firstBandRow: HTMLElement | null = null;
    let lastBandRow: HTMLElement | null = null;

    for (let visibleRowIndex = 0; visibleRowIndex < rowsToRender; visibleRowIndex++) {
      if (!held) {
        this.orderView.render();
      }

      const TR = held ? this.getRenderedNode(visibleRowIndex) : this.orderView.getCurrentNode();
      const sourceRowIndex = this.table.renderedRowToSource(visibleRowIndex);
      const isGridRow = ariaEnabled && rowsHoldCells && (
        treeLayout === null || isGridRowOfTable(this.table.activeOverlayName, treeLayout, sourceRowIndex)
      );

      firstBandRow ??= TR;
      lastBandRow = TR ?? lastBandRow;
      gridRows += isGridRow ? 1 : 0;

      if (TR && (rebuildAllRows || !isRowPaintSkipped(this.table, visibleRowIndex))) {
        this.#paintRow(TR, sourceRowIndex, isGridRow, rebuildAllRows);
      }
    }

    if (!held) {
      this.orderView.end();
    }

    if (ariaEnabled && gridRows > 0) {
      giveRowGroupRole(this.rootNode as HTMLElement);

    } else if (ariaEnabled) {
      dropRowGroupRole(this.rootNode as HTMLElement);
    }

    if (!held) {
      this.#restoreFocus(focusedElement);
    }

    this.#markBandEdges(firstBandRow, lastBandRow);
  }

  /**
   * Arranges the TBODY for a draw outside a row hold: the row that holds the focus is kept, the
   * others are rotated when the draw allows it, and the order view sizes the band.
   *
   * @param {number} nextOffset The source row the first band element will hold on this draw.
   * @param {number} nextSize The number of rows this draw will render.
   * @returns {HTMLElement|null} The focused element the rotation detached, for `#restoreFocus`.
   */
  #arrangeBandRows(nextOffset: number, nextSize: number): HTMLElement | null {
    const focusedElement = this.#keepFocusedRow(nextOffset, nextSize) ?
      null : this.#recycleRows(nextOffset, nextSize);
    const persistsRow = this.#keptRow !== null && this.#keptOutOfBand;

    this.orderView
      .setReserved(persistsRow && this.#keptLeading ? 1 : 0, persistsRow && !this.#keptLeading ? 1 : 0)
      .setSize(nextSize)
      .setOffset(nextOffset)
      .start();

    return focusedElement;
  }

  /**
   * Writes the attributes and classes a row element carries for its source row.
   *
   * @param {HTMLElement} TR The row element.
   * @param {number} sourceRowIndex The source row.
   * @param {boolean} isGridRow Whether the row is the grid row's `row` (see `render()`).
   * @param {boolean} rebuildAllRows Whether the row gets a new accessibility object.
   */
  #paintRow(TR: HTMLElement, sourceRowIndex: number, isGridRow: boolean, rebuildAllRows: boolean) {
    if (this.table.isAriaEnabled()) {
      this.#syncRowRole(TR, sourceRowIndex, isGridRow);

      if (isGridRow && rebuildAllRows) {
        rebuildAccessibilityObject(TR);
      }
    }

    if ((sourceRowIndex + 1) % 2 === 0) {
      if (!hasClass(TR, ROW_CLASSNAMES.rowEven)) {
        removeClass(TR, ROW_CLASSNAMES.rowOdd);
        addClass(TR, ROW_CLASSNAMES.rowEven);
      }
    } else if (!hasClass(TR, ROW_CLASSNAMES.rowOdd)) {
      removeClass(TR, ROW_CLASSNAMES.rowEven);
      addClass(TR, ROW_CLASSNAMES.rowOdd);
    }
  }

  /**
   * Gives a row the `row` role and its row index, or takes both off a row that does not stand for a grid row
   * in this table.
   *
   * @param {HTMLElement} TR The row.
   * @param {number} sourceRowIndex The row's renderable index.
   * @param {boolean} isGridRow Whether the row is the grid row's `row` (see `render()`).
   */
  #syncRowRole(TR: HTMLElement, sourceRowIndex: number, isGridRow: boolean) {
    if (!isGridRow) {
      dropRowRole(TR);

      return;
    }

    setAttribute(TR, [
      A11Y_ROW(),
      // `aria-rowindex` is incremented by both tbody and thead rows.
      A11Y_ROWINDEX(sourceRowIndex + (
        (this.table.rowUtils?.deps?.getColumnHeaders() as Function[])?.length ?? 0
      ) + 1),
    ]);
  }

  /**
   * Arranges the TBODY for a draw of a row hold (see `RowBandHold`). No row element is removed or
   * given another source row, and no row that holds cells is moved. A row that leaves the filled band
   * loses its cells and takes the height it had: a husk, still a `row` with its `aria-rowindex`, in
   * row order. The husk moves into a box that stands where it stood (`HuskBoxes`), and the hold keeps
   * every husk until it ends. A husk the band comes back to returns to the TBODY and gets new cells
   * from the cell renderers, in the same element. Rows the hold has not seen yet are added at the two
   * ends. The row that holds the browser focus keeps its cells wherever the band is.
   *
   * The work is proportional to the rows that change state on the draw, not to the rows the hold
   * keeps: the elements are found in a list by source row, the summed heights of the rows before and
   * after the band are kept up to date from the rows that crossed the band's edges, and a husk that
   * enters or leaves a box changes the layout of that box only.
   *
   * @param {number} nextOffset The source row the first band element holds on this draw.
   * @param {number} nextSize The number of rows this draw renders.
   * @returns {boolean} `false` when the rows cannot be held on this draw; the ordinary path renders it.
   */
  #holdRows(nextOffset: number, nextSize: number): boolean {
    const nextEnd = nextOffset + nextSize - 1;
    const focusedRow = this.#findRowToKeep();

    if (this.#held === null && !this.#engageHold(focusedRow)) {
      return false;
    }

    const held = this.#held!;

    if (nextOffset > held.start + held.rows.length || nextEnd < held.start - 1) {
      this.#releaseHeldRows();

      return false;
    }

    if (!this.#heldHeightsAreCurrent(held)) {
      this.#releaseHeldRows();

      return false;
    }

    const unfocusedRow = this.#trackHeldFocus(held, focusedRow);
    const plan = planHeldRows({
      start: held.start,
      count: held.rows.length,
      filledStart: held.filledStart,
      filledEnd: held.filledEnd,
    }, nextOffset, nextEnd);

    this.#growHeldRows(held, plan);
    this.#emptyLeavingRows(held, plan.leaving, nextEnd);

    if (unfocusedRow >= held.start && unfocusedRow < nextOffset) {
      this.#huskRow(held, unfocusedRow - held.start);
    }

    this.#moveHeldBand(held, nextOffset, nextEnd);
    plan.entering.forEach(range => this.#fillEnteringRows(held, range));
    this.#trimHeldRows(held);

    const keepsRows = this.table.keepsFilledRows && !isEmptyRange(plan.staying);

    this.table.keptRowsFrom = keepsRows ? plan.staying.from - nextOffset : 0;
    this.table.keptRowsTo = keepsRows ? plan.staying.to - nextOffset + 1 : 0;

    return true;
  }

  /**
   * Starts a row hold from the band the previous render left in the TBODY. A row persisted outside
   * that band stays where it is, outside the held rows.
   *
   * @param {HTMLElement | null} focusedRow The row that holds the focus.
   * @returns {boolean} `false` when the TBODY is not known to hold the previous band in order.
   */
  #engageHold(focusedRow: HTMLElement | null): boolean {
    if (this.#keptRow !== null && this.#keptRow !== focusedRow) {
      this.#releaseKeptRow();
    }

    const rootNode = this.rootNode as HTMLElement;
    const persistedRow = this.#persistedRow;

    if (!this.#holdsLastBand(rootNode.childElementCount - (persistedRow === null ? 0 : 1))) {
      return false;
    }

    const rows = Array.from(rootNode.children) as HTMLElement[];

    if (persistedRow !== null && persistedRow.leading) {
      rows.shift();
    } else if (persistedRow !== null) {
      rows.pop();
    }

    this.#held = {
      start: this.#lastOffset,
      rows,
      heights: rows.map(() => 0),
      filledStart: this.#lastOffset,
      filledEnd: this.#lastOffset + this.#lastSize - 1,
      leadingHeight: 0,
      trailingHeight: 0,
      pins: new Map(),
      husks: new WeakSet(),
    };

    return true;
  }

  /**
   * Follows the browser focus during a row hold. The focused row is remembered with its source row,
   * so it keeps its cells when it leaves the filled band. A row that lost the focus while it was
   * outside the band has no reason to keep them any more.
   *
   * @param {HeldRows} held The rows of the hold.
   * @param {HTMLElement | null} focusedRow The row that holds the focus.
   * @returns {number} The source row of a held row that lost the focus outside the filled band, `-1`
   *   when there is none.
   */
  #trackHeldFocus(held: HeldRows, focusedRow: HTMLElement | null): number {
    let unfocusedRow = -1;

    if (this.#keptRow !== null && this.#keptRow !== focusedRow) {
      if (this.#persistedRow !== null) {
        this.#releaseKeptRow();

      } else {
        unfocusedRow = this.#keptOutOfBand ? this.#keptSourceRow : -1;
        this.#keptRow = null;
        this.#keptOutOfBand = false;
      }
    }

    if (focusedRow !== null && this.#keptRow === null) {
      const bandIndex = held.filledStart - held.start;
      const inBand = held.rows.indexOf(focusedRow, bandIndex);
      const index = inBand >= 0 ? inBand : held.rows.indexOf(focusedRow);

      if (index >= 0) {
        this.#keptRow = focusedRow;
        this.#keptSourceRow = held.start + index;
        this.#keptOutOfBand = index < bandIndex || index > held.filledEnd - held.start;
      }
    }

    return unfocusedRow;
  }

  /**
   * Tells whether the heights the husks carry still describe the layout: the rows before the filled
   * band must sum to the distance the row band's offsets give between the first held row and the
   * band, and the rows after it likewise. They stop doing so when a row height changes during the
   * hold; the husks are then dropped, because the band could no longer be placed over them.
   *
   * @param {HeldRows} held The rows of the hold.
   * @returns {boolean}
   */
  #heldHeightsAreCurrent(held: HeldRows): boolean {
    const rowOffset = this.table.rowOffset!;
    const leading = rowOffset(held.filledStart) - rowOffset(held.start);
    const trailing = rowOffset(held.start + held.rows.length) - rowOffset(held.filledEnd + 1);

    return Math.abs(leading - held.leadingHeight) < HELD_HEIGHT_TOLERANCE &&
      Math.abs(trailing - held.trailingHeight) < HELD_HEIGHT_TOLERANCE;
  }

  /**
   * Adds the row elements the hold has not seen yet, before the first held row and after the last
   * one. A row persisted outside the band whose source row the hold now reaches joins the held rows
   * where it stands: it is the first or the last child of the TBODY, next to the rows added so far.
   *
   * @param {HeldRows} held The rows of the hold.
   * @param {HeldRowsPlan} plan The plan of this draw.
   */
  #growHeldRows(held: HeldRows, plan: HeldRowsPlan) {
    const rootNode = this.rootNode as HTMLElement;
    const prepended: HTMLElement[] = [];
    let reference = this.#huskBoxes.slotOf(held.rows[0]);

    for (let row = held.start - 1; row >= held.start - plan.prepend; row--) {
      const TR = this.#adoptPersistedRow(row) ??
        noteAttached(rootNode.insertBefore(this.nodesPool!.obtain() as HTMLElement, reference));

      prepended.unshift(TR);
      reference = TR;
    }

    if (prepended.length > 0) {
      held.rows = prepended.concat(held.rows);
      held.heights = prepended.map(() => 0).concat(held.heights);
      held.start -= prepended.length;
    }

    let last = this.#huskBoxes.slotOf(held.rows[held.rows.length - 1]);

    for (let i = 0; i < plan.append; i++) {
      const TR = this.#adoptPersistedRow(held.start + held.rows.length) ??
        noteAttached(rootNode.insertBefore(this.nodesPool!.obtain() as HTMLElement, last.nextSibling));

      held.rows.push(TR);
      held.heights.push(0);
      last = TR;
    }
  }

  /**
   * Makes the row persisted outside the band a held row again, when it shows the given source row.
   *
   * @param {number} sourceRow The source row the hold reaches.
   * @returns {HTMLElement | null} The element, `null` when no persisted row shows that source row.
   */
  #adoptPersistedRow(sourceRow: number): HTMLElement | null {
    const persistedRow = this.#persistedRow;

    if (persistedRow === null || persistedRow.sourceRow !== sourceRow) {
      return null;
    }

    removeClass(persistedRow.element, PERSISTED_ROW_CLASSNAME);
    this.#persistedRow = null;
    this.#keptOutOfBand = false;

    return persistedRow.element;
  }

  /**
   * Takes the rows that leave the filled band out of it. A row that leaves before the band records the
   * height the row band's offsets give it and becomes a husk, except the row that holds the focus,
   * which keeps its cells. The height comes from the offsets and not from the element, so it costs no
   * layout, and the rows of the band stand where a grid that never held would put them. The rows that
   * leave after the band are removed, as outside a hold: a reader loses nothing when a row after its
   * cursor goes. The row that holds the focus stays there as a persisted row, after the band's rows.
   *
   * @param {HeldRows} held The rows of the hold.
   * @param {HeldRowRange[]} leaving The rows that leave the band.
   * @param {number} nextEnd The last source row of the band this draw fills.
   */
  #emptyLeavingRows(held: HeldRows, leaving: HeldRowRange[], nextEnd: number) {
    leaving.forEach(({ from, to }) => {
      for (let row = from; row <= Math.min(to, nextEnd); row++) {
        this.#emptyLeavingRow(held, row);
      }
    });

    const trailingIndex = nextEnd + 1 - held.start;

    if (trailingIndex >= held.rows.length) {
      return;
    }

    const keptIndex = this.#keptRow === null || this.#persistedRow !== null ?
      -1 : held.rows.indexOf(this.#keptRow, trailingIndex);

    if (keptIndex >= 0) {
      this.#keptOutOfBand = true;
    }

    this.#removeHeldRowsAround(held, trailingIndex, held.rows.length, keptIndex);
  }

  /**
   * Takes one row out of the filled band (see `#emptyLeavingRows`).
   *
   * @param {HeldRows} held The rows of the hold.
   * @param {number} row The source row.
   */
  #emptyLeavingRow(held: HeldRows, row: number) {
    const rowOffset = this.table.rowOffset!;
    const index = row - held.start;

    held.heights[index] = rowOffset(row + 1) - rowOffset(row);

    if (this.#keptRow === held.rows[index]) {
      this.#keptOutOfBand = true;
      addClass(held.rows[index], HELD_ROW_CLASSNAME);

    } else {
      this.#huskRow(held, index);
    }
  }

  /**
   * Turns a held row into a husk: the element stays, with the height recorded for it, and its cells
   * are removed. In a table that mirrors the master's held rows (the inline-start clone) the husk
   * keeps its row headers: the master's own row headers are hidden, so the master's husk, which is
   * the grid row, takes the header from the clone's row at the same position (`aria-owns`), and that
   * needs a row header for every row element of the master. The order views the cell and row header renderers keep for the row
   * are dropped with the cells: each lists the cells of the row's last render, so the removed cells
   * would stay in memory for as long as the husk does. The row that comes back gets new views, which
   * count the children the row still holds. The emptied row then moves into a husk box, next to the
   * husks before or after it.
   *
   * @param {HeldRows} held The rows of the hold.
   * @param {number} index The index of the row in the held rows.
   */
  #huskRow(held: HeldRows, index: number) {
    const TR = held.rows[index];
    const keptCells = this.table.heldRowsMirror === null ? 0 : this.table.rowHeadersCount;

    if (TR.style.height !== '') {
      held.pins.set(TR, TR.style.height);
    }

    this.table.cells?.orderViews.delete(TR);
    this.table.rowHeaders?.orderViews.delete(TR);

    if (keptCells === 0) {
      TR.textContent = '';
    }

    while (TR.childNodes.length > keptCells) {
      TR.removeChild(TR.lastChild!);
    }

    held.husks.add(TR);
    this.#emptiedRows.push({ row: TR, gridRow: held.start + index });
    TR.style.height = `${held.heights[index]}px`;
    addClass(TR, HELD_ROW_CLASSNAME);
    this.#huskBoxes.box(TR, held.start + index, held.heights[index]);
  }

  /**
   * Moves the filled band of the hold and brings the summed heights before and after it up to date,
   * from the heights of the rows the band's two edges passed.
   *
   * @param {HeldRows} held The rows of the hold.
   * @param {number} nextStart The first source row of the band this draw fills.
   * @param {number} nextEnd The last source row of the band this draw fills.
   */
  #moveHeldBand(held: HeldRows, nextStart: number, nextEnd: number) {
    const { start, heights, filledStart, filledEnd } = held;

    if (nextStart > filledStart) {
      held.leadingHeight += sumSlice(heights, filledStart - start, nextStart - start);
    } else {
      held.leadingHeight -= sumSlice(heights, nextStart - start, filledStart - start);
    }

    if (nextEnd < filledEnd) {
      held.trailingHeight += sumSlice(heights, nextEnd + 1 - start, filledEnd + 1 - start);
    } else {
      held.trailingHeight -= sumSlice(heights, filledEnd + 1 - start, nextEnd + 1 - start);
    }

    held.filledStart = nextStart;
    held.filledEnd = nextEnd;
  }

  /**
   * Marks the first and the last row of the band this draw rendered, while another row stands before
   * or after them in the TBODY (a persisted row, or rows of a row hold), and takes the marks off the
   * rows that held them. The stylesheet finds the first and the last row by `:first-child` and
   * `:last-child`, and by these classes when the child at that end is not a band row (see
   * `BAND_FIRST_ROW_CLASSNAME`). A run of husk boxes is such a child too. A TBODY that holds only its
   * band carries no mark. At most four
   * elements change on a draw, whatever the number of rows the TBODY holds, and a mark that is in
   * place is written again at no cost, so a host that replaced a row's `className` gets it back on the
   * next draw.
   *
   * @param {HTMLElement | null} firstRow The first row of the band, `null` when the draw renders no row.
   * @param {HTMLElement | null} lastRow The last row of the band, `null` when the draw renders no row.
   */
  #markBandEdges(firstRow: HTMLElement | null, lastRow: HTMLElement | null) {
    const first = firstRow !== null && firstRow.previousElementSibling !== null ? firstRow : null;
    const last = lastRow !== null && lastRow.nextElementSibling !== null ? lastRow : null;

    if (this.#firstBandRow !== null && this.#firstBandRow !== first) {
      removeClass(this.#firstBandRow, BAND_FIRST_ROW_CLASSNAME);
    }

    if (this.#lastBandRow !== null && this.#lastBandRow !== last) {
      removeClass(this.#lastBandRow, BAND_LAST_ROW_CLASSNAME);
    }

    if (first !== null) {
      addClass(first, BAND_FIRST_ROW_CLASSNAME);
    }

    if (last !== null) {
      addClass(last, BAND_LAST_ROW_CLASSNAME);
    }

    this.#firstBandRow = first;
    this.#lastBandRow = last;
  }

  /**
   * Brings the held rows that enter the filled band back into it. A husk leaves its box for its
   * place in the TBODY and loses its fixed height, and the cell renderers of this draw give it cells;
   * the row that kept its cells for the focus is a band row again. The rows that end a run of husks
   * come back from the last one, so no run is split for them.
   *
   * @param {HeldRows} held The rows of the hold.
   * @param {HeldRowRange} range The rows that enter the band.
   */
  #fillEnteringRows(held: HeldRows, range: HeldRowRange) {
    const fromLast = this.#huskBoxes.isLastOfRun(held.rows[range.to - held.start]);

    for (let step = 0; step <= range.to - range.from; step++) {
      const index = (fromLast ? range.to - step : range.from + step) - held.start;
      const TR = held.rows[index];

      held.heights[index] = 0;
      removeClass(TR, HELD_ROW_CLASSNAME);

      if (this.#keptRow === TR) {
        this.#keptOutOfBand = false;

      } else if (held.husks.delete(TR)) {
        this.#huskBoxes.unbox(TR);
        TR.style.height = held.pins.get(TR) ?? '';
        held.pins.delete(TR);
      }
    }
  }

  /**
   * In a table that mirrors another one, removes the held rows the mirrored table holds no more
   * (`planHeldRowsMirrorTrim`). The table that owns the hold removes no row before the hold ends.
   * When the row the mirrored table keeps as its persisted row is among them, it stays in the TBODY as
   * a persisted row, outside the held rows and out of the table's flow.
   *
   * @param {HeldRows} held The rows of the hold.
   */
  #trimHeldRows(held: HeldRows) {
    const mirrored = this.table.heldRowsMirror;

    if (mirrored === null) {
      return;
    }

    const trim = planHeldRowsMirrorTrim({ start: held.start, count: held.rows.length }, mirrored);
    const keptIndex = this.#keptRow !== null && this.#keptOutOfBand && this.#persistedRow === null ?
      this.#keptSourceRow - held.start : -1;

    if (trim.trailing > 0) {
      const from = held.rows.length - trim.trailing;

      held.trailingHeight -= sumSlice(held.heights, from, held.rows.length);
      this.#removeHeldRowsAround(held, from, held.rows.length, keptIndex);
    }

    if (trim.leading > 0) {
      held.leadingHeight -= sumSlice(held.heights, 0, trim.leading);
      this.#removeHeldRowsAround(held, 0, trim.leading, keptIndex);
      held.start += trim.leading;
    }
  }

  /**
   * Removes a run of held rows from the TBODY and from the hold, except the row that holds the focus:
   * that row leaves the hold but stays in the TBODY, as a persisted row before or after the rows that
   * remain.
   *
   * @param {HeldRows} held The rows of the hold.
   * @param {number} from The index of the first row to remove.
   * @param {number} to The index after the last row to remove.
   * @param {number} keptIndex The index of the row that holds the focus, `-1` when the hold has none
   *   outside the filled band.
   */
  #removeHeldRowsAround(held: HeldRows, from: number, to: number, keptIndex: number) {
    if (keptIndex < from || keptIndex >= to) {
      this.#removeHeldRows(held, from, to);

      return;
    }

    const keptRow = held.rows[keptIndex];

    this.#removeHeldRows(held, keptIndex + 1, to);
    this.#removeHeldRows(held, from, keptIndex);
    this.#huskBoxes.unbox(keptRow);
    held.rows.splice(from, 1);
    held.heights.splice(from, 1);
    held.pins.delete(keptRow);

    removeClass(keptRow, HELD_ROW_CLASSNAME);

    addClass(keptRow, PERSISTED_ROW_CLASSNAME);
    this.#keptLeading = from === 0;
    this.#persistedRow = { element: keptRow, sourceRow: this.#keptSourceRow, leading: this.#keptLeading };
  }

  /**
   * Removes a run of held rows from the document and from the hold, one row at a time from the end of
   * the run; a boxed husk leaves its box, and a husk whose boxes are gone already (`HuskBoxes#clear`)
   * needs no removal. One `Range#deleteContents()` over the run removes the same rows, but a live range is updated
   * on every node it removes: for 5,000 rows in each of two tables it took 11 ms in Chromium and
   * 185 ms in WebKit, against 9 ms and 20 ms for this loop (Firefox: 20 ms and 24 ms).
   * `replaceChildren()` with the rows that stay, and a TBODY taken out of the table for the removal,
   * are faster still in Chromium, but both detach the rows that stay, so the focused row loses the focus.
   *
   * @param {HeldRows} held The rows of the hold.
   * @param {number} from The index of the first row to remove.
   * @param {number} to The index after the last row to remove.
   */
  #removeHeldRows(held: HeldRows, from: number, to: number) {
    if (to <= from) {
      return;
    }

    const rootNode = this.rootNode as HTMLElement;

    for (let index = to - 1; index >= from; index--) {
      const TR = held.rows[index];

      if (this.#huskBoxes.isBoxed(TR)) {
        this.#huskBoxes.remove(TR);

      } else if (TR.parentNode === rootNode) {
        rootNode.removeChild(TR);
      }
    }

    held.rows.splice(from, to - from).forEach(TR => held.pins.delete(TR));
    held.heights.splice(from, to - from);
  }

  /**
   * Ends the row hold: every row outside the filled band leaves the TBODY, so it holds the band the
   * previous render filled and the ordinary path can take over. The husks leave with their boxes, one
   * removal for each run. The row that holds the focus stays, as a persisted row before or after the
   * band.
   */
  #releaseHeldRows() {
    const held = this.#held;

    if (held === null) {
      return;
    }

    this.#held = null;
    this.#huskBoxes.clear();

    const bandEnd = held.filledEnd - held.start + 1;
    const keptIndex = this.#keptRow !== null && this.#keptOutOfBand && this.#persistedRow === null ?
      this.#keptSourceRow - held.start : -1;

    this.#removeHeldRowsAround(held, bandEnd, held.rows.length, keptIndex);
    this.#removeHeldRowsAround(held, 0, held.filledStart - held.start, keptIndex);
  }

  /**
   * Arranges the TBODY for a draw around the row to keep: the row that holds the browser focus, or
   * this table's row of the grid row that holds it in the other table that draws the same rows.
   * That row is never moved, detached or given another source row: a reader that follows the focus
   * would announce the new content of the focused cell and lose its place. While its source row is
   * inside the band it stands at its own index and every other element is moved around it. While it
   * is outside, it stays in the TBODY as a persisted row (the same element with the same content),
   * before the band's rows when its row index is lower and after them when it is higher, marked with
   * a class that takes it out of the table's flow. It leaves on the first render after the focus left
   * it, never between renders: the accessibility pass names its cells in `aria-owns` until then. It is
   * an ordinary band row again when its source row is rendered.
   *
   * The source row of the focused element is remembered from the previous render, so a draw pays one
   * active-element read; only a row that took the focus since then is looked up by its index.
   *
   * @param {number} nextOffset The source row the first band element will hold on this draw.
   * @param {number} nextSize The number of rows this draw will render.
   * @returns {boolean} `true` when the TBODY holds exactly the band this draw renders, arranged around
   *   the kept row; `false` when no row is kept and the ordinary recycling decides.
   */
  #keepFocusedRow(nextOffset: number, nextSize: number): boolean {
    if (!this.table.keepsFocusedRow) {
      return false;
    }

    const rootNode = this.rootNode as HTMLElement;
    const focusedRow = this.#findRowToKeep();

    if (this.#keptRow !== null && this.#keptRow !== focusedRow) {
      this.#releaseKeptRow();
    }

    if (focusedRow === null || !this.#resolveKeptRow(focusedRow)) {
      return false;
    }

    const wasInBand = !this.#keptOutOfBand;
    const bandCount = rootNode.childElementCount - (wasInBand ? 0 : 1);
    const plan = planKeptRow({
      sourceRow: this.#keptSourceRow,
      wasInBand,
      wasLeading: this.#keptLeading,
      bandCount,
      lastOffset: this.#lastOffset,
      nextOffset,
      nextSize,
      rowsKnown: this.#holdsLastBand(bandCount),
      recyclingAllowed: this.table.isRowRecyclingAllowed(),
    });

    this.#applyKeptRowPlan(focusedRow, plan);

    return true;
  }

  /**
   * Makes the focused row the kept row and resolves the source row it shows. A row kept since the
   * previous render keeps the source row recorded then. A row that took the focus since is a band
   * row, and its source row follows from its index, which is only known while the TBODY holds the
   * band of the previous render in the same index-mapper state.
   *
   * @param {HTMLElement} focusedRow The TR that holds the focus.
   * @returns {boolean} `false` when the source row cannot be told; the row is then not kept on this draw.
   */
  #resolveKeptRow(focusedRow: HTMLElement): boolean {
    const rootNode = this.rootNode as HTMLElement;

    if (this.#keptRow === focusedRow && this.#keptOutOfBand) {
      return true;
    }

    if (!this.#holdsLastBand(rootNode.childElementCount)) {
      this.#keptRow = null;

      return false;
    }

    if (this.#keptRow !== focusedRow) {
      this.#keptRow = focusedRow;
      this.#keptSourceRow = this.#lastOffset + Array.prototype.indexOf.call(rootNode.children, focusedRow);
    }

    return true;
  }

  /**
   * Tells whether the band elements of the TBODY hold the rows the previous render gave them, in
   * order: there was such a render, the index-mapper state is the same, and nothing else added or
   * removed a row element since.
   *
   * @param {number} bandCount The number of band elements in the TBODY.
   * @returns {boolean}
   */
  #holdsLastBand(bandCount: number): boolean {
    return this.#lastOffset >= 0 && this.#lastSize > 0 &&
      this.table.renderEpoch === this.#lastEpoch && bandCount === this.#lastSize;
  }

  /**
   * Carries out a plan: takes the elements the two groups lose out of the TBODY, puts them back where
   * a group gains one (a new element when none is left), and marks the kept row as persisted or as a
   * band row. The kept row itself is not touched.
   *
   * @param {HTMLElement} keptRow The row that holds the focus.
   * @param {KeptRowPlan} plan The plan of this draw.
   */
  #applyKeptRowPlan(keptRow: HTMLElement, plan: KeptRowPlan) {
    const rootNode = this.rootNode as HTMLElement;
    const freed: Element[] = [];

    this.#dropRows(freed, plan.before, () => rootNode.firstElementChild, () => keptRow.previousElementSibling);
    this.#dropRows(freed, plan.after, () => keptRow.nextElementSibling, () => rootNode.lastElementChild);
    this.#addRows(freed, plan.before, () => rootNode.firstElementChild, () => keptRow);
    this.#addRows(freed, plan.after, () => keptRow.nextElementSibling, () => null);

    if (plan.inBand === this.#keptOutOfBand) {
      if (plan.inBand) {
        removeClass(keptRow, PERSISTED_ROW_CLASSNAME);
      } else {
        addClass(keptRow, PERSISTED_ROW_CLASSNAME);
      }
    }

    this.#keptOutOfBand = !plan.inBand;
    this.#keptLeading = plan.leading;
    this.#persistedRow = plan.inBand ?
      null : { element: keptRow, sourceRow: this.#keptSourceRow, leading: plan.leading };
  }

  /**
   * Takes the elements a group loses out of the TBODY.
   *
   * @param {Element[]} freed The list the removed elements are added to.
   * @param {RowGroupChange} change The change of the group.
   * @param {function(): Element | null} front Returns the group's first element.
   * @param {function(): Element | null} back Returns the group's last element.
   */
  #dropRows(freed: Element[], change: RowGroupChange, front: () => Element | null, back: () => Element | null) {
    const rootNode = this.rootNode as HTMLElement;

    for (let i = 0; i < change.dropFront; i++) {
      freed.push(rootNode.removeChild(front()!));
    }
    for (let i = 0; i < change.dropBack; i++) {
      freed.push(rootNode.removeChild(back()!));
    }
  }

  /**
   * Gives a group the elements it gains, from the freed ones first.
   *
   * @param {Element[]} freed The elements taken out of the TBODY on this draw.
   * @param {RowGroupChange} change The change of the group.
   * @param {function(): Element | null} beforeFront Returns the element a new first element goes before.
   * @param {function(): Element | null} beforeBack Returns the element a new last element goes before.
   */
  #addRows(
    freed: Element[],
    change: RowGroupChange,
    beforeFront: () => Element | null,
    beforeBack: () => Element | null,
  ) {
    const rootNode = this.rootNode as HTMLElement;

    for (let i = 0; i < change.addFront; i++) {
      noteAttached(rootNode.insertBefore(freed.pop() ?? this.nodesPool!.obtain(), beforeFront()));
    }
    for (let i = 0; i < change.addBack; i++) {
      noteAttached(rootNode.insertBefore(freed.pop() ?? this.nodesPool!.obtain(), beforeBack()));
    }
  }

  /**
   * Returns the row this draw keeps for the browser focus: the row of this TBODY that holds the focused
   * element, or the row that shows the grid row the focus is in when another table of that row holds it
   * (`TableRenderer#partnerFocusedRow`). The tables that draw one grid row keep it together, so the row
   * that stands for it in the accessibility tree and the cells it takes from the other table stay.
   *
   * @returns {HTMLElement | null}
   */
  #findRowToKeep(): HTMLElement | null {
    return this.#findFocusedRow() ?? this.#rowOfSource(this.table.partnerFocusedRow);
  }

  /**
   * Returns the row element that shows a source row before this draw arranges the TBODY.
   *
   * @param {number} sourceRow The source row, `-1` for none.
   * @returns {HTMLElement | null} The element, `null` when the TBODY holds none for the row or cannot tell.
   */
  #rowOfSource(sourceRow: number): HTMLElement | null {
    if (sourceRow < 0) {
      return null;
    }

    if (this.#keptRow !== null && this.#keptSourceRow === sourceRow) {
      return this.#keptRow;
    }

    if (this.#held !== null) {
      return this.#held.rows[sourceRow - this.#held.start] ?? null;
    }

    const rootNode = this.rootNode as HTMLElement;
    const persistedRow = this.#persistedRow;
    const index = sourceRow - this.#lastOffset;

    if (index < 0 || index >= this.#lastSize ||
        !this.#holdsLastBand(rootNode.childElementCount - (persistedRow === null ? 0 : 1))) {
      return null;
    }

    return rootNode.children[index + (persistedRow?.leading ? 1 : 0)] as HTMLElement;
  }

  /**
   * Returns the source row of the row of this TBODY that holds the focused element of the document. The
   * draw cycle hands it to the other table that draws the same grid rows (`TableRenderer#partnerFocusedRow`).
   *
   * @returns {number} The source row, `-1` when no row of this TBODY holds the focus or the row is not known.
   */
  getFocusedSourceRow(): number {
    const focusedRow = this.#findFocusedRow();

    if (focusedRow === null) {
      return -1;
    }

    if (focusedRow === this.#keptRow) {
      return this.#keptSourceRow;
    }

    if (this.#held !== null) {
      return this.getHeldSourceRow(focusedRow);
    }

    const rootNode = this.rootNode as HTMLElement;
    const persistedRow = this.#persistedRow;

    if (!this.#holdsLastBand(rootNode.childElementCount - (persistedRow === null ? 0 : 1))) {
      return -1;
    }

    return this.#lastOffset + Array.prototype.indexOf.call(rootNode.children, focusedRow) -
      (persistedRow?.leading ? 1 : 0);
  }

  /**
   * Returns the TR of this TBODY that holds the focused element of the document, `null` when none does.
   *
   * @returns {HTMLElement | null}
   */
  #findFocusedRow(): HTMLElement | null {
    const focusedElement = getDeepActiveElement((this.rootNode as HTMLElement).ownerDocument);

    return focusedElement === null ? null : this.#rowOf(focusedElement as HTMLElement);
  }

  /**
   * Stops keeping the row. A persisted row leaves the TBODY: the focus is not in it any more, and its
   * source row is rendered by no band row, so nothing takes its place.
   */
  #releaseKeptRow() {
    const keptRow = this.#keptRow;

    this.#keptRow = null;

    if (keptRow === null || !this.#keptOutOfBand) {
      return;
    }

    this.#keptOutOfBand = false;
    this.#persistedRow = null;
    removeClass(keptRow, PERSISTED_ROW_CLASSNAME);

    if (keptRow.parentNode === this.rootNode) {
      (this.rootNode as HTMLElement).removeChild(keptRow);
    }

    this.orderView.setReserved(0, 0);
  }

  /**
   * Gives the focus back to an element the rotation detached and re-attached, on an engine that
   * blurred it on removal. Runs after the row pass has settled the TBODY, so the `focusin` this fires
   * reaches its listeners with every TR in place; nothing in the tree renders or reads a cell element
   * from a focus event, and an editor's input lives outside the TBODY, so it is never the element
   * this refocuses.
   *
   * @param {HTMLElement|null} focusedElement The element `#recycleRows` found focused inside the band.
   */
  #restoreFocus(focusedElement: HTMLElement | null) {
    if (focusedElement === null) {
      return;
    }

    const rootDocument = (this.rootNode as HTMLElement).ownerDocument;

    if (getDeepActiveElement(rootDocument) !== focusedElement) {
      focusedElement.focus({ preventScroll: true });
    }
  }

  /**
   * On a scroll-driven draw, rotates the TR elements so a row that stays in the rendered band keeps
   * its TR (and so its TDs). The rows that scrolled out wrap to the other end and are overwritten by
   * the rows that scrolled in. After the rotation the TR at index `i` holds source row
   * `nextOffset + i` for every row that was already rendered, which is exactly what the cell pass is
   * about to paint there – so the host's paint stamps match for the whole overlap and, under
   * `renderMode: 'onChange'`, those cells are left as they are. Only rows that LEAVE the band wrap:
   * a band that moves up and grows past its old end at the same time (a refill re-pass, or a
   * recompute with non-uniform heights) keeps every tail row in place and gets fresh TRs for the
   * front slots the leaving rows cannot fill; `start()` counts them as part of the band.
   *
   * @param {number} nextOffset The source row the first TR will hold on this draw.
   * @param {number} nextSize The number of rows this draw will render.
   * @returns {HTMLElement|null} The focused element the move detached, for `#restoreFocus` to give the
   *   focus back to once the band has settled; `null` when nothing was rotated or nothing was focused
   *   inside the band.
   */
  #recycleRows(nextOffset: number, nextSize: number): HTMLElement | null {
    if (!this.table.isRowRecyclingAllowed()) {
      return null;
    }

    const rootNode = this.rootNode as HTMLElement;
    const lastSize = this.#lastSize;
    const delta = nextOffset - this.#lastOffset;
    const shift = Math.abs(delta);

    if (
      this.#lastOffset < 0 ||
      lastSize === 0 ||
      // An empty band renders nothing; `nextOffset` is then a sentinel, not a real offset, so the
      // delta it produces is meaningless and the rotation would move rows `start()` is about to drop.
      nextSize === 0 ||
      delta === 0 ||
      // No row survives the move, so every TR would be repainted anyway: rotating them is pure cost.
      // The rotation moves elements that exist, so in either direction the shift must stay below the
      // previous size (scrolling up past it would run the move out of elements). Scrolling up, the
      // survivors are the new band's rows past the shift, so the shift must stay below the new size
      // too; scrolling down the new size takes no part, and a band that shrinks on the same draw
      // still keeps the rows past the shift (`start()` trims the rest).
      shift >= lastSize ||
      (delta < 0 && shift >= nextSize) ||
      // The offsets are renderable indexes, and a renderable index names the same row only within one
      // index-mapper state. A mapping change with no render in between (a hide, a trim, a move, a
      // sort) advances the host's epoch; the delta then compares two different spaces and the rows
      // are rebuilt in place instead. The host repaints every cell after such a change anyway.
      this.table.renderEpoch !== this.#lastEpoch ||
      rootNode.childElementCount !== lastSize
    ) {
      return null;
    }

    const rootDocument = rootNode.ownerDocument;
    // A focused element in a row that leaves the band is detached with its row for the duration of
    // the move. Chromium blurs a removed element only at its next rendering step, by which time the
    // row is back; an engine that blurs at once would drop the browser focus to the body here, and
    // the grid's focus state with it (a `focusout` with no `focusin` to follow). In that case the
    // element gets the focus back, without scrolling to it. This keeps the focus WHERE it was, on an
    // element the cell pass is about to paint another row into; it does not preserve what the element
    // shows. A TD outlives that paint, so the grid's own cell focus survives; an embedded control
    // does only if its renderer updates it in place, exactly as on a stationary grid. Read through
    // `getDeepActiveElement`: inside a shadow root `document.activeElement` is the host, which the
    // TBODY never contains. The reverse holds for a control inside a web-component cell: `contains`
    // stops at the cell's shadow boundary, so the band holds the element when it holds the element
    // itself or one of its shadow hosts. `activeElement` stays set while the document does not hold
    // the focus (a blurred iframe), and giving it the focus back would pull the focus into the frame,
    // so the restore is only armed while the document has it.
    const focusedElement = rootDocument.hasFocus() ? getDeepActiveElement(rootDocument) : null;
    const focusedInBand = focusedElement !== null && (
      rootNode.contains(focusedElement) ||
      getShadowHostChain(focusedElement).some(host => rootNode.contains(host))
    );
    const fragment = rootDocument.createDocumentFragment();

    if (delta > 0) {
      // Scrolled down: the first `delta` rows left the band – send them to the bottom, in order.
      for (let i = 0; i < delta; i++) {
        noteAttached(fragment.appendChild(rootNode.firstElementChild!));
      }
      rootNode.appendChild(fragment);

    } else {
      // Scrolled up: the rows past the new band's end left it – send them to the top, in order. When
      // the band also grew at its end, fewer than `-delta` rows leave, and the remaining front slots
      // get fresh TRs so that every row still in the band keeps its own element.
      const leaving = Math.max(0, (this.#lastOffset + lastSize) - (nextOffset + nextSize));
      const rotated = Math.min(shift, leaving);

      for (let i = 0; i < rotated; i++) {
        noteAttached(fragment.insertBefore(rootNode.lastElementChild!, fragment.firstChild));
      }
      for (let i = rotated; i < shift; i++) {
        noteAttached(fragment.insertBefore(this.nodesPool!.obtain() as HTMLElement, fragment.firstChild));
      }
      rootNode.insertBefore(fragment, rootNode.firstChild);
    }

    if (!focusedInBand) {
      return null;
    }

    // A band that shrinks on the same draw drops the TRs past `nextSize` in `start()`, and a
    // leaving row that wrapped to that end goes with them. A dropped element cannot take the focus
    // back, and the grid would lose the browser focus with it. Keep the focused row's TR inside the
    // band instead: swap it with the last surviving slot, whose row then repaints into this element
    // (its stamp names another element), exactly as a stationary grid keeps the focused element and
    // paints another row into it.
    const focusedRow = this.#rowOf(focusedElement as HTMLElement);
    const focusedIndex = focusedRow === null ? -1 : Array.prototype.indexOf.call(rootNode.children, focusedRow);

    if (focusedRow !== null && focusedIndex >= nextSize) {
      const survivor = rootNode.children[nextSize - 1];
      const after = focusedRow.nextSibling;

      noteAttached(rootNode.insertBefore(focusedRow, survivor));
      noteAttached(rootNode.insertBefore(survivor, after));
    }

    return focusedElement as HTMLElement;
  }

  /**
   * Returns the TR of this TBODY that holds the element, crossing the shadow boundary of a
   * web-component cell through the element's shadow hosts; `null` when no TR of this TBODY holds it.
   *
   * @param {HTMLElement} element The focused element.
   * @returns {HTMLElement|null}
   */
  #rowOf(element: HTMLElement): HTMLElement | null {
    const rootNode = this.rootNode as HTMLElement;
    const lightNode = rootNode.contains(element) ?
      element :
      getShadowHostChain(element).find(host => rootNode.contains(host));
    const row = lightNode?.closest('tr') ?? null;

    return row !== null && row.parentNode === rootNode ? row as HTMLElement : null;
  }
}
