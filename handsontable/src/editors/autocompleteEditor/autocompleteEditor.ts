import type { HotInstance } from '../../core/types';
import type { CellProperties } from '../../settings';
import { EDITOR_STATE } from '../baseEditor';
import { HandsontableEditor } from '../handsontableEditor';
import { pivot } from '../../helpers/array';
import { findChoiceByDisplayedValue, getChoiceLabel, isKeyValueEntry, isListableChoice } from '../../utils/cellSource';
import {
  addClass,
  fastInnerHTML,
  getCaretPosition,
  getFractionalScalingCompensation,
  getScrollbarWidth,
  getSelectionEndPosition,
  outerWidth,
  setAttribute,
  setCaretPosition,
  empty,
} from '../../helpers/dom/element';
import { isDefined, stringify } from '../../helpers/mixed';
import { stripTags, localeLowerCase } from '../../helpers/string';
import { KEY_CODES, isPrintableChar } from '../../helpers/unicode';
import { textRenderer } from '../../renderers/textRenderer';
import {
  A11Y_AUTOCOMPLETE,
  A11Y_COMBOBOX,
  A11Y_EXPANDED,
  A11Y_HASPOPUP,
  A11Y_LISTBOX,
  A11Y_OPTION,
  A11Y_POSINSET,
  A11Y_SETSIZE,
} from '../../helpers/a11y';
import {
  hideOwnSelectionBorders,
  markOwnTablesAsPresentational,
  markOwnWrappersAsPresentational,
  markRowAsPresentational,
} from '../../utils/a11yNestedGrid';
import { CELL_EDITOR_PHRASES, setCellInputName } from '../../utils/cellInputName';
import { debounce } from '../../helpers/function';
import { isPlainObject } from '../../helpers/object';
import { announce } from '../../utils/a11yAnnouncer';
import { EDITOR_CHOICE_AVAILABLE, EDITOR_CHOICES_AVAILABLE } from '../../i18n/constants';
import { capEditorListHeightToRows } from '../../utils/ui/popup/placement/editorList';

export const EDITOR_TYPE = 'autocomplete';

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
 * @private
 * @class AutocompleteEditor
 */
export class AutocompleteEditor extends HandsontableEditor {
  /**
   * Returns the unique editor type identifier for the autocomplete editor.
   */
  static get EDITOR_TYPE() {
    return EDITOR_TYPE;
  }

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
   * Holds the prefix of the editor's id.
   *
   * @type {string}
   */
  #idPrefix = this.hot.guid.slice(0, 9);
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
   * Hides the list's selection borders from assistive technology after each of its draws.
   */
  #hideListSelectionBorders = (): void => {
    hideOwnSelectionBorders(this.htEditor);
  };

  /**
   * Gets current value from editable element.
   *
   * @returns {string}
   */
  getValue(): unknown {
    // Shared with the autocomplete/dropdown `valueSetter`, which resolves a label the same way for
    // text that never passed through this editor - a `text/plain` paste, or `setDataAtCell()`. Two
    // copies of this rule drifted once and let a pasted label store a bare string among key/value
    // objects (DEV-57), so keep the single call.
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
   * The field exposes the list as a `listbox` of options, not as a grid popup: the list keeps its own
   * `ariaTags` off by default, and ArrowLeft and ArrowRight keep moving the caret.
   *
   * @private
   * @returns {boolean}
   */
  protected exposesGridPopup(): boolean {
    return false;
  }

  /**
   * Creates an editor's elements and adds necessary CSS classnames.
   */
  createElements(): void {
    super.createElements();

    // Typing supersedes a pick made with the arrow keys or a click - that pick never wrote to the
    // TEXTAREA, so nothing about the text says it happened. `input` rather than the `beforeKeyDown`
    // hook because text arrives here by routes that fire no keydown at all: a right-click Paste, a
    // drag-and-drop, an IME commit. It does not fire for a programmatic `setValue()`, so the commit
    // path writing the resolved choice back cannot clear the origin it just acted on.
    this.eventManager.addEventListener(this.TEXTAREA, 'input', () => {
      this.innerSelectionOrigin = null;
    });

    addClass(this.htContainer, 'autocompleteEditor');
    addClass(this.htContainer, this.hot.rootWindow.navigator.platform.indexOf('Mac') === -1 ? '' : 'htMacScroll');

    if (this.hot.getSettings().ariaTags) {
      setAttribute(this.TEXTAREA, [
        A11Y_COMBOBOX(),
        A11Y_HASPOPUP('listbox'),
        A11Y_AUTOCOMPLETE(),
      ]);
    }
  }

  /**
   * Prepares editor's metadata and configuration of the internal Handsontable's instance.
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
    super.prepare(row, col, prop, td, value, cellProperties);

    // `aria-controls` is written in `open()`, once the list it names exists, and removed when the list
    // goes away: a closed editor would otherwise point at an element that is not there.
    if (this.hot.getSettings().ariaTags) {
      setAttribute(this.TEXTAREA, ...A11Y_EXPANDED('false'));
    }

    this.htOptions = {
      ...this.htOptions,
      valueGetter: (cellValue: unknown) => (isKeyValueEntry(cellValue)
        ? cellValue.value : cellValue),
    };
  }

  /**
   * Opens the editor and adjust its size and internal Handsontable's instance.
   */
  open(): void {
    // The editor instance is reused across cells and `updateChoicesList()` is the only writer, so
    // without this the list from the PREVIOUS cell survives until this cell's deferred query lands.
    // `resolveInnerSelectionValue()` matches against it, so a commit inside that window could write
    // a choice belonging to another column's `source`.
    this.strippedChoices = [];
    this.rawChoices = [];

    super.open();

    const trimDropdownSetting = this.cellProperties.trimDropdown as boolean | undefined;
    const trimDropdown = trimDropdownSetting === undefined ? true : trimDropdownSetting;
    const rootInstanceAriaTagsEnabled = this.hot.getSettings().ariaTags;
    const hasSourceArray = Array.isArray(this.cellProperties.source);
    const { row: rowIndex, col: colIndex } = this;

    this.showEditableElement();
    this.focus();
    this.addHook('beforeKeyDown', (event: KeyboardEvent) => this.onBeforeKeyDown(event));
    this.htEditor.addHook('afterScroll', this.#focusDebounced);

    this.htEditor.updateSettings({
      colWidths: trimDropdown ? [outerWidth(this.TEXTAREA) - 2] : undefined,
      autoColumnSize: true,
      // With `trimDropdown: false` the list column is sized from its content by
      // AutoColumnSize, so short options produced a list narrower than the edited
      // cell (#13180). Floor the column at the cell width: the option rows stay
      // full-width click targets, and `getTargetEditorWidth()` (which reads
      // `getColWidth(0)`) widens the outer container to match automatically.
      modifyColWidth: trimDropdown ? undefined : (width?: number): number => {
        return Math.max(width ?? 0, outerWidth(this.TEXTAREA) - 2);
      },
      renderer: (
        hotInstance: HotInstance, TD: HTMLTableCellElement, row: number, col: number,
        prop: string | number, value: unknown, cellProperties: CellProperties) => {
        textRenderer(hotInstance, TD, row, col, prop, value, cellProperties);

        const { filteringCaseSensitive, allowHtml } = this.cellProperties;
        const locale = this.cellProperties.locale as string | undefined;
        const query = this.query;
        const cellValue = stringify(value);

        if (allowHtml) {
          // `allowHtml` is an explicit opt-in to raw HTML, disabled by default and warned about in
          // its own documentation. PR #7368 turned sanitizing off for it and for the `html` cell
          // type deliberately, and `autocompleteRenderer` still writes the cell that way, so the
          // dropdown keeps matching it: `false` means raw, and silent about it.
          //
          // Going through `fastInnerHTML` rather than assigning `innerHTML` directly is what makes
          // that a stated policy instead of an unguarded sink, and leaves one place to revisit if
          // a configured `sanitizer` is ever made to cover this content.
          //
          // The scope argument is inert while the sanitizer is `false` - nothing reads an option
          // and nothing warns. It is `this.hot.rootElement`, not the `hotInstance` argument,
          // because this renderer runs inside `htEditor`, a separate Handsontable instance with
          // its own settings. That matters the moment the `false` above is revisited: reading the
          // option off the argument would silently consult the wrong grid.
          fastInnerHTML(TD, cellValue, false, 'html', this.hot.rootElement);
        } else if (cellValue && query && query.length > 0) {
          const indexOfMatch = filteringCaseSensitive === true ?
            cellValue.indexOf(query) : localeLowerCase(cellValue, locale).indexOf(localeLowerCase(query, locale));

          if (indexOfMatch !== -1) {
            const match = cellValue.slice(indexOfMatch, indexOfMatch + query.length);
            const { rootDocument } = hotInstance;

            empty(TD);
            TD.appendChild(rootDocument.createTextNode(cellValue.slice(0, indexOfMatch)));

            const strong = rootDocument.createElement('strong');

            strong.textContent = match;
            TD.appendChild(strong);
            TD.appendChild(rootDocument.createTextNode(cellValue.slice(indexOfMatch + query.length)));
          }
        }

        if (rootInstanceAriaTagsEnabled) {
          // The row sits between the option and the listbox, so it must not be exposed as a table row.
          markRowAsPresentational(TD);
          setAttribute(TD, [
            A11Y_OPTION(),
            // Add `setsize` and `posinset` only if the source is an array. Both count the choices the list
            // shows, not the source: typing narrows the list, and a reader then says "Alfa, 1 of 1", not the
            // place Alfa has in the source. The list draws only the rows in view, so the size is written on
            // every option.
            ...(hasSourceArray ? [A11Y_SETSIZE(hotInstance.countRows())] : []),
            ...(hasSourceArray ? [A11Y_POSINSET(row + 1)] : []),
            ['id', `${this.htEditor.rootElement.id}_${row}-${col}`],
          ]);
        }
      },
    });

    if (rootInstanceAriaTagsEnabled) {
      // The list is a nested grid: hide the table markup of its master table and of every overlay clone
      // from assistive technology, so the listbox owns options only. The nested grid is built anew on
      // every open, and its clones with it, so this runs on every open.
      markOwnTablesAsPresentational(this.htEditor);
      // The engine marks its wrappers only for a grid with its own `ariaTags` on, and the list is built with
      // it off: an exposed wrapper reads to VoiceOver with Chromium as a group, so the list read as one item.
      markOwnWrappersAsPresentational(this.htEditor);
      // The selection borders sit beside the table inside the listbox, and the engine creates their holder on
      // the first draw that lays one, after this point.
      hideOwnSelectionBorders(this.htEditor);
      this.htEditor.addHook('afterRender', this.#hideListSelectionBorders);

      // The editor type keeps the ids of the autocomplete and dropdown lists apart: each editor keeps its
      // container, and the id it last wrote, while another edits a cell at the same coordinates.
      const editorType = (this.constructor as typeof AutocompleteEditor).EDITOR_TYPE;

      setAttribute(this.htEditor.rootElement, [
        A11Y_LISTBOX(),
        ['id', `${this.#idPrefix}-${editorType}-listbox-${rowIndex}-${colIndex}`],
      ]);

      // The list carries the field's name ("A, row 1"). Not through `aria-labelledby` pointing at the
      // field: a combobox referenced that way is an embedded control, so it lends the list its VALUE
      // (the typed text), not its name. `open()` runs after `prepare()`, so both coordinates are set.
      setCellInputName(this.hot, this.htEditor.rootElement, CELL_EDITOR_PHRASES, rowIndex ?? -1, colIndex ?? -1);
      // `aria-expanded` and `aria-controls` follow the choices: the list is empty until the first query
      // answers, and `updateChoicesList()` expands the field once it holds one (`HandsontableEditor` wires the
      // references to the list and its options).
    }

    this.#deferQuery();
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
   * Tells whether the edit being confirmed leaves the cell as it was. Besides the rules of
   * `HandsontableEditor`, an edit whose text the user never changed and whose list they never picked
   * from is unchanged: `getValue()` resolves a label into the FIRST entry that carries it, so the base
   * comparison with the seeded label fails for a key/value cell, and writing would replace an entry
   * with another one of the same label. Nothing is written then, the cell's value is validated as it
   * is, and no `afterChange` fires.
   *
   * @private
   * @param {*} held The editor value after `trimWhitespace`.
   * @param {*} value The value that would be written, after `valueParser`.
   * @returns {boolean}
   */
  protected isEditUnchanged(held: unknown, value: unknown): boolean {
    return super.isEditUnchanged(held, value) || (this.innerSelectionOrigin !== 'user' && this.holdsOpeningText());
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
   * Derived from `strippedChoices` - the list actually loaded into the inner grid - NOT from
   * `rawChoices`. `updateChoicesList()` is public API and can be handed an array that never came
   * from `source` (`queryChoices()`'s own empty-source branch does exactly that), and matching
   * against a set the user cannot see would drop the choice they can.
   *
   * @private
   * @returns {*}
   */
  resolveInnerSelectionValue(): unknown {
    if (this.innerSelectionOrigin === 'user') {
      return super.resolveInnerSelectionValue();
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

    // Unwrapped the way the inner grid presents it - its `valueGetter` reduces a key/value entry to
    // the `value` half, so returning the raw entry would write an object into the cell.
    return isKeyValueEntry(matched) ? matched.value : matched;
  }

  /**
   * Closes the editor.
   */
  close(): void {
    // Ends the edit session. Closing means "no response is wanted any more", and so does a scroll-out
    // of the rendered range (see `hideForScroll()` below, which shares this in-flight cleanup); a late
    // response must not re-show the list or steal focus in either case (DEV-2653/DEV-2676). `afterSetTheme`
    // also closes the editor (`assignHooks`). `_opened` stays false while the cell is scroll-hidden, and
    // `TextEditor` restores it when the cell scrolls back.
    //
    // Queries this editor deferred are canceled outright; the token below is for the ones already
    // handed to user code, which cannot be.
    //
    // The two meanings of hiding are separated in `TextEditor`: a scroll-out goes through
    // `hideForScroll()` (transient - it runs this same cleanup so late responses are dropped, but keeps
    // `beforeKeyDown` and the already-loaded choices, so the dropdown re-shows populated and re-queries
    // on scroll-back), while `close()` here is the genuine edit-end teardown that also unhooks and tears
    // down the inner grid.
    this.#dropInFlightQueries();

    this.removeHooksByKey('beforeKeyDown');
    // `HandsontableEditor#close()` lowers `aria-expanded` and removes the references to the list.
    super.close();
  }

  /**
   * Cancels the debounced refocus, clears the deferred query timeouts, and bumps the edit-session token
   * so any `source` response still in flight is dropped. Shared by `close()` and `hideForScroll()`:
   * both mean "no more responses wanted", and a late one must not re-show the list or steal focus back
   * through `hot.listen()` (DEV-2653/DEV-2676). The debounced refocus is armed by the inner grid's
   * `afterScroll` and runs 100 ms later, so it outlives the hide unless canceled here.
   *
   * @private
   */
  #dropInFlightQueries(): void {
    this.#focusDebounced.cancel();
    this.#queryTimeouts.forEach(timeoutId => clearTimeout(timeoutId));
    this.#queryTimeouts.clear();
    this.#editSession += 1;
  }

  /**
   * Hides the dropdown because the edited cell scrolled out of the rendered range, without ending the
   * edit. Drops in-flight responses exactly as `close()` does (a late one must not re-show the list or
   * steal focus). The inherited `HandsontableEditor#hideForScroll` lowers the combobox `aria-expanded`, so a
   * screen reader does not keep announcing an open listbox while the list is hidden, and `HandsontableEditor#hideForScroll` keeps
   * `beforeKeyDown` and the already-loaded choices, so the list re-shows populated and typing
   * re-queries once the cell scrolls back.
   *
   * @private
   * @returns {boolean}
   */
  hideForScroll(): boolean {
    this.#dropInFlightQueries();

    return super.hideForScroll();
  }

  /**
   * Re-shows the dropdown list after the edited cell scrolled back into the rendered range, keeping the
   * choices already loaded into the nested grid. Guarded on there being choices to show, so an empty
   * list stays hidden, matching the empty branch of {@link AutocompleteEditor#updateChoicesList}. The
   * re-measure is added to the base flip pass through {@link AutocompleteEditor#reflowDropdown}, and the
   * base re-show raises the combobox `aria-expanded` again and names the highlighted option.
   *
   * Known limitation: a `function` `source` whose response was still in flight when the cell scrolled
   * out was dropped by `hideForScroll()` and is not requested again, so for that one case the list stays
   * empty until the next keystroke re-queries. Re-querying here would fix it, but at the cost of a source
   * call on every scroll-back, so it is deliberately left to the keystroke.
   *
   * @private
   */
  showAfterScroll(): void {
    if (this.htEditor && this.strippedChoices.length > 0) {
      super.showAfterScroll();
    } else {
      // The list stays hidden, but the edit is open again: `hideForScroll()` released the reflow watch, so
      // arm it here, or the list the next keystroke shows would not follow a reflow.
      this.watchListAnchor();
    }
  }

  /**
   * Tells whether the list is on screen: the editor is open and the list holds a choice. A list with none (the
   * typed text matches nothing, or a function `source` has not answered yet) is hidden or empty.
   *
   * @private
   * @returns {boolean}
   */
  protected isListShown(): boolean {
    return super.isListShown() && this.strippedChoices.length > 0;
  }

  /**
   * Re-measures the dropdown to the choices it holds before the base flip pass reads its size, so the
   * list comes back at the right width and height after a scroll round-trip even if the column was
   * resized while the cell was out of range.
   *
   * @private
   */
  reflowDropdown(): void {
    this.updateDropdownDimensions();

    super.reflowDropdown();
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
    // source and, once it answered, re-showing the list and calling `hot.listen()` against a cell with
    // no rendered rect.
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
        // A user-supplied source answers whenever it likes, and `HandsontableEditor.close()` only
        // hides the nested grid, so a late response can still re-show the dropdown and pull focus
        // back through `hot.listen()`. Two ways a response stops being the one the editor waits
        // for, one token each: the edit ended, or a newer query superseded it. Deliberately no
        // state check - a response landing while an async validator holds the editor in `WAITING`
        // belongs to the still-open editor, and rejecting it would leave the list empty for the
        // rest of the edit when `allowInvalid: false` sends the state back to `EDITING`.
        // `Core#destroy()` reaches neither token - it never closes the active editor - and
        // `updateChoicesList()` would then touch an `htEditor` whose root element is gone. The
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

    if (choices.length === 0) {
      this.htEditor.rootElement.style.display = 'none';
    } else {
      this.htEditor.rootElement.style.display = '';
    }

    this.htEditor.loadData(pivot([choices]));

    if (choices.length > 0) {
      if (this.isListShown()) {
        this.expandListPopup();
      }

      this.updateDropdownDimensions();
      this.flipDropdownVerticallyIfNeeded();
      this.flipDropdownHorizontallyIfNeeded();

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
      this.collapseListPopup();
    }

    if (this.#loadingTypedList) {
      this.#announceNarrowedList(previousChoices, choices);
    }

    this.hot.listen();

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
    if (!this.hot.getSettings().ariaTags || choices.length === 0 || this.htEditor.getSelectedLast() ||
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
   * Checks if the internal table should generate scrollbar or could be rendered without it.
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

    if (dropdownHeight > spaceAvailable) {
      const rowHeight = this.htEditor.stylesHandler.getDefaultRowHeight() ?? 0;

      if (rowHeight === 0) {
        return;
      }

      // Show whole rows only, and stop one row short of the boundary: `Math.ceil(...) - 1` is the
      // exact arithmetic of the do/while this replaced ("add rows until one crosses the free
      // space, then step back a row"), so an exactly-fitting space still leaves its last row out.
      // That margin is deliberately preserved - the list is trimmed because it overflows the
      // workspace, and the rendered rows carry a border the raw row height does not.
      //
      // `Math.max(..., 1)` is the fix: without it the height collapsed to 0 whenever the free
      // space was not taller than a single row, rendering the list as an invisible sliver that hid
      // every choice - the flexbox-squeezed grids reported in #8872. The MultiSelect editor's
      // dropdown clamps to one entry the same way (`dropdownController.updateDimensions()`).
      //
      // The grid's own edge no longer bounds the free space: the list is positioned `fixed`, so
      // `spaceAvailable` is measured against the box a fixed box is laid out in - the viewport,
      // or an ancestor that establishes a containing block for it (#8688). A grid inside a small
      // transformed modal is the case where trimming still bites, because CSS gives the list no
      // way out of that ancestor.
      //
      // No border compensation here, unlike `getTargetDropdownHeight()`'s `getTableHeight() + 1`.
      // Adding it was measured and changes nothing a user sees: the clipping root, not the list's
      // own budget, is what bounds the visible row, so the extra pixel only pushes the holder
      // further past the clip (main 31->32px holder, 28px of option visible either way; classic
      // 28->29 and 25; horizon 37->38 and 37).
      // The arithmetic is the placement engine's (`capEditorListHeightToRows()`).
      const height = capEditorListHeightToRows(dropdownHeight, spaceAvailable, rowHeight) as number;

      this.setDropdownHeight(height);

      // Re-place the list now that it is shorter. This used to add the freed height to
      // `style.top` by hand, for the flipped case only. Re-applying the flip rather than
      // re-deciding it: re-deciding here would use the height just written, which could disagree
      // with the space figure the caller passed in.
      //
      // The caller decides the flip from `getWantedDropdownHeight()`, the same height this method trims,
      // so a trimmed list flips at the scroll an untrimmed one would.
      this.replaceDropdownVertically();
    } else if (this.getDropdownHeight() < dropdownHeight) {
      // The list fits now and is still carrying a trim from when it did not. Restore it through the
      // same measurement `open()` uses, then re-place it at its full height. Gated on the current
      // height, so a list that was never trimmed pays no `updateSettings()` per scroll event.
      this.updateDropdownDimensions();
      this.replaceDropdownVertically();
    }
  }

  /**
   * Updates width and height of the internal Handsontable's instance.
   *
   * @private
   */
  updateDropdownDimensions(): void {
    const fractionalScalingCompensation = getFractionalScalingCompensation();
    const targetWidth = this.getTargetEditorWidth() + fractionalScalingCompensation;
    const targetHeight = this.getTargetEditorHeight() + fractionalScalingCompensation;

    // This is the other writer of the sub-grid's height, so it owns the gate's value too. Leaving
    // it stale would make the next trim to that same number a no-op and skip a needed write.
    this.appliedDropdownHeight = targetHeight;

    this.htEditor.updateSettings({
      width: targetWidth,
      height: targetHeight,
    });

    this.#fixDropdownWidth();
    this.htEditor.view._wt.wtTable.alignOverlaysWithTrimmingContainer();
  }

  /**
   * Sets new height of the internal Handsontable's instance.
   *
   * @private
   * @param {number} height The new dropdown height.
   */
  setDropdownHeight(height: number): void {
    // The scroll follow calls this on every scroll event while the list does not fit, and a trim
    // that lands on the height already written is the common case - the free space usually changes
    // by less than a row between two events. Without this gate a trimmed list paid two sub-grid
    // `updateSettings()` renders per scroll event, both writing the same number.
    if (height === this.appliedDropdownHeight) {
      return;
    }

    this.appliedDropdownHeight = height;

    this.htEditor.updateSettings({
      height,
    });

    this.#fixDropdownWidth();
    this.htEditor.view._wt.wtTable.alignOverlaysWithTrimmingContainer();
  }

  /**
   * Creates new selection on specified row index, or deselects selected cells.
   *
   * @private
   * @param {number|undefined} index The visual row index.
   */
  highlightBestMatchingChoice(index: number | undefined): void {
    if (typeof index === 'number') {
      this.htEditor.selectCell(index, 0, undefined, undefined, undefined, false);
    } else {
      // The list's `afterDeselect` removes the field's reference to the option it highlighted.
      this.htEditor.deselectCell();
    }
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
   * Calculates the proposed/target editor height that should be set once the editor is opened.
   * The method may be overwritten in the child class to provide a custom size logic.
   *
   * @returns {number}
   */
  getTargetEditorHeight(): number {
    let borderCompensation = 0;

    if (!this.hot.getCurrentThemeName()) {
      const htCoreElement = this.htContainer.querySelector('.ht_master > .wtHolder .htCore');

      if (htCoreElement) {
        const containerStyle = this.hot.rootWindow.getComputedStyle(htCoreElement);

        borderCompensation = parseInt(containerStyle.borderTopWidth, 10) +
          parseInt(containerStyle.borderBottomWidth, 10);
      }
    }

    const maxItems = Math.min(this.cellProperties.visibleRows as number, this.strippedChoices.length);
    const height = Array.from({ length: maxItems }, (_, i) => i)
      .reduce((totalHeight, index) => {
        // for the first row, we need to add 1px (border-top compensation)
        const rowHeight = (this.hot.stylesHandler.getDefaultRowHeight() ?? 0) + (index === 0 ? 1 : 0);

        return totalHeight + rowHeight;
      }, 0);

    return height + borderCompensation;
  }

  /**
   * Calculates the proposed/target editor width that should be set once the editor is opened.
   * The method may be overwritten in the child class to provide a custom size logic.
   *
   * @returns {number}
   */
  getTargetEditorWidth(): number {
    let borderCompensation = 0;

    if (!this.hot.getCurrentThemeName()) {
      const htCoreElement = this.htContainer.querySelector('.ht_master > .wtHolder .htCore');

      if (htCoreElement) {
        const containerStyle = this.hot.rootWindow.getComputedStyle(htCoreElement);

        borderCompensation = parseInt(containerStyle.borderInlineStartWidth, 10) +
          parseInt(containerStyle.borderInlineEndWidth, 10);
      }
    }

    return this.htEditor.getColWidth(0) + borderCompensation;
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
   * Runs focus method after debounce.
   */
  #focusDebounced = debounce(() => {
    this.focus();
  }, 100);

  /**
   * Fix width of the internal Handsontable's instance when editor has vertical scroll.
   */
  #fixDropdownWidth() {
    if (this.htEditor.view.hasVerticalScroll()) {
      this.htEditor.updateSettings({
        width: this.getTargetEditorWidth() + getScrollbarWidth(this.hot.rootDocument),
      });
    }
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
