import type { HotInstance } from '../../core/types';
import { BasePlugin } from '../base';
import { arrayEach } from '../../helpers/array';
import { hasOwnProperty, objectEach } from '../../helpers/object';
import { CommandExecutor } from '../../utils/menu/commandExecutor';
import { getDocumentOffsetByElement, getRectInViewportOf } from '../../utils/menu/utils';
import { returnFocusToGrid } from '../../utils/menu/menu/utils';
import {
  addClass, eventTargetEl, hasClass, isBottomMostColumnHeader, isHTMLElement, removeClass, setAttribute
} from '../../helpers/dom/element';
import { ItemsFactory } from '../../utils/menu/itemsFactory';
import { Menu } from '../../utils/menu/menu';
import type { MenuAnchorRectProvider } from '../../utils/menu/menu';
import { Hooks } from '../../core/hooks';
import {
  COLUMN_LEFT,
  COLUMN_RIGHT,
  REMOVE_COLUMN,
  CLEAR_COLUMN,
  READ_ONLY,
  ALIGNMENT,
  SEPARATOR
} from '../../utils/menu/predefinedItems';

import { A11Y_HASPOPUP, A11Y_HIDDEN, A11Y_LABEL } from '../../helpers/a11y';
import { syncIcon } from '../../themes/engine/icons';
import { DROPDOWNMENU_ITEMS_LABEL, DROPDOWNMENU_LABEL } from '../../i18n/constants';
import { warnOnce } from '../../helpers/console';
import type { MenuSection } from '../../utils/menu/menu/sections';
import { LICENSE, PLUGIN_DEPS } from './feature.generated';

Hooks.getSingleton().register('afterDropdownMenuDefaultOptions');
Hooks.getSingleton().register('beforeDropdownMenuShow');
Hooks.getSingleton().register('afterDropdownMenuShow');
Hooks.getSingleton().register('afterDropdownMenuHide');
Hooks.getSingleton().register('afterDropdownMenuExecute');

// Re-exported because this plugin's public `open()` accepts a `MenuAnchorRectProvider`
// (defined alongside the shared `Menu` class in `utils/menu/menu`) as its third parameter.
export type { MenuAnchorRectProvider };

export const PLUGIN_KEY = 'dropdownMenu';
export const PLUGIN_PRIORITY = 230;
const BUTTON_CLASS_NAME = 'changeType';
const BUTTON_ICON_CLASS_NAME = 'ht-dropdown-menu-button-icon';
/**
 * Marks a header that carries a trailing icon button, so styles that position something against
 * the header's trailing edge - the ColumnSorting indicator - can keep clear of it. A class rather
 * than a `:has()` selector: `:has()` on a header re-runs style invalidation on every grid DOM
 * mutation, which is why it is banned in this package.
 */
const HEADER_WITH_BUTTON_CLASS_NAME = 'has-header-button';
const SHORTCUTS_GROUP = PLUGIN_KEY;
/**
 * The order index of the `afterOnCellMouseDown` listener that ends a button press. A plugin can still
 * select in its own `afterOnCellMouseDown` (NestedHeaders selects the columns under a header there), so
 * the press ends after every listener with the default order index.
 */
const PRESS_END_ORDER_INDEX = 1000;
/**
 * The gap, in pixels, between the button and a menu that opens above it. The sheets bar keeps the same
 * gap around its menu buttons.
 */
const MENU_ABOVE_BUTTON_GAP = 4;

/**
 * What the function form of the `dropdownMenu` list receives.
 */
export interface DropdownMenuContext {
  /**
   * The Handsontable instance.
   */
  hot: HotInstance;
  /**
   * The visual index of the column the menu is built for, or `-1` when nothing is selected (a menu opened
   * through the API, or a command run with `executeCommand()`, with no selection). It is the column of the
   * highlighted cell of the active selection range: the column whose header button opened the menu. With several
   * ranges selected, it is the range the highlight is in. For a selection of
   * several columns it is the column the selection started at, which can differ from the first column of the
   * range that an item such as `col_left` works on. For rows selected by their headers it is the first column.
   */
  column: number;
}

/**
 * What a section's `render()` receives besides its element.
 */
export interface DropdownMenuSectionContext extends DropdownMenuContext {
  /**
   * Closes the column menu.
   */
  close: () => void;
}

/**
 * A group of controls drawn beside the items of the column menu, in the same popup, as a `fieldset` named by
 * its title. The column menu's own `role="menu"` holds the items only, so a form control belongs in a section.
 * In the `dropdownMenu` list, an entry with a `render` function is a section.
 */
export interface DropdownMenuSection {
  /**
   * The section's key, written as `data-key` on its `fieldset`.
   */
  key: string;
  /**
   * The section's title, drawn as its `legend`, or a function that returns it (called on each open).
   */
  title: string | (() => string);
  /**
   * Draws the section's content into its `fieldset`, after the `legend`. A function it returns runs when the menu
   * closes.
   */
  render: (element: HTMLElement, context: DropdownMenuSectionContext) => void | (() => void);
}

/**
 * One entry of the `dropdownMenu` list: the key of a predefined item, a separator, an item definition, or a
 * section.
 */
export type DropdownMenuEntry = string | Record<string, unknown> | DropdownMenuSection;

/**
 * The `dropdownMenu` list: the entries, or a function that returns them, called each time the menu is built.
 */
export type DropdownMenuList = DropdownMenuEntry[] | ((context: DropdownMenuContext) => DropdownMenuEntry[]);

/**
 * The keys the plugin reads from the `dropdownMenu` object. `settingsSchema` lists them as the only keys
 * `validateSettings()` accepts there, so a key the plugin starts to read belongs here.
 */
export interface DropdownMenuSettings {
  callback?: Function | null;
  uiContainer?: HTMLElement | null;
  // The object form of `items` maps a key to an item. Its values are `any` on purpose: an item method written
  // inline (`renderer() { this.key }`) then keeps the `this` it had while the option was typed as `object`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  items?: DropdownMenuList | Record<string, any> | null;
}

/**
 * @plugin DropdownMenu
 * @class DropdownMenu
 *
 * @description
 * This plugin creates the Handsontable Dropdown Menu. It allows to create a new column at any place in the grid
 * among [other features](@/guides/accessories-and-menus/context-menu/context-menu.md#context-menu-with-specific-options).
 * Possible values:
 * * `true` (to enable default options),
 * * `false` (to disable completely).
 *
 * or array of any available strings:
 * * `["col_left", "col_right", "remove_col", "---------", "undo", "redo"]`.
 *
 * The array can also hold item objects and sections (groups of your own controls, drawn below the items), and
 * the list can be a function that builds it for each column. For details, see the
 * [`dropdownMenu`](@/api/options.md#dropdownmenu) option.
 *
 * @example
 * ::: only-for javascript
 * ```js
 * const container = document.getElementById('example');
 * const hot = new Handsontable(container, {
 *   data: data,
 *   colHeaders: true,
 *   // enable dropdown menu
 *   dropdownMenu: true
 * });
 *
 * // or
 * const hot = new Handsontable(container, {
 *   data: data,
 *   colHeaders: true,
 *   // enable and configure dropdown menu
 *   dropdownMenu: ['remove_col', '---------', 'make_read_only', 'alignment']
 * });
 * ```
 * :::
 *
 * ::: only-for react
 * ```jsx
 * <HotTable
 *   data={data}
 *   comments={true}
 *   // enable and configure dropdown menu
 *   dropdownMenu={['remove_col', '---------', 'make_read_only', 'alignment']}
 * />
 * ```
 * :::
 *
 * ::: only-for angular
 * ```ts
 * settings = {
 *   data: data,
 *   comments: true,
 *   // enable and configure dropdown menu
 *   dropdownMenu: ["remove_col", "---------", "make_read_only", "alignment"],
 * };
 * ```
 *
 * ```html
 * <hot-table [settings]="settings"></hot-table>
 * ```
 * :::
 */
export class DropdownMenu extends BasePlugin {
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
   * Returns the list of plugin dependencies required before this plugin can be initialized.
   */
  static get PLUGIN_DEPS() {
    return [...PLUGIN_DEPS];
  }

  /**
   * Returns the license token of the plugin, its display name, where it is checked, and the tokens it
   * requires.
   */
  static get LICENSE() {
    return LICENSE;
  }

  /**
   * Default menu items order when `dropdownMenu` is enabled by setting the config item to `true`:
   * `'col_left'`, `'col_right'`, `'---------'`, `'remove_col'`, `'---------'`, `'clear_column'`,
   * `'---------'`, `'make_read_only'`, `'---------'`, `'alignment'`.
   *
   * @returns {string[]}
   */
  static get DEFAULT_ITEMS() {
    return [
      COLUMN_LEFT,
      COLUMN_RIGHT,
      SEPARATOR,
      REMOVE_COLUMN,
      SEPARATOR,
      CLEAR_COLUMN,
      SEPARATOR,
      READ_ONLY,
      SEPARATOR,
      ALIGNMENT,
    ];
  }

  /**
   * Instance of {@link CommandExecutor}.
   *
   * @private
   * @type {CommandExecutor}
   */
  commandExecutor = new CommandExecutor(this.hot);
  /**
   * Instance of {@link ItemsFactory}.
   *
   * @private
   * @type {ItemsFactory}
   */
  itemsFactory: ItemsFactory | null = null;
  /**
   * The sections of the list the menu was last built from.
   */
  #sections: MenuSection[] = [];
  /**
   * `true` when the list the menu was last built from is a function. Such a list can differ per column, so the
   * commands of one build must not outlive it.
   */
  #isListFunction = false;
  /**
   * Instance of {@link Menu}.
   *
   * @private
   * @type {Menu}
   */
  menu: Menu | null = null;
  /**
   * Whether the `mousedown` the grid is handling landed on the button that opens the menu. Set in
   * `beforeOnCellMouseDown` and cleared in `afterOnCellMouseDown`, so it covers the selection that press
   * makes and nothing after it: that selection does not scroll the grid or the browser window.
   *
   * @type {boolean}
   */
  #isButtonClicked = false;

  /**
   * Initializes the plugin and registers the column header hook needed to inject the dropdown button.
   */
  constructor(hotInstance: HotInstance) {
    super(hotInstance);

    // One listener for enable/disable functionality
    this.hot.addHook('afterGetColHeader', this.#onAfterGetColHeader);
  }

  /**
   * Checks if the plugin is enabled in the handsontable settings. This method is executed in {@link Hooks#beforeInit}
   * hook and if it returns `true` then the {@link DropdownMenu#enablePlugin} method is called.
   *
   * @returns {boolean}
   */
  isEnabled(): boolean {
    return !!this.hot.getSettings()[PLUGIN_KEY];
  }

  /**
   * Enables the plugin functionality for this Handsontable instance.
   *
   * @fires Hooks#afterDropdownMenuDefaultOptions
   * @fires Hooks#beforeDropdownMenuSetItems
   */
  enablePlugin() {
    if (this.enabled) {
      return;
    }

    this.addHook('beforeOnCellMouseDown', this.#onBeforeOnCellMouseDown);
    this.addHook('afterSelection', this.#onAfterSelection);
    this.addHook('afterOnCellMouseDown', this.#onAfterOnCellMouseDown, PRESS_END_ORDER_INDEX);
    this.addHook('beforeViewportScrollHorizontally', this.#onBeforeViewportScrollHorizontally);
    this.addHook('beforeDialogShow', () => this.close());

    const settings = this.hot.getSettings()[PLUGIN_KEY];
    const settingsObj = settings as DropdownMenuSettings;

    this.registerEvents();

    if (typeof settingsObj.callback === 'function') {
      this.commandExecutor.setCommonCallback(settingsObj.callback);
    }

    this.registerShortcuts();
    super.enablePlugin();

    this.callOnPluginsReady(() => {
      if (this.menu) {
        this.menu.destroy();
      }
      this.menu = new Menu(this.hot, {
        className: 'htDropdownMenu',
        variant: 'column',
        // Resolved on each open, so the name follows a language changed after the plugin was enabled.
        ariaLabel: () => this.hot.getTranslatedPhrase(DROPDOWNMENU_LABEL),
        itemsAriaLabel: () => this.hot.getTranslatedPhrase(DROPDOWNMENU_ITEMS_LABEL),
        sections: () => this.#sections,
        keepInViewport: true,
        container: (typeof settings === 'object' ? settingsObj.uiContainer : null) ||
          this.hot.rootPortalElement,
      });

      this.menu.addLocalHook('afterOpen', () => this.#onMenuAfterOpen());
      this.menu.addLocalHook('afterSubmenuOpen', (subMenuInstance: Menu) => this.#onSubMenuAfterOpen(subMenuInstance));
      this.menu.addLocalHook('afterClose', () => this.#onMenuAfterClose());
      this.menu.addLocalHook('executeCommand',
        (commandName: string, ...params: unknown[]) => this.executeCommand(commandName, ...params));

      // A plugin that enables after this one (Filters, priority 250 against 230) has not registered
      // its items yet, so a key naming one of them cannot resolve here. The build still runs, so the
      // commands exist for `executeCommand()` before the first open, but an unresolved key is
      // skipped without a report: the build made by `open()` or `executeCommand()` reports it.
      this.prepareMenuItems(false);
    });
  }

  /**
   * Prepares available dropdown menu's items list and registers them in commandExecutor.
   *
   * Rebuilt on every open, matching {@link ContextMenu#prepareMenuItems}. Building it once, when
   * the plugin is enabled, left the list frozen at that moment: a plugin enabled later through
   * `updateSettings` never reached the menu, and one disabled later kept entries that still ran.
   *
   * @private
   * @param {boolean} [reportUnresolvedKeys=true] Whether a key that names no available item is reported.
   * @fires Hooks#afterDropdownMenuDefaultOptions
   * @fires Hooks#beforeDropdownMenuSetItems
   */
  prepareMenuItems(reportUnresolvedKeys = true) {
    // The menu is built once every plugin is ready, so an `open()` before that has nothing to
    // fill in yet.
    if (!this.menu) {
      return;
    }

    this.itemsFactory = new ItemsFactory(this.hot, DropdownMenu.DEFAULT_ITEMS, PLUGIN_KEY);

    const settings = this.hot.getSettings()[PLUGIN_KEY] as unknown;
    // The active range, as Filters reads it: with several ranges selected, Enter and Tab move the highlight
    // between them, and the last range is then no longer the one the user is in.
    const column = this.hot.getSelectedRangeActive()?.highlight.col ?? -1;
    const list = this.#readList(settings, column, reportUnresolvedKeys);
    const predefinedItems = {
      items: this.itemsFactory.getItems(list ? list.filter(entry => !this.#isSectionEntry(entry)) : settings)
    };

    this.hot.runHooks('afterDropdownMenuDefaultOptions', predefinedItems);

    // A plugin adds a section the way it adds an item: it pushes the entry in the hook. The sections are taken
    // out, so the items factory gets items only.
    const pluginSections = new Map<string, DropdownMenuSection>();

    // Taken out in place: a listener may add an item as a named property of this array (`items.myItem = {}`),
    // which a copy would lose.
    for (let index = predefinedItems.items.length - 1; index >= 0; index--) {
      const entry = predefinedItems.items[index];

      if (this.#isPluginSectionEntry(entry)) {
        predefinedItems.items.splice(index, 1);

        if (this.#isValidSection(entry)) {
          pluginSections.set(entry.key, entry);
        }
      }
    }

    const { itemsPattern, sections } = this.#resolveList(settings, list, pluginSections, column, reportUnresolvedKeys);

    this.#sections = sections;
    this.itemsFactory.setPredefinedItems(predefinedItems.items);
    const menuItems = this.itemsFactory.getItems(itemsPattern, reportUnresolvedKeys);

    this.hot.runHooks('beforeDropdownMenuSetItems', menuItems);

    this.menu!.setMenuItems(menuItems);

    if (this.#isListFunction) {
      // A list given as a function can differ per column: a command of the list built for another column would
      // still run for this one.
      this.commandExecutor.commands = {};
    }

    // Register all commands. Predefined and added by user or by plugins
    arrayEach(menuItems, (command) => {
      const cmd = command as Record<string, unknown>;

      this.commandExecutor.registerCommand(
        cmd.key as string,
        command as Parameters<CommandExecutor['registerCommand']>[1]
      );
    });
  }

  /**
   * Updates the plugin's state.
   *
   * This method is executed when [`updateSettings()`](@/api/core.md#updatesettings) is invoked with any of the following configuration options:
   *  - [`dropdownMenu`](@/api/options.md#dropdownmenu)
   */
  updatePlugin() {
    this.disablePlugin();
    this.enablePlugin();
    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin() {
    this.close();

    if (this.menu) {
      this.menu.destroy();
      // Cleared, as ContextMenu does. A destroyed menu left in the field still passes the guard in
      // `prepareMenuItems()`, so a later `open()` or `executeCommand()` would rebuild items against
      // a detached container on a plugin that is off.
      this.menu = null;
    }

    this.unregisterShortcuts();
    this.#isButtonClicked = false;
    super.disablePlugin();
  }

  /**
   * Register shortcuts responsible for toggling dropdown menu.
   *
   * @private
   */
  registerShortcuts() {
    const gridContext = this.hot.getShortcutManager().getContext('grid');
    const callback = () => {
      const activeRange = this.hot.getSelectedRangeActive();

      if (!activeRange) {
        return;
      }

      const { highlight } = activeRange;
      const highlightedHeaderElement = highlight.isHeader() ?
        this.hot.getCell(highlight.row ?? 0, highlight.col ?? 0, true) :
        null;
      const isBottomMostHeaderSelected = highlight.isHeader() &&
        (highlight.col ?? -1) >= 0 &&
        !!highlightedHeaderElement &&
        isBottomMostColumnHeader(highlightedHeaderElement);
      const isHiddenNestedPlaceholderSelected = highlight.isHeader() &&
        (highlight.col ?? -1) >= 0 &&
        highlightedHeaderElement &&
        hasClass(highlightedHeaderElement, 'hiddenHeader');

      const isValidSelection = isBottomMostHeaderSelected ||
        isHiddenNestedPlaceholderSelected ||
        highlight.isCell();

      if (isValidSelection && (highlight.col ?? -1) >= 0) {
        let headerRow: number =
          isBottomMostHeaderSelected || isHiddenNestedPlaceholderSelected ? (highlight.row ?? -1) : -1;

        this.hot.selectColumns(highlight.col ?? 0, highlight.col ?? 0, headerRow);

        const refreshedRange = this.hot.getSelectedRangeActive();

        if (!refreshedRange) {
          return;
        }

        const { from } = refreshedRange;
        const offset = getDocumentOffsetByElement(this.menu?.container ?? this.hot.rootElement, this.hot.rootDocument);
        let target = this.hot.getCell(headerRow, from.col ?? 0, true)?.querySelector(`.${BUTTON_CLASS_NAME}`);

        if (!target) {
          for (let row = -this.hot.view.getColumnHeadersCount(); row <= -1; row++) {
            const candidate = this.hot.getCell(row, from.col ?? 0, true)?.querySelector(`.${BUTTON_CLASS_NAME}`);

            if (candidate) {
              target = candidate;
              headerRow = row;

              this.hot.selectColumns(highlight.col ?? 0, highlight.col ?? 0, headerRow);
              break;
            }
          }
        }

        if (!target && isHiddenNestedPlaceholderSelected) {
          for (let column = (from.col ?? 0) - 1; column >= 0; column--) {
            const candidateHeader = this.hot.getCell(headerRow, column, true);

            if (!candidateHeader || hasClass(candidateHeader, 'hiddenHeader')) {
              continue; // eslint-disable-line no-continue
            }

            const candidateButton = candidateHeader?.querySelector(`.${BUTTON_CLASS_NAME}`);

            if (candidateButton) {
              target = candidateButton;
              this.hot.selectColumns(column, column, headerRow);
            }
            break;
          }
        }

        if (!target) {
          return;
        }

        if (!isHTMLElement(target)) {
          return;
        }

        const buttonRect = this.#getButtonRect(target);
        const th = target.closest('th');
        // For rowspanned headers the button may be mispositioned when the htRowspanHeader
        // CSS class is not yet applied. Anchor to the TH's inner bottom (clientHeight, no
        // borders) and use below:-1 so the positioner's +1 cancels out, placing the menu
        // flush with the TH content bottom.
        const isRowspanned = th && Number.parseInt(th.getAttribute('rowspan') ?? '1', 10) > 1;
        const menuTop = isRowspanned
          ? (th.getBoundingClientRect().top + th.clientHeight)
          : buttonRect.bottom;
        // Anchor to `target`'s own resolved coordinates, not `(headerRow, from.col)`: the
        // hidden-nested-placeholder fallback above can point `target` at a DIFFERENT
        // column's button (a preceding, non-hidden header cell) while leaving `from.col`
        // referencing the originally-selected placeholder column, which has no button —
        // that mismatch made the provider always return `null` and close the menu on the
        // first outside scroll instead of following it (#12719).
        const anchorCoords = th ? this.hot.getCoords(th) : null;
        const anchorRow = anchorCoords?.row ?? headerRow;
        const anchorColumn = anchorCoords?.col ?? null;

        this.open({
          left: buttonRect.left + offset.left,
          top: menuTop + offset.top,
        }, {
          left: buttonRect.width,
          right: 0,
          above: this.#getAboveOffset(target, menuTop),
          below: isRowspanned ? -1 : 3,
        }, anchorColumn === null ? undefined : () => {
          const headerCell = this.hot.getCell(anchorRow, anchorColumn, true);
          const button = headerCell?.querySelector(`.${BUTTON_CLASS_NAME}`);

          return button ? getRectInViewportOf(button, this.menu?.container ?? this.hot.rootElement) : null;
        });
        // Make sure the first item is selected (role=menuitem). Otherwise, screen readers
        // will block the Esc key for the whole menu.
        this.menu?.getNavigator()?.toFirstItem();
      }
    };

    gridContext?.addShortcuts([{
      keys: [['Shift', 'Alt', 'ArrowDown'], ['Control/Meta', 'Enter']],
      callback,
      runOnlyIf: (): boolean => {
        const highlight = this.hot.getSelectedRangeActive()?.highlight;
        const highlightedHeaderElement = highlight?.isHeader() ?
          this.hot.getCell(highlight.row ?? 0, highlight.col ?? 0, true) :
          null;
        const isHiddenNestedPlaceholderSelected = highlight?.isHeader() &&
          (highlight.col ?? -1) >= 0 &&
          highlightedHeaderElement &&
          hasClass(highlightedHeaderElement, 'hiddenHeader');

        return !!(highlight && !this.menu?.isOpened() &&
          highlight.isHeader() &&
          (this.hot.selection.isCellVisible(highlight) || isHiddenNestedPlaceholderSelected));
      },
      captureCtrl: true,
      group: SHORTCUTS_GROUP,
    }, {
      keys: [['Shift', 'Alt', 'ArrowDown']],
      callback,
      runOnlyIf: (): boolean => {
        const highlight = this.hot.getSelectedRangeActive()?.highlight;

        return !!(highlight && this.hot.selection.isCellVisible(highlight) &&
          highlight.isCell() && !this.menu?.isOpened());
      },
      group: SHORTCUTS_GROUP,
    }]);
  }

  /**
   * Unregister shortcuts responsible for toggling dropdown menu.
   *
   * @private
   */
  unregisterShortcuts() {
    this.hot.getShortcutManager()
      .getContext('grid')
      ?.removeShortcutsByGroup(SHORTCUTS_GROUP);
  }

  /**
   * Registers the DOM listeners.
   *
   * @private
   */
  registerEvents() {
    this.eventManager.addEventListener(this.hot.rootElement, 'click', event => this.#onTableClick(event));
    this.eventManager.addEventListener(this.hot.rootDocument, 'mouseup', this.#onDocumentMouseUp);
  }

  /**
   * Opens the menu and positions it based on the passed coordinates.
   *
   * @param {{ top: number, left: number }|Event} position An object with `top` and `left` properties
   * (coordinates relative to the browser viewport, without scroll offsets), or a native browser
   * `Event` instance (e.g., a `MouseEvent`).
   * @param {{ above: number, below: number, left: number, right: number }} offset An object that applies
   * an offset to the menu position.
   * @param {Function} [anchorRectProvider] Returns the current anchor rectangle for
   * scroll-follow repositioning, or `null` when the anchor is no longer rendered.
   * @fires Hooks#beforeDropdownMenuShow
   * @fires Hooks#afterDropdownMenuShow
   * @fires Hooks#afterDropdownMenuDefaultOptions
   * @fires Hooks#beforeDropdownMenuSetItems
   * @example
   * ```js
   * const menu = hot.getPlugin('dropdownMenu');
   *
   * hot.selectCell(0, 0);
   * menu.open({ top: 50, left: 50 });
   * ```
   */
  open(
    position: Record<string, number> | Event,
    offset: Record<string, number> = { above: 0, below: 0, left: 0, right: 0 },
    anchorRectProvider?: MenuAnchorRectProvider,
  ): void {
    // `isClosed()`, not `isOpened()`: a menu still being built is not open yet, and a nested `open()`
    // from one of its item callbacks must not announce and position a second one (DEV-41).
    if (this.menu && !this.menu.isClosed()) {
      return;
    }

    // Fire the user-facing hook before any menu state is committed. If a listener calls
    // `updateSettings({ dropdownMenu })`, the plugin reinitializes synchronously, and the
    // open flow below proceeds on the fresh `this.menu` instance with the new items.
    this.hot.runHooks('beforeDropdownMenuShow', this);

    this.prepareMenuItems();
    this.menu?.open();

    objectEach(offset, (value, key) => {
      this.menu?.setOffset(key as string, value as number);
    });
    this.menu?.setPosition(position, anchorRectProvider);
  }

  /**
   * Closes dropdown menu.
   */
  close(): void {
    this.menu?.close();
  }

  /**
   * Reads the list form of the `dropdownMenu` setting for one build of the menu. A list given as a function is
   * called here, with the column the menu is built for.
   *
   * @param {*} settings The `dropdownMenu` setting.
   * @param {number} column The visual index of the column the menu is built for, or `-1`.
   * @param {boolean} callsListFunction `false` for the build made while the plugin is enabled, which reads a list
   * given as a function as empty.
   * @returns {Array|null} The entries, or `null` when the setting is no list (`true`, or the object form of
   * `items`).
   */
  #readList(settings: unknown, column: number, callsListFunction: boolean): unknown[] | null {
    const declared = this.#readDeclaredList(settings);
    let list = declared;

    this.#isListFunction = typeof declared === 'function';

    if (typeof declared === 'function') {
      // The build made while the plugin is enabled runs before the grid has its data, so a function that reads
      // the instance (`hot.countCols()`) would throw from the constructor. That build registers no item of such a
      // list; the first open, or the first `executeCommand()`, builds it.
      list = callsListFunction ? this.#callListFunction(declared, column) : [];
    }

    return Array.isArray(list) ? list : null;
  }

  /**
   * Splits one build of the menu into the pattern of its items, as `ItemsFactory` takes it, and its sections.
   * A section is an entry of the list with a `render` function, or the key of a section a plugin added in the
   * `afterDropdownMenuDefaultOptions` hook (`'filters'`). With no list (`true`), every section the plugins added
   * is shown. The object form of `items` (keys mapped to items) shows a plugin's section when it has its key.
   *
   * @param {*} settings The `dropdownMenu` setting.
   * @param {Array|null} list The entries of the list form, or `null`.
   * @param {Map<string, DropdownMenuSection>} pluginSections The sections the plugins added, by key.
   * @param {number} column The visual index of the column the menu is built for, or `-1`.
   * @param {boolean} reportsOrder `false` for the build made while the plugin is enabled, which reports no section
   * listed before an item.
   * @returns {{ itemsPattern: unknown, sections: MenuSection[] }}
   */
  #resolveList(
    settings: unknown, list: unknown[] | null, pluginSections: Map<string, DropdownMenuSection>, column: number,
    reportsOrder: boolean,
  ): { itemsPattern: unknown; sections: MenuSection[] } {
    // A plugin's section that has nothing to show for this column still answers for its key, so the key is not
    // reported as one that names nothing.
    const isHidden = (section: DropdownMenuSection) => this.#isSectionHidden(section);
    const retiredKeys = this.#collectRetiredKeys(pluginSections);
    let itemsPattern: unknown = settings;
    let sections: DropdownMenuSection[] = [];
    const listedNames = new Map<string, string>();
    // A section listed twice is drawn once: its `render` moves the same controls.
    const addSection = (section: DropdownMenuSection) => {
      if (!sections.some(listed => listed.key === section.key)) {
        sections.push(section);
      }
    };

    if (list) {
      const items: unknown[] = [];

      list.forEach((entry) => {
        // A retired key places the section that replaced it (`'filter_by_value'` places the Filters panel).
        const pluginSection = typeof entry === 'string'
          ? pluginSections.get(entry) ?? retiredKeys.get(entry) : undefined;

        if (pluginSection) {
          if (!isHidden(pluginSection)) {
            if (!listedNames.has(pluginSection.key)) {
              listedNames.set(pluginSection.key, entry as string);
            }

            addSection(pluginSection);
          }

        } else if (!this.#isSectionEntry(entry)) {
          // Not on the build made while the plugin is enabled: a plugin that enables later has not added its
          // section yet, so its key still reads as an item there (`['col_left', section, 'filters']`). A separator
          // after a section draws nothing next to it, so it is no item to report.
          if (reportsOrder && !this.#isSeparatorEntry(entry)) {
            // Every section listed so far stands before this item, not only the last one.
            sections.forEach(section => this.#warnAboutSectionOrder(section, listedNames.get(section.key)));
          }

          items.push(entry);

        } else if (this.#isValidSection(entry)) {
          addSection(entry);
        }
      });

      itemsPattern = items;

    } else {
      const keyedItems = this.#readKeyedItems(settings);

      if (keyedItems) {
        const listedKeys = new Set([
          ...Object.keys(keyedItems),
          ...Object.values(keyedItems).filter(value => typeof value === 'string'),
        ]);
        const isTakenKey = (key: unknown) => pluginSections.has(key as string) || retiredKeys.has(key as string);
        const ownItems = Object.fromEntries(Object.entries(keyedItems)
          .filter(([key, value]) => !isTakenKey(key) && !isTakenKey(value)));

        this.#warnAboutItemsUnderSectionKeys(keyedItems, pluginSections, retiredKeys);

        retiredKeys.forEach((section, key) => {
          if (listedKeys.has(key)) {
            listedKeys.add(section.key);
          }
        });
        sections = Array.from(pluginSections.values())
          .filter(section => listedKeys.has(section.key) && !isHidden(section));
        itemsPattern = { ...(settings as object), items: ownItems };

      } else {
        sections = Array.from(pluginSections.values()).filter(section => !isHidden(section));
      }
    }

    return {
      itemsPattern,
      // The build made while the plugin is enabled draws nothing, so it resolves no title: a `title` function
      // that reads the instance would throw from the constructor, as a list function would.
      sections: reportsOrder ? this.#resolveSections(sections, column, pluginSections) : [],
    };
  }

  /**
   * Reads the object form of `items`: keys mapped to items.
   *
   * @param {*} settings The `dropdownMenu` setting.
   * @returns {object|null}
   */
  #readKeyedItems(settings: unknown): Record<string, unknown> | null {
    const items = typeof settings === 'object' && settings !== null && !Array.isArray(settings)
      ? (settings as DropdownMenuSettings).items : null;

    return typeof items === 'object' && items !== null && !Array.isArray(items)
      ? items as Record<string, unknown> : null;
  }

  /**
   * Resolves the sections for one open of the menu: calls a `title` given as a function and binds `render` to
   * its context. A section whose title resolves to an empty text is left out with a warning, once per grid and
   * key: the title names the group, and an empty `legend` names nothing.
   *
   * @param {DropdownMenuSection[]} sections The sections of the list.
   * @param {number} column The visual column the menu is built for.
   * @param {Map<string, DropdownMenuSection>} pluginSections The sections the plugins added, by key.
   * @returns {MenuSection[]}
   */
  #resolveSections(
    sections: DropdownMenuSection[], column: number, pluginSections: Map<string, DropdownMenuSection>,
  ): MenuSection[] {
    const context: DropdownMenuSectionContext = { hot: this.hot, column, close: () => this.close() };
    const resolved: MenuSection[] = [];

    sections.forEach((section) => {
      const title = String((typeof section.title === 'function' ? section.title() : section.title) ?? '');

      if (title.trim() === '') {
        warnOnce(this.hot, `dropdownMenu.section:empty-title:${section.key}`,
          'The `title` function of a section of the `dropdownMenu` list returned an empty text. The title names ' +
          `the group for assistive technology, so the section is left out of the column menu (key: "${section.key}").`);

        return;
      }

      const { isTitleHidden, className } = section as DropdownMenuSection & MenuSection;

      resolved.push({
        key: section.key,
        title,
        render: (element: HTMLElement) => section.render(element, context),
        // Read only for a section a plugin added: the public section has neither.
        ...(pluginSections.get(section.key) === section ? { isTitleHidden, className } : {}),
      });
    });

    return resolved;
  }

  /**
   * Returns the list the setting declares: the setting itself when it is an array or a function, or its `items`.
   *
   * @param {unknown} settings The `dropdownMenu` setting.
   * @returns {unknown}
   */
  #readDeclaredList(settings: unknown): unknown {
    if (Array.isArray(settings) || typeof settings === 'function') {
      return settings;
    }

    return typeof settings === 'object' && settings !== null ? (settings as DropdownMenuSettings).items : null;
  }

  /**
   * Calls a list given as a function. A result that is no array is reported once and read as an empty list.
   *
   * @param {Function} listFunction The function form of the list.
   * @param {number} column The visual column the menu is built for.
   * @returns {DropdownMenuEntry[]}
   */
  #callListFunction(listFunction: Function, column: number): DropdownMenuEntry[] {
    const list = listFunction({ hot: this.hot, column } satisfies DropdownMenuContext) as unknown;

    if (Array.isArray(list)) {
      return list as DropdownMenuEntry[];
    }

    warnOnce(this.hot, 'dropdownMenu.list:not-an-array',
      'A `dropdownMenu` list given as a function must return an array of entries. The column menu shows no items.');

    return [];
  }

  /**
   * Tells whether an entry of the list is a section: an object with a `render` function. A menu item takes a
   * `renderer`, never a `render`.
   *
   * @param {unknown} entry The entry.
   * @returns {boolean}
   */
  #isSectionEntry(entry: unknown): entry is DropdownMenuSection {
    return typeof entry === 'object' && entry !== null &&
      typeof (entry as Record<string, unknown>).render === 'function';
  }

  /**
   * Tells whether an entry of the list is a separator: the `'---------'` string, or an object with that `name`
   * (`DropdownMenu.SEPARATOR`).
   *
   * @param {unknown} entry The entry.
   * @returns {boolean}
   */
  #isSeparatorEntry(entry: unknown): boolean {
    return entry === SEPARATOR ||
      (typeof entry === 'object' && entry !== null && (entry as Record<string, unknown>).name === SEPARATOR);
  }

  /**
   * Tells whether an entry a listener of `afterDropdownMenuDefaultOptions` pushed is a section. Until 20.0 a
   * `render` property meant nothing on an item there, so an entry that also carries a `name`, a `callback`, or a
   * `renderer` stays an item.
   *
   * @param {unknown} entry The entry.
   * @returns {boolean}
   */
  #isPluginSectionEntry(entry: unknown): entry is DropdownMenuSection {
    return this.#isSectionEntry(entry) &&
      !['name', 'callback', 'renderer'].some(key => hasOwnProperty(entry, key));
  }

  /**
   * Tells whether a plugin's section has nothing to show for this build. Its `hidden` function is called with the
   * grid as `this`, as the `hidden` function of an item is.
   *
   * @param {DropdownMenuSection} section The section.
   * @returns {boolean}
   */
  #isSectionHidden(section: DropdownMenuSection): boolean {
    const { hidden } = section as DropdownMenuSection & { hidden?: unknown };

    return typeof hidden === 'function' && hidden.call(this.hot) === true;
  }

  /**
   * Warns, once per grid and key, about an item of the object form of `items` stored under the key of a plugin's
   * section. That key places the section, so the item is not drawn. A value that only places the section (`true`,
   * an empty object, or the key as a string) does not warn.
   *
   * A key a section retired places that section too, so the properties of an item stored under it (a 19.x
   * `hidden` or `name`) are ignored, and that warns as well.
   *
   * @param {object} keyedItems The object form of `items`.
   * @param {Map<string, DropdownMenuSection>} pluginSections The sections the plugins added, by key.
   * @param {Map<string, DropdownMenuSection>} retiredKeys The keys the sections retired, mapped to their section.
   */
  #warnAboutItemsUnderSectionKeys(
    keyedItems: Record<string, unknown>, pluginSections: Map<string, DropdownMenuSection>,
    retiredKeys: Map<string, DropdownMenuSection>,
  ) {
    const isTakenKey = (name: string) => pluginSections.has(name) || retiredKeys.has(name);

    Object.entries(keyedItems).forEach(([key, value]) => {
      // A string value names another item. Under a key that places a section, that item is dropped with the key.
      if (typeof value === 'string') {
        if (isTakenKey(key) && value !== key && !isTakenKey(value)) {
          warnOnce(this.hot, `dropdownMenu.section-key-taken:${key}`,
            `The "${key}" key of the \`dropdownMenu\` items places a section, so the "${value}" item stored ` +
            'under it is not drawn. Store the item under another key.');
        }

        return;
      }

      if (typeof value !== 'object' || value === null || Object.keys(value).length === 0) {
        return;
      }

      const retiredBy = retiredKeys.get(key);

      if (pluginSections.has(key)) {
        warnOnce(this.hot, `dropdownMenu.section-key-taken:${key}`,
          `The "${key}" key of the \`dropdownMenu\` items places a section, so the item stored under it is not ` +
          'drawn. Store the item under another key.');

      } else if (retiredBy) {
        warnOnce(this.hot, `dropdownMenu.retired-key-item:${key}`,
          `The "${key}" key of the \`dropdownMenu\` items is deprecated and places the "${retiredBy.key}" section, ` +
          'so the properties of the item stored under it, such as `hidden` and `name`, are ignored.');
      }
    });
  }

  /**
   * Maps the keys the plugins' sections retire to their section: keys that named menu items until a section
   * replaced them. In a list the setting declares, such a key places its section, as the section's own key does,
   * without the menu's warning about an unknown key: the plugin that retired the key warns about it. A list given
   * as a function is not read by the plugin, so there the key is reported like any key that names no item.
   *
   * @param {Map<string, DropdownMenuSection>} pluginSections The sections the plugins added, by key.
   * @returns {Map<string, DropdownMenuSection>}
   */
  #collectRetiredKeys(pluginSections: Map<string, DropdownMenuSection>): Map<string, DropdownMenuSection> {
    const retiredKeys = new Map<string, DropdownMenuSection>();

    if (this.#isListFunction) {
      return retiredKeys;
    }

    pluginSections.forEach((section) => {
      const { retiredKeys: keys } = section as DropdownMenuSection & { retiredKeys?: unknown };

      if (Array.isArray(keys)) {
        keys.forEach(key => retiredKeys.set(String(key), section));
      }
    });

    return retiredKeys;
  }

  /**
   * Tells whether a section can be drawn: it needs a non-empty string `key` and a `title`, which names its group.
   * A section that cannot is left out with a warning, once per grid and key.
   *
   * @param {DropdownMenuSection} section The section.
   * @returns {boolean}
   */
  #isValidSection(section: DropdownMenuSection): boolean {
    const hasKey = typeof section.key === 'string' && section.key !== '';
    const hasTitle = typeof section.title === 'function' ||
      (typeof section.title === 'string' && section.title.trim() !== '');

    if (hasKey && hasTitle) {
      return true;
    }

    warnOnce(this.hot, `dropdownMenu.section:${hasKey ? `no-title:${section.key}` : 'no-key'}`,
      'A section of the `dropdownMenu` list needs a non-empty string `key` and a `title` (a non-empty string, or ' +
      'a function that returns one): the title names the group for assistive technology. ' +
      `The section is left out of the column menu${hasKey ? ` (key: "${section.key}")` : ''}.`);

    return false;
  }

  /**
   * Reports, once per grid and section, a section listed before a menu item. Sections are drawn below the items,
   * so the list should end with them.
   *
   * @param {DropdownMenuSection} section The section listed before an item.
   * @param {string} [listedName] The key the list placed the section with, when it is a key the section retired.
   */
  #warnAboutSectionOrder(section: DropdownMenuSection, listedName?: string) {
    const subject = listedName && listedName !== section.key
      ? `The "${listedName}" entry of the \`dropdownMenu\` list places the "${section.key}" section, which`
      : `The "${section.key}" section of the \`dropdownMenu\` list`;

    warnOnce(this.hot, `dropdownMenu.section-order:${section.key}`,
      `${subject} stands before a menu item. Sections are drawn below the items of the column menu, so list them ` +
      'after the items.');
  }

  /**
   * Executes context menu command.
   *
   * The `executeCommand()` method works only for selected cells.
   *
   * When no cells are selected, `executeCommand()` doesn't do anything.
   *
   * You can execute the predefined commands that the default `dropdownMenu` items register:
   *  * `'col_left'` - Insert column left
   *  * `'col_right'` - Insert column right
   *  * `'clear_column'` - Clear selected column (works only for selected columns, for example after `selectColumns()`)
   *  * `'remove_col'` - Remove column
   *  * `'make_read_only'` - Make cell read only
   *  * `'alignment:left'` - Alignment to the left
   *  * `'alignment:top'` - Alignment to the top
   *  * `'alignment:right'` - Alignment to the right
   *  * `'alignment:bottom'` - Alignment to the bottom
   *  * `'alignment:middle'` - Alignment to the middle
   *  * `'alignment:center'` - Alignment to the center (justify).
   *
   * Any other predefined command, such as `'undo'` or `'redo'`, works only when you list it in
   * the [`dropdownMenu`](@/api/options.md#dropdownmenu) option. Running a command that the menu doesn't register
   * throws an error.
   *
   * Or you can execute command registered in settings where `key` is your command name.
   *
   * @param {string} commandName Command name to execute.
   * @param {*} params Additional parameters passed to the command executor.
   * @fires Hooks#afterDropdownMenuDefaultOptions
   * @fires Hooks#beforeDropdownMenuSetItems
   */
  executeCommand(commandName: string, ...params: unknown[]): void {
    // Commands are registered when the item list is built, which happens on open. A command
    // contributed by a plugin that was enabled since the last build is not registered yet, so an
    // unknown name earns a rebuild.
    //
    // Only an unknown one: rebuilding on every call would fire both item hooks per command, which
    // a listener would see as noise. And never while the menu is open — it was just built, and a
    // rebuild would swap the items out from under the click that is running this command.
    // A command can also be registered under a key that itself contains a colon, so both names
    // count as known here. `hasCommand()` is the boolean form of the resolution rule `execute()`
    // applies, and asking it keeps the two from drifting apart. Testing only the primary name
    // would rebuild the list on every colon-keyed command, which is exactly the per-call hook
    // noise this check exists to avoid.
    // A list given as a function is the exception: it is built again for the column selected now, so a command
    // it registered for another column runs only when the list for this one still holds it.
    const isBuildStale = this.#isListFunction || !this.commandExecutor.hasCommand(commandName);

    if (isBuildStale && (!this.menu || this.menu.isClosed())) {
      this.prepareMenuItems();
    }

    this.commandExecutor.execute(commandName, ...params);
  }

  /**
   * Turns on / off listening on dropdown menu.
   *
   * @private
   * @param {boolean} listen Turn on listening when value is set to true, otherwise turn it off.
   */
  setListening(listen = true) {
    if (listen) {
      this.menu?.listen();
    } else {
      this.menu?.unlisten();
    }
  }

  /**
   * Add custom shortcuts to the provided menu instance.
   *
   * @param {Menu} menuInstance The menu instance.
   */
  #addCustomShortcuts(menuInstance: Menu) {
    menuInstance
      .getKeyboardShortcutsCtrl()
      ?.addCustomShortcuts([{
        keys: [['Control/Meta', 'A']],
        callback: () => false,
      }]);
  }

  /**
   * Table click listener.
   *
   * @private
   * @param {Event} event The mouse event object.
   */
  #onTableClick(event: Event) {
    // By ancestor, not by the target's own class, and the BUTTON is what is measured and walked
    // up from: a theme `icons` renderer may put markup with its own pointer events inside the
    // button's icon, and the press then targets that markup (`#onBeforeOnCellMouseDown` matches
    // the same way).
    const button = eventTargetEl(event)!.closest<HTMLElement>(`.${BUTTON_CLASS_NAME}`);

    if (button) {
      const offset = getDocumentOffsetByElement(this.menu?.container ?? this.hot.rootElement, this.hot.rootDocument);
      const buttonRect = this.#getButtonRect(button);
      const th = button.closest('th');
      const cellCoords = th ? this.hot.getCoords(th) : null;
      const visualColumn = cellCoords?.col ?? null;
      const headerRowIndex = cellCoords?.row ?? -1;

      event.stopPropagation();
      this.#isButtonClicked = false;

      this.open({
        left: buttonRect.left + offset.left,
        top: buttonRect.bottom + offset.top,
      }, {
        left: buttonRect.width,
        right: 0,
        above: this.#getAboveOffset(button, buttonRect.bottom),
        below: 3,
      }, visualColumn === null ? undefined : () => {
        const headerCell = this.hot.getCell(headerRowIndex, visualColumn, true);
        const button = headerCell?.querySelector(`.${BUTTON_CLASS_NAME}`);

        return button ? getRectInViewportOf(button, this.menu?.container ?? this.hot.rootElement) : null;
      });
    }
  }

  /**
   * Returns the `above` offset that keeps a menu flipped above its header button clear of the button.
   *
   * The menu is placed against a point (the icon's bottom edge, or the inner bottom of a rowspanned
   * header), and a menu that flips ends at that point plus this offset. Without it the menu ended at the
   * icon's bottom edge, inside the button, and covered the button a press needs to close it. The
   * offset moves the menu's bottom edge to `MENU_ABOVE_BUTTON_GAP` pixels above the button's top edge.
   * A menu that then has no room above is clamped to the viewport's top by the positioner.
   *
   * @param {HTMLElement} button The change-type button element.
   * @param {number} cursorTop The top of the point the menu is placed against, in viewport coordinates.
   * @returns {number}
   */
  #getAboveOffset(button: HTMLElement, cursorTop: number): number {
    return button.getBoundingClientRect().top - MENU_ABOVE_BUTTON_GAP - cursorTop;
  }

  /**
   * Returns the bounding rect of the button's ignoring the hit area box.
   *
   * @param {HTMLElement} button The change-type button element.
   * @returns {{ top: number, left: number, right: number, bottom: number, width: number, height: number }}
   */
  #getButtonRect(button: HTMLElement) {
    // The glyph is a real `<i class="ht-icon ht-icon-menu">` child of the button
    // (`syncIcon(this.hot, button, BUTTON_ICON_CLASS_NAME, 'menu')` above), not a `::before` pseudo-element -
    // measure its own box directly. Falls back to the button's own rect when the icon is missing
    // (a theme config that maps the `menu` slot to nothing renders no `<i>` at all).
    const icon = button.querySelector('.ht-icon');
    const rect = (icon ?? button).getBoundingClientRect();

    return {
      top: rect.top,
      left: rect.left,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    };
  }

  /**
   * On after get column header listener.
   *
   * The header cell is reused between renders and core strips every `aria-*` attribute off it each
   * time, while the button survives. So `aria-haspopup="menu"` is set again on every call while the
   * plugin is on, not only when the button is created.
   *
   * @private
   * @param {number} col Visual column index.
   * @param {HTMLTableCellElement} TH Header's TH element.
   */
  #onAfterGetColHeader = (col: number, TH: HTMLTableCellElement) => {
    const existingButton = TH.querySelector(`.${BUTTON_CLASS_NAME}`);

    // A header is reused between renders, and a `nestedHeaders` change moves the previous bottom
    // level up, so a button is removed from every level it no longer belongs to.
    if (!this.enabled || col < 0 || this.hot.view.isColumnHeaderCorner(TH) || !isBottomMostColumnHeader(TH)) {
      if (existingButton) {
        const container = existingButton.parentNode;

        container?.removeChild(existingButton);

        if (isHTMLElement(container)) {
          removeClass(container, HEADER_WITH_BUTTON_CLASS_NAME);
        }
      }

      return;
    }

    // Plugin enabled and buttons already exists, return.
    if (existingButton) {
      // The container's class list is rebuilt on every header render (see `TableView`), while the
      // button element itself survives - so the marker has to be re-applied here, not only where
      // the button is created.
      if (isHTMLElement(existingButton.parentNode)) {
        addClass(existingButton.parentNode, HEADER_WITH_BUTTON_CLASS_NAME);
      }

      // The button survives too, so its icon must follow a runtime `icons` remap or theme switch
      // here as well - `syncIcon()` re-applies the mapping only when the theme's icons revision
      // moved, so on an ordinary redraw this is one class check per header.
      syncIcon(this.hot, existingButton as HTMLElement, BUTTON_ICON_CLASS_NAME, 'menu');

      if (this.hot.getSettings().ariaTags) {
        setAttribute(TH, [
          A11Y_HASPOPUP('menu'),
        ]);
      }

      return;
    }

    const button = this.hot.rootDocument.createElement('button');

    button.className = BUTTON_CLASS_NAME;
    button.type = 'button';
    button.tabIndex = -1;
    syncIcon(this.hot, button, BUTTON_ICON_CLASS_NAME, 'menu');

    if (this.hot.getSettings().ariaTags) {
      setAttribute(button, [
        A11Y_HIDDEN(),
        A11Y_LABEL(' '),
      ]);

      setAttribute(TH, [
        A11Y_HASPOPUP('menu'),
      ]);
    }

    // prevent page reload on button click
    button.onclick = function() {
      return false;
    };

    const relativeContainer = TH.firstChild as Element | null;

    if (!relativeContainer) {
      return;
    }

    const colHeaderSpan = relativeContainer.querySelector('.colHeader');

    if (colHeaderSpan) {
      relativeContainer.insertBefore(button, colHeaderSpan.nextSibling);
    } else {
      relativeContainer.appendChild(button);
    }

    if (isHTMLElement(relativeContainer)) {
      addClass(relativeContainer, HEADER_WITH_BUTTON_CLASS_NAME);
    }
  };

  /**
   * On menu after open listener.
   *
   * @private
   * @fires Hooks#afterDropdownMenuShow
   */
  #onMenuAfterOpen() {
    this.hot.runHooks('afterDropdownMenuShow', this);

    this.#addCustomShortcuts(this.menu!);
  }

  /**
   * Listener for the `afterSubmenuOpen` hook.
   *
   * @private
   * @param {Menu} subMenuInstance The opened sub menu instance.
   */
  #onSubMenuAfterOpen(subMenuInstance: Menu) {
    this.#addCustomShortcuts(subMenuInstance);
  }

  /**
   * On menu after close listener.
   *
   * @private
   * @fires Hooks#afterDropdownMenuHide
   */
  #onMenuAfterClose() {
    this.hot.listen();
    // Before the hook, so a listener of `afterDropdownMenuHide` finds the focus on the cell, not on the body.
    returnFocusToGrid(this.hot, this.menu?.container);
    this.hot.runHooks('afterDropdownMenuHide', this);
  }

  /**
   * Hook allows blocking horizontal scroll when the menu is opened by clicking on
   * the column header button. This prevents from scrolling the viewport (jump effect) when
   * the button is clicked.
   *
   * @param {number} visualColumn Visual column index.
   * @returns {number | null}
   */
  #onBeforeViewportScrollHorizontally = (visualColumn: number) => {
    return this.#isButtonClicked ? null : visualColumn;
  };

  /**
   * Blocks the viewport scroll of a selection made while the button is pressed. The press selects
   * the column, and its scroll strategy then scrolls the grid AND the browser window to the header
   * (`scrollViewportThenWindow()`). `beforeViewportScrollHorizontally` vetoes the grid step only, so a
   * header the window cut moved the window before `mouseup`, the button left the pointer, and the
   * click that should open the menu landed beside it.
   *
   * @param {number} fromRow Selection start row visual index.
   * @param {number} fromColumn Selection start column visual index.
   * @param {number} toRow Selection end row visual index.
   * @param {number} toColumn Selection end column visual index.
   * @param {object} preventScrolling Object with `value` property. If `true`, the viewport scroll will be prevented.
   */
  #onAfterSelection = (
    fromRow: number, fromColumn: number, toRow: number, toColumn: number,
    preventScrolling: { value: boolean }
  ) => {
    if (this.#isButtonClicked) {
      preventScrolling.value = true;
    }
  };

  /**
   * Hook sets the internal flag when the press lands on the button, and clears it for any other
   * press.
   *
   * @param {MouseEvent} event The mouse event object.
   */
  #onBeforeOnCellMouseDown = (event: MouseEvent) => {
    // By ancestor, not by the target's own class: the button hosts a real icon element whose
    // markup a theme `icons` renderer may extend, and the press may then target that markup.
    this.#isButtonClicked = eventTargetEl(event)!.closest(`.${BUTTON_CLASS_NAME}`) !== null;
  };

  /**
   * Hook clears the internal flag once the grid has handled the press, so a drag that starts on the
   * button, or a selection made after it, scrolls as usual.
   */
  #onAfterOnCellMouseDown = () => {
    this.#isButtonClicked = false;
  };

  /**
   * Clears the internal flag when a press ends anywhere on the page. A fallback for a press whose
   * `afterOnCellMouseDown` did not run (a `beforeOnCellMouseDown` listener stopped it): a flag left
   * set would block the scroll of every later selection, keyboard included.
   */
  #onDocumentMouseUp = () => {
    this.#isButtonClicked = false;
  };

  /**
   * Destroys the plugin instance.
   */
  destroy() {
    this.close();

    if (this.menu) {
      this.menu.destroy();
    }
    super.destroy();
  }
}

(DropdownMenu as unknown as Record<string, object>).SEPARATOR = {
  name: SEPARATOR
};
