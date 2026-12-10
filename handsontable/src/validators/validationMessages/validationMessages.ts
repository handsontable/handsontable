import EventManager from '../../eventManager';
import type { HotInstance } from '../../core/types';
import type { HookCallback } from '../../core/hooks/bucket';
import { closest, getDeepActiveElement, isHTMLElement } from '../../helpers/dom/element';
import { HOVER_BRIDGE_ATTRIBUTE } from '../../utils/ui/popup/marker';
import {
  POPUP_HOVER_HIDE_DELAY,
  POPUP_HOVER_SHOW_DELAY,
  followScrollInFrames,
  isPopupEscape,
} from '../../utils/ui/popup/hoverPopup';
import { PopupCellSources, isSamePopupCell } from '../../utils/ui/popup/cellSources';
import { setLeadCellPopup } from '../../utils/ui/popup/leadCellPopup';
import {
  computeErrorPopupPosition,
} from '../../utils/ui/popup/placement/errorPopup';
import type { ErrorPopupPosition } from '../../utils/ui/popup/placement/errorPopup';
import { VALIDATION_MESSAGES_TITLE } from '../../i18n/constants';
import type { CellProperties, ValidationMessageObject } from '../../settings';
import type { CellCoords } from '../../3rdparty/walkontable/src';

/**
 * The grid option that turns the popup on.
 */
export const SETTING_KEY = 'validationMessages';

const POPUP_CLASS_NAME = 'htValidationMessage';
const POPUP_TITLE_CLASS_NAME = 'htValidationMessage__title';
const POPUP_MESSAGE_CLASS_NAME = 'htValidationMessage__message';
const COMMENT_BOX_CLASS_NAME = 'htComments';
const ERROR_MESSAGE_ATTRIBUTE = 'aria-errormessage';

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
 * A rejected edit's cell, its message, and the title of the message, when it has one.
 */
interface RejectedCellMessage extends CellMessage {
  title?: string;
}

/**
 * Shows why a cell's value is invalid, in a small read-only popup next to the cell, while the
 * [`validationMessages`](@/api/options.md#validationmessages) option is on. Core creates one per root
 * instance (`installValidationMessages()`), and turns it on and off with the option. The message comes from the
 * cell meta (`invalidReason`): the second argument of the validator's callback, or the
 * [`validationMessage`](@/api/options.md#validationmessage) option.
 *
 * The popup works like the Formula Builder error popup. It opens when the pointer enters an invalid cell (after
 * the Comments display delay), or at once when an invalid cell gets the focus (a selected cell), at the inline
 * end of the cell. It closes when both the pointer and the focus have left the cell and the popup, and Escape
 * closes it until the pointer and the focus leave the cell. A value that an `allowInvalid: false` validator
 * rejected shows its message while the editor stays open. When the cell also shows its comment, the popup keeps
 * the cell position and the comment box stacks under it.
 *
 * The popup is a `tooltip`, and the cell points at it through `aria-errormessage`.
 *
 * A cell whose value is a formula error gets no popup, because the formula error already has its own
 * message.
 *
 * @private
 */
export class ValidationMessages {
  /**
   * The Handsontable instance.
   */
  hot: HotInstance;
  /**
   * The listeners of the popup, the grid and the window, removed when the popup is turned off.
   */
  eventManager: EventManager;
  /**
   * Whether the popup is on.
   */
  #enabled = false;
  /**
   * The hooks added while the popup is on, removed when it is turned off.
   */
  #hooks: Array<[string, HookCallback]> = [];

  /**
   * @param {HotInstance} hot The Handsontable instance.
   */
  constructor(hot: HotInstance) {
    this.hot = hot;
    this.eventManager = new EventManager(this);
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
   * The invalid cells under the pointer and in the focus, and the cell whose popup Escape closed.
   */
  #sources = new PopupCellSources();
  /**
   * The cell whose edited value an `allowInvalid: false` validator rejected, while its editor stays open.
   */
  #rejected: RejectedCellMessage | null = null;
  /**
   * The scroll listeners, which place the popup again once per animation frame.
   */
  #scrollFollow: { cancel: () => void } | null = null;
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
   * Checks whether the popup is on.
   *
   * @returns {boolean}
   */
  isEnabled(): boolean {
    return this.#enabled;
  }

  /**
   * Turns the popup on or off to follow the `validationMessages` option.
   */
  syncWithSettings(): void {
    if (this.hot.getSettings()[SETTING_KEY]) {
      this.enable();
    } else {
      this.disable();
    }
  }

  /**
   * Turns the popup on: builds it and adds its hooks and listeners.
   */
  enable(): void {
    if (this.#enabled) {
      return;
    }

    this.#createPopup();

    const { rootElement, rootWindow } = this.hot;
    const popup = this.#popup!;

    this.#addHook('afterRender', this.#onAfterRender);
    this.#addHook('postAfterValidate', this.#onPostAfterValidate);

    this.eventManager.addEventListener(rootElement, 'mouseover', this.#onOver);
    this.eventManager.addEventListener(rootElement, 'mouseout', this.#onOut);
    this.eventManager.addEventListener(rootElement, 'focusin', this.#onFocusIn);
    this.eventManager.addEventListener(rootElement, 'focusout', this.#onFocusOut);
    this.eventManager.addEventListener(popup, 'mouseover', this.#onBridgeOver);
    this.eventManager.addEventListener(popup, 'mouseout', this.#onOut);
    this.eventManager.addEventListener(popup, 'focusout', this.#onFocusOut);
    this.eventManager.addEventListener(popup, 'mousedown', this.#onPopupMouseDown);
    this.#scrollFollow = followScrollInFrames({
      hot: this.hot,
      eventManager: this.eventManager,
      onFrame: this.#onScrollFrame,
    });

    this.eventManager.addEventListener(rootWindow, 'keydown', this.#onKeyDown, { capture: true });
    this.#enabled = true;
  }

  /**
   * Turns the popup off: removes it, its hooks, and its listeners.
   */
  disable(): void {
    if (!this.#enabled) {
      return;
    }

    this.#enabled = false;
    this.#hooks.forEach(([name, callback]) => this.hot.removeHook(name, callback));
    this.#hooks = [];
    this.eventManager.clear();
    this.#teardown();
  }

  /**
   * Turns the popup off for good, when the grid is destroyed.
   */
  destroy(): void {
    this.disable();
    this.eventManager.destroy();
  }

  /**
   * Adds a hook that is removed when the popup is turned off.
   *
   * @param {string} name The hook name.
   * @param {Function} callback The callback.
   */
  #addHook(name: string, callback: HookCallback): void {
    this.hot.addHook(name, callback);
    this.#hooks.push([name, callback]);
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
   * Returns the title the message of a cell carries (`invalidReasonTitle`), or `null` when it has none, and the
   * popup shows the translated "Error" title.
   *
   * @param {number} row The visual row index.
   * @param {number} column The visual column index.
   * @returns {string|null}
   */
  getTitle(row: number, column: number): string | null {
    if (this.#rejected && this.#rejected.row === row && this.#rejected.col === column) {
      return this.#rejected.title ?? null;
    }

    if (row < 0 || column < 0 || this.getMessage(row, column) === null) {
      return null;
    }

    const title = this.hot.getCellMeta(row, column).invalidReasonTitle;

    return typeof title === 'string' && title !== '' ? title : null;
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
    if (!this.#enabled || !this.#popup) {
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
    this.#scrollFollow?.cancel();
    this.#unobserveCommentBox();
    this.#close();
    this.#sources.reset();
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
   * has one message already, the formula error's, so the popup shows none. The check reads the engine,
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
      this.#sources.pointer = cell;
      this.#cancelHide();
    } else {
      this.#sources.focus = cell;
    }

    if (this.#sources.isSuppressed(cell)) {
      this.#cancelShow();

      if (this.#isVisible() && !isSamePopupCell(this.#activeCell, cell)) {
        this.#close();
      }

      return;
    }

    if (viaPointer && !(this.#isVisible() && isSamePopupCell(cell, this.#activeCell))) {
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

      if (isSamePopupCell(this.#sources.pointer, cell)) {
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

    return typeof delay === 'number' && delay >= 0 ? delay : POPUP_HOVER_SHOW_DELAY;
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
      this.#sources.focus = null;
      this.#leave();

      return;
    }

    this.#cancelShow();

    if (this.#hideTimer === null) {
      this.#hideTimer = this.hot._registerTimeout(() => {
        this.#hideTimer = null;
        this.#sources.pointer = null;
        this.#leave();
      }, POPUP_HOVER_HIDE_DELAY);
    }
  }

  /**
   * Moves the popup to the cell the remaining source holds, or closes it, once a source left.
   */
  #leave(): void {
    if (this.#rejected) {
      return;
    }

    if (this.#isVisible() && this.#sources.remaining() && this.#anchorToRemainingCell()) {
      return;
    }

    this.#sources.releaseSuppression(this.#isSuppressedCellHeld());

    this.#close();
  }

  /**
   * Checks whether the pointer or the focus still holds the cell Escape closed the popup of.
   *
   * @returns {boolean}
   */
  #isSuppressedCellHeld(): boolean {
    const suppressed = this.#sources.suppressed;

    if (suppressed === null) {
      return false;
    }

    if (this.#sources.isSuppressionHeld()) {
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
    const cell = this.#sources.remaining();

    if (!cell || isSamePopupCell(cell, this.#activeCell)) {
      return true;
    }

    if (this.#sources.isSuppressed(cell) || this.getMessage(cell.row, cell.col) === null) {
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
    if (this.#rejected && !isSamePopupCell(cell, this.#rejected)) {
      return;
    }

    const message = this.getMessage(cell.row, cell.col);

    if (message === null) {
      return;
    }

    if (!isSamePopupCell(cell, this.#activeCell)) {
      this.#setErrorMessageLink(false);
      this.#activeCell = { row: cell.row, col: cell.col };
    }

    const title = this.getTitle(cell.row, cell.col) ?? this.hot.getTranslatedPhrase(VALIDATION_MESSAGES_TITLE) ?? '';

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
   * Places the shown popup at its cell, also when the cell's comment box is shown: the popup leads, and the
   * Comments editor stacks under it (`utils/ui/popup/leadCellPopup.ts`). The arithmetic is the placement
   * engine's port of the Formula Builder error popup's strategy, inside the grid's box cut to the viewport.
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
    const { left, top, width: cellWidth, height: cellHeight } = TD.getBoundingClientRect();
    const position: ErrorPopupPosition = computeErrorPopupPosition({
      cell: { left, top, width: cellWidth, height: cellHeight },
      popup: { width, height },
      viewport,
      bounds,
      direction,
    });

    this.#getCommentBoxOf(cell!);
    popup.style.left = `${position.left}px`;
    popup.style.top = `${position.top}px`;
    popup.style.maxHeight = position.maxHeight === undefined ? '' : `${position.maxHeight}px`;
    popup.style.maxWidth = position.maxWidth === undefined ? '' : `${position.maxWidth}px`;
    setLeadCellPopup(this.hot, { element: popup, cell: { row: cell!.row, col: cell!.col } });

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

    setLeadCellPopup(this.hot, null);
  }

  /**
   * Returns the Comments editor's box when it is shown for the cell, or `null`. It reads the Comments plugin's
   * public API: its `range` and its editor's field (`getEditorInputElement()`). The plugin has no public answer
   * to "is the editor shown", so the box's own `display` tells. The box is watched from here on: the pointer
   * crossing between it and the popup keeps both open.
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
   * Runs once per animation frame in which anything scrolled: places the shown popup again, or closes it when
   * its cell is no longer rendered.
   */
  #onScrollFrame = (): void => {
    if (this.#isVisible() && !this.#reposition()) {
      this.#close();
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
    if (!isPopupEscape(this.hot, event as KeyboardEvent) || !this.#isVisible() || this.#rejected) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    this.#cancelShow();
    this.#sources.suppressed = this.#activeCell;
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
   * @param {{ description: string, title?: string }} [reason] The message of an invalid value, and its title
   * when it has one.
   */
  #onPostAfterValidate = (
    valid: boolean, value: unknown, row: number, prop: string | number, source: string,
    reason?: ValidationMessageObject,
  ): void => {
    const col = typeof prop === 'number' ? prop : this.hot.propToCol(prop);
    const editor = this.hot.getActiveEditor();
    const isEditedCell = !!editor && editor.isOpened() && editor.row === row && editor.col === col;

    if (valid || !reason || !isEditedCell || typeof col !== 'number') {
      if (this.#rejected && this.#rejected.row === row && this.#rejected.col === col) {
        this.#rejected = null;
      }
    } else if (this.hot.getCellMeta(row, col).allowInvalid === false && !this.#isFormulaError(row, col)) {
      this.#rejected = { row, col, message: reason.description, title: reason.title };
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

/**
 * The popup of each grid, for core and the tests.
 */
const INSTANCES = new WeakMap<HotInstance, ValidationMessages>();

/**
 * Creates the validation popup of a grid and turns it on when the `validationMessages` option is on. Core calls
 * it once per root instance, after the view exists.
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @returns {ValidationMessages}
 */
export function installValidationMessages(hot: HotInstance): ValidationMessages {
  const validationMessages = new ValidationMessages(hot);

  INSTANCES.set(hot, validationMessages);
  validationMessages.syncWithSettings();

  return validationMessages;
}

/**
 * Returns the validation popup of a grid, or `undefined` before core created it and after the grid is destroyed.
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @returns {ValidationMessages|undefined}
 */
export function getValidationMessages(hot: HotInstance): ValidationMessages | undefined {
  return INSTANCES.get(hot);
}

/**
 * Turns the validation popup of a grid off for good and forgets it, when the grid is destroyed.
 *
 * @param {HotInstance} hot The Handsontable instance.
 */
export function uninstallValidationMessages(hot: HotInstance): void {
  INSTANCES.get(hot)?.destroy();
  INSTANCES.delete(hot);
}
