import type { CellProperties } from '../../settings';
import { EDITOR_STATE } from '../baseEditor';
import { TextEditor } from '../textEditor';
import { isValidISODate } from '../../helpers/dateTime';
import { warn, warnOnce } from '../../helpers/console';
import { toSingleLine } from '../../helpers/templateLiteralTag';
import { isEmpty } from '../../helpers/mixed';
import { hideNativePicker, showNativePicker } from '../utils/showNativePicker';
import { announce } from '../../utils/a11yAnnouncer';
import { EDITOR_INCOMPLETE_DATE_DISCARDED } from '../../i18n/constants';

export const EDITOR_TYPE = 'date';

/**
 * @private
 * @class DateEditor
 */
export class DateEditor extends TextEditor {
  /**
   * Whether the native input fired an `input` event since the editor was prepared.
   */
  #inputEventFired = false;

  /**
   * Whether the native input was given a date since the editor was prepared.
   */
  #dateSeeded = false;

  /**
   * Whether a typed key opened the editor (fast edit mode). The date input cannot take that key.
   */
  #openedByTyping = false;

  /**
   * The finish listener that announces the dropped date once the editor has closed, while an edit that
   * dropped one has not finished yet.
   */
  #pendingDropAnnouncement: (() => void) | null = null;

  /**
   * Returns the unique editor type identifier for the date editor.
   */
  static get EDITOR_TYPE() {
    return EDITOR_TYPE;
  }

  /**
   * Turns off the `maxLength` cap of the text editor. This editor has its own input rules.
   *
   * @returns {boolean}
   */
  protected override get capsLength(): boolean {
    return false;
  }

  /**
   * Initializes the editor and registers an afterSetTheme hook to close on theme changes.
   */
  init(): void {
    super.init();

    this.hot.addHook('afterSetTheme', (themeName: string, firstRun: boolean) => {
      if (!firstRun) {
        this.close();
      }
    });
  }

  /**
   * Prepares the editor, replacing the display value with the raw ISO source data for the native date input.
   */
  prepare(row: number, col: number, prop: string | number, td: HTMLTableCellElement,
          value: unknown, cellProperties: CellProperties): void {
    super.prepare(row, col, prop, td, value, cellProperties);

    if ((cellProperties as Record<string, unknown>).datePickerConfig !== undefined) {
      warnOnce(this.hot.rootElement, 'datePickerConfig',
        'The "datePickerConfig" option is not supported. The native date input is used instead of Pikaday.');
    }

    // The value passed to prepare() is the formatted display value (from valueFormatter).
    // Replace originalValue with the raw source data so the native date input receives an ISO string.
    const physicalRow = this.hot.toPhysicalRow(row);

    this.originalValue = this.hot.getSourceDataAtCell(physicalRow, col);
  }

  /**
   * Creates the editor's textarea element as a native date input.
   */
  createElements(type?: string): void {
    super.createElements('input');

    this.TEXTAREA.setAttribute('type', 'date');
    this.eventManager.addEventListener(this.TEXTAREA, 'input', () => {
      this.#inputEventFired = true;
    });
  }

  /**
   * Begins editing, forgetting what the previous editing session did to the input.
   *
   * The state is reset here, not in `prepare()`: Escape closes the editor without moving the selection, so
   * the next keystroke on the same cell opens a new session without preparing the editor again.
   *
   * @param {*} newInitialValue The initial editor value.
   * @param {Event} event The keyboard event object.
   */
  beginEditing(newInitialValue?: unknown, event?: Event): void {
    // Called again while the editor is open (F2), the base method returns early and the session goes on.
    if (this.state === EDITOR_STATE.VIRGIN) {
      this.#inputEventFired = false;
      this.#dateSeeded = false;
      // A typed key opens the editor with an empty initial value; Enter, F2 and a double click pass none.
      this.#openedByTyping = newInitialValue === '';
      this.#cancelDropAnnouncement();
    }

    super.beginEditing(newInitialValue, event);
  }

  /**
   * Finishes editing, keeping the cell's date when the native input holds an incomplete date.
   *
   * A native date input reports an empty value for an incomplete date, the same as for a cleared one.
   * Committing that empty value would erase the cell, so an incomplete entry restores the cell's date.
   * Every way out of the editor takes this path, so leaving it by a click, Tab, or Ctrl+Enter restores the
   * date too, and a Ctrl+Enter fill then writes nothing.
   *
   * The user is told that the typed date was dropped (WCAG 3.3.1): the polite live region announces it once
   * the editor has closed, if the cell still holds the value it had. That holds for an empty cell too, where
   * the editor saves the empty value, which changes nothing. Nothing is announced when the edit changed the
   * cell (a `null` cell saved as `''`, or a validator that accepts the empty value), or when a validator
   * that rejects the empty value under `allowInvalid: false` keeps the editor open with the typed date,
   * maybe only after an asynchronous answer. A Ctrl+Enter fill from an empty cell is not announced unless
   * the cell's date is kept, because the fill then writes the empty value over the other selected cells.
   * Escape drops the entry on purpose, so it announces nothing.
   *
   * @param {boolean} restoreOriginalValue If true, then closes editor without saving value from the editor into a cell.
   * @param {boolean} ctrlDown If true, then saveValue will save editor's value to each cell in every selected range.
   * @param {Function} callback The callback function, fired after editor closing.
   */
  finishEditing(restoreOriginalValue?: boolean, ctrlDown?: boolean, callback?: Function): void {
    const isEditing = this.state === EDITOR_STATE.EDITING;
    const keepCellDate = isEditing && this.#isIncomplete(ctrlDown);
    const announcesDrop = isEditing && !restoreOriginalValue && (keepCellDate || ctrlDown !== true) &&
      this.#holdsDroppedEntry();

    if (announcesDrop) {
      this.#announceDropOnClose();
    }

    super.finishEditing(restoreOriginalValue || keepCellDate, ctrlDown, callback);
  }

  /**
   * Announces the dropped date when the edit finishes with the editor closed and the cell unchanged. The
   * edit can finish inside `finishEditing()` or later, when the validator answers; a rejection reopens the
   * editor, and then the typed date is still there. The validator's answer finishes the edit before the
   * grid writes the value, so the cell is read one task later, by its physical row, which a sort or a move
   * made while the validator waits does not change.
   */
  #announceDropOnClose(): void {
    this.#cancelDropAnnouncement();

    const physicalRow = this.hot.toPhysicalRow(this.row as number);
    const column = this.col as number;
    const originalValue = this.originalValue;

    const listener = () => {
      this.#cancelDropAnnouncement();

      if (this.isOpened()) {
        return;
      }

      this.hot._registerTimeout(() => {
        if (this.hot.getSourceDataAtCell(physicalRow, column) === originalValue) {
          this.#announceDiscardedDate();
        }
      }, 0);
    };

    this.#pendingDropAnnouncement = listener;
    this._addFinishListener(listener);
  }

  /**
   * Drops the announcement of an edit that has not finished yet.
   */
  #cancelDropAnnouncement(): void {
    if (this.#pendingDropAnnouncement !== null) {
      this._removeFinishListener(this.#pendingDropAnnouncement);
      this.#pendingDropAnnouncement = null;
    }
  }

  /**
   * Announces that the incomplete date was discarded and nothing was changed. The editor has closed and the
   * focus has moved to a cell, so the message is a status: the polite live region lets the screen reader
   * finish reading that cell first. It reports what happened to the edit, not to the action that closed the
   * editor, so it does not count as that action's announcement: a header click that closed the editor still
   * announces the column it selected. Announces nothing when the `ariaTags` option is `false`.
   */
  #announceDiscardedDate(): void {
    if (this.hot.isDestroyed || !this.hot.getSettings().ariaTags) {
      return;
    }

    const message = String(this.hot.getTranslatedPhrase(EDITOR_INCOMPLETE_DATE_DISCARDED) ?? '');

    if (message !== '') {
      announce(message, 'polite', { counted: false });
    }
  }

  /**
   * Checks whether the input is empty because its date is incomplete, not because the user cleared it.
   *
   * Chromium and WebKit flag a partly filled date with `validity.badInput`. Firefox does not. There, an
   * input that was never given the cell's date (the editor was opened by typing, which the date input
   * cannot take) and that never fired an `input` event holds nothing the user entered. That holds after
   * a switch to full edit mode (F2) too, which does not seed the input.
   *
   * A column with `allowEmpty: false` and `allowInvalid: false` refuses the empty value on its own, so the
   * validator answers there.
   *
   * @param {boolean} [ctrlDown] True when Ctrl/Meta+Enter finishes the editing, which fills the whole selection.
   * @returns {boolean}
   */
  #isIncomplete(ctrlDown?: boolean): boolean {
    const input = this.TEXTAREA as HTMLInputElement;

    if (input.value !== '') {
      return false;
    }

    // `allowEmpty: false` with `allowInvalid: false` keeps the editor open on the empty value. Without
    // `allowInvalid: false` the empty value would still be saved, and only marked invalid.
    if (this.cellProperties.allowEmpty === false && this.cellProperties.allowInvalid === false) {
      return false;
    }

    // An empty edited cell has no date to keep, and an untouched input there is just empty. Only a fill
    // is at stake: Ctrl+Enter writes the empty value over the other selected cells, which hold dates, and
    // that is wrong only when the input is flagged as incomplete.
    if (isEmpty(this.originalValue)) {
      return ctrlDown === true && input.validity.badInput;
    }

    return input.validity.badInput || (!this.#dateSeeded && !this.#inputEventFired);
  }

  /**
   * Checks whether the input dropped something the user typed: the native input flags an incomplete date,
   * or (in Firefox, which does not flag it) a typed key opened the editor and the input took nothing.
   *
   * Unlike `#isIncomplete()`, an input that was never given the cell's date counts only when a typed key
   * opened the editor: a cell whose value is not an ISO date leaves the input empty when Enter opens it,
   * and the user typed nothing there.
   *
   * @returns {boolean}
   */
  #holdsDroppedEntry(): boolean {
    const input = this.TEXTAREA as HTMLInputElement;

    if (input.value !== '') {
      return false;
    }

    return input.validity.badInput || (this.#openedByTyping && !this.#dateSeeded && !this.#inputEventFired);
  }

  /**
   * Sets the editor value, falling back to `defaultDate` when the value is empty, and warns if the value is not a valid ISO date string.
   */
  setValue(value?: unknown): void {
    if (isEmpty(value)) {
      value = this.cellProperties.defaultDate;
    }

    if (!isValidISODate(value)) {
      warn(toSingleLine`DateEditor: value must be in ISO date format ("YYYY-MM-DD")\x20
        required by the native date input. Received:`, value);

      super.setValue('');

      return;
    }

    super.setValue(value);
    this.#dateSeeded = true;
  }

  /**
   * Focuses the date input element when the editor opens.
   *
   * Firefox does not move the focus on `select()` for a date input, so the focus is set explicitly.
   * `preventScroll` keeps the page from jumping to the input.
   */
  focus(): void {
    this.TEXTAREA.focus({ preventScroll: true });
    this.TEXTAREA.select();
  }

  /**
   * Closes the editor and the native date picker it opened.
   *
   * There is no API to hide the picker, and Firefox keeps it open after the editor closes. Blurring the
   * input dismisses it. The blur comes after the base `close()`, which hands the keyboard back to the grid
   * while the input still has the focus. A blur leaves the focus on the page body, so the focus goes back
   * to the highlighted cell.
   */
  close(): void {
    super.close();

    hideNativePicker(this.hot, this.TEXTAREA as HTMLInputElement);
  }

  /**
   * Opens the editor and shows the native picker, unless a key opened the editor.
   * A keyboard open leaves the picker closed so Tab and Escape keep reaching the grid.
   *
   * @param {Event} [event] The event that opened the editor.
   */
  open(event?: Event): void {
    super.open(event);

    showNativePicker(this.TEXTAREA as HTMLInputElement, event);
  }
}
