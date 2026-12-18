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
import {
  BAND_FIRST_ROW_CLASSNAME,
  BAND_LAST_ROW_CLASSNAME,
  PERSISTED_ROW_CLASSNAME,
  planKeptRow,
} from './persistedRow';
import type { KeptRowPlan, RowGroupChange } from './persistedRow';
import { noteAttached } from '../utils/attachedRows';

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
   * The row that holds the focus on the draw in progress while that draw could not keep it as a kept
   * row, `null` otherwise. `#spareFocusedRow` takes it.
   *
   * @type {HTMLElement | null}
   */
  #unkeptFocusedRow: HTMLElement | null = null;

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
  }

  /**
   * Returns currently rendered node.
   *
   * @param {string} visualIndex Visual index of the rendered node (it always goeas from 0 to N).
   * @returns {HTMLTableRowElement}
   */
  getRenderedNode(visualIndex: number) {
    return this.orderView.getNode(visualIndex);
  }

  /**
   * Tells whether a row element keeps its cells outside the rendered band because it holds the browser
   * focus: the persisted row. The selection pass keeps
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
    if (this.#persistedRow === null) {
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
    // draws the row's band in the leading column segment, usually the main table (`isGridRowOfTable`).
    const treeLayout = ariaEnabled ? this.table.getAriaTreeLayout() : null;
    let gridRows = 0;

    // A reader keeps the position it learned for a row. When the column headers that shift every row's index
    // appear or go, each row gets a new accessibility object, once, so the reader counts again.
    const rebuildAllRows = this.#hasColumnHeadersCountChanged();
    const nextOffset = rowsToRender > 0 ? this.table.renderedRowToSource(0) : 0;
    const focusedElement = this.#arrangeBandRows(nextOffset, rowsToRender);

    // Recorded right after the elements were rotated and the band was sized, so the record describes
    // the TBODY from here on whatever a later pass does with it. The epoch says which index-mapper
    // state the offset belongs to.
    this.#lastOffset = nextOffset;
    this.#lastSize = rowsToRender;
    this.#lastEpoch = this.table.renderEpoch;

    let firstBandRow: HTMLElement | null = null;
    let lastBandRow: HTMLElement | null = null;

    for (let visibleRowIndex = 0; visibleRowIndex < rowsToRender; visibleRowIndex++) {
      this.orderView.render();

      const TR = this.orderView.getCurrentNode();
      const sourceRowIndex = this.table.renderedRowToSource(visibleRowIndex);
      const isGridRow = ariaEnabled && rowsHoldCells && (
        treeLayout === null || isGridRowOfTable(this.table.activeOverlayName, treeLayout, sourceRowIndex)
      );

      firstBandRow ??= TR;
      lastBandRow = TR ?? lastBandRow;
      gridRows += isGridRow ? 1 : 0;

      if (TR) {
        this.#paintRow(TR, sourceRowIndex, isGridRow, rebuildAllRows);
      }
    }

    this.orderView.end();

    if (ariaEnabled && gridRows > 0) {
      giveRowGroupRole(this.rootNode as HTMLElement);

    } else if (ariaEnabled) {
      dropRowGroupRole(this.rootNode as HTMLElement);
    }

    this.#restoreFocus(focusedElement);

    this.#markBandEdges(firstBandRow, lastBandRow);
  }

  /**
   * Arranges the TBODY for a draw: the row that holds the focus is kept, the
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

    this.#spareFocusedRow(nextSize);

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
   * Marks the first and the last row of the band this draw rendered, while another row stands before
   * or after them in the TBODY (a persisted row), and takes the marks off the
   * rows that held them. The stylesheet finds the first and the last row by `:first-child` and
   * `:last-child`, and by these classes when the child at that end is not a band row (see
   * `BAND_FIRST_ROW_CLASSNAME`). A TBODY that holds only its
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

    if (focusedRow === null) {
      return false;
    }

    if (!this.#resolveKeptRow(focusedRow)) {
      this.#unkeptFocusedRow = focusedRow;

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
      if (this.table.renderEpoch === this.#lastEpoch) {
        return true;
      }

      this.#absorbKeptRow();

      return false;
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
   * Makes the row kept outside the band an element of the band again, in the place it stands in, after
   * the index mapping changed. The source row recorded for it belongs to the previous mapping, so the
   * row cannot be kept as that row: it would keep a row index and coordinates no row of the grid has.
   * The element holds the focus, so it is not removed and not moved. The TBODY then holds one element
   * more than the previous band, and `#spareFocusedRow` takes the elements this draw has no row for
   * from around it. The draw paints every row in place, the kept element included, as it does for a
   * row kept inside the band.
   */
  #absorbKeptRow() {
    const keptRow = this.#keptRow;

    this.#keptRow = null;
    this.#keptOutOfBand = false;
    this.#persistedRow = null;

    if (keptRow !== null) {
      removeClass(keptRow, PERSISTED_ROW_CLASSNAME);
    }
  }

  /**
   * Takes the row elements this draw has no row for out of the TBODY, on a draw that could not keep the
   * row that holds the focus (the index mapping changed since the rows were rendered, or the TBODY does
   * not hold the previous band). The order view sizes the band by removing elements from the end of the
   * TBODY, whichever element stands there. The focused row can stand there: a row kept after the band
   * is the last child, and a band that shrinks drops the row the focus is in. A removed element loses
   * the focus, and the grid cannot take it back without a reader announcing the cell again. So the
   * surplus leaves here first: from the end while the last element is not the focused row, from the
   * start after that. The focused row stays where it is and the draw paints a row of the band into it.
   * A draw with no rows spares nothing.
   *
   * @param {number} nextSize The number of rows this draw will render.
   */
  #spareFocusedRow(nextSize: number) {
    const focusedRow = this.#unkeptFocusedRow;
    const rootNode = this.rootNode as HTMLElement;

    this.#unkeptFocusedRow = null;

    if (focusedRow === null || nextSize === 0 || focusedRow.parentNode !== rootNode) {
      return;
    }

    while (rootNode.childElementCount > nextSize) {
      rootNode.removeChild(rootNode.lastElementChild === focusedRow ?
        rootNode.firstElementChild! : rootNode.lastElementChild!);
    }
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

    if (this.#keptRow !== null && this.#keptSourceRow === sourceRow && this.table.renderEpoch === this.#lastEpoch) {
      return this.#keptRow;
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

    if (focusedRow === this.#keptRow && this.table.renderEpoch === this.#lastEpoch) {
      return this.#keptSourceRow;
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
