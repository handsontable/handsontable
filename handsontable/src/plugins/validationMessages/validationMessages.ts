import { BasePlugin } from '../base';
import DisplaySwitch from '../comments/displaySwitch';
import { clampPositionToViewport } from '../comments/viewport';
import { addCellDescriptionPart, CELL_DESCRIPTION_RANK } from '../../utils/cellDescription/cellDescription';
import type { CellProperties } from '../../settings';
import type { CellCoords } from '../../3rdparty/walkontable/src';
import { LICENSE } from './feature.generated';

export const PLUGIN_KEY = 'validationMessages';
export const PLUGIN_PRIORITY = 395;

const POPUP_CLASS_NAME = 'htValidationMessage';
const POPUP_GAP = 2;

/**
 * The object form of the `validationMessages` option.
 */
export interface ValidationMessagesSettings {
  /**
   * The time, in milliseconds, the pointer rests on an invalid cell before its message shows. Default `250`.
   */
  displayDelay?: number;
}

/**
 * A cell and the message shown for it.
 */
interface CellMessage {
  row: number;
  col: number;
  message: string;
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
 * The popup shows for the focused cell of the selection and for the cell under the pointer. A value that
 * an `allowInvalid: false` validator rejected shows its message while the editor stays open.
 *
 * A cell whose value is a formula error gets no popup and no description, because the formula error
 * already has its own message.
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
   * Returns the default settings applied when the plugin is enabled without explicit configuration.
   */
  static get DEFAULT_SETTINGS() {
    return {
      displayDelay: 250,
    };
  }

  /**
   * Returns an object of validator functions used to type-check each settings property at runtime.
   */
  static get SETTINGS_VALIDATORS() {
    return {
      displayDelay: (value: unknown) => typeof value === 'number' && value >= 0,
    };
  }

  /**
   * The popup element, in the grid's portal.
   */
  #popup: HTMLElement | null = null;
  /**
   * Delays the show and the hide of a message that a hover asks for.
   */
  #displaySwitch: DisplaySwitch | null = null;
  /**
   * The cell the pointer rests on, once the display delay has passed.
   */
  #hoveredCell: { row: number; col: number } | null = null;
  /**
   * The cell whose edited value an `allowInvalid: false` validator rejected, while its editor stays open.
   */
  #rejected: CellMessage | null = null;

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

    this.#displaySwitch = new DisplaySwitch(this.getSetting<number>('displayDelay'));
    this.#displaySwitch.addLocalHook('show', (row: number, col: number) => {
      this.#hoveredCell = { row, col };
      this.refresh();
    });
    this.#displaySwitch.addLocalHook('hide', () => {
      this.#hoveredCell = null;
      this.refresh();
    });

    this.addHook('afterRenderer', this.#onAfterRenderer);
    this.addHook('afterRender', this.#onRefresh);
    this.addHook('afterSelection', this.#onRefresh);
    this.addHook('afterDeselect', this.#onRefresh);
    this.addHook('afterScroll', this.#onScroll);
    this.addHook('afterOnCellMouseOver', this.#onCellMouseOver);
    this.addHook('afterOnCellMouseOut', this.#onCellMouseOut);
    this.addHook('postAfterValidate', this.#onPostAfterValidate);

    this.hot.markAllCellsChanged();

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

    this.#displaySwitch?.destroy();
    this.#displaySwitch = null;
    this.#hoveredCell = null;
    this.#rejected = null;
    this.#popup?.remove();
    this.#popup = null;
    this.hot.markAllCellsChanged();
  }

  /**
   * Destroys the plugin instance.
   */
  destroy(): void {
    this.#displaySwitch?.destroy();
    this.#displaySwitch = null;
    this.#popup?.remove();
    this.#popup = null;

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

    const cellMeta = this.hot.getCellMeta(row, column);

    return this.#messageOf(row, column, cellMeta);
  }

  /**
   * Returns the cell whose message the popup shows now, or `null` when the popup is hidden.
   *
   * @returns {CellMessage|null}
   */
  getVisibleMessage(): CellMessage | null {
    if (!this.#popup || this.#popup.hidden) {
      return null;
    }

    return {
      row: Number(this.#popup.dataset.row),
      col: Number(this.#popup.dataset.col),
      message: this.#popup.textContent ?? '',
    };
  }

  /**
   * Shows the popup for the cell that needs it now (the rejected edit, then the hovered cell, then the
   * focused cell of the selection), or hides it when no such cell has a message.
   */
  refresh(): void {
    if (!this.enabled || !this.#popup) {
      return;
    }

    this.#dropStaleRejection();

    const target = this.#findTarget();

    if (target === null) {
      this.#hidePopup();

      return;
    }

    this.#showPopup(target);
  }

  /**
   * Builds the popup element. It is `aria-hidden`, because a screen reader reads the message from the
   * cell's description.
   */
  #createPopup(): void {
    const popup = this.hot.rootDocument.createElement('div');

    popup.className = POPUP_CLASS_NAME;
    popup.setAttribute('aria-hidden', 'true');
    popup.setAttribute('dir', this.hot.isRtl() ? 'rtl' : 'ltr');
    popup.hidden = true;

    this.hot.rootPortalElement.appendChild(popup);
    this.#popup = popup;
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
   * Finds the cell whose message the popup shows.
   *
   * @returns {CellMessage|null}
   */
  #findTarget(): CellMessage | null {
    if (this.#rejected) {
      return this.#rejected;
    }

    const candidates: Array<{ row: number; col: number }> = [];

    if (this.#hoveredCell) {
      candidates.push(this.#hoveredCell);
    }

    const focus = this.hot.getSelectedRangeActive()?.highlight;
    const focusRow = focus?.row ?? -1;
    const focusCol = focus?.col ?? -1;

    if (focusRow >= 0 && focusCol >= 0) {
      candidates.push({ row: focusRow, col: focusCol });
    }

    for (let i = 0; i < candidates.length; i++) {
      const { row, col } = candidates[i];
      const message = this.getMessage(row, col);

      if (message !== null) {
        return { row, col, message };
      }
    }

    return null;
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
   * Places and shows the popup below the cell, kept inside the window.
   *
   * @param {CellMessage} target The cell and its message.
   */
  #showPopup(target: CellMessage): void {
    const popup = this.#popup!;
    const TD = this.hot.getCell(target.row, target.col, true);

    if (!TD) {
      this.#hidePopup();

      return;
    }

    if (popup.textContent !== target.message) {
      popup.textContent = target.message;
    }

    popup.dataset.row = String(target.row);
    popup.dataset.col = String(target.col);
    popup.hidden = false;

    const { rootWindow } = this.hot;
    const cellRect = TD.getBoundingClientRect();
    const { width, height } = popup.getBoundingClientRect();
    const x = (this.hot.isRtl() ? cellRect.right - width : cellRect.left) + rootWindow.scrollX;
    const y = cellRect.bottom + POPUP_GAP + rootWindow.scrollY;
    const position = clampPositionToViewport(
      { x, y, width, height },
      {
        innerWidth: rootWindow.innerWidth,
        innerHeight: rootWindow.innerHeight,
        scrollX: rootWindow.scrollX,
        scrollY: rootWindow.scrollY,
      },
    );

    popup.style.left = `${position.x}px`;
    popup.style.top = `${position.y}px`;
  }

  /**
   * Hides the popup.
   */
  #hidePopup(): void {
    if (this.#popup && !this.#popup.hidden) {
      this.#popup.hidden = true;
    }
  }

  /**
   * `afterRender`, `afterSelection` and `afterDeselect` hook callback. Shows or hides the popup.
   */
  #onRefresh = (): void => {
    this.refresh();
  };

  /**
   * `afterScroll` hook callback. Hides the popup; the next selection change or hover shows it again.
   */
  #onScroll = (): void => {
    this.#hidePopup();
  };

  /**
   * `afterOnCellMouseOut` hook callback. Hides the hovered cell's message after the hide delay.
   */
  #onCellMouseOut = (): void => {
    this.#displaySwitch?.hide();
  };

  /**
   * `afterOnCellMouseOver` hook callback. Asks for the message of the hovered cell after the display delay.
   *
   * @param {Event} event The mouse event.
   * @param {CellCoords} coords The visual coordinates of the hovered cell.
   */
  #onCellMouseOver = (event: Event, coords: CellCoords): void => {
    const row = coords.row ?? -1;
    const col = coords.col ?? -1;

    if (row < 0 || col < 0) {
      this.#displaySwitch?.hide();

      return;
    }

    this.#displaySwitch?.cancelHiding();
    this.#displaySwitch?.show({ from: { row, col } });
  };

  /**
   * `postAfterValidate` hook callback. Remembers a value that an `allowInvalid: false` validator rejected
   * while the cell's editor is open: the change is canceled and the cell keeps its valid value, so the
   * message lives only as long as the editor does.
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

    this.refresh();
  };

  /**
   * Editor finish listener, added while a rejected edit is shown. The editor runs it when it reopens after the
   * rejection and when it closes (Escape cancels the edit without a render of the cell), so the popup follows.
   */
  #onEditorFinish = (): void => {
    this.refresh();

    if (this.#rejected === null) {
      this.hot.getActiveEditor()?._removeFinishListener(this.#onEditorFinish);
    }
  };

  /**
   * `afterRenderer` hook callback. Adds the message of an invalid cell to the cell's description, so a
   * screen reader reads it with the cell.
   *
   * @param {HTMLTableCellElement} TD The rendered cell element.
   * @param {number} row The visual row index.
   * @param {number} column The visual column index.
   * @param {string|number} prop The column property.
   * @param {unknown} value The cell value.
   * @param {CellProperties} cellProperties The cell meta.
   */
  #onAfterRenderer = (
    TD: HTMLTableCellElement, row: number, column: number, prop: string | number, value: unknown,
    cellProperties: CellProperties,
  ): void => {
    if (row < 0 || column < 0) {
      return;
    }

    const message = this.#messageOf(row, column, cellProperties);

    if (message !== null) {
      addCellDescriptionPart(TD, CELL_DESCRIPTION_RANK.VALIDATION, message);
    }
  };
}
