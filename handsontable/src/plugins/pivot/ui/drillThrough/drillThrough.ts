import type { HotInstance } from '../../../../core/types';
import { warnOnce } from '../../../../helpers/console';
import { EDITOR_EDIT_GROUP, GRID_SCOPE } from '../../../../shortcuts/contexts/constants';
import type { PivotUiContext } from '../context';
import { DrillDialog } from './drillDialog';
import type { DialogApi } from './drillDialog';

/**
 * The group of the Enter shortcut on the pivot view.
 */
const SHORTCUT_GROUP = 'pivot.drillThrough';

/**
 * The drill-through of the pivot view (the `drillThrough` option).
 */
export interface DrillThrough {
  /**
   * Opens the dialog with the source rows of the cell of the pivot view at visual (`row`, `column`).
   * Returns `false` when nothing opened: for a header or a cell out of range, while the pivot view is
   * hidden, while a dialog is shown on the grid, or while the Dialog plugin is off.
   */
  open(row: number, column: number): boolean;
  /**
   * Returns the open dialog, or `null`.
   */
  getDialog(): DrillDialog | null;
  /**
   * Closes an open dialog, dropping its draft, and takes the drill-through off the pivot view.
   */
  destroy(): void;
}

/**
 * Double-click or Enter on a cell of the pivot view (a value or a row label) opens its source rows as an
 * editable draft in a dialog of the source grid.
 */
class PivotDrillThrough implements DrillThrough {
  /**
   * The context of the pivot UI.
   *
   * @type {PivotUiContext}
   */
  #ctx: PivotUiContext;
  /**
   * The nested grid of the pivot view.
   *
   * @type {HotInstance}
   */
  #grid: HotInstance;
  /**
   * The open dialog.
   *
   * @type {DrillDialog | null}
   */
  #dialog: DrillDialog | null = null;
  /**
   * Removes the double-click listener.
   *
   * @type {Function}
   */
  #removeListener: () => void;

  /**
   * @param {PivotUiContext} ctx The context of the pivot UI.
   */
  constructor(ctx: PivotUiContext) {
    const { controller, eventManager } = ctx;
    const grid = controller.getGrids().pivot;

    this.#ctx = ctx;
    this.#grid = grid;
    controller.on('toggle', this.#onToggle);
    controller.on('configChange', this.#onPivotChange);
    controller.on('filterChange', this.#onPivotChange);
    // Core has no hook for a double-click on a cell.
    this.#removeListener = eventManager.addEventListener(grid.rootElement, 'dblclick', this.#onDoubleClick);
    grid.getShortcutManager().getContext(GRID_SCOPE)?.addShortcut({
      keys: [['Enter']],
      callback: () => {
        const highlight = grid.getSelectedRangeActive()?.highlight;

        if (highlight) {
          this.open(highlight.row ?? -1, highlight.col ?? -1);
        }

        // The pivot view is read-only: Enter does nothing else there.
        return false;
      },
      runOnlyIf: () => {
        const range = grid.getSelectedRangeActive();

        return !this.#dialog && range?.isSingle() === true
          && (range.highlight.row ?? -1) >= 0 && (range.highlight.col ?? -1) >= 0;
      },
      group: SHORTCUT_GROUP,
      relativeToGroup: EDITOR_EDIT_GROUP,
      position: 'before',
    });
  }

  /**
   * Opens the dialog with the source rows of a cell of the pivot view.
   *
   * @param {number} row The visual row.
   * @param {number} column The visual column.
   * @returns {boolean}
   */
  open(row: number, column: number): boolean {
    const { hot, controller } = this.#ctx;

    if (this.#dialog || row < 0 || column < 0) {
      return false;
    }

    const dialog = hot.getPlugin('dialog') as unknown as DialogApi | undefined;

    if (!dialog?.enabled) {
      warnOnce(hot, 'pivot.drillThrough.dialog',
        'The `drillThrough` option of the Pivot plugin needs the Dialog plugin. Set `dialog: true`.');

      return false;
    }

    if (dialog.isVisible()) {
      return false;
    }

    const source = controller.getCellSource(row, column);

    if (!source) {
      return false;
    }

    // A column menu left open (core keeps a menu open on an outside press after Escape closed its
    // submenu) would stay over the dialog.
    (this.#grid.getPlugin('dropdownMenu') as { close?(): void } | undefined)?.close?.();

    this.#dialog = new DrillDialog(this.#ctx, dialog, source, { row, column }, () => {
      this.#dialog = null;
    });

    return true;
  }

  /**
   * Returns the open dialog, or `null`.
   *
   * @returns {DrillDialog | null}
   */
  getDialog(): DrillDialog | null {
    return this.#dialog;
  }

  /**
   * Closes an open dialog, dropping its draft, and takes the drill-through off the pivot view.
   */
  destroy(): void {
    const { controller } = this.#ctx;
    const grid = this.#grid;

    this.#dialog?.close({ restoreFocus: false });
    this.#dialog = null;
    controller.off('toggle', this.#onToggle);
    controller.off('configChange', this.#onPivotChange);
    controller.off('filterChange', this.#onPivotChange);
    this.#removeListener();

    if (!grid.isDestroyed) {
      grid.getShortcutManager().getContext(GRID_SCOPE)?.removeShortcutsByGroup(SHORTCUT_GROUP);
    }
  }

  /**
   * The pivot view hid: the source grid shows and can change under the draft (removed rows shift the
   * physical indexes it holds), so the dialog closes and its draft is dropped.
   *
   * @param {boolean} isShown Whether the pivot view is shown.
   */
  #onToggle = (isShown: boolean): void => {
    if (!isShown) {
      this.#dialog?.close({ restoreFocus: false });
    }
  };

  /**
   * The layout or the filters changed: the opened cell may be gone or hold other rows, so the dialog
   * closes and its draft is dropped. The change a Save makes arrives while the dialog closes, and
   * `close()` then does nothing.
   */
  #onPivotChange = (): void => {
    this.#dialog?.close({ restoreFocus: false });
  };

  /**
   * Opens the dialog for a double-clicked cell. Only cells (`TD`) open it: the row headers, with the
   * collapse buttons of the row groups, and the column headers are `TH`.
   *
   * @param {MouseEvent} event The `dblclick` event.
   */
  #onDoubleClick = (event: Event): void => {
    const grid = this.#grid;
    const cell = (event.target as Element | null)?.closest?.('td');

    if (!cell || !grid.rootElement.contains(cell)) {
      return;
    }

    const coords = grid.getCoords(cell);

    if (coords && this.open(coords.row ?? -1, coords.col ?? -1)) {
      event.preventDefault();
    }
  };
}

/**
 * Mounts the drill-through of the pivot view.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @returns {DrillThrough}
 */
export function mountDrillThrough(ctx: PivotUiContext): DrillThrough {
  return new PivotDrillThrough(ctx);
}
