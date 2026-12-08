import { BasePlugin } from '../base';
import { closest, getDeepActiveElement, isHTMLElement, isShadowRoot } from '../../helpers/dom/element';
import { HOVER_BRIDGE_ATTRIBUTE } from '../../utils/ui/popup/marker';
import {
  computeErrorPopupPosition,
  computeStackedErrorPopupPosition,
} from '../../utils/ui/popup/placement/errorPopup';
import type { ErrorPopupPosition } from '../../utils/ui/popup/placement/errorPopup';
import { VALIDATION_MESSAGES_TITLE } from '../../i18n/constants';
import type { CellProperties } from '../../settings';
import type { CellCoords } from '../../3rdparty/walkontable/src';
import { LICENSE } from './feature.generated';

export const PLUGIN_KEY = 'validationMessages';
export const PLUGIN_PRIORITY = 395;

const POPUP_CLASS_NAME = 'htValidationMessage';
const POPUP_TITLE_CLASS_NAME = 'htValidationMessage__title';
const POPUP_MESSAGE_CLASS_NAME = 'htValidationMessage__message';
const COMMENT_BOX_CLASS_NAME = 'htComments';
const ERROR_MESSAGE_ATTRIBUTE = 'aria-errormessage';
/**
 * The Comments plugin's default `displayDelay`, used while Comments is off.
 */
const COMMENTS_DEFAULT_DISPLAY_DELAY = 250;
/**
 * The time the Comments editor waits before it hides once the pointer left it (`DEFAULT_HIDE_DELAY` of its
 * display switch). The popup waits as long, so two stacked popups close together, and the pointer can cross
 * the gap between them.
 */
const POINTER_HIDE_DELAY = 250;
/**
 * The theme variable the gap between the popup and a comment box it stacks on is read from. It is the one
 * `_formula-builder.scss` maps `--hfe-gap` to.
 */
const STACK_GAP_EXPRESSION = 'var(--ht-gap-size)';

/**
 * A cell, by its visual coordinates.
 */
interface CellPoint {
  row: number;
  col: number;
}

/**
 * A cell and the message shown for it.
 */
interface CellMessage extends CellPoint {
  message: string;
}

/**
 * Checks whether two cells are the same cell.
 *
 * @param {CellPoint|null} a The first cell.
 * @param {CellPoint|null} b The second cell.
 * @returns {boolean}
 */
function isSameCell(a: CellPoint | null, b: CellPoint | null): boolean {
  return a !== null && b !== null && a.row === b.row && a.col === b.col;
}

/**
 * @plugin ValidationMessages
 * @class ValidationMessages
 *
 * @description
 * The `ValidationMessages` plugin shows why a cell's value is invalid, in a small read-only popup next
 * to the cell. The message comes from the cell meta (`invalidReason`): the second argument of the
 * validator's callback, or the [`validationMessage`](@/api/options.md#validationmessage) option.
 *
 * The popup works like the Formula Builder error popup. It opens at once when the pointer enters an invalid
 * cell, or when an invalid cell gets the focus (a selected cell), at the inline end of the cell. It closes
 * when both the pointer and the focus have left the cell and the popup, and Escape closes it until the
 * pointer and the focus leave the cell. A value that an `allowInvalid: false` validator rejected shows its
 * message while the editor stays open. When the cell also shows its comment, the popup opens under the
 * comment box (or above it, when there is no room below).
 *
 * The popup is a `tooltip`, and the cell points at it through `aria-errormessage`.
 *
 * A cell whose value is a formula error gets no popup, because the formula error already has its own
 * message.
 *
 * @example
 * ```js
 * const hot = new Handsontable(container, {
 *   data: getData(),
 *   validationMessages: true,
 *   columns: [{
 *     validator(value, callback) {
 *       callback(value >= 1 && value <= 100, 'Enter a number from 1 to 100');
 *     },
 *   }],
 * });
 * ```
 */
export class ValidationMessages extends BasePlugin {
  /**
   * Returns the plugin key used to identify this plugin in Handsontable settings.
   */
  static get PLUGIN_KEY() {
    return PLUGIN_KEY;
  }

  /**
   * Returns the priority order used to determine the order in which plugins are initialized.
   */
  static get PLUGIN_PRIORITY() {
    return PLUGIN_PRIORITY;
  }

  /**
   * Returns the license token of the plugin, its display name, where it is checked, and the tiers that
   * include it.
   */
  static get LICENSE() {
    return LICENSE;
  }

  /**
   * The popup element, in the grid's portal.
   */
  #popup: HTMLElement | null = null;
  /**
   * The title element of the popup ("Error").
   */
  #popupTitle: HTMLElement | null = null;
  /**
   * The element of the popup that holds the message.
   */
  #popupMessage: HTMLElement | null = null;
  /**
   * The timer that opens the popup for the cell under the pointer, after the Comments display delay.
   */
  #showTimer: number | null = null;
  /**
   * The timer that runs a pointer leave, after the Comments hide delay.
   */
  #hideTimer: number | null = null;
  /**
   * The cell the popup is anchored to.
   */
  #activeCell: CellPoint | null = null;
  /**
   * The invalid cell under the pointer.
   */
  #pointerCell: CellPoint | null = null;
  /**
   * The invalid cell that holds the focus.
   */
  #focusCell: CellPoint | null = null;
  /**
   * The cell whose popup Escape closed. It opens no popup until the pointer and the focus have left it.
   */
  #suppressedCell: CellPoint | null = null;
  /**
   * The cell whose edited value an `allowInvalid: false` validator rejected, while its editor stays open.
   */
  #rejected: CellMessage | null = null;
  /**
   * The animation frame of a pending placement after a scroll.
   */
  #scrollFrame: number | null = null;
  /**
   * Watches the Comments editor's box, so the popup moves when the comment box shows, hides, moves or is resized.
   */
  #commentBoxObserver: MutationObserver | null = null;
  /**
   * The Comments editor's box the observer watches.
   */
  #observedCommentBox: HTMLElement | null = null;
  /**
   * Removes the `mouseout` listener of the observed comment box.
   */
  #removeCommentBoxListener: (() => void) | null = null;

  /**
   * Checks if the plugin is enabled in the Handsontable settings.
   *
   * @returns {boolean}
   */
  isEnabled(): boolean {
    return !!this.hot.getSettings()[PLUGIN_KEY];
  }

  /**
   * Enables the plugin functionality for this Handsontable instance.
   */
  enablePlugin(): void {
    if (this.enabled) {
      return;
    }

    this.#createPopup();

    const { rootElement, rootWindow } = this.hot;
    const popup = this.#popup!;

    this.addHook('afterRender', this.#onAfterRender);
    this.addHook('postAfterValidate', this.#onPostAfterValidate);

    this.eventManager.addEventListener(rootElement, 'mouseover', this.#onOver);
    this.eventManager.addEventListener(rootElement, 'mouseout', this.#onOut);
    this.eventManager.addEventListener(rootElement, 'focusin', this.#onFocusIn);
    this.eventManager.addEventListener(rootElement, 'focusout', this.#onFocusOut);
    this.eventManager.addEventListener(popup, 'mouseover', this.#onBridgeOver);
    this.eventManager.addEventListener(popup, 'mouseout', this.#onOut);
    this.eventManager.addEventListener(popup, 'focusout', this.#onFocusOut);
    this.eventManager.addEventListener(popup, 'mousedown', this.#onPopupMouseDown);
    this.eventManager.addEventListener(rootWindow, 'scroll', this.#onScroll, { capture: true });

    const rootNode = rootElement.getRootNode();

    if (isShadowRoot(rootNode)) {
      this.eventManager.addEventListener(rootNode, 'scroll', this.#onScroll, { capture: true });
    }

    this.eventManager.addEventListener(rootWindow, 'keydown', this.#onKeyDown, { capture: true });

    super.enablePlugin();
  }

  /**
   * Updates the plugin's state. This method is executed when `updateSettings()` is invoked with any
   * of the plugin's settings.
   */
  updatePlugin(): void {
    this.disablePlugin();
    this.enablePlugin();

    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin(): void {
    super.disablePlugin();

    this.#teardown();
  }

  /**
   * Destroys the plugin instance.
   */
  destroy(): void {
    this.#teardown();

    super.destroy();
  }

  /**
   * Returns the message shown for a cell: the reason of its invalid value, or `null` when the cell is valid,
   * has no message, or holds a formula error.
   *
   * @param {number} row The visual row index.
   * @param {number} column The visual column index.
   * @returns {string|null}
   */
  getMessage(row: number, column: number): string | null {
    if (this.#rejected && this.#rejected.row === row && this.#rejected.col === column) {
      return this.#rejected.message;
    }

    if (row < 0 || column < 0) {
      return null;
    }

    return this.#messageOf(row, column, this.hot.getCellMeta(row, column));
  }

  /**
   * Returns the cell whose message the popup shows now, or `null` when the popup is hidden.
   *
   * @returns {CellMessage|null}
   */
  getVisibleMessage(): CellMessage | null {
    const cell = this.#getShownCell();

    if (!cell || !this.#isVisible()) {
      return null;
    }

    return { row: cell.row, col: cell.col, message: this.#popupMessage?.textContent ?? '' };
  }

  /**
   * Shows the popup again for the cell that needs it now, places it, or closes it when that cell lost its
   * message.
   */
  refresh(): void {
    if (!this.enabled || !this.#popup) {
      return;
    }

    this.#dropStaleRejection();

    if (this.#rejected) {
      this.#anchorTo(this.#rejected);

      return;
    }

    if (!this.#activeCell) {
      return;
    }

    if (this.getMessage(this.#activeCell.row, this.#activeCell.col) === null) {
      this.#close();
      this.#anchorToRemainingCell();

      return;
    }

    this.#anchorTo(this.#activeCell);
  }

  /**
   * Removes the popup, its state, and the cell's link to it.
   */
  #teardown(): void {
    this.#cancelShow();
    this.#cancelHide();
    this.#cancelScrollReposition();
    this.#unobserveCommentBox();
    this.#close();
    this.#pointerCell = null;
    this.#focusCell = null;
    this.#suppressedCell = null;
    this.#rejected = null;
    this.#popup?.remove();
    this.#popup = null;
    this.#popupTitle = null;
    this.#popupMessage = null;
  }

  /**
   * Builds the popup element: a `tooltip` with an id the anchored cell points at through `aria-errormessage`,
   * holding a title ("Error") and the message under it, the structure of the Formula Builder error popup
   * (`.hfe-error__title`, `.hfe-error__message`). It is a hover
   * bridge (`HOVER_BRIDGE_ATTRIBUTE`): the Comments editor of the same cell stays open while the pointer is
   * over it.
   */
  #createPopup(): void {
    const { rootDocument } = this.hot;
    const popup = rootDocument.createElement('div');
    const title = rootDocument.createElement('div');
    const message = rootDocument.createElement('div');

    popup.className = POPUP_CLASS_NAME;
    popup.id = `${this.hot.guid}-validation-message`;
    popup.setAttribute('role', 'tooltip');
    popup.setAttribute(HOVER_BRIDGE_ATTRIBUTE, '');
    popup.setAttribute('dir', this.hot.isRtl() ? 'rtl' : 'ltr');
    popup.hidden = true;
    title.className = POPUP_TITLE_CLASS_NAME;
    message.className = POPUP_MESSAGE_CLASS_NAME;
    popup.append(title, message);

    this.hot.rootPortalElement.appendChild(popup);
    this.#popup = popup;
    this.#popupTitle = title;
    this.#popupMessage = message;
  }

  /**
   * Checks whether the popup is shown.
   *
   * @returns {boolean}
   */
  #isVisible(): boolean {
    return !!this.#popup && !this.#popup.hidden;
  }

  /**
   * Returns the cell the popup is shown for: the rejected edit first, then the anchored cell.
   *
   * @returns {CellPoint|null}
   */
  #getShownCell(): CellPoint | null {
    return this.#rejected ?? this.#activeCell;
  }

  /**
   * Forgets the rejected edit once its editor is closed or moved to another cell (Escape, or a valid value).
   */
  #dropStaleRejection(): void {
    if (this.#rejected === null) {
      return;
    }

    const editor = this.hot.getActiveEditor();

    if (!editor || !editor.isOpened() || editor.row !== this.#rejected.row || editor.col !== this.#rejected.col) {
      this.#rejected = null;
    }
  }

  /**
   * Returns the message of an invalid cell from its meta, or `null`.
   *
   * @param {number} row The visual row index.
   * @param {number} column The visual column index.
   * @param {CellProperties} cellMeta The cell meta.
   * @returns {string|null}
   */
  #messageOf(row: number, column: number, cellMeta: CellProperties): string | null {
    const reason = cellMeta.invalidReason;

    if (cellMeta.valid !== false || typeof reason !== 'string' || reason === '') {
      return null;
    }

    return this.#isFormulaError(row, column) ? null : reason;
  }

  /**
   * Checks whether the cell's value in the Formulas engine is an error (`#DIV/0!`, `#VALUE!`). Such a cell
   * has one message already, the formula error's, so this plugin shows none. The check reads the engine,
   * the way the FormulaBuilder plugin marks its error cells, so it works with or without that plugin.
   *
   * @param {number} row The visual row index.
   * @param {number} column The visual column index.
   * @returns {boolean}
   */
  #isFormulaError(row: number, column: number): boolean {
    const formulas = this.hot.getPlugin('formulas');

    if (!formulas?.enabled || !formulas.engine || formulas.sheetId === null) {
      return false;
    }

    const sheet = formulas.sheetId;
    const hfRow = formulas.rowAxisSyncer?.getHfIndexFromVisualIndex(row) ?? -1;
    const hfCol = formulas.columnAxisSyncer?.getHfIndexFromVisualIndex(column) ?? -1;

    if (hfRow < 0 || hfCol < 0 || formulas.engine.getSheetName(sheet) === undefined) {
      return false;
    }

    formulas.flushEngineEvaluation();

    const value: unknown = formulas.engine.getCellValue({ sheet, row: hfRow, col: hfCol });

    return typeof value === 'object' && value !== null && 'type' in value;
  }

  /**
   * Finds the invalid cell an event target sits in: a cell of this grid with a message. It is the "marked
   * cell" of the Formula Builder error popup.
   *
   * @param {EventTarget|null} target The event target.
   * @returns {CellPoint|null}
   */
  #cellFrom(target: EventTarget | null): CellPoint | null {
    if (!isHTMLElement(target) || !this.hot.rootElement.contains(target)) {
      return null;
    }

    const TD = closest(target, ['TD'], this.hot.rootElement);

    if (!TD) {
      return null;
    }

    const coords = this.hot.getCoords(TD);
    const row = coords?.row ?? -1;
    const col = coords?.col ?? -1;

    return this.getMessage(row, col) === null ? null : { row, col };
  }

  /**
   * Checks whether a node is part of the popup: the popup itself, or the comment box stacked over it.
   *
   * @param {EventTarget|null} node The node.
   * @returns {boolean}
   */
  #containsNode(node: EventTarget | null): boolean {
    if (!isHTMLElement(node)) {
      return false;
    }

    if (this.#popup?.contains(node)) {
      return true;
    }

    const commentBox = this.#observedCommentBox;

    return !!commentBox && commentBox.style.display === 'block' && commentBox.contains(node);
  }

  /**
   * The pointer or the focus entered an element: the popup opens for the invalid cell it sits in.
   *
   * @param {EventTarget|null} target The element.
   * @param {boolean} viaPointer Whether the pointer entered it, or the focus.
   */
  #handleEnter(target: EventTarget | null, viaPointer: boolean): void {
    const cell = this.#cellFrom(target);

    if (!cell) {
      return;
    }

    if (viaPointer) {
      this.#pointerCell = cell;
      this.#cancelHide();
    } else {
      this.#focusCell = cell;
    }

    if (isSameCell(cell, this.#suppressedCell)) {
      this.#cancelShow();

      if (this.#isVisible() && !isSameCell(this.#activeCell, cell)) {
        this.#close();
      }

      return;
    }

    if (viaPointer && !(this.#isVisible() && isSameCell(cell, this.#activeCell))) {
      this.#scheduleShow(cell);

      return;
    }

    this.#anchorTo(cell);
  }

  /**
   * Opens the popup for the cell under the pointer after the Comments display delay, so the popup and the
   * comment box of a commented cell appear together. The delay is the Comments plugin's `displayDelay` while
   * it is on, and its default otherwise.
   *
   * @param {CellPoint} cell The cell.
   */
  #scheduleShow(cell: CellPoint): void {
    this.#cancelShow();
    this.#showTimer = this.hot._registerTimeout(() => {
      this.#showTimer = null;

      if (isSameCell(this.#pointerCell, cell)) {
        this.#anchorTo(cell);
      }
    }, this.#getDisplayDelay());
  }

  /**
   * Returns the delay before the popup opens for the cell under the pointer.
   *
   * @returns {number}
   */
  #getDisplayDelay(): number {
    const comments = this.hot.getPlugin('comments');
    const delay = comments?.enabled ? comments.getSetting<number>('displayDelay') : undefined;

    return typeof delay === 'number' && delay >= 0 ? delay : COMMENTS_DEFAULT_DISPLAY_DELAY;
  }

  /**
   * Cancels a pending open.
   */
  #cancelShow(): void {
    if (this.#showTimer !== null) {
      this.hot.rootWindow.clearTimeout(this.#showTimer);
      this.#showTimer = null;
    }
  }

  /**
   * Cancels a pending pointer leave.
   */
  #cancelHide(): void {
    if (this.#hideTimer !== null) {
      this.hot.rootWindow.clearTimeout(this.#hideTimer);
      this.#hideTimer = null;
    }
  }

  /**
   * The pointer or the focus left an element. Moving into another invalid cell or into the popup keeps it.
   * Otherwise the popup moves to the cell the other source still holds, or closes: at once for the focus, and
   * after the Comments hide delay for the pointer, which a return to the cell, the popup or the stacked comment
   * box cancels (the pointer crosses the gap between the popup and the comment box that way).
   *
   * @param {EventTarget|null} relatedTarget The element the pointer or the focus moved to.
   * @param {boolean} viaPointer Whether the pointer left, or the focus.
   */
  #handleLeave(relatedTarget: EventTarget | null, viaPointer: boolean): void {
    if (this.#cellFrom(relatedTarget) !== null || this.#containsNode(relatedTarget)) {
      return;
    }

    if (!viaPointer) {
      this.#focusCell = null;
      this.#leave();

      return;
    }

    this.#cancelShow();

    if (this.#hideTimer === null) {
      this.#hideTimer = this.hot._registerTimeout(() => {
        this.#hideTimer = null;
        this.#pointerCell = null;
        this.#leave();
      }, POINTER_HIDE_DELAY);
    }
  }

  /**
   * Moves the popup to the cell the remaining source holds, or closes it, once a source left.
   */
  #leave(): void {
    if (this.#rejected) {
      return;
    }

    if (this.#isVisible() && (this.#pointerCell || this.#focusCell) && this.#anchorToRemainingCell()) {
      return;
    }

    if (!this.#isSuppressedCellHeld()) {
      this.#suppressedCell = null;
    }

    this.#close();
  }

  /**
   * Checks whether the pointer or the focus still holds the cell Escape closed the popup of.
   *
   * @returns {boolean}
   */
  #isSuppressedCellHeld(): boolean {
    const suppressed = this.#suppressedCell;

    if (suppressed === null) {
      return false;
    }

    if (isSameCell(this.#pointerCell, suppressed) || isSameCell(this.#focusCell, suppressed)) {
      return true;
    }

    const TD = this.hot.getCell(suppressed.row, suppressed.col);
    const active = getDeepActiveElement(this.hot.rootDocument);

    return !!TD && !!active && TD.contains(active);
  }

  /**
   * Anchors the popup to the cell the pointer or the focus still holds.
   *
   * @returns {boolean} `false` when that cell must not open the popup.
   */
  #anchorToRemainingCell(): boolean {
    const cell = this.#pointerCell ?? this.#focusCell;

    if (!cell || isSameCell(cell, this.#activeCell)) {
      return true;
    }

    if (isSameCell(cell, this.#suppressedCell) || this.getMessage(cell.row, cell.col) === null) {
      return false;
    }

    this.#anchorTo(cell);

    return true;
  }

  /**
   * Shows the popup for a cell, places it, and points the cell at it through `aria-errormessage`. While an
   * edit is rejected, the popup stays at the edited cell.
   *
   * @param {CellPoint} cell The cell.
   */
  #anchorTo(cell: CellPoint): void {
    if (this.#rejected && !isSameCell(cell, this.#rejected)) {
      return;
    }

    const message = this.getMessage(cell.row, cell.col);

    if (message === null) {
      return;
    }

    if (!isSameCell(cell, this.#activeCell)) {
      this.#setErrorMessageLink(false);
      this.#activeCell = { row: cell.row, col: cell.col };
    }

    const title = this.hot.getTranslatedPhrase(VALIDATION_MESSAGES_TITLE) ?? '';

    if (this.#popupTitle!.textContent !== title) {
      this.#popupTitle!.textContent = title;
    }

    if (this.#popupMessage!.textContent !== message) {
      this.#popupMessage!.textContent = message;
    }

    this.#popup!.hidden = false;

    if (!this.#reposition()) {
      this.#close();

      return;
    }

    this.#setErrorMessageLink(true);
  }

  /**
   * Places the shown popup at its cell, or under the comment box of the cell. The arithmetic is the
   * placement engine's port of the Formula Builder error popup's strategy, inside the grid's box cut to the
   * viewport.
   *
   * @returns {boolean} `false` when the cell has no box to place the popup at (a hidden row or column, or a
   * cell the grid does not render).
   */
  #reposition(): boolean {
    const cell = this.#getShownCell();
    const popup = this.#popup!;
    const TD = cell ? this.#getRenderedCell(cell) : null;

    if (!TD) {
      return false;
    }

    popup.style.maxHeight = '';
    popup.style.maxWidth = '';

    const { rootWindow } = this.hot;
    const { width, height } = popup.getBoundingClientRect();
    const viewport = { width: rootWindow.innerWidth, height: rootWindow.innerHeight };
    const bounds = this.hot.rootElement.getBoundingClientRect();
    const direction = this.hot.isRtl() ? 'rtl' : 'ltr';
    const commentBox = this.#getCommentBoxOf(cell!);
    let position: ErrorPopupPosition;

    if (commentBox) {
      position = computeStackedErrorPopupPosition({
        base: commentBox.getBoundingClientRect(),
        popup: { width, height },
        gap: this.hot.stylesHandler.getResolvedLength(STACK_GAP_EXPRESSION) ?? 0,
        viewport,
        bounds,
        direction,
      });
    } else {
      const { left, top, width: cellWidth, height: cellHeight } = TD.getBoundingClientRect();

      position = computeErrorPopupPosition({
        cell: { left, top, width: cellWidth, height: cellHeight },
        popup: { width, height },
        viewport,
        bounds,
        direction,
      });
    }

    popup.style.left = `${position.left}px`;
    popup.style.top = `${position.top}px`;
    popup.style.maxHeight = position.maxHeight === undefined ? '' : `${position.maxHeight}px`;
    popup.style.maxWidth = position.maxWidth === undefined ? '' : `${position.maxWidth}px`;

    return true;
  }

  /**
   * Returns the cell element the grid renders now for a cell. The grid reuses cell elements, so a cell is
   * looked up again on every placement, never kept.
   *
   * @param {CellPoint} cell The cell.
   * @returns {HTMLTableCellElement|null}
   */
  #getRenderedCell(cell: CellPoint): HTMLTableCellElement | null {
    const { rowIndexMapper, columnIndexMapper } = this.hot;

    if (rowIndexMapper.getRenderableFromVisualIndex(cell.row) === null ||
        columnIndexMapper.getRenderableFromVisualIndex(cell.col) === null) {
      return null;
    }

    return this.hot.getCell(cell.row, cell.col, true);
  }

  /**
   * Adds or removes the `aria-errormessage` link from the anchored cell to the popup.
   *
   * @param {boolean} linked Whether the cell points at the popup.
   */
  #setErrorMessageLink(linked: boolean): void {
    const cell = this.#getShownCell();

    if (cell) {
      this.#setErrorMessageLinkOn(cell, linked);
    }
  }

  /**
   * Hides the popup and drops the anchored cell and its link to the popup.
   */
  #close(): void {
    this.#setErrorMessageLink(false);
    this.#activeCell = null;

    if (this.#popup && !this.#popup.hidden) {
      this.#popup.hidden = true;
    }
  }

  /**
   * Returns the Comments editor's box when it is shown for the cell, or `null`. It reads the Comments plugin's
   * public API: its `range` and its editor's field (`getEditorInputElement()`). The plugin has no public answer
   * to "is the editor shown", so the box's own `display` tells. The box is watched from here on.
   *
   * @param {CellPoint} cell The cell.
   * @returns {HTMLElement|null}
   */
  #getCommentBoxOf(cell: CellPoint): HTMLElement | null {
    const comments = this.hot.getPlugin('comments');

    if (!comments?.enabled) {
      return null;
    }

    const input = comments.getEditorInputElement();
    const commentBox = input?.closest<HTMLElement>(`.${COMMENT_BOX_CLASS_NAME}`) ?? null;

    if (!commentBox) {
      return null;
    }

    this.#observeCommentBox(commentBox);

    const range: { from?: CellCoords; highlight?: CellCoords } = comments.range;
    const coords = range.highlight ?? range.from;
    const isCommentedCell = coords?.row === cell.row && coords?.col === cell.col;

    return commentBox.style.display === 'block' && isCommentedCell ? commentBox : null;
  }

  /**
   * Starts watching the comment box: its `style` and its field's `style` change when Comments shows, hides,
   * places or resizes it. The pointer leaving the box is handled like the pointer leaving the popup.
   *
   * @param {HTMLElement} commentBox The Comments editor's box.
   */
  #observeCommentBox(commentBox: HTMLElement): void {
    if (this.#observedCommentBox === commentBox) {
      return;
    }

    this.#unobserveCommentBox();

    const { MutationObserver: Observer } = this.hot.rootWindow as Window & typeof globalThis;

    if (typeof Observer === 'function') {
      this.#commentBoxObserver = new Observer(this.#onCommentBoxChange);
      this.#commentBoxObserver.observe(commentBox, { attributes: true, attributeFilter: ['style'], subtree: true });
    }

    const removeOut = this.eventManager.addEventListener(commentBox, 'mouseout', this.#onOut);
    const removeOver = this.eventManager.addEventListener(commentBox, 'mouseover', this.#onBridgeOver);

    this.#removeCommentBoxListener = () => {
      removeOut();
      removeOver();
    };
    this.#observedCommentBox = commentBox;
  }

  /**
   * Stops watching the comment box.
   */
  #unobserveCommentBox(): void {
    this.#commentBoxObserver?.disconnect();
    this.#commentBoxObserver = null;
    this.#removeCommentBoxListener?.();
    this.#removeCommentBoxListener = null;
    this.#observedCommentBox = null;
  }

  /**
   * Places the popup again in the next animation frame, once per frame.
   */
  #scheduleScrollReposition(): void {
    if (this.#scrollFrame !== null) {
      return;
    }

    this.#scrollFrame = this.hot.rootWindow.requestAnimationFrame(() => {
      this.#scrollFrame = null;

      if (this.#isVisible() && !this.#reposition()) {
        this.#close();
      }
    });
  }

  /**
   * Cancels a pending placement after a scroll.
   */
  #cancelScrollReposition(): void {
    if (this.#scrollFrame === null) {
      return;
    }

    this.hot.rootWindow.cancelAnimationFrame(this.#scrollFrame);
    this.#scrollFrame = null;
  }

  /**
   * Checks whether Escape belongs to another surface: an open cell editor, or a focus outside the grid's
   * cells (the Comments editor, a menu, a dialog, a field of the page). The popup takes Escape only while the
   * focus is on the grid itself or on nothing.
   *
   * @returns {boolean}
   */
  #escapeBelongsElsewhere(): boolean {
    if (this.hot.getActiveEditor()?.isOpened()) {
      return true;
    }

    const { rootDocument, rootElement } = this.hot;
    const active = getDeepActiveElement(rootDocument);

    if (!active || active === rootDocument.body) {
      return false;
    }

    return !rootElement.contains(active);
  }

  /**
   * `mouseover` event callback of the grid's root element.
   *
   * @param {Event} event The `mouseover` event.
   */
  #onOver = (event: Event): void => {
    this.#handleEnter(event.target, true);
  };

  /**
   * `mouseout` event callback of the grid's root element, the popup and the stacked comment box.
   *
   * @param {Event} event The `mouseout` event.
   */
  #onOut = (event: Event): void => {
    this.#handleLeave((event as MouseEvent).relatedTarget, true);
  };

  /**
   * `focusin` event callback of the grid's root element. The grid focuses the selected cell, so a selected
   * invalid cell opens the popup.
   *
   * @param {Event} event The `focusin` event.
   */
  #onFocusIn = (event: Event): void => {
    this.#handleEnter(event.target, false);
  };

  /**
   * `focusout` event callback of the grid's root element and the popup.
   *
   * @param {Event} event The `focusout` event.
   */
  #onFocusOut = (event: Event): void => {
    this.#handleLeave((event as FocusEvent).relatedTarget, false);
  };

  /**
   * `mousedown` event callback of the popup. A press on it keeps the focus where it is and does not reach the
   * grid, which would read it as a press outside.
   *
   * @param {Event} event The `mousedown` event.
   */
  #onPopupMouseDown = (event: Event): void => {
    event.preventDefault();
    event.stopPropagation();
  };

  /**
   * `scroll` event callback, in the capture phase: the cell may have moved.
   */
  #onScroll = (): void => {
    if (this.#isVisible()) {
      this.#scheduleScrollReposition();
    }
  };

  /**
   * `keydown` event callback of the window, in the capture phase. Escape closes the shown popup and keeps it
   * closed for its cell until the pointer and the focus have left the cell. The key is consumed, as the
   * Formula Builder error popup consumes it. An open cell editor (the rejected edit included), a surface
   * outside the grid's cells, and an IME composition keep their Escape.
   *
   * @param {Event} event The `keydown` event.
   */
  #onKeyDown = (event: Event): void => {
    const { key, isComposing } = event as KeyboardEvent;

    if (key !== 'Escape' || isComposing || !this.#isVisible() || this.#rejected || this.#escapeBelongsElsewhere()) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    this.#cancelShow();
    this.#suppressedCell = this.#activeCell;
    this.#close();
  };

  /**
   * `mouseover` event callback of the popup and the stacked comment box: the pointer is back over the popup,
   * so a pending leave is canceled.
   */
  #onBridgeOver = (): void => {
    this.#cancelHide();
  };

  /**
   * The comment box showed, hid, moved or was resized: places the popup again.
   */
  #onCommentBoxChange = (): void => {
    if (this.#isVisible() && !this.#reposition()) {
      this.#close();
    }
  };

  /**
   * `afterRender` hook callback. A render can change the message of the anchored cell, or move it, and a
   * repaint clears every ARIA attribute of a cell it paints (`aria-errormessage` included), so the refresh
   * links the anchored cell again.
   */
  #onAfterRender = (): void => {
    if (this.#isVisible()) {
      this.refresh();
    }
  };

  /**
   * `postAfterValidate` hook callback. Remembers a value that an `allowInvalid: false` validator rejected
   * while the cell's editor is open: the change is canceled and the cell keeps its valid value, so the
   * message lives only as long as the editor does. The editor's field holds the focus, not the cell, so the
   * popup is anchored to the edited cell here.
   *
   * @param {boolean} valid Whether the value is valid.
   * @param {unknown} value The validated value.
   * @param {number} row The visual row index.
   * @param {string|number} prop The column property.
   * @param {string} source The source of the validation.
   * @param {string} [reason] The message of an invalid value.
   */
  #onPostAfterValidate = (
    valid: boolean, value: unknown, row: number, prop: string | number, source: string, reason?: string,
  ): void => {
    const col = typeof prop === 'number' ? prop : this.hot.propToCol(prop);
    const editor = this.hot.getActiveEditor();
    const isEditedCell = !!editor && editor.isOpened() && editor.row === row && editor.col === col;

    if (valid || !reason || !isEditedCell || typeof col !== 'number') {
      if (this.#rejected && this.#rejected.row === row && this.#rejected.col === col) {
        this.#rejected = null;
      }
    } else if (this.hot.getCellMeta(row, col).allowInvalid === false && !this.#isFormulaError(row, col)) {
      this.#rejected = { row, col, message: reason };
      editor._addFinishListener(this.#onEditorFinish);
    }

    this.#refreshRejection();
  };

  /**
   * Editor finish listener, added while a rejected edit is shown. The editor runs it when it reopens after the
   * rejection and when it closes (Escape cancels the edit without a render of the cell), so the popup follows.
   */
  #onEditorFinish = (): void => {
    this.#refreshRejection();

    if (this.#rejected === null) {
      this.hot.getActiveEditor()?._removeFinishListener(this.#onEditorFinish);
    }
  };

  /**
   * Shows the popup of a rejected edit, or, once the edit ended, closes it or moves it to the cell the pointer
   * or the focus holds.
   */
  #refreshRejection(): void {
    const wasRejected = this.#rejected;

    this.#dropStaleRejection();

    if (this.#rejected) {
      this.#anchorTo(this.#rejected);

      return;
    }

    if (wasRejected) {
      this.#setErrorMessageLinkOn(wasRejected, false);
      this.#close();
      this.#anchorToRemainingCell();
    }
  }

  /**
   * Adds or removes the `aria-errormessage` link on a given cell.
   *
   * @param {CellPoint} cell The cell.
   * @param {boolean} linked Whether the cell points at the popup.
   */
  #setErrorMessageLinkOn(cell: CellPoint, linked: boolean): void {
    const TD = this.hot.getCell(cell.row, cell.col);

    if (!TD || !this.#popup) {
      return;
    }

    if (linked) {
      TD.setAttribute(ERROR_MESSAGE_ATTRIBUTE, this.#popup.id);
    } else if (TD.getAttribute(ERROR_MESSAGE_ATTRIBUTE) === this.#popup.id) {
      TD.removeAttribute(ERROR_MESSAGE_ATTRIBUTE);
    }
  }
}
