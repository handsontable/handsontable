import type { HotInstance } from '../../../../core/types';
import { removeClass } from '../../../../helpers/dom/element';
import type { PivotConfig } from '../../engine';
import { fieldColumn } from '../../controller/fieldColumn';
import { describeChange } from '../common/announceChange';
import { applyChange } from '../common/applyChange';
import { toMenuEntries } from '../common/menu';
import type { MenuEntry } from '../common/menu';
import type { MenuContext } from '../common/menus';
import { openFieldFilter } from '../common/valueFilter';
import type { PivotUiContext } from '../context';
import { hasPivotHeaderItems, pivotHeaderItems, sourceFieldItems } from './items';

/**
 * The classes the DropdownMenu plugin puts on the menu button of a header and on the inner container
 * of that header.
 */
const MENU_BUTTON_CLASS = 'changeType';
const HEADER_WITH_BUTTON_CLASS = 'has-header-button';

/**
 * The header menu of the pivot view (the `headerMenu` option).
 */
export interface HeaderMenu {
  /**
   * Takes the menu off the pivot view.
   */
  destroy(): void;
}

/**
 * The part of the menu options a listener of `afterDropdownMenuDefaultOptions` gets.
 */
interface DefaultMenuOptions {
  items: unknown[];
}

/**
 * Builds the context of the menu builders, bound to the controller. A change goes through
 * `applyChange()`, so the first field a menu adds while the pivot is off turns it on, and is
 * announced as the fields UI announces it.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {Function} [openFilter] Opens the filter of a field.
 * @returns {MenuContext}
 */
function createMenuContext(ctx: PivotUiContext, openFilter?: (field: string) => void): MenuContext {
  const { controller, labels } = ctx;

  return {
    config: controller.getConfig(),
    fields: controller.getFields(),
    labels,
    change: (partial: Partial<PivotConfig>) => {
      const before = controller.getConfig();
      const fieldsBefore = controller.getFields();

      applyChange(controller, partial);

      const message = describeChange(
        labels, before, controller.getConfig(), [...controller.getFields(), ...fieldsBefore]
      );

      if (message !== null) {
        ctx.announce(message);
      }
    },
    fieldItems: (field, limit) => controller.getFieldItems(field, limit),
    autoDateUnits: field => controller.autoDateUnits(field),
    ...(openFilter ? { openFilter } : {}),
  };
}

/**
 * Returns the "Pivot" entry of the column menu of the source grid for the selected column, as
 * `registerMenuEntries()` takes it: an empty list when the column is no pivot field.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @returns {MenuEntry[]}
 */
export function sourceHeaderEntries(ctx: PivotUiContext): MenuEntry[] {
  const { hot, controller } = ctx;
  const column = hot.getSelectedRangeLast()?.highlight.col ?? -1;
  // The field whose key is the data prop of the column (an index as a string on array rows). A grouped
  // date keeps its key, so its header keeps the entry; the fields the grouping adds have keys of
  // their own and no column.
  const prop = column < 0 ? null : hot.colToProp(column);
  const key = typeof prop === 'string' || typeof prop === 'number' ? String(prop) : null;
  const field = key === null ? undefined : controller.getFields()
    .find(descriptor => descriptor.key === key && fieldColumn(hot, descriptor.key) === column);

  return field ? toMenuEntries(hot, sourceFieldItems(field.key, createMenuContext(ctx))) : [];
}

/**
 * The column menu of the pivot view: the DropdownMenu plugin of the nested grid, filled with the
 * items of the header it opens from.
 */
class PivotHeaderMenu implements HeaderMenu {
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
   * Opens a filter once the menu that asked for it closed.
   *
   * @type {Function | null}
   */
  #pendingFilter: (() => void) | null = null;

  /**
   * @param {PivotUiContext} ctx The context of the pivot UI.
   */
  constructor(ctx: PivotUiContext) {
    this.#ctx = ctx;
    this.#grid = ctx.controller.getGrids().pivot;
    this.#grid.addHook('afterDropdownMenuDefaultOptions', this.#onDefaultOptions);
    this.#grid.addHook('afterDropdownMenuHide', this.#onMenuHide);
    this.#grid.addHook('afterGetColHeader', this.#onAfterGetColHeader);
    // A nested grid has no portal of its own: its menu goes to the portal of the source grid, which
    // carries the theme.
    this.#grid.updateSettings({ dropdownMenu: { uiContainer: ctx.hot.rootPortalElement } });
  }

  /**
   * Takes the menu off the pivot view.
   */
  destroy(): void {
    const grid = this.#grid;

    this.#pendingFilter = null;

    if (grid.isDestroyed) {
      return;
    }

    grid.removeHook('afterDropdownMenuDefaultOptions', this.#onDefaultOptions);
    grid.removeHook('afterDropdownMenuHide', this.#onMenuHide);
    grid.removeHook('afterGetColHeader', this.#onAfterGetColHeader);
    grid.updateSettings({ dropdownMenu: false });
  }

  /**
   * Builds the items of the header the menu opens from.
   *
   * @param {number} row The header row: -1 is the row next to the cells.
   * @param {number} column The visual column.
   * @returns {MenuEntry[]}
   */
  #items(row: number, column: number): MenuEntry[] {
    const { controller } = this.#ctx;
    const role = controller.getHeaderRole(row, column);

    if (!role) {
      return [];
    }

    const context = createMenuContext(this.#ctx, (field) => {
      // The filter is a menu or a popup of its own; opened while this menu still closes, it would
      // lose the focus to the header.
      this.#pendingFilter = () => this.#openFilter(field, row, column);
    });

    return toMenuEntries(this.#ctx.hot, pivotHeaderItems(role, context));
  }

  /**
   * Opens the filter of a field at a header of the pivot view.
   *
   * @param {string} field The field key.
   * @param {number} row The header row.
   * @param {number} column The visual column.
   */
  #openFilter(field: string, row: number, column: number): void {
    const grid = this.#grid;
    const anchor = grid.isDestroyed ? null : grid.getCell(row, column, true);

    if (anchor) {
      openFieldFilter(this.#ctx, field, anchor, {
        restoreFocus: () => {
          if (!grid.isDestroyed) {
            grid.selectCell(row, column);
            grid.listen();
          }
        },
      });
    }
  }

  /**
   * Replaces the default items of the menu of the nested grid with the items of the header the menu
   * opens from. `registerMenuEntries()` only appends to the defaults (insert column, clear column,
   * alignment), and none of them has a meaning in the pivot view.
   *
   * @param {{ items: object[] }} options The default options of the menu.
   */
  #onDefaultOptions = (options: DefaultMenuOptions): void => {
    const range = this.#grid.getSelectedRangeLast();

    if (!range) {
      options.items = [];

      return;
    }

    // A press on the button selects the column from the level of its header, so the range starts
    // there. `getTopStartCorner()` clamps that to the first row of cells.
    const row = Math.min(range.from.row ?? -1, range.to.row ?? -1, -1);

    options.items = this.#items(row, range.highlight.col ?? -1);
  };

  /**
   * Opens the filter a pick asked for, now that the menu is closed.
   */
  #onMenuHide = (): void => {
    const pending = this.#pendingFilter;

    this.#pendingFilter = null;
    pending?.();
  };

  /**
   * Takes the menu button off a header whose menu would be empty (the row labels without a row
   * field, a value header of the implicit count without a column field). The DropdownMenu plugin has
   * no option for one header, and adds the button back on the next render, so the button returns
   * once the header has items. The plugin itself keeps the button off every row but the bottom one.
   *
   * @param {number} column The visual column.
   * @param {HTMLTableCellElement} TH The header element.
   * @param {number} [headerLevel] The header level; negative values count from the bottom row.
   */
  #onAfterGetColHeader = (column: number, TH: HTMLTableCellElement, headerLevel: number = -1): void => {
    const button = column >= 0 ? TH.querySelector(`.${MENU_BUTTON_CLASS}`) : null;

    if (!button) {
      return;
    }

    const { controller } = this.#ctx;
    const levels = controller.getLastResult()?.nestedHeaders.length ?? 1;
    const row = headerLevel < 0 ? headerLevel : headerLevel - levels;
    const role = controller.getHeaderRole(row, column);

    if (role && !hasPivotHeaderItems(role, controller.getConfig())) {
      if (button.parentElement) {
        removeClass(button.parentElement, HEADER_WITH_BUTTON_CLASS);
      }

      button.remove();
    }
  };
}

/**
 * Mounts the header menu of the pivot view.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @returns {HeaderMenu}
 */
export function mountHeaderMenu(ctx: PivotUiContext): HeaderMenu {
  return new PivotHeaderMenu(ctx);
}
