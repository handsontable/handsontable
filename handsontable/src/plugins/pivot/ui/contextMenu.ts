import type { HotInstance } from '../../../core/types';
import * as C from '../../../i18n/constants';

/**
 * The key of the "Create pivot table" entry of the context menu. List it in the `contextMenu` option
 * to place the entry in a custom item list.
 */
export const CREATE_PIVOT_KEY = 'pivot_create';
/**
 * The key of the "In this sheet" item of the entry's submenu.
 */
export const CREATE_PIVOT_CURRENT_KEY = `${CREATE_PIVOT_KEY}:current`;
/**
 * The key of the "In a new sheet" item of the entry's submenu.
 */
export const CREATE_PIVOT_NEW_SHEET_KEY = `${CREATE_PIVOT_KEY}:new_sheet`;

/**
 * Where a new pivot table goes: in place of the rows of the grid (or of the active sheet tab), or in
 * a new sheet tab of the SheetsBar plugin.
 */
export type PivotDestination = 'current' | 'newSheet';

/**
 * An entry of the context menu, as `registerMenuEntries()` takes it.
 */
export interface PivotContextMenuEntry {
  key: string;
  name: () => string;
  hidden?: () => boolean;
  callback?: () => void;
  submenu?: { items: PivotContextMenuEntry[] };
}

/**
 * What the entry asks the plugin for.
 */
export interface PivotEntryOptions {
  /**
   * Whether the user picks a destination: the SheetsBar plugin is enabled.
   */
  hasSheets: boolean;
  /**
   * Whether the pivot view is shown on the grid (on the active sheet tab).
   */
  isShown(): boolean;
  /**
   * Shows a pivot table at the destination, with the fields UI open.
   */
  show(destination: PivotDestination): void;
}

/**
 * Builds the "Create pivot table" entry of the context menu of the source grid. Without sheet tabs a
 * pick shows the pivot view in place of the rows. With the SheetsBar plugin the entry opens a submenu
 * with the two destinations, "In this sheet" and "In a new sheet". The entry is hidden while the
 * pivot view is shown.
 *
 * @param {HotInstance} hot The source grid.
 * @param {PivotEntryOptions} options What the entry asks the plugin for.
 * @returns {PivotContextMenuEntry}
 */
export function createPivotEntry(hot: HotInstance, options: PivotEntryOptions): PivotContextMenuEntry {
  const phrase = (key: string) => () => hot.getTranslatedPhrase(key) as string;
  const entry: PivotContextMenuEntry = {
    key: CREATE_PIVOT_KEY,
    name: phrase(C.PIVOT_CREATE_PIVOT_TABLE),
    hidden: () => options.isShown(),
  };

  if (options.hasSheets) {
    entry.submenu = {
      items: [
        {
          key: CREATE_PIVOT_CURRENT_KEY,
          name: phrase(C.PIVOT_CREATE_IN_THIS_SHEET),
          callback: () => options.show('current'),
        },
        {
          key: CREATE_PIVOT_NEW_SHEET_KEY,
          name: phrase(C.PIVOT_CREATE_IN_NEW_SHEET),
          callback: () => options.show('newSheet'),
        },
      ],
    };
  } else {
    entry.callback = () => options.show('current');
  }

  return entry;
}
