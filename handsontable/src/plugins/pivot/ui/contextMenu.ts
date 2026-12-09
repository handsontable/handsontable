import type { PivotUiContext } from './context';

/**
 * The key of the "Create pivot table" entry of the context menu. List it in the `contextMenu` option
 * to place the entry in a custom item list.
 */
export const CREATE_PIVOT_KEY = 'pivot_create';

/**
 * An entry of the context menu, as `registerMenuEntries()` takes it.
 */
export interface PivotContextMenuEntry {
  key: string;
  name: () => string;
  hidden: () => boolean;
  callback: () => void;
}

/**
 * Builds the "Create pivot table" entry of the context menu of the source grid. A pick shows the
 * pivot view; the entry is hidden while the view is shown.
 *
 * The command takes no argument now. A destination (the current grid or a new sheet tab) becomes a
 * submenu of this entry, and each of its items calls `show` with that destination.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {Function} show Shows the pivot view with the fields UI open.
 * @returns {PivotContextMenuEntry}
 */
export function createPivotEntry(ctx: PivotUiContext, show: () => void): PivotContextMenuEntry {
  return {
    key: CREATE_PIVOT_KEY,
    name: () => ctx.labels.createPivotTable,
    hidden: () => ctx.controller.isPivotOn(),
    callback: () => show(),
  };
}
