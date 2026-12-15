import EventManager from '../../eventManager';
import type { HotInstance } from '../types';
import type { HookCallback } from '../hooks/bucket';
import {
  removeAttribute,
  setAttribute,
} from '../../helpers/dom/element';
import { A11Y_DESCRIBED_BY } from '../../helpers/a11y';
import { isSamePopupCell, type PopupCell } from '../../utils/ui/popup/cellSources';
import { getRenderedPopupCell } from '../../utils/ui/popup/cellInView';
import {
  CELL_POPUP_RANK,
  addCellPopup,
  type CellPopupHandle,
  type CellPopupMeasure,
  type CellPopupShownBy,
  type CellPopupWrite,
} from '../../utils/ui/popup/cellPopupController';
import { CELL_POPUP_HOVER_DELAY } from '../../utils/ui/popup/cellPopupHover';
import { VALIDATION_MESSAGES_TITLE } from '../../i18n/constants';
import { formatReaderText, readInvalidReason, type InvalidReason } from './message';

/**
 * The grid option that turns the popup on.
 */
export const SETTING_KEY = 'validationMessages';

/**
 * How long the pointer rests on an invalid cell before the popup opens, and how long the popup stays after the
 * pointer left the cell and the popup, in milliseconds.
 */
export const HOVER_DELAY = CELL_POPUP_HOVER_DELAY;

const POPUP_CLASS_NAME = 'htValidationMessage';
const POPUP_TITLE_CLASS_NAME = 'htValidationMessage__title';
const POPUP_MESSAGE_CLASS_NAME = 'htValidationMessage__message';
const DESCRIPTION_CLASS_NAME = 'htValidationMessageText';
/**
 * The lines of the message a popup capped to a short window keeps, under its title.
 */
const MIN_MESSAGE_LINES = 2;
const DESCRIBED_BY_ATTRIBUTE = 'aria-describedby';

/**
 * An edit an `allowInvalid: false` validator rejected, while its editor stays open: the cell and its message.
 */
interface RejectedEdit extends PopupCell {
  reason: InvalidReason;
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
 * open editor keeps its own Escape. The cell popup controller (`utils/ui/popup/cellPopupController.ts`) carries
 * all of this out for the error popup and the cell's comment together: it decides when the popup shows, places it,
 * and hides it, and the popup gives it the message, its element and its size.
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
   * The listeners of the popup, removed when the popup is turned off.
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
   * The cell the popup is shown for, or `null` while it is hidden.
   */
  #activeCell: PopupCell | null = null;
  /**
   * The scroll position of the message, kept across a placement, which resets the popup's caps.
   */
  #messageScrollTop = 0;
  /**
   * The edit an `allowInvalid: false` validator rejected, while its editor stays open.
   */
  #rejected: RejectedEdit | null = null;
  /**
   * The editor the finish listener was added to, while it holds it.
   */
  #listenedEditor: { _removeFinishListener(listener: () => void): void } | null = null;
  /**
   * The popup's place in the cell popup controller.
   */
  #handle: CellPopupHandle | null = null;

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
   * Turns the popup on: builds it, adds its hooks, and joins the cell popup controller.
   */
  enable(): void {
    if (this.#enabled) {
      return;
    }

    this.#createPopup();
    this.#addHook('postAfterValidate', this.#onPostAfterValidate);
    this.eventManager.addEventListener(this.#popup!, 'mousedown', this.#onPopupMouseDown);
    this.#handle = addCellPopup(this.hot, CELL_POPUP_RANK.validationError, {
      hasContent: cell => !!this.getMessage(cell.row, cell.col),
      onHiddenCell: 'close',
      padsTop: false,
      keepsMinHeight: true,
      getElement: () => this.#popup,
      open: cell => this.#open(cell),
      close: () => this.#close(),
      measure: cell => this.#measure(cell),
      write: place => this.#write(place),
      refresh: (cell, shownBy) => this.#refresh(cell, shownBy),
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
    this.#handle?.remove();
    this.#handle = null;
    this.#hooks.forEach(([name, callback]) => this.hot.removeHook(name, callback));
    this.#hooks = [];
    this.eventManager.clear();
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
   */
  #addHook(name: string, callback: HookCallback): void {
    this.hot.addHook(name, callback);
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
   * Shows the popup for a cell, as the controller asks: writes the message and unhides the popup, still unplaced.
   * While an edit is rejected, the popup stays at the edited cell.
   *
   * @param {PopupCell} cell The cell.
   * @returns {boolean} `false` when the cell has no message.
   */
  #open(cell: PopupCell): boolean {
    if (this.#rejected && !isSamePopupCell(cell, this.#rejected)) {
      return false;
    }

    const reason = this.getMessage(cell.row, cell.col);

    if (!reason || !this.#popup) {
      return false;
    }

    if (!isSamePopupCell(cell, this.#activeCell)) {
      this.#link(false);
      this.#activeCell = { row: cell.row, col: cell.col };
    }

    this.#writeText(reason);
    this.#popup.hidden = false;

    return true;
  }

  /**
   * Hides the popup and drops its cell and the cell's link to it.
   */
  #close(): void {
    this.#link(false);
    this.#activeCell = null;

    if (this.#popup && !this.#popup.hidden) {
      this.#popup.hidden = true;
    }
  }

  /**
   * Reads the message of the shown popup again, as the controller asks after a render, a load, an undo or a redo:
   * a rejected edit whose editor closed ends, and a cell with no message closes the popup.
   *
   * @param {PopupCell} cell The cell.
   * @param {CellPopupShownBy} shownBy What showed the popup.
   * @returns {boolean} `false` when the popup has to close.
   */
  #refresh(cell: PopupCell, shownBy: CellPopupShownBy): boolean {
    this.#dropStaleRejection();

    if (shownBy === 'edit' && !this.#rejected) {
      return false;
    }

    const reason = this.getMessage(cell.row, cell.col);

    if (!reason) {
      return false;
    }

    this.#writeText(reason);

    return true;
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
   * Measures the popup for its cell, as the controller asks before it places the stack: the caps of the last
   * placement are reset first. The popup does not shrink under its title and two lines of the message
   * (`#measureMinHeight()`).
   *
   * @param {PopupCell} cell The cell.
   * @returns {CellPopupMeasure|null} `null` when the cell is not rendered.
   */
  #measure(cell: PopupCell): CellPopupMeasure | null {
    const popup = this.#popup;
    const TD = popup ? getRenderedPopupCell(this.hot, cell) : null;

    if (!popup || !TD) {
      return null;
    }

    this.#messageScrollTop = this.#popupMessage!.scrollTop;
    popup.style.maxHeight = '';
    popup.style.maxWidth = '';

    const { width, height } = popup.getBoundingClientRect();
    const { left, top, right, bottom, width: cellWidth, height: cellHeight } = TD.getBoundingClientRect();

    return {
      cell: { left, top, right, bottom },
      anchor: { left, top, width: cellWidth, height: cellHeight },
      width,
      height,
      minHeight: Math.min(height, this.#measureMinHeight()),
    };
  }

  /**
   * Writes the popup's place, as the controller asks, keeps the message's scroll position, and points the cell at
   * the popup. A render repaints the cell and clears its ARIA attributes, so the link is written on each placement.
   *
   * @param {CellPopupWrite} place The place.
   */
  #write(place: CellPopupWrite): void {
    const popup = this.#popup!;

    popup.style.left = `${place.left}px`;
    popup.style.top = `${place.top}px`;
    popup.style.maxHeight = place.maxHeight === undefined ? '' : `${place.maxHeight}px`;
    this.#popupMessage!.scrollTop = this.#messageScrollTop;
    popup.style.maxWidth = place.maxWidth === undefined ? '' : `${place.maxWidth}px`;
    this.#link(true);
  }

  /**
   * Measures the smallest height the popup shrinks to in a short window: its title and two lines of the message,
   * with the message's top margin and the popup's padding and borders (the popup is `border-box`).
   *
   * @returns {number}
   */
  #measureMinHeight(): number {
    const { rootWindow } = this.hot;
    const popupStyle = rootWindow.getComputedStyle(this.#popup!);
    const messageStyle = rootWindow.getComputedStyle(this.#popupMessage!);
    const lineHeight = parseFloat(messageStyle.lineHeight) || (parseFloat(messageStyle.fontSize) * 1.2) || 0;
    const chrome = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth']
      .reduce((sum, key) => sum + (parseFloat(popupStyle[key as keyof CSSStyleDeclaration] as string) || 0), 0);
    const title = this.#popupTitle!.getBoundingClientRect().height;
    const margin = parseFloat(messageStyle.marginTop) || 0;

    return Math.ceil(chrome + title + margin + (lineHeight * MIN_MESSAGE_LINES));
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
   * Removes the finish listener from the editor it was added to.
   */
  #stopListeningToEditor(): void {
    this.#listenedEditor?._removeFinishListener(this.#onEditorFinish);
    this.#listenedEditor = null;
  }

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
   * Shows the popup of a rejected edit next to its editor, or, once the edit ended, hands the popup back to the
   * controller, which shows the selected cell's stack again when a key holds it.
   */
  #refreshRejection(): void {
    const wasRejected = this.#rejected;

    this.#dropStaleRejection();

    if (this.#rejected) {
      this.#handle?.show(this.#rejected, 'edit');

      return;
    }

    if (wasRejected) {
      this.#handle?.release();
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
