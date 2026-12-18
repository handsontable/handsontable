import type { HotInstance } from '../../core/types';
import type { CellChange, CellProperties } from '../../settings';
import { BaseEditor, EDITOR_STATE } from '../baseEditor';
import EventManager from '../../eventManager';
import { DropdownController, type DropdownEntry } from './controllers/dropdownController';
import { SelectedItemsController } from './controllers/selectedItemsController';
import {
  addClass,
  getDeepActiveElement,
  getFixedContainingBlockRect,
  isHTMLElement,
  setAttribute,
} from '../../helpers/dom/element';
import { isPrintableChar } from '../../helpers/unicode';
import { localeLowerCase } from '../../helpers/string';
import { A11Y_GROUP } from '../../helpers/a11y';
import { EDITOR_EDIT_GROUP } from '../../shortcuts/contexts/constants';
import { announce, cancelAnnouncement, type AnnouncementHandle } from '../../utils/a11yAnnouncer';
import { isControlDisabled } from '../../utils/ui/controls/state';
import {
  EDITOR_CHOICE_AVAILABLE,
  EDITOR_CHOICES_AVAILABLE,
  EDITOR_MULTISELECT_LIMIT_REACHED,
  EDITOR_MULTISELECT_NO_RESULTS,
  EDITOR_MULTISELECT_SEARCH_PLACEHOLDER,
} from '../../i18n/constants';
import {
  getCellInputName,
  getCellLabels,
  MULTISELECT_LIST_PHRASES,
  MULTISELECT_SEARCH_PHRASES,
  setCellInputName,
} from '../../utils/cellInputName';
import {
  getValuesIntersection,
  parseStringifiedValue,
} from './utils/utils';
import { createPopupFollower } from '../../utils/ui/popup/follower';
import type { PopupFollower } from '../../utils/ui/popup/follower';
import { getVerticalRoom, getWindowScrollInlineMetrics } from '../../utils/ui/popup/placement/geometry';
import {
  computeEditorListInline,
  decideEditorListInlineSide,
  type EditorListInlineRead,
} from '../../utils/ui/popup/placement/editorList';
import {
  computeCellAnchoredListTop,
  getCellAnchorRect,
  type EditedCellRect,
} from '../../utils/ui/popup/placement/multiSelectList';
import type { PlacementRect } from '../../utils/ui/popup/placement/types';

export const EDITOR_TYPE = 'multiselect';

const DROPDOWN_ELEMENT_CSS_CLASSNAME = 'ht-multi-select-editor';
const HOLDER_ELEMENT_CSS_CLASSNAME = 'ht-multi-select-editor__holder';
const SHORTCUTS_GROUP = 'multiselectEditor';
const EDITOR_VISIBLE_CLASS_NAME = 'ht_editor_visible';

/**
 * Cell editor that lets users pick one or more values from a checkbox dropdown list.
 * Saves on every check/uncheck rather than on editor close.
 *
 * @private
 * @class MultiSelectEditor
 */
export class MultiSelectEditor extends BaseEditor {
  /**
   * Overrides the base flag to keep the editor open after data changes — multiselect saves on each selection.
   */
  _closeAfterDataChange = false;

  /**
   * Controller managing the set of currently selected values in the editor.
   */
  #selectedItems = new SelectedItemsController();
  /**
   * The value the validator got for the edited cell from the editor's latest save, and how many answers for that
   * value are still to come, or `null` when that save asked for no validation of it. An answer counts only for
   * this value, by identity, and only when it is the last one outstanding: a `beforeValidate` listener can hand
   * the validator one shared object for every save, so the count tells the answers of those saves apart.
   */
  #latestSaveValidation: { value: unknown, pending: number } | null = null;
  /**
   * The outer wrapper element that positions the dropdown relative to the edited cell.
   */
  #editorContainer: HTMLDivElement | null = null;
  /**
   * The last search announcement, kept so `close()` can cancel its write while it is still pending: the
   * announcer writes 100 ms after the call, and an editor closed meanwhile would be described after it
   * was gone.
   */
  #searchAnnouncement: AnnouncementHandle | null = null;
  /**
   * The last "selection limit reached" announcement, kept so `close()` can cancel its write while it is
   * still pending, for the same reason as the search announcement.
   */
  #limitAnnouncement: AnnouncementHandle | null = null;
  /**
   * `true` when the editor wrapper opened the dropdown toward the inline start of the edited cell.
   *
   * Horizontal placement is applied on this wrapper in `refreshDimensions()`, so the flag
   * lives here — the same place `HandsontableEditor` keeps `isFlippedHorizontally`.
   *
   * @type {boolean}
   */
  isFlippedHorizontally: boolean = false;

  /**
   * The container element passed to `DropdownController` that holds the dropdown UI.
   */
  dropdownContainerElement: HTMLDivElement | null = null;
  /**
   * The controller responsible for rendering and managing the dropdown list.
   */
  dropdownController: DropdownController | null = null;

  /**
   * The event manager used to register and clean up DOM event listeners.
   */
  declare eventManager: InstanceType<typeof EventManager>;

  /**
   * The follower that keeps the list on its cell: the grid's own scroll for the editor's life, and the
   * page's or an ancestor's scroll and a resize once the editor has opened.
   */
  #follower: PopupFollower | null = null;

  /**
   * Set while the list is hidden because the edited cell left the rendered range, with the edit still alive,
   * and `null` otherwise. It holds what the hide drops and the return puts back: the element in the list that
   * had the browser focus (hiding drops the focus to the document's body) and the list's scroll offset
   * (an engine may reset it on `display: none`). The grid's scroll back shows the list again. `open()` and `close()` clear
   * it, so a list never returns for an edit that ended while it was hidden.
   */
  #scrollHide: { focus: HTMLElement | null; listScrollTop: number } | null = null;

  /**
   * Returns the unique editor type identifier for the multiselect editor.
   */
  static get EDITOR_TYPE() {
    return EDITOR_TYPE;
  }

  /**
   * Initializes the editor, creates DOM elements, and binds dropdown and hook events.
   */
  constructor(hotInstance: HotInstance) {
    super(hotInstance);

    this.eventManager = new EventManager(this);

    this.createElements();
    this.bindEvents();
  }

  /**
   * Creates the outer container, dropdown container, accessibility attributes, and the DropdownController instance.
   */
  createElements(): void {
    const { rootDocument } = this.hot;

    this.#editorContainer = rootDocument.createElement('div');
    this.#editorContainer.style.display = 'none';
    addClass(this.#editorContainer, HOLDER_ELEMENT_CSS_CLASSNAME);

    this.dropdownContainerElement = this.hot.rootDocument.createElement('div');

    addClass(this.dropdownContainerElement, DROPDOWN_ELEMENT_CSS_CLASSNAME);

    this.#editorContainer.appendChild(this.dropdownContainerElement);
    this.hot.rootElement.appendChild(this.#editorContainer);

    this.dropdownController = new DropdownController(this.dropdownContainerElement, this.hot.guid, this.hot);
  }

  /**
   * Prepares the editor for the given cell, resets the dropdown, syncs the current selection, and applies cell settings.
   */
  prepare(
    row: number,
    col: number,
    prop: string | number,
    td: HTMLTableCellElement,
    value: unknown,
    cellProperties: CellProperties
  ): void {
    // Prepared again while the editor settles a validator's answer (`FINISHED`: a rejected value reselects
    // its cell, or the cell moved while the validator ran): the edit goes on, so a list hidden for a scroll
    // stays hidden and comes back with its cell.
    const isAnswerReopen = this.state === EDITOR_STATE.FINISHED;

    // Prepared while the list is hidden for a scroll for any other reason: the grid treats the hidden editor
    // as closed (a data write, or a printable key, prepares it again), so the hidden edit ends here, with the
    // teardown a close does and the grid's shortcuts back. Without it the shortcuts and the search listener
    // stayed registered for a VIRGIN editor, the next open registered them again, the picks of the ended edit
    // were carried into the next cell, and Enter on the next cell ran the editor's shortcut. The keyboard
    // goes back to the grid only from the editor's context: a surface that took it meanwhile (a menu, a
    // dialog) keeps it.
    if (this.#scrollHide && !isAnswerReopen) {
      const shortcutManager = this.hot.getShortcutManager();

      this.close();

      if (shortcutManager.getActiveContextName() === 'editor') {
        shortcutManager.setActiveContextName('grid');
      }
    }

    // Prepared again during the edit: the picks the user made stay, like the text the other editors hold.
    const heldValues = this.isOpened() || this.#scrollHide ? this.#selectedItems.getItemsArray() : null;

    super.prepare(row, col, prop, td, value, cellProperties);

    const parsedValue = heldValues ?? parseStringifiedValue(value);
    const valuesArray: unknown[] = Array.isArray(parsedValue) ? parsedValue : [parsedValue];
    const valuesIntersection = getValuesIntersection(valuesArray, this.#getSource());

    this.dropdownController!.reset();
    this.dropdownController!.setAriaTags(Boolean(this.hot.getSettings().ariaTags));

    if (valuesIntersection.length >= this.#getEditorSetting<number>('maxSelections')) {
      this.#blockNewSelections();
    }

    this.#syncSelectedValues(valuesIntersection);

    type SortFn = ((entries: DropdownEntry[]) => DropdownEntry[]) | null;
    this.dropdownController!.setSourceSortFunction(this.#getEditorSetting<SortFn>('sourceSortFunction') ?? null);
    this.dropdownController!.fillDropdown(this.#getSource(), valuesIntersection);
    this.dropdownController!.setVisibleRowsNumberSetting(this.#getEditorSetting<number>('visibleRows'));
    this.dropdownController!.setSearchInputVisibility(this.#getEditorSetting<boolean>('searchInput'));
    // The dropdown is built once and reused, so the search icon picks up a runtime `icons` remap or
    // theme switch here. A no-op unless the theme's icons revision moved.
    this.dropdownController!.refreshIcons();
    this.#refreshTexts(row, col);

    if (cellProperties.maxSelections !== undefined) {
      this.#selectedItems.setMaxSelectionCount(this.#getEditorSetting<number>('maxSelections'));
    }
  }

  /**
   * Delegates to the base finishEditing to complete saving or restoring the cell value. A confirm saves (or
   * validates) the picks again, and its answer decides the edit, so the answers still to come for the checks saved
   * before it no longer describe anything: taken after the confirm reopened the editor on a rejection, one marked
   * and announced the same rejection a second time.
   */
  finishEditing(restoreOriginalValue: boolean, ctrlDown: boolean, callback?: Function): void {
    if (this.state === EDITOR_STATE.EDITING && !restoreOriginalValue) {
      this.#latestSaveValidation = null;
    }

    super.finishEditing(restoreOriginalValue, ctrlDown, callback);
  }

  /**
   * Wires dropdown check/uncheck hooks, scroll hooks, destroy cleanup, and the search filter trigger.
   */
  bindEvents(): void {
    this.dropdownController!.addLocalHook('afterDropdownItemChecked',
      (selectedKey: string, selectedValue: string) => {
        this.#addSelectedValue(selectedKey, selectedValue);

        // A `beforeChange` listener can close the editor during the write (by removing its row), and a
        // closed editor must not block its list or announce a limit nobody can see.
        if (!this.isOpened()) {
          return;
        }

        const maxSelections = this.#getEditorSetting<number>('maxSelections');

        if (this.#selectedItems.getSize() >= maxSelections) {
          this.#blockNewSelections();
          this.#announceLimitReached(maxSelections);
        }
      }
    );
    this.dropdownController!.addLocalHook('afterDropdownItemUnchecked',
      (deselectedKey: string, deselectedValue: string) => {
        this.#removeSelectedValue(deselectedKey, deselectedValue);

        if (this.#selectedItems.getSize() < (this.#getEditorSetting<number>('maxSelections'))) {
          this.#unblockNewSelections();
        }
      }
    );

    this.addHook('afterDestroy', () => this.destroy());
    this.addHook('afterChange',
      (changes: unknown[][], source: string) => this.#onAfterChange(changes, source));
    // A cell value layer (PendingChanges) holds `afterChange` back: the chip the renderer removed is still gone
    // from the cell the grid shows.
    this.hot._addHeldChangesListener(this.#onHeldChanges);
    this.addHook('postAfterValidate',
      (isValid: boolean, value: unknown, row: number, col: number | string, source?: string) =>
        this.#onPostAfterValidate(isValid, value, row, col, source));
    // Gated on the editor being open, because `refreshDimensions()` also shows the container. Not the
    // grid's own scroll: that one has always refreshed the editor, open or not.
    const followIfOpened = () => {
      if (this.isOpened()) {
        this.#followCell();
      }
    };

    this.#follower = createPopupFollower({
      hot: this.hot,
      eventManager: this.eventManager,
      gridScroll: {
        addHook: (name, callback) => this.addHook(name, callback),
        onScroll: () => this.#followCell(),
      },
      onScroll: followIfOpened,
      onResize: followIfOpened,
      // A reflow moves the cell without a scroll or a resize event: it moves the grid's root, which is the box
      // to watch (a cell has no stable element: the grid redraws them).
      onAnchorMove: {
        // Read by the `open()` that arms it, before `beginEditing()` has set `_opened`: the list shown is the gate.
        anchor: () => (this.#editorContainer?.style.display === '' ? this.hot.rootElement : null),
        onMove: followIfOpened,
      },
      scrollInsideGrid: 'skip',
      frames: 'own',
    });

    this.dropdownController!.getInputController()!.addLocalHook(
      'triggerFilter', (value: string) => this.#filterEntries(value));
  }

  /**
   * Shows the dropdown, positions it next to the edited cell, registers keyboard shortcuts, and focuses the appropriate element.
   */
  open(event?: Event | null): void {
    const keyCode = event && 'keyCode' in event ? (event as { keyCode: number }).keyCode : 0;
    const keyStr = event && 'key' in event ? (event as { key: string }).key : '';

    if (keyCode && isPrintableChar(keyCode)) {
      const character = keyStr.length === 1 ? keyStr : String.fromCharCode(keyCode);

      if (this.dropdownController!.getInputController()!.enabled) {
        this.dropdownController!.getInputController()!.setValue(character);
        this.#filterEntries(character);
      }

      event?.preventDefault();

      this.enableFullEditMode();
    }

    this.#scrollHide = null;
    this.#showEditableElement();
    this.dropdownController!.updateDimensions(this.#getAvailableSpace());
    this.refreshDimensions();
    this.hot.getShortcutManager().setActiveContextName('editor');
    this.#registerShortcuts();
    this.dropdownController!.getInputController()!.listen();
    this.#bindScrollFollow();
  }

  /**
   * Hides the dropdown element, unregisters keyboard shortcuts, and stops the search input listener.
   * When the browser focus sat inside the dropdown, it goes to the highlighted cell (`cell` focus mode):
   * hiding the element would otherwise drop the focus to the document body, and the focus manager does
   * not move it while the editor still counts as open.
   */
  close(): void {
    const focusManager = this.hot.getFocusManager();
    // A list hidden for a scroll has dropped the focus to the body already; it counts as held when the
    // list had it as it hid and nothing took it since.
    const hadFocus = this.#editorContainer!.contains(getDeepActiveElement(this.hot.rootDocument)) ||
      (!!this.#scrollHide?.focus && this.#isFocusUnclaimed());

    this._opened = false;
    this.#scrollHide = null;
    this.#latestSaveValidation = null;
    this._clearRejection();
    cancelAnnouncement(this.#searchAnnouncement);
    this.#searchAnnouncement = null;
    cancelAnnouncement(this.#limitAnnouncement);
    this.#limitAnnouncement = null;
    this.#hideEditableElement();
    this.#unregisterShortcuts();
    this.dropdownController!.getInputController()!.unlisten();
    this.isFlippedHorizontally = false;

    if (hadFocus && focusManager.getFocusMode() === 'cell') {
      focusManager.focusOnHighlightedCell();
    }
  }

  /**
   * Returns the currently selected values as an array to be written to the cell.
   */
  getValue(): unknown[] {
    return this.#selectedItems.getItemsArray();
  }

  /**
   * No-op override — MultiSelectEditor saves data immediately on each check/uncheck event.
   */
  setValue(): void {
    // Currently not implemented - MultiSelectEditor saves data after every change.
  }

  /**
   * Repositions the dropdown next to the edited cell. When the cell is no longer rendered (scrolled out of the
   * rendered range), an open list hides without ending the edit, and the grid's scroll back shows it again;
   * a closed editor is closed, as before.
   *
   * When the list is wider than the remaining inline-end space, the wrapper shifts toward the
   * inline start so the list stays fully usable (DEV-1198).
   *
   * Filter keystrokes pass `false` so the side chosen on open/scroll cannot jump as the
   * filtered list narrows. Check/uncheck uses the same sticky path. The wrapper offset
   * still updates, so a flipped list stays pinned to the cell's inline end at the new width.
   *
   * @param {boolean} [reevaluateHorizontalFlip=true] When `false`, keep the current horizontal flip.
   */
  refreshDimensions(reevaluateHorizontalFlip: boolean = true): void {
    const cellRect = this.getEditedCellRect();

    if (!cellRect) {
      // `close()` here used to end the list for good while the edit stayed alive, so a scroll back found
      // a cell in edit mode with no list. A list hidden for a scroll stays hidden until its cell returns.
      if (this.isOpened()) {
        this.#hideForScroll();
      } else if (!this.#scrollHide) {
        this.close();
      }

      return;
    }

    // Positioned `fixed`: the container stays a child of the grid root in the DOM, but the
    // root's `overflow: clip` and any scrolling ancestor can no longer cut the list (#8688).
    //
    // The origin is the grid root's own rendered box plus the root-relative offset
    // `getEditedCellRect()` returns, NOT the cell's `getBoundingClientRect()`. That offset
    // carries a conditional 1px inline-start compensation - cancelled for a cell that draws its
    // own inline-start border, which depends on row headers and on which columns are rendered -
    // and a top border compensation. Reading the cell's rect directly drops both, which shifts
    // this container relative to 18.1 on some columns and puts it a pixel out of line with the
    // `handsontable` editor's list on the same grid.
    const rootRect = this.hot.rootElement.getBoundingClientRect();
    const block = getFixedContainingBlockRect(this.#editorContainer!);
    const editorStyle = this.#editorContainer!.style;
    // `getEditedCellRect()` counts `start` from the root's inline-start edge, which in RTL is its right
    // edge. The list is written against the containing block's own edge, never `documentElement.clientWidth`:
    // on an RTL page with classic scrollbars the gutter sits on the left, inside the rect origin, so mixing
    // the two moves the container by the scrollbar's width.
    const anchor = getCellAnchorRect(rootRect, cellRect, this.hot.isRtl() ? 'rtl' : 'ltr');
    const inlineRead = this.#getInlineRead(cellRect, anchor, block);
    const flipHorizontally = reevaluateHorizontalFlip
      ? decideEditorListInlineSide(inlineRead).flips
      : this.isFlippedHorizontally;

    this.isFlippedHorizontally = flipHorizontally;

    const inline = computeEditorListInline(inlineRead, flipHorizontally);

    editorStyle.position = 'fixed';
    editorStyle.top = `${computeCellAnchoredListTop(anchor, block)}px`;

    if (inline.property === 'right') {
      editorStyle.left = '';
      editorStyle.right = `${inline.value}px`;
    } else {
      editorStyle.right = '';
      editorStyle.left = `${inline.value}px`;
    }

    addClass(this.#editorContainer!, EDITOR_VISIBLE_CLASS_NAME);
  }

  /**
   * Focuses the first dropdown item when search input is disabled, or the search input otherwise.
   */
  focus(): void {
    if (this.#getEditorSetting('searchInput') === false) {
      this.dropdownController!.focusFirstItem();
    } else {
      this.dropdownController!.focusSearchInput();
    }
  }

  /**
   * Returns the search input, which is marked invalid while the validator rejects the value. Without the
   * search input the focus sits on one option's checkbox, while the rejection is about the whole set of picks,
   * so nothing is marked and the rejection is only announced.
   *
   * @returns {HTMLElement|null}
   */
  getInvalidStateElement(): HTMLElement | null {
    // Before the first `prepare()` there is no edited cell, so there is no field to mark either.
    if (this.cellProperties === undefined || this.#getEditorSetting('searchInput') === false) {
      return null;
    }

    return this.getInputElement();
  }

  /**
   * Returns the underlying search input element from the dropdown's input controller.
   */
  getInputElement(): HTMLInputElement {
    return this.dropdownController!.getInputController()!.getInputElement();
  }

  /**
   * Closes the editor and resets the dropdown controller state, releasing DOM resources.
   */
  destroy(): void {
    this.hot._removeHeldChangesListener(this.#onHeldChanges);
    this.close();
    this.#follower?.stop();
    this.dropdownController!.reset();
    // The editor's own DOM listeners - the document `scroll` follow this editor registers on
    // `open()`. Nothing used this event manager before that listener existed, which is why
    // destroying it was not needed here until now; without it the listener outlives the grid
    // and `MemoryLeakTest` counts it.
    this.eventManager.destroy();
  }

  /**
   * Writes the dropdown's group role and accessible name, the search input's name and placeholder, and
   * the text shown when a search matches nothing, in the grid's current language. The group and the
   * search input are named after the edited cell (`Select options for B, row 1`), as every other editor
   * is. The elements are built once and reused, so a `language` changed with `updateSettings()` and the
   * cell the editor opens on reach them here, on every `prepare()`. With `ariaTags: false` (an init-only
   * option) the dropdown carries no role and no `aria-label`; the search input keeps its name, which its
   * hidden `label` gives.
   *
   * @param {number} row The visual row index of the edited cell.
   * @param {number} column The visual column index of the edited cell.
   */
  #refreshTexts(row: number, column: number): void {
    if (this.hot.getSettings().ariaTags) {
      setAttribute(this.dropdownContainerElement!, [A11Y_GROUP()]);
    }

    const labels = getCellLabels(this.hot, row, column);

    setCellInputName(this.hot, this.dropdownContainerElement!, MULTISELECT_LIST_PHRASES, row, column, labels);

    this.dropdownController!.setSearchInputTexts({
      label: getCellInputName(this.hot, MULTISELECT_SEARCH_PHRASES, row, column, labels),
      placeholder: String(this.hot.getTranslatedPhrase(EDITOR_MULTISELECT_SEARCH_PLACEHOLDER)),
    });
    this.dropdownController!.setNoResultsText(String(this.hot.getTranslatedPhrase(EDITOR_MULTISELECT_NO_RESULTS)));
  }

  /**
   * Returns the `source` cell property as an array of dropdown entries, defaulting to an empty array.
   */
  #getSource(): DropdownEntry[] {
    return (this.cellProperties.source as DropdownEntry[]) ?? [];
  }

  /**
   * Registers ArrowUp/ArrowDown and Enter/Space shortcuts for keyboard navigation and checkbox toggling.
   */
  #registerShortcuts(): void {
    const shortcutManager = this.hot.getShortcutManager();
    const editorContext = shortcutManager.getContext('editor');

    editorContext!.addShortcuts([{
      keys: [['ArrowUp']],
      callback: () => {
        // A list hidden for a scroll moves nothing the user cannot see; the focus comes back to the option
        // it left.
        if (this.#scrollHide) {
          return;
        }

        this.dropdownController!.focusPreviousItem();
      },
    }, {
      keys: [['ArrowDown']],
      callback: () => {
        if (this.#scrollHide) {
          return;
        }

        if (getDeepActiveElement(this.hot.rootDocument) === this.getInputElement()) {
          this.dropdownController!.focusFirstItem();
        } else {
          this.dropdownController!.focusNextItem();
        }
      },
    }], {
      group: SHORTCUTS_GROUP,
    });

    editorContext!.addShortcuts([{
      keys: [['enter'], ['shift', 'enter'], ['control/meta', 'enter'], ['control/meta', 'shift', 'enter']],
      runOnlyIf: () => !this.#getEditorSetting('enterCommits'),
      callback: (event: Event) => {
        const activeElement = getDeepActiveElement(this.hot.rootDocument);

        if (
          activeElement instanceof HTMLInputElement &&
          activeElement.type === 'checkbox' &&
          !isControlDisabled(activeElement)
        ) {
          activeElement.checked = !activeElement.checked;
          activeElement.dispatchEvent(new Event('change'));
        }

        event.preventDefault();

        return false;
      },
    }, {
      keys: [['space']],
      runOnlyIf: () => !this.#getEditorSetting('enterCommits'),
      callback: (event: Event) => {
        event.preventDefault();
      },
    }], {
      group: SHORTCUTS_GROUP,
      relativeToGroup: EDITOR_EDIT_GROUP,
      position: 'before',
    });
  }

  /**
   * Removes all keyboard shortcuts registered under the multiselect editor's shortcut group.
   */
  #unregisterShortcuts(): void {
    const shortcutManager = this.hot.getShortcutManager();
    const editorContext = shortcutManager.getContext('editor');

    editorContext!.removeShortcutsByGroup(SHORTCUTS_GROUP);
  }

  /**
   * Makes the outer editor container visible by clearing its `display` style.
   */
  #showEditableElement(): void {
    this.#editorContainer!.style.display = '';
  }

  /**
   * Hides the outer editor container by setting its `display` style to `'none'`, and releases the observer
   * that watches the grid for a reflow: its anchor is the list shown, so there is nothing to follow.
   */
  #hideEditableElement(): void {
    this.#editorContainer!.style.display = 'none';
    this.#follower?.watchAnchor();
  }

  /**
   * Disables all unchecked checkboxes in the dropdown when the maximum selection count is reached.
   */
  #blockNewSelections(): void {
    this.dropdownController!.disableCheckboxes();
  }

  /**
   * Says, through the polite live region, that a check has just filled the editor to `maxSelections`, so the
   * other options are now unavailable. Only a check calls it, so an editor that opens full says nothing.
   *
   * @param {number} maxSelections The limit the check reached.
   */
  #announceLimitReached(maxSelections: number): void {
    if (!this.hot.getSettings().ariaTags) {
      return;
    }

    this.#limitAnnouncement = announce(String(this.hot.getTranslatedPhrase(EDITOR_MULTISELECT_LIMIT_REACHED, {
      count: maxSelections,
    }) ?? ''), 'polite');
  }

  /**
   * Re-enables all checkboxes in the dropdown when the selection count drops below the maximum. A limit
   * message still waiting to be written is dropped: it would describe options that are available again.
   */
  #unblockNewSelections(): void {
    cancelAnnouncement(this.#limitAnnouncement);
    this.#limitAnnouncement = null;
    this.dropdownController!.enableCheckboxes();
  }

  /**
   * Filters the source entries by the given query string and re-renders the dropdown with matching items.
   * Both callers answer a keystroke typed into the search, so the result is announced (see
   * `#announceFilteredList()`), and a query that matches nothing shows the "no results" text.
   */
  #filterEntries(
    query: string,
    filterSelectedItems: boolean = this.#getEditorSetting<boolean>('filterSelectedItems') ?? true
  ): void {
    const locale = this.cellProperties.locale as string | undefined;
    const filteredItems = this.#getSource().filter((item: unknown) => {
      const value = (typeof item === 'object' && item !== null && 'value' in item)
        ? item.value
        : item;

      if (!filterSelectedItems && this.#selectedItems.has(item)) {
        return true;
      }

      if (this.cellProperties.filteringCaseSensitive) {
        return String(value).includes(query);
      }

      return localeLowerCase(String(value), locale).includes(localeLowerCase(query, locale));
    });

    const previousItemTexts = this.dropdownController!.getItemTexts();
    const showedNoResults = this.dropdownController!.isNoResultsVisible();

    this.dropdownController!.fillDropdown(filteredItems, this.#selectedItems.getItemsArray());

    const itemTexts = this.dropdownController!.getItemTexts();
    const showsNoResults = itemTexts.length === 0 && query !== '';

    this.dropdownController!.setNoResultsVisibility(showsNoResults);

    // The sides chosen on open or scroll stay as the filtered list narrows or widens, so the list does
    // not jump while the user types. The "no results" text is the exception: it can make the container
    // taller (an empty source opens with the search field alone) and wider than the list it replaces,
    // so both flips are decided again when it appears, or the text runs past the viewport.
    const noResultsAppeared = showsNoResults && !showedNoResults;

    this.dropdownController!.updateDimensions(this.#getAvailableSpace(), !noResultsAppeared);
    const wasOpened = this.isOpened();

    this.refreshDimensions(noResultsAppeared);

    // A cell that is no longer rendered hides the list above, and its result describes a list nobody sees.
    // The character that opens the editor is filtered before the editor counts as open, so only a hide
    // made here silences the announcement.
    if (wasOpened && !this.isOpened()) {
      return;
    }

    this.#announceFilteredList(previousItemTexts, itemTexts, showedNoResults, showsNoResults);
  }

  /**
   * Announces, through the polite live region, how many options the filtered list shows and the first
   * of them, or that the search matched nothing. The focus stays in the search input while the list
   * narrows, so without this a screen reader user would not learn what is left.
   *
   * Silent with `ariaTags: false`, and when the keystroke left what the user sees as it was: the same
   * options in the same order, or the "no results" text still shown. A keystroke announces at most once
   * (the search input can report one keystroke more than once, and the repeat finds the list unchanged),
   * and the announcer replaces a message still pending from a faster keystroke, so a burst of typing
   * reads as its last result.
   *
   * @param {string[]} previousItemTexts The texts of the options the list showed before.
   * @param {string[]} itemTexts The texts of the options the list shows now.
   * @param {boolean} showedNoResults Whether the "no results" text was shown before.
   * @param {boolean} showsNoResults Whether the "no results" text is shown now.
   */
  #announceFilteredList(
    previousItemTexts: string[],
    itemTexts: string[],
    showedNoResults: boolean,
    showsNoResults: boolean,
  ): void {
    if (!this.hot.getSettings().ariaTags) {
      return;
    }

    if (showsNoResults) {
      if (!showedNoResults) {
        this.#searchAnnouncement = announce(
          String(this.hot.getTranslatedPhrase(EDITOR_MULTISELECT_NO_RESULTS) ?? ''), 'polite');
      }

      return;
    }

    if (itemTexts.length === 0 ||
        (previousItemTexts.length === itemTexts.length &&
          itemTexts.every((text, index) => text === previousItemTexts[index]))) {
      return;
    }

    const phrase = itemTexts.length === 1 ? EDITOR_CHOICE_AVAILABLE : EDITOR_CHOICES_AVAILABLE;

    this.#searchAnnouncement = announce(String(this.hot.getTranslatedPhrase(phrase, {
      count: itemTexts.length,
      first: itemTexts[0],
    }) ?? ''), 'polite');
  }

  /**
   * Re-clamps the list to the room around its cell, then moves it there. Runs on every scroll that
   * moves the cell - the grid's own, the page's, an ancestor's - and on a resize: the cell moves
   * relative to the containing block, so a list that fitted where it opened can stop fitting, and
   * a list moved without a re-clamp keeps its opening height and hangs past the box's edge where
   * nothing can reach its lower entries.
   */
  #followCell(): void {
    // A list hidden for a scroll comes back once its cell is rendered again, shown before the clamp: a
    // hidden list measures nothing.
    const hidden = this.#scrollHide;
    // Also while a confirm waits for its validator: the list was shown then, and a rejection reopens the edit.
    const returns = hidden !== null &&
      (this.state === EDITOR_STATE.EDITING || this.state === EDITOR_STATE.WAITING) && !!this.getEditedCell();

    if (returns) {
      this._opened = true;
      this.#scrollHide = null;
      this.#showEditableElement();
      // The list is back: watch the grid for a reflow again, as `open()` does (the hide released the observer).
      this.#follower?.watchAnchor();
      this.dropdownContainerElement!.scrollTop = hidden.listScrollTop;
    }

    // A closed editor has nothing to clamp, and a row scrolled out of the rendered range leaves
    // no cell to measure - `refreshDimensions()` hides the list for that one.
    if (this.isOpened() && this.getEditedCell()) {
      const list = this.dropdownContainerElement!;
      // `updateDimensions()` scrolls the list back to its first entry, which suits a new list, not
      // one being scrolled: a wheel past its last entry scrolls the grid or the page, and the list
      // would jump back to the top under the pointer.
      const { scrollTop } = list;

      // Clamp first: the horizontal flip in `refreshDimensions()` reads the clamped width.
      this.dropdownController!.updateDimensions(this.#getAvailableSpace());
      list.scrollTop = scrollTop;
    }

    this.refreshDimensions();

    if (returns) {
      this.#restoreFocusAfterScrollHide(hidden.focus);
    }
  }

  /**
   * Hides the list because the edited cell left the rendered range, and keeps the edit: the shortcuts, the
   * search input's listener, the picks and a rejection mark stay, so the list returns as it was. `_opened` goes
   * to `false` while the list is hidden, as in `HandsontableEditor#hideForScroll()`, and comes back with it.
   */
  #hideForScroll(): void {
    const activeElement = getDeepActiveElement(this.hot.rootDocument);

    this.#scrollHide = {
      focus: isHTMLElement(activeElement) && this.#editorContainer!.contains(activeElement) ? activeElement : null,
      listScrollTop: this.dropdownContainerElement!.scrollTop,
    };
    this._opened = false;
    this.#hideEditableElement();
  }

  /**
   * Puts the browser focus back on the element of the list that had it when the list hid for a scroll. Only
   * while nothing else took the focus meanwhile: the hide left it on the body, and a focus the user moved
   * elsewhere stays where it is.
   *
   * @param {HTMLElement|null} element The element that had the focus, or `null` when it was outside the list.
   */
  #restoreFocusAfterScrollHide(element: HTMLElement | null): void {
    if (element && element.isConnected && this.#isFocusUnclaimed()) {
      element.focus({ preventScroll: true });
    }
  }

  /**
   * Tells whether nothing holds the browser focus: it sits on the document's body, where hiding the list
   * dropped it. A focus the user moved elsewhere since is claimed.
   *
   * @returns {boolean}
   */
  #isFocusUnclaimed(): boolean {
    const activeElement = getDeepActiveElement(this.hot.rootDocument);

    return activeElement === null || activeElement === this.hot.rootDocument.body;
  }

  /**
   * Starts following the page's or an ancestor's scroll, a resize and a move of the cell itself, which
   * move the cell without the grid's own scroll reporting it. Started on the first open, for the editor's life; the listeners are
   * gated on the editor being open, and the event manager releases them with the editor.
   */
  #bindScrollFollow(): void {
    const follower = this.#follower!;

    // Started once, for the editor's life; each open arms the root observer again, at the box the root has now.
    if (follower.isStarted()) {
      follower.watchAnchor();
    } else {
      follower.start();
    }
  }

  /**
   * Calculates the available vertical space above and below the edited cell for positioning the dropdown.
   *
   * @returns {object} Space above and below the cell, plus the cell height.
   */
  #getAvailableSpace(): { spaceAbove: number; spaceBelow: number; cellHeight: number } {
    // The container is positioned `fixed` (see `refreshDimensions()`), so the grid's workspace no
    // longer bounds the list. What does is the box a fixed box is laid out in: the viewport, or
    // an ancestor that establishes a containing block for it. Never `rootWindow.innerHeight` -
    // that counts the classic scrollbar's gutter and, on mobile, the area under collapsible
    // browser chrome and the software keyboard, which is up precisely because a text editor has
    // focus.
    const cellRect = this.getEditedCell()!.getBoundingClientRect();
    // Only the part of that box the viewport shows counts: a transformed ancestor scrolls with the
    // page, so its bottom can lie below the viewport's.
    const { spaceAbove, spaceBelow } = getVerticalRoom(
      cellRect,
      getFixedContainingBlockRect(this.#editorContainer!),
      this.hot.rootDocument.documentElement.clientHeight
    );

    return {
      spaceAbove,
      spaceBelow,
      cellHeight: cellRect.height,
    };
  }

  /**
   * Reads what the horizontal axis of the list's placement measures: the list's width, the edited cell's
   * inline offset and width, and the grid's workspace, or the viewport when the window scrolls the grid's
   * columns (`getWindowScrollInlineMetrics()`), as `HandsontableEditor` reads them.
   *
   * @param {EditedCellRect} cellRect Edited-cell box already returned by `getEditedCellRect()`.
   * @param {PlacementRect} anchor The box the list is anchored at (`getCellAnchorRect()`), which stands
   * for the holder the other editor lists are written against.
   * @param {PlacementRect} block The box the `fixed` container is laid out in.
   * @returns {EditorListInlineRead}
   */
  #getInlineRead(cellRect: EditedCellRect, anchor: PlacementRect, block: PlacementRect): EditorListInlineRead {
    const { view } = this.hot;

    return {
      holder: anchor,
      block,
      direction: this.hot.isRtl() ? 'rtl' : 'ltr',
      listWidth: this.dropdownController!.getOuterWidth(),
      inline: {
        cellStart: cellRect.start,
        cellWidth: cellRect.width,
        workspaceWidth: view.getWorkspaceWidth(),
        windowScroll: view.isHorizontallyScrollableByWindow() ? getWindowScrollInlineMetrics(this.hot) : null,
      },
    };
  }

  /**
   * Reads the current selected items array and writes it to the cell via saveValue.
   */
  #saveCurrentSelection(): void {
    const value = this.#selectedItems.getItemsArray();
    // Runs after every other `beforeValidate` listener, so it records the value the validator gets after any
    // listener rewrote it. A validator can answer before `saveValue()` returns, so it is recorded here.
    let validatesEditedCell = false;
    const onBeforeValidate = (cellValue: unknown, row: number, col: number | string, source?: string) => {
      if (this._isEditedCellValidation(row, col, source)) {
        const latest = this.#latestSaveValidation;

        validatesEditedCell = true;

        if (latest !== null && latest.value === cellValue) {
          latest.pending += 1;
        } else {
          this.#latestSaveValidation = { value: cellValue, pending: 1 };
        }
      }

      return cellValue;
    };

    this.hot.addHook('beforeValidate', onBeforeValidate, Number.MAX_SAFE_INTEGER);

    try {
      this.saveValue([[value]]);
    } finally {
      if (!this.hot.isDestroyed) {
        this.hot.removeHook('beforeValidate', onBeforeValidate);
      }
    }

    if (!validatesEditedCell) {
      this.#latestSaveValidation = null;
    }
  }

  /**
   * Adds the given key/value pair (or bare value) to the selected items and persists the new selection.
   */
  #addSelectedValue(selectedKey: string, selectedValue: string): void {
    if (selectedKey) {
      this.#selectedItems.add({ key: selectedKey, value: selectedValue });
    } else {
      this.#selectedItems.add(selectedValue);
    }
    this.#saveCurrentSelection();
    this.refreshDimensions(false);
  }

  /**
   * Removes the given key/value pair (or bare value) from the selected items and persists the new selection.
   */
  #removeSelectedValue(deselectedKey: string, deselectedValue: string): void {
    if (deselectedKey) {
      this.#selectedItems.remove({ key: deselectedKey, value: deselectedValue });
    } else {
      this.#selectedItems.remove(deselectedValue);
    }
    this.#saveCurrentSelection();
    this.refreshDimensions(false);
  }

  /**
   * Replaces the internal SelectedItemsController with a new one pre-populated from the given values array.
   */
  #syncSelectedValues(valuesArray: unknown[]): void {
    if (valuesArray.length > 0) {
      this.#selectedItems = new SelectedItemsController(valuesArray);
    } else {
      this.#selectedItems = new SelectedItemsController();
    }
  }

  /**
   * Reads a typed setting value from the cell properties by the given key.
   */
  #getEditorSetting<T>(settingKey: string): T {
    return this.cellProperties[settingKey] as T;
  }

  /**
   * Identifies a check or uncheck the validator answered while the list stays open (WCAG 3.3.1). The editor saves
   * each one without a confirm, so the rejection path of `finishEditing()` never runs for it. Under
   * `allowInvalid: false` the cell keeps its stored value, and the picks stay as the user left them, so a
   * validator that needs more than one pick can still be satisfied: a rejected set marks the search input and is
   * announced, an accepted one clears the mark and cancels a rejection not yet announced. Only the answer to the
   * editor's latest save counts (`#takeLatestSaveAnswer()`), none to a check saved before a confirm
   * (`finishEditing()`), and no answer while a confirm waits for its own. That holds because this listener is added
   * in `bindEvents()`, before the one a confirm adds, so it runs first and still sees the editor waiting.
   */
  #onPostAfterValidate(isValid: boolean, value: unknown, row: number, col: number | string, source?: string): void {
    if (
      !this.#takeLatestSaveAnswer(value, row, col, source) ||
      this.isWaiting() ||
      this.cellProperties.allowInvalid !== false
    ) {
      return;
    }

    if (isValid) {
      this._clearRejection();
    } else {
      this._markRejected();
    }
  }

  /**
   * Counts an answer to the editor's latest save and tells whether it is the last one outstanding. The answer's
   * value must be the object the validator got for that save (`#saveCurrentSelection()`), so a late answer to an
   * earlier save, or to a save made before the editor closed, a chip was removed, or a confirm started, is ignored.
   * Every answer for that object is counted until then, so the count stays right for the answers after it.
   */
  #takeLatestSaveAnswer(value: unknown, row: number, col: number | string, source?: string): boolean {
    const latest = this.#latestSaveValidation;

    if (
      this.hot.isDestroyed ||
      // A list hidden for a scroll still edits: the answer marks it, and the mark is there when it returns.
      (!this.isOpened() && !this.#scrollHide) ||
      latest === null ||
      latest.pending === 0 ||
      value !== latest.value ||
      !this._isEditedCellValidation(row, col, source)
    ) {
      return false;
    }

    latest.pending -= 1;

    return latest.pending === 0;
  }

  /**
   * Hears the changes a cell value layer holds back from `afterChange`, as `#onAfterChange()` hears the rest.
   */
  #onHeldChanges = (changes: CellChange[], source: string): void => {
    this.#onAfterChange(changes, source);
  };

  /**
   * Handles the `afterChange` hook to re-sync the dropdown when the renderer removes a chip from the edited cell.
   */
  #onAfterChange(changes: unknown[][] | null, source: string): void {
    if (
      this.isOpened() &&
      source === `${EDITOR_TYPE}-renderer` &&
      Array.isArray(changes) &&
      changes.length > 0 &&
      changes[0][0] === this.cellProperties.visualRow &&
      this.hot.propToCol(changes[0][1] as string | number) === this.cellProperties.visualCol
    ) {
      this.#syncSelectedValues(changes[0][3] as unknown[]);
      // The picks are the stored ones again, so a rejection the field was marked for no longer stands, and a late
      // answer to the save made before the removal describes picks no longer shown.
      this.#latestSaveValidation = null;
      this._clearRejection();
      this.dropdownController!.fillDropdown(this.#getSource(), this.#selectedItems.getItemsArray());
      this.dropdownController!.focusItem(0);

      if (this.#selectedItems.getSize() >= (this.#getEditorSetting<number>('maxSelections'))) {
        this.#blockNewSelections();
      } else {
        this.#unblockNewSelections();
      }
    }
  }
}
