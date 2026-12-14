import type { CellProperties } from '../../settings';
import { EDITOR_STATE } from '../baseEditor';
import { TextEditor } from '../textEditor';
import { OpeningText } from '../utils/openingText';
import { findChoiceByDisplayedValue, getChoiceLabel, isKeyValueEntry, isListableChoice } from '../../utils/cellSource';
import {
  fastInnerHTML,
  getCaretPosition,
  getComposedEventTargetEl,
  getFixedContainingBlockRect,
  getFractionalScalingCompensation,
  getScrollbarWidth,
  getSelectionEndPosition,
  outerWidth,
  removeAttribute,
  setCaretPosition,
} from '../../helpers/dom/element';
import { isLeftClick, stopImmediatePropagation } from '../../helpers/dom/event';
import { warnOnce } from '../../helpers/console';
import { isDefined, stringify } from '../../helpers/mixed';
import { stripTags, localeLowerCase } from '../../helpers/string';
import { KEY_CODES, isPrintableChar } from '../../helpers/unicode';
import { CELL_EDITOR_PHRASES, setCellInputName } from '../../utils/cellInputName';
import { isPlainObject } from '../../helpers/object';
import { announce } from '../../utils/a11yAnnouncer';
import { EDITOR_CHOICE_AVAILABLE, EDITOR_CHOICES_AVAILABLE } from '../../i18n/constants';
import { EDITOR_EDIT_GROUP } from '../../shortcuts/contexts';
import { createUiContext } from '../../utils/ui/context';
import { createControlId } from '../../utils/ui/controls/ids';
import { createListbox } from '../../utils/ui/listbox/listbox';
import { createCombobox } from '../../utils/ui/listbox/combobox';
import type { ComboboxConnection, Listbox, ListboxOption } from '../../utils/ui/listbox/types';
import { createPopup } from '../../utils/ui/popup/popup';
import type { Popup } from '../../utils/ui/popup/types';
import { createPopupFollower } from '../../utils/ui/popup/follower';
import type { PopupFollower } from '../../utils/ui/popup/follower';
import { getWindowScrollInlineMetrics } from '../../utils/ui/popup/placement/geometry';
import {
  capEditorListHeightToRows,
  computeEditorListInline,
  computeEditorListTop,
  decideEditorListBlockSide,
  decideEditorListInlineSide,
  type EditorListBlockRead,
  type EditorListInlineRead,
} from '../../utils/ui/popup/placement/editorList';

export const EDITOR_TYPE = 'autocomplete';
// How long the field waits to name the current option of a list that just opened, as the list select does.
const ACTIVE_OPTION_DELAY = 50;
/**
 * The keys that alone are no input of an edit, so a held press survives them.
 */
const MODIFIER_KEYS = ['Shift', 'Control', 'Alt', 'Meta'];
// The classes of an option drawn only to be measured, and how many of the longest choices are.
const WIDTH_PROBE_CLASS_NAME = 'ht-list__item ht-listbox__option';
const WIDTH_PROBE_COUNT = 10;

const SHORTCUTS_GROUP = 'autocompleteEditor';
/**
 * The class of the popup that holds the list of choices, in the editor's holder.
 */
const LIST_POPUP_CLASS_NAME = 'ht-editor__list';

type ChoiceArray = unknown[];

/**
 * Returns the text the list shows for an already stripped choice: a key/value entry's `value` half
 * (its label), anything else as a string.
 *
 * @param {*} choice The stripped choice.
 * @returns {string}
 */
function getListedText(choice: unknown): string {
  return stringify(isKeyValueEntry(choice) ? choice.value : choice);
}

/**
 * Returns the text a reader sees for an already stripped choice: its listed text without tags, which
 * an `allowHtml` choice keeps and the list renders as markup.
 *
 * @param {*} choice The stripped choice.
 * @returns {string}
 */
function getVisibleText(choice: unknown): string {
  return stripTags(getListedText(choice));
}

/**
 * The editor of the autocomplete and dropdown cell types: a single-line text field with a list of
 * choices under it. The field is a combobox and the list a listbox of the shared UI layer
 * (`utils/ui/listbox/`), shown in a popup inside the editor's holder. The browser focus stays in the
 * field; the list's current option is named through `aria-activedescendant`.
 *
 * @private
 * @class AutocompleteEditor
 */
export class AutocompleteEditor extends TextEditor {
  /**
   * Returns the unique editor type identifier for the autocomplete editor.
   */
  static get EDITOR_TYPE() {
    return EDITOR_TYPE;
  }

  /**
   * The single-line text input the editor edits in (the property keeps the name `TextEditor` gave it).
   *
   * @type {HTMLInputElement}
   */
  declare TEXTAREA: HTMLInputElement;

  // Mixin methods from hooksRefRegisterer (applied to BaseEditor at runtime).
  /**
   * Registers a hook callback for the given hook name on this editor instance.
   */
  declare addHook: (...args: unknown[]) => unknown;
  /**
   * Removes all hook callbacks registered under the given key on this editor instance.
   */
  declare removeHooksByKey: (...args: unknown[]) => unknown;

  /**
   * The flag determining if the list is flipped vertically (rendered on the top of the edited cell)
   * or not.
   *
   * @type {boolean}
   */
  isFlippedVertically: boolean = false;
  /**
   * The flag determining if the list is flipped horizontally (rendered on the inline start of the
   * edited cell) or not.
   *
   * @type {boolean}
   */
  isFlippedHorizontally: boolean = false;
  /**
   * How the list's current option came about: `'user'` for an explicit pick (the arrow keys or a
   * click on a choice), `'auto'` for one the editor derived from the value being typed, `null` for
   * no current option.
   *
   * `finishEditing()` commits the list's value over the typed one, and only the origin tells the
   * two apart: the current option itself looks the same either way.
   */
  protected innerSelectionOrigin: 'user' | 'auto' | null = null;
  /**
   * The height last written to the list, so a scroll that changes nothing writes nothing.
   */
  protected appliedDropdownHeight = 0;
  /**
   * Query string to turn available values over.
   *
   * @type {string}
   */
  query: string | null = null;
  /**
   * Contains stripped choices.
   *
   * @type {string[]}
   */
  strippedChoices: ChoiceArray = [];
  /**
   * Contains raw choices.
   *
   * @type {Array}
   */
  rawChoices: ChoiceArray = [];
  /**
   * Generation token for the in-flight choices query. Bumped on every `queryChoices()` call, so a
   * response belonging to a superseded query can be told apart from the one the editor is waiting
   * for.
   *
   * @type {number}
   */
  #queryGeneration = 0;
  /**
   * Edit-session token. Bumped whenever no further `source` response is wanted - on `close()` and on a
   * scroll-hide, both through `#dropInFlightQueries()` - so a late response can tell that the query it
   * belongs to has been abandoned, which neither `state` nor `_opened` reports reliably. Only the
   * response needs a token: user code holds that callback and there is nothing to cancel, while the
   * editor's own deferred queries are canceled outright through `#queryTimeouts`.
   *
   * @type {number}
   */
  #editSession = 0;
  /**
   * Timer ids of the `queryChoices()` calls this editor has deferred and not yet run. Cleared on
   * `close()` and on a scroll-hide (both through `#dropInFlightQueries()`), so a query scheduled during
   * an edit never runs after the edit ends or while the cell is out of view.
   *
   * @type {Set}
   */
  #queryTimeouts: Set<ReturnType<typeof setTimeout>> = new Set();
  /**
   * Whether the next `queryChoices()` call answers a keystroke. Set by the deferred query a keystroke
   * scheduled, and read and cleared at the start of `queryChoices()`, so a direct call of that public
   * method never counts as typed.
   *
   * @type {boolean}
   */
  #nextQueryTyped = false;
  /**
   * Raised while `updateChoicesList()` loads the response to a typed query. Only such a list is
   * announced: the list an open shows, and one a caller loads through the public method, are not.
   *
   * @type {boolean}
   */
  #loadingTypedList = false;
  /**
   * The list of choices.
   */
  #listbox!: Listbox;
  /**
   * Whether the list, its popup, and the wiring are built (on the first `prepare()`).
   */
  #listReady = false;
  /**
   * The popup that holds the list, in the editor's holder.
   */
  #popup!: Popup;
  /**
   * The wiring between the field and the list.
   */
  #combobox!: ComboboxConnection;
  /**
   * The options the list shows, one per entry of `strippedChoices`.
   */
  #options: ListboxOption[] = [];
  /**
   * The follower that keeps the list on its cell while the page or an ancestor of the grid scrolls,
   * on a resize, and when the grid moves on the page. Created on the first open.
   */
  #follower: PopupFollower | null = null;
  /**
   * The number of whole rows the room on the list's side has, for a list trimmed to it, or `null`
   * for a list that shows as many rows as it wants.
   */
  #roomRows: number | null = null;
  /**
   * The width of the list's content when nothing trims it, measured once per loaded list for
   * `trimDropdown: false`.
   */
  #contentWidth = 0;
  /**
   * The state of a press on the list: `'held'` while a button is down on it, `'stale'` once the
   * list was loaded again under that press, `null` otherwise.
   */
  #pressState: 'held' | 'stale' | null = null;
  /**
   * The option a held primary-button press started on, with the current option from before the press.
   */
  #pressedOption: { index: number; active: number; origin: 'user' | 'auto' | null } | null = null;
  /**
   * Removes the `click` listener armed by a cancelled press, `null` while none is armed.
   */
  #keysReturnRemover: (() => void) | null = null;
  /**
   * Removes the listeners that cancel a held press (a key, a drag, the window losing the focus),
   * empty while none is armed.
   */
  #pressCancelRemovers: Array<() => void> = [];
  /**
   * The text the editor opened with.
   */
  #openingText = new OpeningText();

  /**
   * Gets current value from editable element.
   *
   * @returns {string}
   */
  getValue(): unknown {
    // Shared with the autocomplete/dropdown `valueSetter`, which resolves a label the same way for
    // text that never passed through this editor - a `text/plain` paste, or `setDataAtCell()`. Two
    // copies of this rule drifted once and let a pasted label store a bare string among key/value
    // objects, so keep the single call.
    // An emptied editor has to stay empty, the same rule the `valueSetter` keeps. A `source` entry
    // whose label is blank - `{ key: '0', value: null }` - displays as `''`, so without this guard
    // confirming an empty editor would resolve to that entry. It is an object, so the setter returns
    // it untouched and its own `isEmpty` gate never runs, leaving `allowEmpty` and `emptyValue` with
    // no blank to act on. A plain `''` entry resolves to `''` anyway, so the blank option a user can
    // pick from the list still behaves the same.
    if (this.TEXTAREA.value === '') {
      return this.TEXTAREA.value;
    }

    // `rawChoices`, not the stripped list the user sees: the match hands back the source entry
    // itself, so an object `value` is stored whole - the stripped copies carry only its label.
    const selectedValue = findChoiceByDisplayedValue(
      this.rawChoices, this.TEXTAREA.value, this.cellProperties.allowHtml === true, this.cellProperties.sourceLabel
    );

    if (isDefined(selectedValue)) {
      return selectedValue;
    }

    return this.TEXTAREA.value;
  }

  /**
   * Tells whether the editor shows a list under its field. This editor always does, so it is drawn on
   * the layer above the grid's overlays.
   *
   * @private
   * @returns {boolean}
   */
  protected usesListLayer(): boolean {
    return true;
  }

  /**
   * Creates an editor's elements and adds necessary CSS classnames. The editor edits in a single-line
   * `<input type="text">`, not the `<textarea>` of `TextEditor`: the field is a combobox, a role ARIA
   * in HTML does not allow on a textarea.
   */
  createElements(): void {
    super.createElements('input');

    this.TEXTAREA.setAttribute('type', 'text');
    // A text input, unlike a textarea, is a target for the browser's autofill and a password manager's
    // overlay, and its name carries the column title ("Email, row 1").
    this.TEXTAREA.setAttribute('autocomplete', 'off');

    // Typing supersedes a pick made with the arrow keys or a click - that pick never wrote to the
    // TEXTAREA, so nothing about the text says it happened. `input` rather than the `beforeKeyDown`
    // hook because text arrives here by routes that fire no keydown at all: a right-click Paste, a
    // drag-and-drop, an IME commit. It does not fire for a programmatic `setValue()`, so the commit
    // path writing the resolved choice back cannot clear the origin it just acted on.
    this.eventManager.addEventListener(this.TEXTAREA, 'input', () => {
      this.innerSelectionOrigin = null;
    });

    this.assignHooks();
  }

  /**
   * Builds the list of choices, its popup in the editor's holder, and the wiring to the field, once.
   * Not in `createElements()`: the base constructor calls that before this class's private members
   * exist.
   */
  #ensureList(): void {
    if (this.#listReady) {
      return;
    }

    this.#listReady = true;

    const uiContext = createUiContext(this.hot, this.eventManager);
    // The editor type keeps the ids of the autocomplete and dropdown lists apart, and the counter
    // those of an editor class that extends one of them, which reports the same type.
    const editorType = (this.constructor as typeof AutocompleteEditor).EDITOR_TYPE;
    const listId = createControlId(this.hot, `${editorType}-listbox`);

    this.#listbox = createListbox({
      ...uiContext,
      id: listId,
      label: '',
      getOptions: () => this.#options,
      visibleRows: () => this.#getShownRows(),
      renderLabel: (element, option) => this.#renderChoice(element, option),
      onChoose: (_option, index) => this.#chooseOption(index),
    });
    // The list is named after the edited cell on every open (`setCellInputName()`), which leaves a
    // name it did not write alone.
    removeAttribute(this.#listbox.element, 'aria-label');

    this.#popup = createPopup({
      ...uiContext,
      hot: this.hot,
      id: `${editorType}-list-${listId.slice(listId.lastIndexOf('-') + 1)}`,
      className: LIST_POPUP_CLASS_NAME,
      content: this.#listbox.element,
      container: this.TEXTAREA_PARENT,
      getAnchor: () => this.TEXTAREA_PARENT,
      // The editor places the list itself, after the list is drawn: its size decides the side.
      profile: { position: 'fixed', place: () => {} },
    });
    this.#combobox = createCombobox({
      ...uiContext,
      owner: this.TEXTAREA,
      listbox: this.#listbox,
      popup: this.#popup,
      autocomplete: 'list',
      // VoiceOver reads nothing for a reference that arrives with `aria-expanded`.
      deferActiveOption: (write) => {
        this.hot._registerTimeout(write, ACTIVE_OPTION_DELAY);
      },
    });
    this.#combobox.sync();

    this.eventManager.addEventListener(this.#listbox.element, 'mousedown',
      (event: Event) => this.#startOptionPress(event));
    // The list stops the default of a press on its own box only. A press on the popup's border would
    // move the focus to the body, and the keys would stop reaching the field.
    this.eventManager.addEventListener(this.#popup.element, 'mousedown',
      (event: Event) => event.preventDefault());
    this.eventManager.addEventListener(this.hot.rootDocument, 'mouseup',
      (event: Event) => this.#endOptionPress(event));
    this.eventManager.addEventListener(this.#listbox.element, 'wheel',
      (event: Event) => this.#keepWheelInList(event as WheelEvent), { passive: false });
  }

  /**
   * Keeps a wheel over the list from scrolling the page or the grid: a list that cannot scroll any
   * further in the wheel's direction swallows it. A list that can scrolls itself.
   *
   * @param {WheelEvent} event The `wheel` on the list.
   */
  #keepWheelInList(event: WheelEvent): void {
    // With the Ctrl key the wheel zooms the page.
    if (event.ctrlKey) {
      return;
    }

    const { scrollTop, scrollHeight, clientHeight } = this.#listbox.element;
    const canScroll = event.deltaY < 0 ? scrollTop > 0 : scrollTop + clientHeight < scrollHeight - 1;

    if (!canScroll || event.deltaY === 0) {
      event.preventDefault();
    }
  }

  /**
   * Starts a press on an option: the option becomes the current one while the primary button is held.
   * The pick waits for the release (the listbox chooses on a click), so a release anywhere else can
   * cancel it.
   *
   * @param {Event} event The `mousedown` on the list.
   */
  #startOptionPress(event: Event): void {
    const index = this.#getOptionIndex(event);

    this.#pressState = 'held';
    this.#pressedOption = null;

    if (index === -1 || !isLeftClick(event)) {
      return;
    }

    this.#pressedOption = {
      index,
      active: this.#listbox.model.getActive(),
      origin: this.innerSelectionOrigin,
    };
    this.#listbox.model.setActive(index);
    this.innerSelectionOrigin = 'user';
    this.#combobox.sync();
    this.#armPressCancel();
  }

  /**
   * Arms the ways to abandon a held press other than a release: a key, a drag the browser starts, and
   * the window losing the focus. They stay for the length of the press.
   */
  #armPressCancel(): void {
    const { rootDocument, rootWindow } = this.hot;

    this.#disarmPressCancel();
    this.#pressCancelRemovers = [
      this.eventManager.addEventListener<KeyboardEvent>(rootDocument, 'keydown', (event) => {
        // A bare modifier is no key of an edit: a press can be held with Shift for a range.
        if (!MODIFIER_KEYS.includes(event.key)) {
          this.#cancelOptionPress();
        }
      }, true),
      this.eventManager.addEventListener(rootDocument, 'dragstart', () => this.#cancelOptionPress(), true),
      this.eventManager.addEventListener(rootWindow, 'blur', () => this.#cancelOptionPress()),
    ];
  }

  /**
   * Removes the listeners that abandon a held press.
   */
  #disarmPressCancel(): void {
    this.#pressCancelRemovers.splice(0).forEach(remove => remove());
  }

  /**
   * Abandons a held press: the current option returns to what it was before the press, so a key that
   * follows acts on it, and the release that may still come picks nothing.
   */
  #cancelOptionPress(): void {
    this.#disarmPressCancel();

    const press = this.#pressedOption;

    if (this.#pressState !== 'held' || press === null) {
      return;
    }

    this.#pressState = 'stale';
    this.#restoreCurrentOption(press.active, press.origin);
  }

  /**
   * Ends a press. A release off the pressed option picks nothing: the current option returns to what it
   * was before the press (left on the pressed one, the next `Enter` would commit it), and the keys return
   * to the editor's field.
   *
   * @param {Event} event The `mouseup` in the document.
   */
  #endOptionPress(event: Event): void {
    this.#disarmPressCancel();

    if (this.#pressState === null) {
      return;
    }

    const press = this.#pressedOption;

    this.#pressedOption = null;

    const isCancelled = press !== null
      && (this.#pressState === 'stale' || this.#getOptionIndex(event) !== press.index);

    if (isCancelled) {
      if (this.#pressState === 'held') {
        this.#restoreCurrentOption(press.active, press.origin);
      }
      this.#returnKeysToEditor();

      // The click that ends a release outside the grid makes the focus scopes stop the grid listening,
      // and the next key would be lost. Waiting for a timer would leave a gap, so the keys return on
      // the click itself.
      this.#keysReturnRemover?.();
      this.#keysReturnRemover = this.eventManager.addEventListener(this.hot.rootDocument, 'click', () => {
        this.#dropKeysReturn();
        this.#returnKeysToEditor();
      });
    }

    // The click of a press follows its release, so the press is forgotten after it. A gesture that ends
    // with no click must not leave the listener armed for a later one.
    this.hot._registerTimeout(() => {
      this.#pressState = null;

      if (isCancelled) {
        this.#dropKeysReturn();
        this.#returnKeysToEditor();
      }
    }, 0);
  }

  /**
   * Removes the listener that returns the keys after the click of a cancelled press.
   */
  #dropKeysReturn(): void {
    this.#keysReturnRemover?.();
    this.#keysReturnRemover = null;
  }

  /**
   * Puts the current option back to what it was before a press that picked nothing.
   *
   * @param {number} index The index of the option that was current, `-1` for none.
   * @param {'user' | 'auto' | null} origin Who made it current.
   */
  #restoreCurrentOption(index: number, origin: 'user' | 'auto' | null): void {
    if (index >= 0 && index < this.strippedChoices.length) {
      this.#listbox.model.setActive(index);
    } else {
      this.#listbox.model.clear();
    }

    this.innerSelectionOrigin = origin;
    this.#combobox.sync();
  }

  /**
   * Hands the keyboard back to the editor's field, for an editor that stays open after a press that
   * picked nothing.
   */
  #returnKeysToEditor(): void {
    if (this._opened && !this.hot.isDestroyed) {
      this.hot.listen();
      this.TEXTAREA.focus();
    }
  }

  /**
   * Gets the index of the option an event target sits in.
   *
   * @param {EventTarget | null} target The event target.
   * @returns {number} The index in the whole list, `-1` for a target outside every option.
   */
  #getOptionIndex(event: Event): number {
    const list = this.#listbox.element;
    // Inside a shadow root the target of a listener on the document is the host.
    let option: Element | null = getComposedEventTargetEl(event);

    if (!option || !list.contains(option)) {
      return -1;
    }

    // The option is the list's own child: a choice drawn as HTML may hold any markup.
    while (option && option.parentElement !== list) {
      option = option.parentElement;
    }

    return option ? Number(option.id.slice(option.id.lastIndexOf('-') + 1)) : -1;
  }

  /**
   * Assigns the hooks that release the list with the grid, and close it on a theme change.
   *
   * @private
   */
  assignHooks(): void {
    this.hot.addHook('afterDestroy', () => {
      if (this.#listReady) {
        this.#follower?.stop();
        this.#combobox.destroy();
        this.#popup.destroy();
        this.#listbox.destroy();
      }
    });

    this.hot.addHook('afterSetTheme', (themeName: string, firstRun: boolean) => {
      if (!firstRun && this.#listReady) {
        this.close();
      }
    });
  }

  /**
   * Prepares editor's metadata.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {number|string} prop The column property (passed when datasource is an array of objects).
   * @param {HTMLTableCellElement} td The rendered cell element.
   * @param {*} value The rendered value.
   * @param {object} cellProperties The cell meta object (see {@link Core#getCellMeta}).
   */
  prepare(
    row: number, col: number, prop: string | number,
    td: HTMLTableCellElement, value: unknown, cellProperties: CellProperties): void {
    this.#ensureList();

    super.prepare(row, col, prop, td, value, cellProperties);

    if ((cellProperties as Record<string, unknown>).handsontable !== undefined) {
      warnOnce(
        this.hot.rootElement,
        'autocompleteEditorHandsontableOption',
        'The "handsontable" option no longer applies to the "autocomplete" and "dropdown" cell types since ' +
        'Handsontable 20.0, because their list is not a nested grid anymore. See the migration guide: ' +
        'https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0/'
      );
    }

    this.#combobox.sync();
  }

  /**
   * Begins editing on a highlighted cell and hides fillHandle corner if was present.
   *
   * @param {*} newInitialValue The editor initial value.
   * @param {*} event The keyboard event object.
   */
  beginEditing(newInitialValue?: unknown, event?: Event): void {
    const onBeginEditing = this.hot.getSettings().onBeginEditing as (() => boolean | undefined) | undefined;

    if (onBeginEditing && onBeginEditing() === false) {
      return;
    }

    // An editor already open is left as it is, as the base class leaves it: a double-click on the
    // edited cell calls this again, and taking the typed text as the opening text would stop strict
    // mode from completing it.
    if (this.state !== EDITOR_STATE.VIRGIN) {
      super.beginEditing(newInitialValue, event);

      return;
    }

    const opensOnCellValue = typeof newInitialValue !== 'string' && this.isInFullEditMode();

    this.#openingText.reset();
    super.beginEditing(newInitialValue, event);

    // Read after the seed, before the deferred first query: the query compares against it.
    if (opensOnCellValue && this.isOpened()) {
      this.#openingText.capture(this.TEXTAREA.value);
    }
  }

  /**
   * Sets the editor value, and notes whether the single-line input dropped part of it (a line break).
   *
   * @param {*} [newValue] The value to set.
   */
  setValue(newValue?: unknown): void {
    super.setValue(newValue);

    this.#openingText.noteValue(newValue, this.TEXTAREA.value);
  }

  /**
   * Tells whether the editor still holds the non-empty text it was seeded with from the cell.
   *
   * @private
   * @returns {boolean}
   */
  protected holdsOpeningText(): boolean {
    return this.#openingText.isHeld(this.TEXTAREA.value);
  }

  /**
   * Re-seeds the unchanged-edit baseline after the open editor took the cell's value again
   * (`TextEditor#refreshValue()`, after `setSourceDataAtCell()` on the edited cell), and the opening
   * text with it.
   */
  protected resetValueBeforeEdit(): void {
    super.resetValueBeforeEdit();

    this.#openingText.reseed(this.TEXTAREA.value);
  }

  /**
   * Opens the editor. The list is shown once the first query answers with a choice.
   */
  open(): void {
    // The editor instance is reused across cells and `updateChoicesList()` is the only writer, so
    // without this the list from the PREVIOUS cell survives until this cell's deferred query lands.
    // `resolveInnerSelectionValue()` matches against it, so a commit inside that window could write
    // a choice belonging to another column's `source`.
    this.strippedChoices = [];
    this.rawChoices = [];
    this.#options = [];
    this.#roomRows = null;
    this.#pressState = null;
    this.#disarmPressCancel();
    this.#listbox.model.clear();
    this.innerSelectionOrigin = null;

    super.open();

    setCaretPosition(this.TEXTAREA, 0, this.TEXTAREA.value.length);

    // The list carries the field's name ("A, row 1"). Not through `aria-labelledby` pointing at the
    // field: a combobox referenced that way is an embedded control, so it lends the list its VALUE
    // (the typed text), not its name. `open()` runs after `prepare()`, so both coordinates are set.
    setCellInputName(this.hot, this.#listbox.element, CELL_EDITOR_PHRASES, this.row ?? -1, this.col ?? -1);

    this.#bindScrollFollow();
    this.showEditableElement();
    this.focus();
    this.addHook('beforeKeyDown', (event: KeyboardEvent) => this.onBeforeKeyDown(event));
    // `aria-expanded` and `aria-controls` follow the choices: the list is empty until the first query
    // answers, and `updateChoicesList()` shows it once it holds one.
    this.#combobox.sync();

    this.#deferQuery();
  }

  /**
   * Finishes editing and start saving or restoring process for the editing cell, or for every selected range.
   *
   * @param {boolean} restoreOriginalValue If true, then closes editor without saving value from the editor into a cell.
   * @param {boolean} ctrlDown If true, then saveValue will save editor's value to each cell in every selected range.
   * @param {Function} callback The callback function, fired after editor closing.
   */
  finishEditing(restoreOriginalValue?: boolean, ctrlDown?: boolean, callback?: () => void): void {
    const innerValue = this.resolveInnerSelectionValue();

    if (innerValue !== undefined) { // if the value is undefined then it means we don't want to set the value
      this.setValue(innerValue);
    }

    super.finishEditing(restoreOriginalValue, ctrlDown, callback);
  }

  /**
   * Draws a choice. With `allowHtml` the choice is markup; otherwise it is text, with the part that
   * matches the query emphasized through the option's `matches`.
   *
   * @param {HTMLLIElement} element The option's element.
   * @param {ListboxOption} option The option.
   */
  #renderChoice(element: HTMLLIElement, option: ListboxOption): void {
    if (this.cellProperties?.allowHtml) {
      // `allowHtml` is an explicit opt-in to raw HTML, disabled by default and warned about in
      // its own documentation, and `autocompleteRenderer` writes the cell that way, so the list
      // keeps matching it: `false` means raw, and silent about it.
      //
      // Going through `fastInnerHTML` rather than assigning `innerHTML` directly is what makes
      // that a stated policy instead of an unguarded sink, and leaves one place to revisit if
      // a configured `sanitizer` is ever made to cover this content.
      fastInnerHTML(element, option.label, false, 'html', this.hot.rootElement);

      return;
    }

    const nodes: Node[] = [];
    const { rootDocument } = this.hot;
    let end = 0;

    (option.matches ?? []).forEach(([from, to]) => {
      const match = rootDocument.createElement('strong');

      match.className = 'ht-listbox__match';
      match.textContent = option.label.slice(from, to);
      nodes.push(rootDocument.createTextNode(option.label.slice(end, from)), match);
      end = to;
    });
    nodes.push(rootDocument.createTextNode(option.label.slice(end)));

    element.replaceChildren(...nodes.filter(node => node.textContent !== ''));
  }

  /**
   * Builds the options the list shows from the choices it holds, with the first part of each label
   * that matches the query marked.
   *
   * @returns {ListboxOption[]}
   */
  #buildOptions(): ListboxOption[] {
    const { filteringCaseSensitive, allowHtml } = this.cellProperties;
    const locale = this.cellProperties.locale as string | undefined;
    const query = this.query ?? '';
    const marksMatch = !allowHtml && query.length > 0;
    const queryToMatch = filteringCaseSensitive === true ? query : localeLowerCase(query, locale);

    return this.strippedChoices.map((choice, index) => {
      const label = getListedText(choice);
      // The index is the key: two choices may carry one label, and the list holds no focus to keep.
      const option: ListboxOption = { key: String(index), label };

      if (marksMatch && label) {
        const indexOfMatch = filteringCaseSensitive === true ?
          label.indexOf(queryToMatch) : localeLowerCase(label, locale).indexOf(queryToMatch);

        if (indexOfMatch !== -1) {
          option.matches = [[indexOfMatch, indexOfMatch + query.length]];
        }
      }

      return option;
    });
  }

  /**
   * Picks the option the user clicked: its text becomes the editor's value and the edit is confirmed.
   * A click is a press and a release on one option, so moving off the option before the release
   * picks nothing (WCAG 2.5.2).
   *
   * @param {number} index The index of the option.
   */
  #chooseOption(index: number): void {
    const isStale = this.#pressState === 'stale';

    this.#pressState = null;

    // The list can be loaded again while the button is held (an asynchronous `source` answering late),
    // and the pointer then rests on a different choice than the one that was pressed.
    if (isStale || index < 0 || index >= this.strippedChoices.length) {
      return;
    }

    this.#listbox.model.setActive(index);
    this.innerSelectionOrigin = 'user';
    this.setValue(getListedText(this.strippedChoices[index]));
    this.hot.destroyEditor();

    // A click commits without moving the selection, so nothing else moves the browser focus off the
    // closed editor's field: the focus goes to the edited cell, as after a commit with the keyboard. With
    // `imeFastEdit` the field keeps the focus by design.
    if (!this.hot.isDestroyed && this.hot.getFocusManager().getFocusMode() === 'cell') {
      this.hot.getFocusManager().focusOnHighlightedCell();
    }
  }

  /**
   * Shows the list, for an open editor whose list holds a choice.
   */
  #showList(): void {
    if (!this.#popup.isOpened()) {
      this.#popup.open();
    }
  }

  /**
   * Hides the list. Its choices and its current option stay.
   */
  #hideList(): void {
    if (this.#popup.isOpened()) {
      this.#popup.close();
    }
  }

  /**
   * Returns the editor's current value in the form the choice matching works on.
   */
  #editorValue(): unknown {
    return this.stripValueIfNeeded(this.getValue());
  }

  /**
   * Works out which choice the list highlights for a value: the narrowed choice array plus the
   * index within it, or `null` when nothing matches.
   *
   * Extracted so `updateChoicesList()` and `resolveInnerSelectionValue()` cannot answer this question
   * differently. The check is only meaningful while both derive the match identically, and a copy
   * of these rules that drifted would fail silently - by committing a value the user never saw
   * highlighted.
   *
   * @param {Array} choicesList The choices to match against, already stripped.
   * @param {*} value The editor value, already stripped.
   * @returns {{ choices: Array, highlightIndex: number | null }}
   */
  #deriveHighlight(choicesList: ChoiceArray, value: unknown):
    { choices: ChoiceArray, highlightIndex: number | null } {
    const sortByRelevanceSetting = this.cellProperties.sortByRelevance as boolean | undefined;
    const filterSetting = this.cellProperties.filter as boolean | undefined;
    const comparableValue = isKeyValueEntry(value) ? value.value : value;

    let highlightIndex: number | null = null;
    let choices = choicesList;

    if (!sortByRelevanceSetting) {
      // Sort a copy: `updateChoicesList` is public API, so the caller's array (typically the
      // `source` setting) must keep its original order. The spread also keeps iterable callers (a
      // Set, a NodeList) working, which `Array#toSorted` would not — the floor now allows it, but
      // switching would narrow what this public method accepts.
      choices = [...choices].sort(this.#getChoiceComparator());
    }

    const valueText = String(comparableValue);
    const { matchedIndexes, equalPosition } = this.#scanChoices(choices, valueText);
    // A position in `matchedIndexes`: the entry equal to the value, or else the first one it is part of.
    const position = equalPosition ?? this.#firstPartialMatch();

    if (filterSetting === false) {
      if (valueText.length > 0 && position !== null) {
        highlightIndex = matchedIndexes[position] ?? null;
      }
    } else {
      choices = matchedIndexes.map(index => choices[index]);
      highlightIndex = position;
    }

    return { choices, highlightIndex };
  }

  /**
   * Walks the choices once for the entries a value is part of, and finds the one equal to it.
   *
   * Entries are compared by the text the list shows - a key/value entry by its label - and
   * case-insensitively unless `filteringCaseSensitive` is set. An entry equal in case too wins over
   * one equal only without it, and the first of several equal entries wins, the way a label resolves
   * to the first entry that carries it (`findChoiceByDisplayedValue`). A case-insensitive equal still
   * counts as equal: a cell holding `'metric'` highlights the `'Metric'` entry, and strict mode writes
   * that entry on confirm.
   *
   * With filtering, every entry the value is part of is kept (the list shows them). Without it only
   * the highlight is read, so the walk keeps the first such entry and the equal one, and stops at a
   * case-exact equal. In non-strict mode nothing reads that highlight, so it stops at the first entry,
   * as it always did.
   *
   * @param {Array} choices The choices to walk, already stripped and sorted.
   * @param {string} valueText The value's text.
   * @returns {{ matchedIndexes: number[], equalPosition: number | null }} The indexes into `choices`
   *   of the kept entries, and the position in that list of the equal entry.
   */
  #scanChoices(choices: ChoiceArray, valueText: string):
    { matchedIndexes: number[], equalPosition: number | null } {
    const { filter, filteringCaseSensitive, strict } = this.cellProperties;
    const locale = this.cellProperties.locale as string | undefined;
    const keepsAll = filter !== false;
    const seeksEqual = keepsAll || (strict === true && valueText !== '');
    const toComparable = (text: string): string => (filteringCaseSensitive ? text : localeLowerCase(text, locale));
    const valueToMatch = toComparable(valueText);
    const matchedIndexes: number[] = [];
    let equalPosition: number | null = null;
    let equalCasePosition: number | null = null;

    for (let i = 0; i < choices.length; i++) {
      const choice = choices[i];
      const currentItem = getVisibleText(choice);
      const itemToMatch = toComparable(currentItem);

      if (itemToMatch.indexOf(valueToMatch) === -1) {
        continue;
      }

      const isEqual = itemToMatch === valueToMatch;

      if (keepsAll || isEqual || matchedIndexes.length === 0) {
        matchedIndexes.push(i);
      }

      if (isEqual && equalPosition === null) {
        equalPosition = matchedIndexes.length - 1;
      }

      if (equalCasePosition === null && currentItem === valueText) {
        equalCasePosition = matchedIndexes.length - 1;
      }

      if (!keepsAll && (!seeksEqual || equalCasePosition !== null)) {
        break;
      }
    }

    return { matchedIndexes, equalPosition: equalCasePosition ?? equalPosition };
  }

  /**
   * The highlight for a value no listed entry equals: the first entry the value is part of (index
   * `0`), which strict mode completes typed text to, so `'Alf'` commits `'Alfa'`. Or `null` while the
   * editor still holds the text it opened with.
   *
   * Confirming an edit the user did not change must not rewrite the cell. Strict mode commits the
   * highlight, so a highlight derived from the cell's own value would replace a value that is not in
   * the list with the first entry that contains it. A cell that opened empty keeps the first entry:
   * there is no value to keep, and Enter on it has always committed that entry.
   *
   * @returns {number | null}
   */
  #firstPartialMatch(): number | null {
    return this.holdsOpeningText() ? null : 0;
  }

  /**
   * Tells whether the edit being confirmed leaves the cell as it was. Besides the base rule, two more
   * edits are unchanged, both only while the user never picked from the list. An edit that opened on a
   * value the single-line input could not hold whole (a value with a line break) and whose text the
   * user never changed: the input opened without the line break, so the base comparison with the seeded
   * value fails although the user typed nothing. And an edit whose non-empty opening text the user
   * never changed: `getValue()` resolves a label into the FIRST entry that carries it, so the base
   * comparison fails for a key/value cell, and writing would replace an entry with another one of the
   * same label. Nothing is written then, the cell's value is validated as it is, and no `afterChange`
   * fires.
   *
   * @private
   * @param {*} held The editor value after `trimWhitespace`.
   * @param {*} value The value that would be written, after `valueParser`.
   * @returns {boolean}
   */
  protected isEditUnchanged(held: unknown, value: unknown): boolean {
    const text = this.TEXTAREA.value;

    return super.isEditUnchanged(held, value) || (this.innerSelectionOrigin !== 'user' &&
      (this.#openingText.isHeldLossy(text) || this.#openingText.isHeld(text)));
  }

  /**
   * Returns the comparator the list is sorted with when `sortByRelevance` is `false`.
   *
   * When `sourceLabel` relabels an object `value` in `source`, a key/value entry is compared by
   * the label it displays - the choices reaching here are already stripped, so its `value` half
   * holds that label. Otherwise the comparison stays as it always was: `stringify()` of the whole
   * choice, which for a key/value entry is `[object Object]`, so such a list keeps its source order.
   * Comparing labels there too would reorder lists of existing configurations - and `sourceLabel`
   * set at grid level cascades to columns whose entries hold string values - so it stays gated on
   * the option having an object `value` to label.
   *
   * @returns {Function}
   */
  #getChoiceComparator(): (a: unknown, b: unknown) => number {
    if (!this.#hasLabeledObjectValues()) {
      return (a, b) => stringify(a).localeCompare(stringify(b));
    }

    return (a, b) => getListedText(a).localeCompare(getListedText(b));
  }

  /**
   * Defers a `queryChoices()` call and keeps its timer id so `close()` and a scroll-hide can cancel it
   * (both through `#dropInFlightQueries()`).
   *
   * `hot._registerTimeout()` has no cancel path of its own - `_clearTimeouts()` runs only from
   * `Core#destroy()` - so without this a query scheduled during an edit still fires after the
   * editor closed, and starts a fresh request against a cell nobody is editing.
   *
   * @param {number} [delay] Delay in milliseconds.
   * @param {boolean} [typed] Whether a keystroke scheduled the query, which makes its list announced.
   */
  #deferQuery(delay: number = 0, typed: boolean = false): void {
    const timeoutId = this.hot._registerTimeout(() => {
      this.#queryTimeouts.delete(timeoutId);
      this.#nextQueryTyped = typed;
      this.queryChoices(this.TEXTAREA.value);
    }, delay);

    this.#queryTimeouts.add(timeoutId);
  }

  /**
   * The value the choice list contributes to the commit, or `undefined` to keep the typed text.
   *
   * A pick the user made with the arrow keys or a click is theirs, and is returned as-is. In strict
   * mode anything else is a match derived from the typed value, and this works that match out
   * afresh rather than trusting the highlight: `highlightBestMatchingChoice()` runs from a query
   * deferred 10 ms behind the keystrokes, so the highlight routinely describes older text than the
   * value being committed - including for the whole time a function `source` has a response
   * outstanding, which no amount of waiting inside a commit can fix.
   *
   * Returning the derived match rather than merely accepting or rejecting the highlight matters
   * under `allowInvalid: false`: for a typed `'Alf'` whose list still shows `'Alpha'`, answering
   * "no" would commit `'Alf'`, which the strict validator then rejects outright. `'Alfa'` is the
   * value strict mode owes the user, and it is already in hand here.
   *
   * Derived from `strippedChoices` - the choices the list actually shows - NOT from
   * `rawChoices`. `updateChoicesList()` is public API and can be handed an array that never came
   * from `source` (`queryChoices()`'s own empty-source branch does exactly that), and matching
   * against a set the user cannot see would drop the choice they can.
   *
   * @private
   * @returns {*}
   */
  resolveInnerSelectionValue(): unknown {
    if (this.innerSelectionOrigin === 'user') {
      const active = this.#listbox.model.getActive();

      return active === -1 || active >= this.strippedChoices.length ?
        undefined : getListedText(this.strippedChoices[active]);
    }

    // Non-strict derives no highlight of its own, so with no pick outstanding there is nothing the
    // list can contribute. Checking the origin FIRST is what makes clearing it on `input` mean
    // something here: short-circuiting on `strict` would hand back a pick the typing superseded.
    // Strict mode completes text the user typed. Text they never changed is the cell's own value, which
    // the confirm keeps as it is (`isEditUnchanged()`), even where an entry equals it only without case.
    if (this.cellProperties.strict !== true || this.holdsOpeningText()) {
      return undefined;
    }

    const { choices, highlightIndex } = this.#deriveHighlight(this.strippedChoices, this.#editorValue());

    if (highlightIndex === null || highlightIndex >= choices.length) {
      return undefined;
    }

    const matched = choices[highlightIndex];

    // Unwrapped the way the list presents it: a key/value entry is reduced to the `value` half, so
    // returning the raw entry would write an object into the cell.
    return isKeyValueEntry(matched) ? matched.value : matched;
  }

  /**
   * Closes the editor.
   */
  close(): void {
    // Ends the edit session. Closing means "no response is wanted any more", and so does a scroll-out
    // of the rendered range (see `hideForScroll()` below, which shares this in-flight cleanup); a late
    // response must not re-show the list or steal focus in either case. `afterSetTheme`
    // also closes the editor (`assignHooks`). `_opened` stays false while the cell is scroll-hidden, and
    // `TextEditor` restores it when the cell scrolls back.
    //
    // Queries this editor deferred are canceled outright; the token below is for the ones already
    // handed to user code, which cannot be.
    //
    // The two meanings of hiding are separated in `TextEditor`: a scroll-out goes through
    // `hideForScroll()` (transient - it runs this same cleanup so late responses are dropped, but keeps
    // `beforeKeyDown` and the already-loaded choices, so the dropdown re-shows populated and re-queries
    // on scroll-back), while `close()` here is the genuine edit-end teardown that also unhooks.
    //
    // Deliberately NOT clearing `innerSelectionOrigin`, the current option, or the opening text here.
    // `afterSetTheme` calls `close()` without ending the edit: `state` stays `EDITING`, so clearing
    // would throw away a pick the user had not finished with, and a confirm after a theme change
    // must still see an untouched value (`isEditUnchanged()`). `open()` resets them.
    this.#dropInFlightQueries();

    this.removeHooksByKey('beforeKeyDown');
    this.#pressState = null;
    this.#disarmPressCancel();

    // An editor that was never prepared has no list.
    if (!this.#listReady) {
      super.close();

      return;
    }

    this.#hideList();
    super.close();
    // The anchor is gone with the open state: release the observer that watches the grid for a reflow.
    this.#follower?.watchAnchor();
    this.#combobox.sync();
  }

  /**
   * Clears the deferred query timeouts, and bumps the edit-session token so any `source` response
   * still in flight is dropped. Shared by `close()` and `hideForScroll()`: both mean "no more
   * responses wanted", and a late one must not re-show the list.
   *
   * @private
   */
  #dropInFlightQueries(): void {
    this.#queryTimeouts.forEach(timeoutId => clearTimeout(timeoutId));
    this.#queryTimeouts.clear();
    this.#editSession += 1;
  }

  /**
   * Hides the list because the edited cell scrolled out of the rendered range, without ending the
   * edit. Drops in-flight responses exactly as `close()` does (a late one must not re-show the list).
   * Only the display and the `_opened` flag change: the `beforeKeyDown` hook, the shortcut group, the
   * loaded choices, and the current option are all kept, so the list re-shows populated, and typing
   * re-queries, once the cell scrolls back. The field's `aria-expanded` is lowered, so a screen reader
   * does not keep announcing an open listbox while the list is hidden.
   *
   * @private
   * @returns {boolean} Always `true`: the hide is transient and the list is shown again on scroll-back.
   */
  hideForScroll(): boolean {
    this.#dropInFlightQueries();

    this._opened = false;
    this.hideEditableElement();
    this.#hideList();
    // The list is not shown, so there is no anchor to watch: release the observer until it comes back.
    this.#follower?.watchAnchor();
    this.#combobox.sync();

    return true;
  }

  /**
   * Re-shows the list after the edited cell scrolled back into the rendered range, keeping the
   * choices already loaded. Guarded on there being choices to show, so an empty list stays hidden,
   * matching the empty branch of {@link AutocompleteEditor#updateChoicesList}.
   *
   * Known limitation: a `function` `source` whose response was still in flight when the cell scrolled
   * out was dropped by `hideForScroll()` and is not requested again, so for that one case the list stays
   * empty until the next keystroke re-queries. Re-querying here would fix it, but at the cost of a source
   * call on every scroll-back, so it is deliberately left to the keystroke.
   *
   * @private
   */
  showAfterScroll(): void {
    if (this.strippedChoices.length > 0) {
      this.#showList();
    }

    // `_opened` is back (`TextEditor#refreshDimensions()` restores it first): watch the grid for a
    // reflow again, also for a list that stays hidden, or the list the next keystroke shows would
    // not follow a reflow.
    this.watchListAnchor();

    if (this.#popup.isOpened()) {
      this.reflowDropdown();
    }

    this.#combobox.sync();
  }

  /**
   * Arms the reflow watch again for the open editor (the grid root while the editor is open, nothing
   * otherwise).
   */
  protected watchListAnchor(): void {
    this.#follower?.watchAnchor();
  }

  /**
   * Tells whether the list is on screen: the editor is open and the list holds a choice. A list with none (the
   * typed text matches nothing, or a function `source` has not answered yet) is hidden.
   *
   * @private
   * @returns {boolean}
   */
  protected isListShown(): boolean {
    return this.#popup.isOpened();
  }

  /**
   * Re-measures the list to the choices it holds, then places it again on the edited cell, so the
   * list comes back at the right width and height after a scroll round-trip even if the column was
   * resized while the cell was out of range.
   *
   * @private
   */
  reflowDropdown(): void {
    this.updateDropdownDimensions();
    this.flipDropdownVerticallyIfNeeded();
    this.flipDropdownHorizontallyIfNeeded();
  }

  /**
   * Refreshes the editor's size and position, then moves the list along with it.
   *
   * @private
   * @param {boolean} force Indicates if the refreshing editor dimensions should be triggered.
   */
  refreshDimensions(force: boolean = false): void {
    super.refreshDimensions(force);
    this.#repositionDropdown();
  }

  /**
   * Verifies result of validation or closes editor if user's canceled changes.
   *
   * @param {boolean|undefined} result If `false` and the cell using allowInvalid option,
   *                                   then an editor won't be closed until validation is passed.
   */
  discardEditor(result?: boolean): void {
    super.discardEditor(result);

    this.hot.view.render();
  }

  /**
   * Prepares choices list based on applied argument.
   *
   * Does nothing when the editor is not editing, and ignores a `source` response that arrives after
   * the editor closed or after a newer query started.
   *
   * @param {string} query The query.
   */
  queryChoices(query: string): void {
    const typed = this.#nextQueryTyped;

    this.#nextQueryTyped = false;

    // `close()` cancels the queries this editor deferred, so no internal caller reaches here once
    // an edit has ended. This guard is for the public method: `queryChoices()` ships in the type
    // declarations, and calling it while no edit is in progress must not invoke the user's
    // `source`, which is typically a network request.
    //
    // `WAITING` counts as in progress. `close()` is what unhooks `beforeKeyDown`, so keystrokes
    // still schedule queries while an async validator runs, and under `allowInvalid: false` the
    // editor stays open and returns to `EDITING`. Rejecting them would stop the list refreshing for
    // the length of every validation, which is a behavior change rather than a fix.
    //
    // `_opened` is false while the edited cell is scroll-hidden (`hideForScroll()`) and is restored on
    // scroll-back. Bailing on it keeps a keystroke made while the cell is out of view - which
    // `beforeKeyDown` still schedules, since the hide deliberately keeps that hook - from reaching the
    // source and, once it answered, re-showing the list against a cell with no rendered rect.
    if ((this.state !== EDITOR_STATE.EDITING && this.state !== EDITOR_STATE.WAITING) || !this._opened) {
      return;
    }

    type SourceValue = unknown[] | ((query: string, callback: (choices: unknown[]) => void) => void);
    const source = this.cellProperties.source as SourceValue | undefined;
    const generation = this.#queryGeneration + 1;
    const editSession = this.#editSession;

    this.#queryGeneration = generation;
    this.query = query;

    if (typeof source === 'function') {
      type SourceFn = (query: string, callback: (choices: unknown[]) => void) => void;

      (source as SourceFn).call(this.cellProperties, query, (choices: unknown[]) => {
        // A user-supplied source answers whenever it likes, and `close()` only hides the list, so a
        // late response could still re-show it. Two ways a response stops being the one the editor waits
        // for, one token each: the edit ended, or a newer query superseded it. Deliberately no
        // state check - a response landing while an async validator holds the editor in `WAITING`
        // belongs to the still-open editor, and rejecting it would leave the list empty for the
        // rest of the edit when `allowInvalid: false` sends the state back to `EDITING`.
        // `Core#destroy()` reaches neither token - it never closes the active editor - and
        // `updateChoicesList()` would then touch a list that is destroyed. The
        // guide tells people to answer late, and in a single-page app a torn-down grid is the
        // usual way that happens.
        if (this.hot.isDestroyed || editSession !== this.#editSession ||
            generation !== this.#queryGeneration) {
          return;
        }

        this.rawChoices = choices;
        this.#loadChoices(this.stripValuesIfNeeded(this.#listableChoices(choices)), typed);
      });

    } else if (Array.isArray(source)) {
      this.rawChoices = source;
      this.#loadChoices(this.stripValuesIfNeeded(this.#listableChoices(source)), typed);

    } else {
      this.updateChoicesList([]);
    }
  }

  /**
   * Loads a query's response into the list through `updateChoicesList()`, telling it whether the query
   * answers a keystroke.
   *
   * @param {Array} choicesList The stripped choices.
   * @param {boolean} typed Whether a keystroke scheduled the query.
   */
  #loadChoices(choicesList: ChoiceArray, typed: boolean): void {
    this.#loadingTypedList = typed;

    try {
      this.updateChoicesList(choicesList);
    } finally {
      this.#loadingTypedList = false;
    }
  }

  /**
   * Updates list of the possible completions to choose.
   *
   * After a keystroke that changed the list without highlighting a choice, says how many choices are
   * left, and the first of them, through the polite live region: the field names a highlighted choice
   * through `aria-activedescendant`, so with nothing highlighted a screen reader would hear nothing.
   *
   * @param {Array} choicesList The choices list to process.
   */
  updateChoicesList(choicesList: ChoiceArray): void {
    const pos = getCaretPosition(this.TEXTAREA);
    const endPos = getSelectionEndPosition(this.TEXTAREA);
    const { choices, highlightIndex } = this.#deriveHighlight(choicesList, this.#editorValue());
    const previousChoices = this.strippedChoices;

    this.strippedChoices = choices;
    this.#options = this.#buildOptions();

    // A press that is still held now rests on another list.
    if (this.#pressState === 'held') {
      this.#pressState = 'stale';

      // The pressed option is gone with its list, so it is no pick: the next Enter must not commit the
      // choice that took its row.
      if (this.#pressedOption) {
        this.#restoreCurrentOption(this.#pressedOption.active, this.#pressedOption.origin);
      }
    }

    if (choices.length > 0) {
      if (this.isOpened()) {
        this.#showList();
      }

      if (this.#listbox.model.getActive() >= choices.length) {
        // The list kept the current option's row, which the shorter list no longer has.
        this.#listbox.model.setActive(choices.length - 1);
      }

      this.#contentWidth = 0;
      this.updateDropdownDimensions();

      this.flipDropdownVerticallyIfNeeded();
      this.flipDropdownHorizontallyIfNeeded();

      // After the flips: the list is trimmed to the room by then, and the current option is scrolled
      // into the box the list ends with, not the taller one it had.
      if (this.cellProperties.strict === true) {
        const matchedIndex = highlightIndex ?? undefined;

        this.highlightBestMatchingChoice(matchedIndex);

        // Only on this branch: in non-strict mode `highlightBestMatchingChoice()` never runs, so a
        // late query must not clear a `'user'` origin the arrow keys set.
        this.innerSelectionOrigin = matchedIndex === undefined ? null : 'auto';
      } else if (this.#loadingTypedList && this.innerSelectionOrigin === null) {
        // Typing superseded the arrow pick (the field's `input` listener cleared its origin), so Enter
        // commits the typed text. The list kept the pick's row, clamped into the shorter list, so a
        // choice the user never picked stayed highlighted, and a reader read it in place of what the
        // list now holds. Drop it: nothing is highlighted, as nothing will be committed.
        this.highlightBestMatchingChoice(undefined);
      }
    } else {
      // The list is empty and hidden, so there is nothing left on screen that a pick could refer
      // to. Without this an arrow pick made against an earlier list stays authoritative.
      this.innerSelectionOrigin = null;
      this.#listbox.model.clear();
      this.#hideList();
    }

    this.#combobox.sync();

    if (this.#loadingTypedList) {
      this.#announceNarrowedList(previousChoices, choices);
    }

    setCaretPosition(this.TEXTAREA, pos, (pos === endPos ? undefined : endPos));
  }

  /**
   * Announces, through the polite live region, how many choices the list holds and the first of them.
   * Silent with `ariaTags: false`, for an empty list (it is hidden), while a choice is highlighted
   * (the field names it), and when the keystroke left the list as it was.
   *
   * Called for the response to a typed query only, and a response that arrives after the editor closed
   * or after a newer query never reaches `updateChoicesList()` (the edit-session and generation tokens
   * in `queryChoices()`), so a keystroke is announced at most once.
   *
   * @param {Array} previousChoices The choices the list held before.
   * @param {Array} choices The choices the list holds now.
   */
  #announceNarrowedList(previousChoices: ChoiceArray, choices: ChoiceArray): void {
    if (!this.hot.getSettings().ariaTags || choices.length === 0 || this.#listbox.model.getActive() !== -1 ||
        (previousChoices.length === choices.length &&
          choices.every((choice, index) => getListedText(choice) === getListedText(previousChoices[index])))) {
      return;
    }

    const phrase = choices.length === 1 ? EDITOR_CHOICE_AVAILABLE : EDITOR_CHOICES_AVAILABLE;

    announce(String(this.hot.getTranslatedPhrase(phrase, {
      count: choices.length,
      first: getVisibleText(choices[0]),
    }) ?? ''), 'polite');
  }

  /**
   * Trims the list to the whole rows the room on its side has, or gives a list that fits again the
   * rows it wants back.
   *
   * @private
   * @param {number} spaceAvailable The free space as height defined in px available for dropdown list.
   */
  limitDropdownIfNeeded(spaceAvailable: number): void {
    // The height the list WANTS, computed from its choices, not the height it currently has:
    // `getDropdownHeight()` reports the trimmed size once the clamp below has run, so a cell that
    // gains room again could never grow its list back, and one that loses more room could not trim
    // it further. The scroll follow calls this on every scroll, so both directions matter.
    const dropdownHeight = this.getTargetEditorHeight();
    const rowHeight = this.#getRowHeight();
    // Whole rows only, one row short of the boundary, and never less than one row: a height of 0
    // rendered the list as an invisible sliver that hid every choice, in grids squeezed by a flexbox
    // (#8872). The room is measured against the box a `fixed` list is laid out in: the viewport, or an
    // ancestor that establishes a containing block for it (#8688). The arithmetic is the placement
    // engine's (`capEditorListHeightToRows()`).
    const height = capEditorListHeightToRows(dropdownHeight, spaceAvailable, rowHeight);

    if (height !== null) {
      this.setDropdownHeight(height);
      // Re-place the list now that it is shorter. Re-applying the flip rather than re-deciding it:
      // re-deciding here would use the height just written, which could disagree with the space
      // figure the caller passed in.
      this.replaceDropdownVertically();
    } else if (this.#roomRows !== null) {
      // The list fits now and is still carrying a trim from when it did not. Gated on the trim, so a
      // list that was never trimmed pays no render per scroll event.
      this.updateDropdownDimensions();
      this.replaceDropdownVertically();
    }
  }

  /**
   * Gives the list the rows it wants (the `visibleRows` setting, or every choice of a shorter list),
   * and writes its width.
   *
   * @private
   */
  updateDropdownDimensions(): void {
    if (!this.#popup.isOpened()) {
      return;
    }

    this.#roomRows = null;
    this.appliedDropdownHeight = this.getTargetEditorHeight();
    this.#popup.element.removeAttribute('data-ht-trimmed');

    // A list the room cannot hold is trimmed before its first draw. Drawing every choice of a list
    // that asks for more rows than it has, only to cut it to a few rows right after, cost a keystroke
    // the whole list.
    const roomHeight = this.#measureRoomHeight();

    if (roomHeight !== null) {
      this.setDropdownHeight(roomHeight);

      return;
    }

    this.#listbox.render();
    this.#writeListWidth();
  }

  /**
   * Measures the height the room on the list's side of its cell leaves it, in whole rows, the way
   * `flipDropdownVerticallyIfNeeded()` decides it, without placing anything.
   *
   * @returns {number|null} The height of the trimmed list, `null` for a list that fits.
   */
  #measureRoomHeight(): number | null {
    const cellRect = this.getEditedCell()?.getBoundingClientRect();
    const rowHeight = this.#getRowHeight();

    if (!cellRect || rowHeight <= 0) {
      return null;
    }

    const { flips, spaceAbove, spaceBelow } = decideEditorListBlockSide(
      this.#readBlockPlacement(cellRect, this.getWantedDropdownHeight())
    );

    return capEditorListHeightToRows(this.getTargetEditorHeight(), flips ? spaceAbove : spaceBelow, rowHeight);
  }

  /**
   * Trims the list to a height, in whole rows.
   *
   * @private
   * @param {number} height The new height of the list, without its frame.
   */
  setDropdownHeight(height: number): void {
    // The scroll follow calls this on every scroll event while the list does not fit, and a trim
    // that lands on the height already written is the common case: the free space usually changes
    // by less than a row between two events.
    if (height === this.appliedDropdownHeight || !this.#popup.isOpened()) {
      return;
    }

    const rowHeight = this.#getRowHeight();

    this.appliedDropdownHeight = height;
    this.#roomRows = rowHeight > 0 ? Math.max(Math.floor(height / rowHeight), 1) : 1;
    // A trimmed list shows whole rows and nothing else: the stylesheet drops the pixel above the
    // first row, which the untrimmed height counts.
    this.#popup.element.setAttribute('data-ht-trimmed', '');
    this.#listbox.render();
    this.#writeListWidth();
  }

  /**
   * Sets the list's current option, or clears it.
   *
   * @private
   * @param {number|undefined} index The index of the choice.
   */
  highlightBestMatchingChoice(index: number | undefined): void {
    if (typeof index === 'number' && index >= 0 && index < this.#options.length) {
      this.#listbox.model.setActive(index);

      // Also when the same choice stays current: the user may have scrolled it out of view.
      if (this.#popup.isOpened()) {
        this.#listbox.reveal(index);
      }
    } else {
      this.#listbox.model.clear();
    }

    this.#combobox.sync();
  }

  /**
   * Returns the number of rows the list shows before it scrolls: the `visibleRows` setting, or the
   * rows the room on its side has when that is less.
   *
   * @returns {number|undefined}
   */
  #getShownRows(): number | undefined {
    const visibleRows = Number(this.cellProperties?.visibleRows);

    if (this.#roomRows !== null) {
      return visibleRows > 0 ? Math.min(visibleRows, this.#roomRows) : this.#roomRows;
    }

    return visibleRows > 0 ? visibleRows : undefined;
  }

  /**
   * Returns the height of one row of the list: the grid's default row height. A grid with no theme
   * has none, and its list still draws rows as tall as their text, so the height of a drawn option
   * stands in there. Without it the list counted as a few pixels tall and never flipped or trimmed.
   *
   * @returns {number}
   */
  #getRowHeight(): number {
    const themed = this.hot.stylesHandler.getDefaultRowHeight();

    if (typeof themed === 'number' && themed > 0) {
      return themed;
    }

    const option = this.#listReady
      ? this.#listbox.element.querySelector<HTMLElement>('.ht-listbox__option') : null;

    return option?.offsetHeight ?? 0;
  }

  /**
   * Tells whether the list holds more choices than it shows, so it scrolls.
   *
   * @returns {boolean}
   */
  #isListScrolled(): boolean {
    const shownRows = this.#getShownRows();

    return shownRows !== undefined && this.#options.length > shownRows;
  }

  /**
   * Writes the width of the list: the width it wants, plus its scrollbar when it scrolls.
   */
  #writeListWidth(): void {
    const scrollbarWidth = this.#isListScrolled() ? getScrollbarWidth(this.hot.rootDocument) : 0;
    const width = this.getTargetEditorWidth() + getFractionalScalingCompensation(this.hot.rootDocument) +
      scrollbarWidth;

    this.#listbox.element.style.width = `${width}px`;
  }

  /**
   * Measures the width the list's content takes when nothing trims it, once per loaded list: a
   * windowed list draws other rows as it scrolls, and must not change its width then.
   *
   * @returns {number}
   */
  #getContentWidth(): number {
    if (this.#contentWidth === 0 && this.#popup.isOpened()) {
      const { element } = this.#listbox;

      // A long list draws only the rows around its viewport, so the choices most likely to be the
      // widest ones are drawn for the measurement, and removed after it.
      const probes = this.#getLongestOptions().map((option) => {
        const probe = this.hot.rootDocument.createElement('li');

        probe.className = WIDTH_PROBE_CLASS_NAME;
        this.#renderChoice(probe, option);

        return probe;
      });

      element.append(...probes);
      element.style.width = 'max-content';
      // Without the scrollbar, which `#writeListWidth()` adds.
      this.#contentWidth = Math.ceil(element.getBoundingClientRect().width) -
        (element.offsetWidth - element.clientWidth);
      probes.forEach(probe => probe.remove());
    }

    return this.#contentWidth;
  }

  /**
   * Picks the choices with the longest labels, the candidates for the widest one. For a list that draws
   * all its choices there is nothing to pick: the list itself is measured.
   *
   * @returns {ListboxOption[]}
   */
  #getLongestOptions(): ListboxOption[] {
    const shownRows = this.#getShownRows();

    if (shownRows === undefined || this.#options.length <= shownRows) {
      return [];
    }

    const longest: ListboxOption[] = [];

    this.#options.forEach((option) => {
      const { length } = option.label;

      if (longest.length < WIDTH_PROBE_COUNT) {
        longest.push(option);

      } else if (length > longest[0].label.length) {
        longest[0] = option;
      } else {
        return;
      }

      // The shortest of the kept ones stays first, as the one to replace.
      longest.sort((a, b) => a.label.length - b.label.length);
    });

    return longest;
  }

  /**
   * The height the untrimmed list renders at, from the choices it holds now, which the filter changes. The side
   * the list opens on is decided with it. It is {@link AutocompleteEditor#getTargetEditorHeight} (the size the
   * list is written at) plus the vertical borders of the list's box, which the written size leaves out, so a list
   * does not overhang the viewport by them before it flips. `limitDropdownIfNeeded()` trims from the written size.
   *
   * @returns {number}
   */
  protected getWantedDropdownHeight(): number {
    return this.getTargetEditorHeight() + this.getDropdownFrameHeight();
  }

  /**
   * The height the list's box adds to the size the list is written at: its top and bottom borders.
   *
   * @returns {number}
   */
  protected getDropdownFrameHeight(): number {
    const { borderTopWidth, borderBottomWidth } = this.hot.rootWindow.getComputedStyle(this.#popup.element);

    return (parseFloat(borderTopWidth) || 0) + (parseFloat(borderBottomWidth) || 0);
  }

  /**
   * Returns the height of the list's box as it is rendered.
   *
   * @returns {number}
   */
  getDropdownHeight(): number {
    return this.#popup.element.offsetHeight;
  }

  /**
   * Returns the width of the list's box as it is rendered.
   *
   * @returns {number}
   */
  getDropdownWidth(): number {
    return this.#popup.element.offsetWidth;
  }

  /**
   * Calculates the proposed/target list width. The same as {@link AutocompleteEditor#getTargetEditorWidth}.
   *
   * @returns {number}
   */
  getTargetDropdownWidth(): number {
    return this.getTargetEditorWidth();
  }

  /**
   * Calculates the proposed/target list height. The same as {@link AutocompleteEditor#getTargetEditorHeight}.
   *
   * @returns {number}
   */
  getTargetDropdownHeight(): number {
    return this.getTargetEditorHeight();
  }

  /**
   * Calculates the proposed/target editor height that should be set once the editor is opened.
   * The method may be overwritten in the child class to provide a custom size logic.
   *
   * @returns {number}
   */
  getTargetEditorHeight(): number {
    const visibleRows = Number(this.cellProperties.visibleRows);
    const maxItems = Math.min(visibleRows > 0 ? visibleRows : this.strippedChoices.length, this.strippedChoices.length);

    // The first row is 1px taller: the line above it.
    return maxItems === 0 ? 0 : (maxItems * this.#getRowHeight()) + 1;
  }

  /**
   * Calculates the proposed/target editor width that should be set once the editor is opened.
   * The method may be overwritten in the child class to provide a custom size logic.
   *
   * With `trimDropdown` the list is as wide as the field. Without it the list is as wide as its
   * content, and never narrower than the field: short choices would otherwise produce a list
   * narrower than the edited cell (#13180).
   *
   * @returns {number}
   */
  getTargetEditorWidth(): number {
    const fieldWidth = outerWidth(this.TEXTAREA) - 2;

    if (this.cellProperties.trimDropdown !== false) {
      return fieldWidth;
    }

    return Math.max(this.#getContentWidth(), fieldWidth);
  }

  /**
   * Re-places the list on the edited cell after something moved one of them.
   *
   * This re-DECIDES both flips rather than re-applying the current ones: the cell moves relative to
   * the containing block as the page scrolls, so the answer goes stale, and re-applying a stale
   * "flipped" answer walks the list off the top edge, where a `fixed` box adds no scrollable overflow.
   */
  #repositionDropdown(): void {
    // `isDestroyed` first, because `getEditedCell()` throws on a destroyed instance. A scroll
    // listener can outlive the grid: `scroll` is delivered asynchronously, so one dispatched
    // just before `destroy()` can run after it returns.
    if (this.hot.isDestroyed || !this.#listReady || !this.#popup.isOpened() || !this.getEditedCell()) {
      return;
    }

    this.flipDropdownVerticallyIfNeeded();
    this.flipDropdownHorizontallyIfNeeded();
  }

  /**
   * Calculates the space above and below the editor and flips the list vertically if needed.
   *
   * The list is positioned `fixed`, so the only edge that can cut it is the viewport's, or the box
   * of an ancestor that establishes a containing block for it: not the grid root's clip and not a
   * scrolling ancestor.
   *
   * @private
   * @returns {{ isFlipped: boolean, spaceAbove: number, spaceBelow: number}}
   */
  flipDropdownVerticallyIfNeeded(): { isFlipped: boolean, spaceAbove: number, spaceBelow: number } {
    const cellRect = this.getEditedCell()?.getBoundingClientRect();

    if (!cellRect || !this.#popup.isOpened()) {
      return { isFlipped: false, spaceAbove: 0, spaceBelow: 0 };
    }

    // The side is decided by the height the list WANTS, not the height it has now: a list trimmed to
    // fit the room below its cell is shorter than it needs to be, so the room it has left would put
    // off the flip by one row of scrolling. The write of `top` keeps the height the list has.
    const { flips: flipNeeded, spaceAbove, spaceBelow } = decideEditorListBlockSide(
      this.#readBlockPlacement(cellRect, this.getWantedDropdownHeight())
    );

    if (flipNeeded) {
      this.flipDropdownVertically();
    } else {
      this.unflipDropdownVertically();
    }

    this.limitDropdownIfNeeded(flipNeeded ? spaceAbove : spaceBelow);

    return {
      isFlipped: flipNeeded,
      spaceAbove,
      spaceBelow,
    };
  }

  /**
   * Re-applies the vertical flip the list already has, after its height changed.
   *
   * @private
   */
  replaceDropdownVertically(): void {
    if (this.isFlippedVertically) {
      this.flipDropdownVertically();
    } else {
      this.unflipDropdownVertically();
    }
  }

  /**
   * Places the list above the edited cell.
   *
   * @private
   */
  flipDropdownVertically(): void {
    this.#writeDropdownTop(true);

    this.isFlippedVertically = true;
  }

  /**
   * Places the list below the edited cell.
   *
   * @private
   */
  unflipDropdownVertically(): void {
    this.#writeDropdownTop(false);

    this.isFlippedVertically = false;
  }

  /**
   * Calculates the space on the inline-start and inline-end sides of the editor and flips the list
   * horizontally if needed.
   *
   * @private
   * @returns {{ isFlipped: boolean, spaceInlineStart: number, spaceInlineEnd: number}}
   */
  flipDropdownHorizontallyIfNeeded(): { isFlipped: boolean, spaceInlineStart: number, spaceInlineEnd: number } {
    const { view } = this.hot;
    const cellRect = this.getEditedCellRect();

    if (!cellRect || !this.#popup.isOpened()) {
      return { isFlipped: false, spaceInlineStart: 0, spaceInlineEnd: 0 };
    }

    // Deliberately measured against the GRID's workspace, unlike the vertical axis, or against the
    // viewport when the window scrolls the grid's columns.
    const { flips: flipNeeded, spaceInlineStart, spaceInlineEnd } = decideEditorListInlineSide({
      listWidth: this.getDropdownWidth(),
      inline: {
        cellStart: cellRect.start,
        cellWidth: cellRect.width,
        workspaceWidth: view.getWorkspaceWidth(),
        windowScroll: view.isHorizontallyScrollableByWindow() ? getWindowScrollInlineMetrics(this.hot) : null,
      },
    });

    if (flipNeeded) {
      this.flipDropdownHorizontally();
    } else {
      this.unflipDropdownHorizontally();
    }

    return {
      isFlipped: flipNeeded,
      spaceInlineStart,
      spaceInlineEnd,
    };
  }

  /**
   * Places the list so it opens toward the inline start of the edited cell.
   *
   * @private
   */
  flipDropdownHorizontally(): void {
    this.#writeDropdownInlineStart(true);

    this.isFlippedHorizontally = true;
  }

  /**
   * Places the list so it opens toward the inline end of the edited cell.
   *
   * @private
   */
  unflipDropdownHorizontally(): void {
    this.#writeDropdownInlineStart(false);

    this.isFlippedHorizontally = false;
  }

  /**
   * Places the list's inline-start edge on the holder's inline-start edge, or moved back by what
   * the list overhangs the cell by when it opens toward the inline start. Writes `left` under LTR
   * and `right` under RTL, and clears the other, or a stale value from the previous direction
   * fights the new one. The arithmetic is the placement engine's (`computeEditorListInline()`).
   *
   * @param {boolean} flips Whether the list opens toward the inline start.
   */
  #writeDropdownInlineStart(flips: boolean): void {
    const listStyle = this.#popup.element.style;
    const { property, value } = computeEditorListInline(this.#readInlinePlacement(flips), flips);

    listStyle[property === 'right' ? 'left' : 'right'] = '';
    listStyle[property] = `${value}px`;
  }

  /**
   * Places the list's top edge below the holder, or above it when the list opens above its cell,
   * clamped so it cannot leave the box it is laid out in. The arithmetic is the placement
   * engine's (`computeEditorListTop()`).
   *
   * @param {boolean} flips Whether the list opens above its cell.
   */
  #writeDropdownTop(flips: boolean): void {
    this.#popup.element.style.top = `${computeEditorListTop(this.#readBlockPlacement(), flips)}px`;
  }

  /**
   * Reads what the vertical axis of the list's placement measures, for the placement engine.
   *
   * @param {{ top: number, height: number }} [cellRect] The edited cell's box in viewport
   * coordinates. Only the decision of the side reads it; a write does not.
   * @param {number} [listHeight] The height the list is laid out at (the default), or the height the decision
   * of the side compares with the room around the cell.
   * @returns {EditorListBlockRead}
   */
  #readBlockPlacement(
    cellRect: { top: number, height: number } = { top: 0, height: 0 },
    listHeight: number = this.getDropdownHeight()
  ): EditorListBlockRead {
    return {
      cell: cellRect,
      // The holder, not the cell: `TextEditor#refreshDimensions()` has placed it with the border
      // compensation of the edited cell, which depends on the columns that are rendered.
      holder: this.TEXTAREA_PARENT.getBoundingClientRect(),
      block: getFixedContainingBlockRect(this.#popup.element),
      viewportHeight: this.hot.rootDocument.documentElement.clientHeight,
      listHeight,
    };
  }

  /**
   * Reads what a write of the list's inline position measures, for the placement engine. The
   * widths of the list and of the cell matter only to a list that opens toward the inline start.
   *
   * @param {boolean} flips Whether the list opens toward the inline start.
   * @returns {EditorListInlineRead}
   */
  #readInlinePlacement(flips: boolean): EditorListInlineRead {
    const cellWidth = flips ? this.getEditedCellRect()?.width ?? 0 : 0;

    return {
      holder: this.TEXTAREA_PARENT.getBoundingClientRect(),
      block: getFixedContainingBlockRect(this.#popup.element),
      direction: this.hot.isRtl() ? 'rtl' : 'ltr',
      listWidth: flips ? this.getDropdownWidth() : 0,
      inline: { cellStart: 0, cellWidth, workspaceWidth: 0 },
    };
  }

  /**
   * Keeps the `fixed` list attached to its cell while something outside the grid scrolls (the
   * page, or an ancestor of the grid), on a resize, and when the grid moves on the page with
   * neither, through the popup follower. The grid's own scroll already reaches
   * `refreshDimensions()` through `TextEditor`'s `afterScroll*` hooks, so the follower skips it.
   * Started on the first open, for the editor's life.
   */
  #bindScrollFollow(): void {
    if (this.#follower) {
      // Armed again for this open, at the root's box now.
      this.#follower.watchAnchor();

      return;
    }

    this.#follower = createPopupFollower({
      hot: this.hot,
      eventManager: this.eventManager,
      onScroll: () => this.#repositionDropdown(),
      onResize: () => this.#repositionDropdown(),
      onAnchorMove: {
        anchor: () => (this.isOpened() ? this.hot.rootElement : null),
        onMove: () => this.#repositionDropdown(),
      },
      scrollInsideGrid: 'skip',
      frames: 'own',
    });
    this.#follower.start();
  }

  /**
   * Sanitizes value from potential dangerous tags.
   *
   * @private
   * @param {string} value The value to sanitize.
   * @returns {string}
   */
  stripValueIfNeeded(value: unknown): unknown {
    return this.stripValuesIfNeeded([value])[0];
  }

  /**
   * Sanitizes an array of the values from potential dangerous tags.
   *
   * @private
   * @param {string[]} values The value to sanitize.
   * @returns {Array<string|{key: string, value: string}>}
   */
  stripValuesIfNeeded(values: unknown[]): unknown[] {
    const { allowHtml, sourceLabel } = this.cellProperties;
    const processValue = (value: unknown) => stringify(allowHtml ? value : stripTags(String(value)));

    if (values.every(value => isKeyValueEntry(value))) {
      return values.map((value) => {
        const obj = value as Record<string, unknown>;
        // Labeled before stringifying: an object `value` would otherwise reach the list as
        // `[object Object]`, every option alike, and a pick would resolve to the first one.
        const label = getChoiceLabel(obj.value, sourceLabel);

        return {
          key: processValue(obj.key),
          // A label `sourceLabel` derived is stringified first, so a path that resolves to nothing
          // lists as empty - the text the cell shows and the label lookup compares against - rather
          // than as the word `undefined`, which a pick would then store as a bare string. A value
          // that was not relabeled keeps the processing it always had.
          value: processValue(label === obj.value ? label : stringify(label)),
        };
      });
    }

    // A mixed list - plain values beside key/value entries - lists each entry as its label text.
    // Without `sourceLabel` that stays `String()` of the whole entry, as it always was. With it, an
    // entry lists as its label even when its `value` is a string, which `getChoiceLabel()` returns
    // unchanged: that is the text the cell shows, and the one the label lookup and the XLSX list use.
    return values.map((value) => {
      if (isKeyValueEntry(value)) {
        const label = getChoiceLabel(value.value, sourceLabel);

        if (sourceLabel || label !== value.value) {
          return processValue(stringify(label));
        }
      }

      return processValue(value);
    });
  }

  /**
   * Reports whether `sourceLabel` has an object `value` in the raw choices to label. Only then do
   * labels replace the `[object Object]` a key/value entry compares by in the alphabetical sort.
   *
   * @returns {boolean}
   */
  #hasLabeledObjectValues(): boolean {
    return Boolean(this.cellProperties.sourceLabel) &&
      this.rawChoices.some(choice => isKeyValueEntry(choice) && isPlainObject(choice.value));
  }

  /**
   * Leaves out the choices the list cannot offer: a key/value entry whose `sourceLabel` resolves
   * to nothing - a missing property, or a function returning `null`.
   *
   * Such an entry would list as a blank option, and picking it could never store it: the editor
   * then holds empty text, and `getValue()` keeps an emptied editor empty before any lookup runs,
   * so the pick would clear the cell instead (and fail validation under `allowEmpty: false`). An
   * entry whose `value` is not an object is never relabeled, so a blank `{ key, value: null }`
   * option stays listed as it always was.
   *
   * @param {Array} choices The raw choices.
   * @returns {Array}
   */
  #listableChoices(choices: unknown[]): unknown[] {
    const { sourceLabel } = this.cellProperties;

    if (!sourceLabel) {
      return choices;
    }

    return choices.filter(choice => isListableChoice(choice, sourceLabel));
  }

  /**
   * Register shortcuts responsible for handling editor.
   *
   * @private
   */
  registerShortcuts(): void {
    const editorContext = this.hot.getShortcutManager().getContext('editor');

    super.registerShortcuts();

    const move = (index: number | undefined, event: KeyboardEvent) => {
      if (index === undefined) {
        return;
      }

      const count = this.#options.length;

      if (index < 0 || index > count - 1) {
        this.#listbox.model.clear();
        this.innerSelectionOrigin = null;
      } else {
        this.#listbox.model.setActive(index);
        this.innerSelectionOrigin = 'user';
      }

      this.#combobox.sync();

      if (count > 0) {
        event.preventDefault();
        stopImmediatePropagation(event);

        return false;
      }
    };

    editorContext!.addShortcuts([{
      keys: [['ArrowUp']],
      callback: (event: KeyboardEvent) => {
        const active = this.#listbox.model.getActive();
        let index;

        // A list above its cell is entered from its last choice, and stops at its first one. A list
        // below its cell leaves the list above its first choice.
        if (active === -1) {
          index = this.isFlippedVertically ? this.#options.length - 1 : undefined;
        } else {
          index = this.isFlippedVertically ? Math.max(0, active - 1) : active - 1;
        }

        return move(index, event);
      },
      preventDefault: false, // Doesn't block default behavior (navigation) for the field.
    }, {
      keys: [['ArrowDown']],
      callback: (event: KeyboardEvent) => {
        const active = this.#listbox.model.getActive();
        let index;

        // A list below its cell is entered from its first choice, and stops at its last one. A list
        // above its cell leaves the list below its last choice.
        if (active === -1) {
          index = this.isFlippedVertically ? undefined : 0;
        } else {
          index = this.isFlippedVertically ? active + 1 : Math.min(this.#options.length - 1, active + 1);
        }

        return move(index, event);
      },
      preventDefault: false, // Doesn't block default behavior (navigation) for the field.
    }], {
      group: SHORTCUTS_GROUP,
      relativeToGroup: EDITOR_EDIT_GROUP,
      position: 'before' as const,
    });
  }

  /**
   * Unregister shortcuts responsible for handling editor.
   *
   * @private
   */
  unregisterShortcuts(): void {
    super.unregisterShortcuts();

    this.hot.getShortcutManager().getContext('editor')!.removeShortcutsByGroup(SHORTCUTS_GROUP);
  }

  /**
   * OnBeforeKeyDown callback.
   *
   * @private
   * @param {KeyboardEvent} event The keyboard event object.
   */
  onBeforeKeyDown(event: KeyboardEvent): void {
    if (isPrintableChar(event.keyCode) || event.keyCode === KEY_CODES.BACKSPACE ||
      event.keyCode === KEY_CODES.DELETE || event.keyCode === KEY_CODES.INSERT) {
      // for Windows 10 + FF86 there is need to add delay to make sure that the value taken from
      // the textarea is the freshest value. Otherwise the list of choices does not update correctly (see #7570).
      // On the more modern version of the FF (~ >=91) it seems that the issue is not present or it is
      // more difficult to induce.
      let timeOffset = 10;

      // on ctl+c / cmd+c don't update suggestion list
      if (event.keyCode === KEY_CODES.C && (event.ctrlKey || event.metaKey)) {
        return;
      }
      if (!this.isOpened()) {
        timeOffset += 10;
      }

      this.#deferQuery(timeOffset, true);
    }
  }
}
