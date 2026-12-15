import EventManager from '../../eventManager';
import type { HotInstance } from '../types';
import type { HookCallback } from '../hooks/bucket';
import {
  closest,
  getFixedContainingBlockRect,
  isHTMLElement,
  removeAttribute,
  setAttribute,
} from '../../helpers/dom/element';
import { A11Y_DESCRIBED_BY } from '../../helpers/a11y';
import { PopupCellSources, isSamePopupCell, type PopupCell } from '../../utils/ui/popup/cellSources';
import {
  createPopupFollower,
  type CellPopupOpener,
  type PopupFollower,
} from '../../utils/ui/popup/follower';
import { computeCellPopupPosition } from '../../utils/ui/popup/placement/cellPopup';
import { VALIDATION_MESSAGES_TITLE } from '../../i18n/constants';
import { formatReaderText, readInvalidReason, type InvalidReason } from './message';
import { isKeyDownInProgress } from '../../shortcuts/keyDownState';

/**
 * The grid option that turns the popup on.
 */
export const SETTING_KEY = 'validationMessages';

/**
 * How long the pointer rests on an invalid cell before the popup opens, and how long the popup stays after the
 * pointer left the cell and the popup, in milliseconds.
 */
export const HOVER_DELAY = 250;

const POPUP_CLASS_NAME = 'htValidationMessage';
const POPUP_TITLE_CLASS_NAME = 'htValidationMessage__title';
const POPUP_MESSAGE_CLASS_NAME = 'htValidationMessage__message';
const DESCRIPTION_CLASS_NAME = 'htValidationMessageText';
const DESCRIBED_BY_ATTRIBUTE = 'aria-describedby';
/**
 * The order index of the `afterRender` listener: below the default 0 of the focus manager's, which moves the focus
 * to the selected cell, so the cell is described before the focus reaches it.
 */
const AFTER_RENDER_ORDER = -1;

/**
 * An edit an `allowInvalid: false` validator rejected, while its editor stays open: the cell and its message.
 */
interface RejectedEdit extends PopupCell {
  reason: InvalidReason;
}

/**
 * Returns whether a visual index sits in the part of an axis the viewport shows: in a frozen band, or between
 * the first and the last partially visible index of the scrolled part.
 *
 * @param {number} index The visual index.
 * @param {object} band The axis.
 * @param {number|null} band.first The first partially visible index of the scrolled part.
 * @param {number|null} band.last The last partially visible index of the scrolled part.
 * @param {number} band.fixedStart The size of the frozen band at the start.
 * @param {number} band.fixedEnd The size of the frozen band at the end.
 * @param {number} band.count The number of indexes.
 * @returns {boolean}
 */
function isIndexInView(
  index: number,
  band: { first: number | null, last: number | null, fixedStart: number, fixedEnd: number, count: number },
): boolean {
  if (index < band.fixedStart || index >= band.count - band.fixedEnd) {
    return true;
  }

  return band.first !== null && band.last !== null && index >= band.first && index <= band.last;
}

/**
 * Reads the tokens of an element's `aria-describedby`.
 *
 * @param {HTMLElement} element The element.
 * @returns {string[]}
 */
function readDescribedBy(element: HTMLElement): string[] {
  return (element.getAttribute(DESCRIBED_BY_ATTRIBUTE) ?? '').split(' ').filter(token => token !== '');
}

/**
 * Points an element at the copy of the popup's text: the copy's id at the end of its `aria-describedby`,
 * keeping every other token.
 *
 * @param {HTMLElement} element The element.
 * @param {string} id The id of the copy.
 */
function linkElement(element: HTMLElement, id: string): void {
  const describedBy = readDescribedBy(element);

  if (describedBy[describedBy.length - 1] !== id) {
    setAttribute(element, [A11Y_DESCRIBED_BY([...describedBy.filter(token => token !== id), id].join(' '))]);
  }
}

/**
 * Removes an element's link to the copy of the popup's text: the copy's id in `aria-describedby`, keeping every
 * other token.
 *
 * @param {HTMLElement} element The element.
 * @param {string} id The id of the copy.
 */
function unlinkElement(element: HTMLElement, id: string): void {
  const describedBy = readDescribedBy(element);
  const otherDescriptions = describedBy.filter(token => token !== id);

  if (otherDescriptions.length === describedBy.length) {
    return;
  }

  if (otherDescriptions.length === 0) {
    removeAttribute(element, DESCRIBED_BY_ATTRIBUTE);
  } else {
    setAttribute(element, [A11Y_DESCRIBED_BY(otherDescriptions.join(' '))]);
  }
}

/**
 * Shows why a cell's value is invalid, in a read-only popup next to the cell, while the `validationMessages`
 * option is on. Core creates one per root instance (`installValidationMessages()`) and turns it on and off with
 * the option. The message comes from the cell meta (`invalidReason` and `invalidReasonTitle`), or, for an edit an
 * `allowInvalid: false` validator rejected, from the `postAfterValidate` hook, because that cell keeps its valid
 * value.
 *
 * The popup opens 250 ms after the pointer rests on an invalid cell, at once when a key moves the selection to
 * one, and next to the open editor of a rejected edit. A selection the pointer or the API moves opens nothing:
 * a click leaves the cell to the pointer's rule, and `selectCell()` leaves it closed. It stays while the pointer is over it. Escape hides it until
 * the pointer and the selection have left the cell; the key is not consumed, so the page still receives it. An
 * open editor keeps its own Escape. On a scroll it follows the shared rule of `utils/ui/popup/follower.ts`.
 *
 * The focus never moves into the popup. While the popup is shown, the cell points through `aria-describedby` (the
 * cell already carries `aria-invalid`) at a visually hidden copy of its text inside the grid's root element, and the
 * popup makes no announcement. The link is written before the focus reaches the cell, so a screen reader reads the
 * message when it reads the cell. For a rejected edit, the editor's field, which keeps the focus, points at the copy
 * too. The copy lives in the root, not in the portal, because an id has to resolve in the
 * tree the cell is in (a grid inside a shadow root).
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
   * The popup element, in the grid's portal.
   */
  #popup: HTMLElement | null = null;
  /**
   * The title element of the popup.
   */
  #popupTitle: HTMLElement | null = null;
  /**
   * The element of the popup that holds the message.
   */
  #popupMessage: HTMLElement | null = null;
  /**
   * The hidden element in the grid's root element that holds the popup's text for the cell's ARIA link.
   */
  #description: HTMLElement | null = null;
  /**
   * The cell element the ARIA link was written on, while it holds it.
   */
  #linkedCell: HTMLTableCellElement | null = null;
  /**
   * The field of the open editor of a rejected edit the ARIA link was written on, while it holds it.
   */
  #linkedField: HTMLElement | null = null;
  /**
   * The timer that opens the popup for the cell under the pointer.
   */
  #showTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The timer that runs a pointer leave.
   */
  #hideTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The cell the popup is shown for, or `null` while it is hidden.
   */
  #activeCell: PopupCell | null = null;
  /**
   * What opened the shown popup, for the scroll rule.
   */
  #openedBy: CellPopupOpener | null = null;
  /**
   * The invalid cells the pointer and the selection hold, and the cell whose popup Escape hid.
   */
  #sources = new PopupCellSources();
  /**
   * The data cell the selection highlighted at the last selection change, whatever moved it, so a render does
   * not take a selection the pointer or the API made for a new one.
   */
  #selectedCell: PopupCell | null = null;
  /**
   * The edit an `allowInvalid: false` validator rejected, while its editor stays open.
   */
  #rejected: RejectedEdit | null = null;
  /**
   * The editor the finish listener was added to, while it holds it.
   */
  #listenedEditor: { _removeFinishListener(listener: () => void): void } | null = null;
  /**
   * Follows the shown popup's cell on a scroll and a resize.
   */
  #follower: PopupFollower | null = null;

  /**
   * @param {HotInstance} hot The Handsontable instance.
   */
  constructor(hot: HotInstance) {
    this.hot = hot;
    this.eventManager = new EventManager(this);
  }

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

    this.#addHook('afterRender', this.#onAfterRender, AFTER_RENDER_ORDER);
    this.#addHook('afterSelectionEnd', this.#onSelectionChange);
    this.#addHook('afterDeselect', this.#onSelectionChange);
    this.#addHook('postAfterValidate', this.#onPostAfterValidate);

    this.eventManager.addEventListener(rootElement, 'mouseover', this.#onOver);
    this.eventManager.addEventListener(rootElement, 'mouseout', this.#onOut);
    this.eventManager.addEventListener(popup, 'mouseover', this.#onPopupOver);
    this.eventManager.addEventListener(popup, 'mouseout', this.#onOut);
    this.eventManager.addEventListener(popup, 'mousedown', this.#onPopupMouseDown);
    this.eventManager.addEventListener(rootWindow, 'keydown', this.#onKeyDown, { capture: true });

    this.#follower = createPopupFollower({
      hot: this.hot,
      eventManager: this.eventManager,
      cellPopup: {
        addHook: (name, callback) => this.#addHook(name, callback),
        openedBy: () => (this.#isVisible() ? this.#openedBy : null),
        isCellInView: () => this.#isCellInView(),
        follow: () => this.#follow(),
        close: () => this.#close(),
      },
    });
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
    this.#cancelShow();
    this.#cancelHide();
    this.#close();
    this.#follower?.stop();
    this.#follower = null;
    this.#hooks.forEach(([name, callback]) => this.hot.removeHook(name, callback));
    this.#hooks = [];
    this.eventManager.clear();
    this.#sources.reset();
    this.#selectedCell = null;
    this.#rejected = null;
    this.#stopListeningToEditor();
    this.#popup?.remove();
    this.#popup = null;
    this.#popupTitle = null;
    this.#popupMessage = null;
    this.#description?.remove();
    this.#description = null;
  }

  /**
   * Turns the popup off for good, when the grid is destroyed.
   */
  destroy(): void {
    this.disable();
    this.eventManager.destroy();
  }

  /**
   * Returns the message the popup shows for a cell, or `undefined` when the cell is valid or has no message.
   *
   * @param {number} row The visual row index.
   * @param {number} column The visual column index.
   * @returns {InvalidReason|undefined}
   */
  getMessage(row: number, column: number): InvalidReason | undefined {
    if (this.#rejected && this.#rejected.row === row && this.#rejected.col === column) {
      return this.#rejected.reason;
    }

    if (row < 0 || column < 0) {
      return undefined;
    }

    const cellMeta = this.hot.getCellMetaTransient(row, column);

    return cellMeta.valid === false ? readInvalidReason(cellMeta) : undefined;
  }

  /**
   * Adds a hook that is removed when the popup is turned off.
   *
   * @param {string} name The hook name.
   * @param {Function} callback The callback.
   * @param {number} [orderIndex] The order index of the callback.
   */
  #addHook(name: string, callback: HookCallback, orderIndex?: number): void {
    this.hot.addHook(name, callback, orderIndex);
    this.#hooks.push([name, callback]);
  }

  /**
   * Builds the popup element: a title over the message.
   */
  #createPopup(): void {
    const { rootDocument } = this.hot;
    const popup = rootDocument.createElement('div');
    const title = rootDocument.createElement('div');
    const message = rootDocument.createElement('div');

    popup.className = POPUP_CLASS_NAME;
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
   * Finds the invalid cell an event target sits in: a cell of this grid with a message.
   *
   * @param {EventTarget|null} target The event target.
   * @returns {PopupCell|null}
   */
  #cellFrom(target: EventTarget | null): PopupCell | null {
    const { rootElement } = this.hot;

    if (!isHTMLElement(target) || !rootElement.contains(target)) {
      return null;
    }

    const TD = closest(target, ['TD'], rootElement);
    const coords = isHTMLElement(TD) ? this.hot.getCoords(TD) : null;

    if (!coords || coords.row === null || coords.col === null) {
      return null;
    }

    return this.getMessage(coords.row, coords.col) ? { row: coords.row, col: coords.col } : null;
  }

  /**
   * Shows the popup for a cell, places it, and points the cell at it. While an edit is rejected, the popup
   * stays at the edited cell.
   *
   * @param {PopupCell} cell The cell.
   * @param {CellPopupOpener} openedBy What opens the popup.
   */
  #show(cell: PopupCell, openedBy: CellPopupOpener): void {
    if (this.#rejected && !isSamePopupCell(cell, this.#rejected)) {
      return;
    }

    const reason = this.getMessage(cell.row, cell.col);

    if (!reason) {
      return;
    }

    if (!isSamePopupCell(cell, this.#activeCell)) {
      this.#link(false);
      this.#activeCell = { row: cell.row, col: cell.col };
    }

    this.#openedBy = openedBy;
    this.#writeText(reason);
    this.#popup!.hidden = false;

    if (!this.#place()) {
      this.#close();

      return;
    }

    this.#link(true);
    this.#follower?.start();
  }

  /**
   * Writes the title and the message into the popup, only where they changed.
   *
   * @param {InvalidReason} reason The message.
   */
  #writeText(reason: InvalidReason): void {
    const title = reason.title ?? this.hot.getTranslatedPhrase(VALIDATION_MESSAGES_TITLE) ?? '';

    if (this.#popupTitle!.textContent !== title) {
      this.#popupTitle!.textContent = title;
    }

    if (this.#popupMessage!.textContent !== reason.description) {
      this.#popupMessage!.textContent = reason.description;
    }
  }

  /**
   * Hides the popup and drops its cell and the cell's link to it.
   */
  #close(): void {
    this.#link(false);
    this.#activeCell = null;
    this.#openedBy = null;
    this.#follower?.stop();

    if (this.#popup && !this.#popup.hidden) {
      this.#popup.hidden = true;
    }
  }

  /**
   * Places the popup at its cell again, or closes it when the cell is no longer rendered.
   */
  #follow(): void {
    if (!this.#place()) {
      this.#close();
    }
  }

  /**
   * Places the shown popup at its cell: at the cell's inline end, top-aligned, flipped to the inline start when
   * there is no room, and kept inside the grid's box cut to the viewport.
   *
   * @returns {boolean} `false` when the cell is not rendered.
   */
  #place(): boolean {
    const popup = this.#popup!;
    const TD = this.#activeCell ? this.#getRenderedCell(this.#activeCell) : null;

    if (!TD) {
      return false;
    }

    popup.style.maxHeight = '';
    popup.style.maxWidth = '';

    const { documentElement } = this.hot.rootDocument;
    const { width, height } = popup.getBoundingClientRect();
    const cellRect = TD.getBoundingClientRect();
    const gridRect = this.hot.rootElement.getBoundingClientRect();
    const position = computeCellPopupPosition({
      cell: { left: cellRect.left, top: cellRect.top, width: cellRect.width, height: cellRect.height },
      popup: { width, height },
      viewport: { width: documentElement.clientWidth, height: documentElement.clientHeight },
      bounds: { left: gridRect.left, top: gridRect.top, right: gridRect.right, bottom: gridRect.bottom },
      direction: this.hot.isRtl() ? 'rtl' : 'ltr',
    });
    const containingBlock = getFixedContainingBlockRect(popup);

    popup.style.left = `${position.left - containingBlock.left}px`;
    popup.style.top = `${position.top - containingBlock.top}px`;
    popup.style.maxHeight = position.maxHeight === undefined ? '' : `${position.maxHeight}px`;
    popup.style.maxWidth = position.maxWidth === undefined ? '' : `${position.maxWidth}px`;

    return true;
  }

  /**
   * Returns the cell element the grid renders now for a cell. The grid reuses its cell elements, so a cell is
   * looked up again on every placement, never kept.
   *
   * @param {PopupCell} cell The cell.
   * @returns {HTMLTableCellElement|null}
   */
  #getRenderedCell(cell: PopupCell): HTMLTableCellElement | null {
    const { rowIndexMapper, columnIndexMapper } = this.hot;

    if (rowIndexMapper.getRenderableFromVisualIndex(cell.row) === null ||
        columnIndexMapper.getRenderableFromVisualIndex(cell.col) === null) {
      return null;
    }

    return this.hot.getCell(cell.row, cell.col, true);
  }

  /**
   * Checks whether the shown popup's cell is in the view: rendered, in the part of both axes the grid's
   * viewport shows, and inside the window's viewport.
   *
   * @returns {boolean}
   */
  #isCellInView(): boolean {
    const cell = this.#activeCell;
    const TD = cell ? this.#getRenderedCell(cell) : null;

    if (!cell || !TD) {
      return false;
    }

    const { view } = this.hot;
    const isRowInView = isIndexInView(cell.row, {
      first: view.getFirstPartiallyVisibleRow(),
      last: view.getLastPartiallyVisibleRow(),
      fixedStart: view.countFixedRowsTop(),
      fixedEnd: view.countFixedRowsBottom(),
      count: this.hot.countRows(),
    });
    const isColumnInView = isIndexInView(cell.col, {
      first: view.getFirstPartiallyVisibleColumn(),
      last: view.getLastPartiallyVisibleColumn(),
      fixedStart: view.countFixedColumnsStart(),
      fixedEnd: view.countFixedColumnsEnd(),
      count: this.hot.countCols(),
    });
    const rect = TD.getBoundingClientRect();
    const { documentElement } = this.hot.rootDocument;
    const isInWindow = rect.bottom > 0 && rect.right > 0 &&
      rect.top < documentElement.clientHeight && rect.left < documentElement.clientWidth;

    return isRowInView && isColumnInView && isInWindow;
  }

  /**
   * Adds or removes the link from the shown cell to the copy of the popup's text: the copy's id at the end of the
   * cell's `aria-describedby`, after the column header and the cell description. The cell carries no
   * `aria-errormessage`: with both, NVDA read the message twice. The link goes on the cell element drawn on
   * top (a frozen column's clone, not the master cell under it), the one the focus moves to. A repaint clears the
   * cell's ARIA attributes, so the link is written again after each render. Nothing is written while `ariaTags`
   * is off.
   *
   * While the popup shows a rejected edit, the editor's field, which keeps the focus and carries `aria-invalid`,
   * points at the same copy too (the element `getInvalidStateElement()` returns), so a screen reader finds the
   * reason on the element it is on. The link is removed when the edit is no longer rejected or the editor closes.
   *
   * @param {boolean} linked Whether the cell points at the popup.
   */
  #link(linked: boolean): void {
    const cell = this.#activeCell;
    const canLink = linked && !!this.#popup && !!this.hot.getSettings().ariaTags;
    const TD = canLink && cell ? this.hot.getCell(cell.row, cell.col, true) : null;
    const field = canLink && this.#rejected && isSamePopupCell(this.#rejected, cell) ?
      this.hot.getActiveEditor()?.getInvalidStateElement() ?? null : null;

    if (this.#linkedCell && this.#linkedCell !== TD) {
      unlinkElement(this.#linkedCell, this.#descriptionId());
      this.#linkedCell = null;
    }

    if (this.#linkedField && this.#linkedField !== field) {
      unlinkElement(this.#linkedField, this.#descriptionId());
      this.#linkedField = null;
    }

    if (!TD && !field) {
      return;
    }

    const id = this.#writeDescription();

    if (TD) {
      linkElement(TD, id);
      this.#linkedCell = TD;
    }

    if (field) {
      linkElement(field, id);
      this.#linkedField = field;
    }
  }

  /**
   * Returns the id of the copy of the popup's text.
   *
   * @returns {string}
   */
  #descriptionId(): string {
    return `${this.hot.guid}-validation-message`;
  }

  /**
   * Writes the popup's text into its copy in the grid's root element, making the copy the first time and again when
   * something took it out of the root, and returns its id. The copy always carries `hidden`, as the cell
   * description elements do: `aria-describedby` reads a hidden element, and a reader's browse mode never reaches it.
   *
   * @returns {string}
   */
  #writeDescription(): string {
    const { rootElement, rootDocument } = this.hot;
    const id = this.#descriptionId();

    if (this.#description === null || this.#description.parentNode !== rootElement) {
      this.#description = rootDocument.createElement('span');
      this.#description.id = id;
      this.#description.className = DESCRIPTION_CLASS_NAME;
      this.#description.hidden = true;
      rootElement.appendChild(this.#description);
    }

    const text = formatReaderText(this.#popupTitle!.textContent ?? '', this.#popupMessage!.textContent ?? '');

    if (this.#description.textContent !== text) {
      this.#description.textContent = text;
    }

    return id;
  }

  /**
   * Opens the popup for the cell under the pointer after the hover delay.
   *
   * @param {PopupCell} cell The cell.
   */
  #scheduleShow(cell: PopupCell): void {
    this.#cancelShow();
    this.#showTimer = this.hot._registerTimeout(() => {
      this.#showTimer = null;

      if (isSamePopupCell(this.#sources.pointer, cell)) {
        this.#show(cell, 'hover');
      }
    }, HOVER_DELAY);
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
   * A source left the shown cell: the popup moves to the cell the other source still holds, or closes. A pointer
   * cell whose hover delay is still running is left to that delay.
   */
  #leave(): void {
    this.#sources.releaseSuppression();

    if (this.#rejected) {
      return;
    }

    const remaining = this.#sources.remaining();

    if (remaining && isSamePopupCell(remaining, this.#activeCell)) {
      return;
    }

    this.#close();

    if (!remaining || this.#sources.isSuppressed(remaining)) {
      return;
    }

    if (remaining === this.#sources.pointer) {
      if (this.#showTimer === null) {
        this.#show(remaining, 'hover');
      }

      return;
    }

    this.#show(remaining, 'selection');
  }

  /**
   * Removes the finish listener from the editor it was added to.
   */
  #stopListeningToEditor(): void {
    this.#listenedEditor?._removeFinishListener(this.#onEditorFinish);
    this.#listenedEditor = null;
  }

  /**
   * `mouseover` event callback of the grid's root element: the pointer entered an invalid cell.
   *
   * @param {Event} event The `mouseover` event.
   */
  #onOver = (event: Event): void => {
    const cell = this.#cellFrom(event.target);

    if (!cell) {
      return;
    }

    this.#sources.pointer = cell;
    this.#cancelHide();

    if (this.#sources.isSuppressed(cell)) {
      this.#cancelShow();

      return;
    }

    if (!(this.#isVisible() && isSamePopupCell(cell, this.#activeCell))) {
      this.#scheduleShow(cell);
    }
  };

  /**
   * `mouseout` event callback of the grid's root element and the popup. A move into another invalid cell or
   * into the popup keeps the popup; any other move leaves after the hover delay, which a return cancels. While
   * the popup is hidden (Escape hid it, or the delay has not passed) there is nothing to keep, so the pointer
   * leaves at once.
   *
   * @param {MouseEvent} event The `mouseout` event.
   */
  #onOut = (event: MouseEvent): void => {
    const { relatedTarget } = event;

    if (this.#cellFrom(relatedTarget) !== null ||
        (isHTMLElement(relatedTarget) && !!this.#popup?.contains(relatedTarget))) {
      return;
    }

    this.#cancelShow();

    if (!this.#isVisible()) {
      this.#cancelHide();
      this.#sources.pointer = null;
      this.#leave();

      return;
    }

    if (this.#hideTimer === null) {
      this.#hideTimer = this.hot._registerTimeout(() => {
        this.#hideTimer = null;
        this.#sources.pointer = null;
        this.#leave();
      }, HOVER_DELAY);
    }
  };

  /**
   * `mouseover` event callback of the popup: the pointer is over the popup, so a pending leave is canceled.
   */
  #onPopupOver = (): void => {
    this.#cancelHide();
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
   * `keydown` event callback of the window, in the capture phase, so it reads the editor's state before the
   * grid acts on the key. Escape hides the shown popup until the pointer and the selection have left its cell.
   * The key is not consumed: the page still receives it. An open cell editor keeps its Escape, and an input
   * method composition keeps the key. A popup the pointer opened hides on any Escape, whichever grid has the
   * keyboard, as a comment shown by the pointer does. A popup the selection or an edit opened hides only while
   * its own grid has the keyboard, so an Escape in another grid on the page leaves it.
   *
   * @param {Event} event The `keydown` event.
   */
  #onKeyDown = (event: Event): void => {
    if (!('key' in event) || event.key !== 'Escape' || ('isComposing' in event && event.isComposing)) {
      return;
    }

    if (!this.#isVisible() || this.#rejected || this.hot.getActiveEditor()?.isOpened()) {
      return;
    }

    if (this.#openedBy !== 'hover' && !this.hot.isListening()) {
      return;
    }

    this.#cancelShow();
    this.#sources.suppressed = this.#activeCell;
    this.#close();
  };

  /**
   * Returns the data cell the selection highlights, or `null` for no selection or a header.
   *
   * @returns {PopupCell|null}
   */
  #readSelectedCell(): PopupCell | null {
    const highlight = this.hot.getSelectedRangeActive()?.highlight;

    return highlight && highlight.row !== null && highlight.col !== null &&
      highlight.row >= 0 && highlight.col >= 0 ? { row: highlight.row, col: highlight.col } : null;
  }

  /**
   * Opens the popup for an invalid cell the selection moved to, when the selection did not hold it yet. The
   * `afterRender` listener calls it so the cell is described before the focus reaches it; a selection that left
   * an invalid cell is left to `afterSelectionEnd` and `afterDeselect`.
   */
  #openForNewSelectedCell(): void {
    const cell = this.#readSelectedCell();

    if (cell && !isSamePopupCell(cell, this.#selectedCell) && this.getMessage(cell.row, cell.col)) {
      this.#onSelectionChange();
    }
  }

  /**
   * `afterSelectionEnd` and `afterDeselect` hook callback. The popup opens at once for an invalid cell a key moved
   * the selection to, in this grid or in one of its own menus (`isKeyDownInProgress()` of
   * `shortcuts/keyDownState.ts`), and a popup the selection held moves to the pointer's cell or closes. A selection
   * the pointer or the API moved holds no popup.
   */
  #onSelectionChange = (): void => {
    const cell = this.#readSelectedCell();

    if (isSamePopupCell(cell, this.#selectedCell)) {
      return;
    }

    this.#selectedCell = cell;
    this.#sources.selection = cell && isKeyDownInProgress(this.hot.getShortcutManager())
      && this.getMessage(cell.row, cell.col) ? cell : null;

    if (this.#rejected) {
      return;
    }

    const selected = this.#sources.selection;

    if (selected && !this.#sources.isSuppressed(selected)) {
      this.#sources.releaseSuppression();
      this.#show(selected, 'selection');

      return;
    }

    this.#leave();
  };

  /**
   * `afterRender` hook callback, added ahead of the focus manager's (`AFTER_RENDER_ORDER`). The render a selection
   * move makes is where the focus reaches the new cell, so the popup opens for the selected cell here first, and
   * a screen reader finds the message in the cell's description when the focus arrives (`afterSelectionEnd`
   * comes after the focus). A render can also change the message of the shown cell, move the cell, or repaint it,
   * which clears its `aria-describedby`, so the popup is shown, placed and linked again, or closed.
   */
  #onAfterRender = (): void => {
    this.#dropStaleRejection();
    this.#openForNewSelectedCell();

    const cell = this.#rejected ?? this.#activeCell;

    if (!cell || !this.#isVisible()) {
      return;
    }

    const reason = this.getMessage(cell.row, cell.col);

    if (!reason) {
      this.#close();

      return;
    }

    this.#writeText(reason);

    if (!this.#place()) {
      this.#close();

      return;
    }

    this.#link(true);
  };

  /**
   * `postAfterValidate` hook callback. Remembers a value an `allowInvalid: false` validator rejected while the
   * cell's editor stays open: the change is canceled and the cell keeps its valid value, so the message lives
   * as long as the editor does. The popup shows it next to the editor.
   *
   * @param {boolean} valid Whether the value is valid.
   * @param {unknown} value The validated value.
   * @param {number} row The visual row index.
   * @param {string|number} prop The column property.
   * @param {string} source The source of the validation.
   * @param {InvalidReason} [reason] The message of an invalid value.
   */
  #onPostAfterValidate = (
    valid: boolean,
    value: unknown,
    row: number,
    prop: string | number,
    source: string,
    reason?: InvalidReason,
  ): void => {
    const col = typeof prop === 'number' ? prop : this.hot.propToCol(prop);
    const editor = this.hot.getActiveEditor();
    const isEditedCell = !!editor && editor.isOpened() && editor.row === row && editor.col === col;

    if (!valid && reason && isEditedCell && typeof col === 'number' &&
        this.hot.getCellMeta(row, col).allowInvalid === false) {
      this.#rejected = { row, col, reason };

      if (this.#listenedEditor !== editor) {
        this.#stopListeningToEditor();
        editor._addFinishListener(this.#onEditorFinish);
        this.#listenedEditor = editor;
      }
    } else if (this.#rejected && this.#rejected.row === row && this.#rejected.col === col) {
      this.#rejected = null;
    }

    this.#refreshRejection();
  };

  /**
   * Editor finish listener, added while a rejected edit is shown. The editor runs it when it reopens after the
   * rejection and when it closes, so the popup follows.
   */
  #onEditorFinish = (): void => {
    this.#refreshRejection();

    if (this.#rejected === null) {
      this.#stopListeningToEditor();
    }
  };

  /**
   * Forgets the rejected edit once its editor is closed or moved to another cell.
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
   * Shows the popup of a rejected edit, or, once the edit ended, closes it and moves it to the cell the pointer
   * or the selection holds.
   */
  #refreshRejection(): void {
    const wasRejected = this.#rejected;

    this.#dropStaleRejection();

    if (this.#rejected) {
      this.#show(this.#rejected, 'edit');

      return;
    }

    if (wasRejected) {
      this.#close();
      this.#leave();
    }
  }
}

/**
 * The popup of each grid.
 */
const INSTANCES = new WeakMap<HotInstance, ValidationMessages>();

/**
 * Creates the validation message popup of a grid and turns it on when the `validationMessages` option is on.
 * Core calls it once per root instance, after the view exists.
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
 * Returns the validation message popup of a grid, or `undefined` before core created it and after the grid is
 * destroyed.
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @returns {ValidationMessages|undefined}
 */
export function getValidationMessages(hot: HotInstance): ValidationMessages | undefined {
  return INSTANCES.get(hot);
}

/**
 * Turns the validation message popup of a grid off for good and forgets it, when the grid is destroyed.
 *
 * @param {HotInstance} hot The Handsontable instance.
 */
export function uninstallValidationMessages(hot: HotInstance): void {
  INSTANCES.get(hot)?.destroy();
  INSTANCES.delete(hot);
}
