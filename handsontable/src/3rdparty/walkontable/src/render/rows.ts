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
import { PERSISTED_ROW_CLASSNAME, planKeptRow } from './persistedRow';
import type { KeptRowPlan, RowGroupChange } from './persistedRow';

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
   * Returns the row that is kept in the TBODY outside the rendered band because it holds the focus.
   * Every reader that resolves a row element from its index in the TBODY has to skip it.
   *
   * @returns {PersistedRow | null}
   */
  getPersistedRow(): PersistedRow | null {
    return this.#persistedRow;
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
    const { rowsToRender, paintFromRow } = this.table;

    if (!performanceWarningAppeared && rowsToRender > 1000) {
      performanceWarningAppeared = true;
      warn(toSingleLine`Performance tip: Handsontable rendered more than 1000 visible rows.\x20
        Consider limiting the number of rendered rows by specifying the table height and/or\x20
        turning off the "renderAllRows" option.`);
    }

    // A row is a `row`, and its section a `rowgroup`, only while the row holds a cell: a side clone that was
    // turned off is drawn one last time with the master's rows and none of its columns.
    const rowsHoldCells = this.table.columnsToRender + this.table.rowHeadersCount > 0;

    if (this.table.isAriaEnabled()) {
      if (rowsToRender > 0 && rowsHoldCells) {
        giveRowGroupRole(this.rootNode as HTMLElement);
      } else {
        dropRowGroupRole(this.rootNode as HTMLElement);
      }
    }

    // A reader keeps the position it learned for a row. When the column headers that shift every row's index
    // appear or go, each row gets a new accessibility object, once, so the reader counts again.
    const rebuildAllRows = this.#hasColumnHeadersCountChanged();
    const nextOffset = rowsToRender > 0 ? this.table.renderedRowToSource(0) : 0;
    const focusedElement = this.#keepFocusedRow(nextOffset, rowsToRender) ?
      null : this.#recycleRows(nextOffset, rowsToRender);
    const persistsRow = this.#keptRow !== null && this.#keptOutOfBand;

    this.orderView
      .setReserved(persistsRow && this.#keptLeading ? 1 : 0, persistsRow && !this.#keptLeading ? 1 : 0)
      .setSize(rowsToRender)
      .setOffset(nextOffset)
      .start();

    // Recorded right after the elements were rotated and the band was sized, so the record describes
    // the TBODY from here on whatever a later pass does with it. The epoch says which index-mapper
    // state the offset belongs to.
    this.#lastOffset = nextOffset;
    this.#lastSize = rowsToRender;
    this.#lastEpoch = this.table.renderEpoch;

    for (let visibleRowIndex = 0; visibleRowIndex < rowsToRender; visibleRowIndex++) {
      this.orderView.render();

      const TR = this.orderView.getCurrentNode();
      const sourceRowIndex = this.table.renderedRowToSource(visibleRowIndex);

      if (!TR || (visibleRowIndex < paintFromRow && !rebuildAllRows)) {
        continue; // eslint-disable-line no-continue
      }

      if (this.table.isAriaEnabled() && rowsHoldCells) {
        setAttribute(TR, [
          A11Y_ROW(),
          // `aria-rowindex` is incremented by both tbody and thead rows.
          A11Y_ROWINDEX(sourceRowIndex + (
            (this.table.rowUtils?.deps?.getColumnHeaders() as Function[])?.length ?? 0
          ) + 1),
        ]);

        if (rebuildAllRows) {
          rebuildAccessibilityObject(TR);
        }
      } else if (this.table.isAriaEnabled()) {
        dropRowRole(TR);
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

    this.orderView.end();
    this.#restoreFocus(focusedElement);
  }

  /**
   * Arranges the TBODY for a draw around the row that holds the browser focus, on the master table.
   * That row is never moved, detached or given another source row: a reader that follows the focus
   * would announce the new content of the focused cell and lose its place. While its source row is
   * inside the band it stands at its own index and every other element is moved around it. While it
   * is outside, it stays in the TBODY as a persisted row (the same element with the same content),
   * before the band's rows when its row index is lower and after them when it is higher, marked with
   * a class that takes it out of the table's flow. It leaves when the focus leaves it (`#onFocusOut`,
   * or the next render), and is an ordinary band row again when its source row is rendered.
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
    if (this.table.activeOverlayName !== 'master') {
      return false;
    }

    const rootNode = this.rootNode as HTMLElement;
    const focusedRow = this.#findFocusedRow();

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
        keptRow.removeEventListener('focusout', this.#onFocusOut);
      } else {
        addClass(keptRow, PERSISTED_ROW_CLASSNAME);
        keptRow.addEventListener('focusout', this.#onFocusOut);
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
      rootNode.insertBefore(freed.pop() ?? this.nodesPool!.obtain(), beforeFront());
    }
    for (let i = 0; i < change.addBack; i++) {
      rootNode.insertBefore(freed.pop() ?? this.nodesPool!.obtain(), beforeBack());
    }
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
    keptRow.removeEventListener('focusout', this.#onFocusOut);
    removeClass(keptRow, PERSISTED_ROW_CLASSNAME);

    if (keptRow.parentNode === this.rootNode) {
      (this.rootNode as HTMLElement).removeChild(keptRow);
    }

    this.orderView.setReserved(0, 0);
  }

  /**
   * Releases the persisted row when the focus leaves it. A focus that moves to another element says
   * so in the event; with no such element the focus either went nowhere, or the window lost it while
   * the document still names the element as active, and then the row stays.
   *
   * @param {FocusEvent} event The `focusout` event of the persisted row.
   */
  #onFocusOut = (event: FocusEvent) => {
    const keptRow = this.#keptRow;

    if (keptRow === null || !this.#keptOutOfBand) {
      return;
    }

    const nextTarget = event.relatedTarget as Node | null;
    const staysInRow = nextTarget === null ? this.#findFocusedRow() === keptRow : keptRow.contains(nextTarget);

    if (!staysInRow) {
      this.#releaseKeptRow();
    }
  };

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
        fragment.appendChild(rootNode.firstElementChild!);
      }
      rootNode.appendChild(fragment);

    } else {
      // Scrolled up: the rows past the new band's end left it – send them to the top, in order. When
      // the band also grew at its end, fewer than `-delta` rows leave, and the remaining front slots
      // get fresh TRs so that every row still in the band keeps its own element.
      const leaving = Math.max(0, (this.#lastOffset + lastSize) - (nextOffset + nextSize));
      const rotated = Math.min(shift, leaving);

      for (let i = 0; i < rotated; i++) {
        fragment.insertBefore(rootNode.lastElementChild!, fragment.firstChild);
      }
      for (let i = rotated; i < shift; i++) {
        fragment.insertBefore(this.nodesPool!.obtain() as HTMLElement, fragment.firstChild);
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

      rootNode.insertBefore(focusedRow, survivor);
      rootNode.insertBefore(survivor, after);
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
