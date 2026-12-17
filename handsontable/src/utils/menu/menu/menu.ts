import type { HotInstance } from '../../../core/types';
import type { GridSettings } from '../../../core/settings';
import type { MenuItemConfig } from '../types';
import { Positioner } from './positioner';
import { createMenuNavigator } from './navigator';
import { refreshFocusCatchers } from '../../../focusManager/scopeManager';
import { createKeyboardShortcutsCtrl } from './shortcuts';
import { linkKeyDownSource } from '../../../shortcuts/keyDownState';
import { SEPARATOR, NO_ITEMS, predefinedItems } from './../predefinedItems';
import {
  filterSeparators,
  hasSubMenu,
  isItemHidden,
  normalizeSelection,
  isItemSubMenu,
  isItemDisabled,
  isItemSeparator,
  returnFocusToGrid,
} from './utils';
import { getRectInViewportOf } from '../utils';
import EventManager from '../../../eventManager';
import { createPopupFollower } from '../../ui/popup/follower';
import type { PopupFollower } from '../../ui/popup/follower';
import { isInsidePopupAnchoredIn } from '../../ui/popup/marker';
import { arrayEach, arrayFilter, arrayReduce } from '../../../helpers/array';
import { isWindowsOS, isMobileOrIpadOS } from '../../../helpers/browser';
import {
  addClass,
  empty,
  eventTargetEl,
  getDeepActiveElement,
  isChildOf,
  isHTMLElement,
  isVisible,
  getParentWindow,
  hasClass,
  setAttribute,
  outerHeight,
  removeClass,
} from '../../../helpers/dom/element';
import { hasTouchList, isRightClick } from '../../../helpers/dom/event';
import { debounce } from '../../../helpers/function';
import { isDefined } from '../../../helpers/mixed';
import { mixin } from '../../../helpers/object';
import localHooks from '../../../mixins/localHooks';
import { createMenuItemRenderer } from './menuItemRenderer';
import { getTabbableSectionElements, mountMenuSections } from './sections';
import type { MenuSection, MountedMenuSections } from './sections';
import { markOwnTablesAsPresentational, removeOwnHoldersTabIndex } from '../../a11yNestedGrid';
import {
  A11Y_EXPANDED,
  A11Y_LABEL,
  A11Y_MENU,
  A11Y_TABINDEX,
} from '../../../helpers/a11y';

const MIN_WIDTH = 215;
/**
 * How long a hover has to rest on a menu row before a sub-menu opens, switches or closes.
 * Opening and closing use the same delay on purpose: the sub-menu is drawn beside the
 * parent, so reaching it means crossing the rows below the anchor, and an instant close
 * would kill the sub-menu mid-move (DEV-66).
 */
const SUB_MENU_HOVER_DELAY = 300;
/**
 * The elements a custom item renderer can put in a row that act on a tap's `click`, so the menu
 * leaves that tap's mouse events to the browser.
 */
const TAP_ACTIVATED_CONTROLS = 'a[href], button, input, select, textarea, label';
/**
 * The shortcuts context of the sections, under the menu's own (`menu:sections`).
 */
const SECTIONS_SHORTCUTS_CONTEXT = 'sections';
/**
 * Marks the container of a menu that shows sections, for the stylesheet.
 */
const SECTIONS_ATTRIBUTE = 'data-ht-sections';

/**
 * Type guard that checks whether the provided value has a readable `name` property.
 *
 * @param {unknown} value Value to inspect.
 * @returns {boolean} `true` when the value is an object with a `name` property.
 */
function hasName(value: unknown): value is { name: unknown } {
  return typeof value === 'object' && value !== null && 'name' in value;
}

/**
 * Returns the current bounding rectangle of the element the menu is anchored to,
 * or `null` when the anchor is not rendered anymore (scrolled out of the viewport).
 */
export type MenuAnchorRectProvider = () => DOMRect | null;

/**
 * The arguments of a `setPosition()` call and the anchor's rectangle at that time.
 */
interface LastMenuPosition {
  coords: Event | DOMRect | Record<string, unknown>;
  anchorRectProvider: MenuAnchorRectProvider | null;
  anchorRect: DOMRect | null;
  scroll: { x: number; y: number };
}

/**
 * The open menus whose anchor sits inside another menu (the Filters condition list, under its select in the
 * column menu), per grid. They watch no reflow of their own: the menu they sit in hands its moves down to
 * them, after it moved (`Menu#onAnchorMoved()`).
 */
// eslint-disable-next-line no-use-before-define
const OPEN_MENUS_ANCHORED_IN_MENUS = new WeakMap<object, Set<Menu>>();

interface MenuOptions {
  // eslint-disable-next-line no-use-before-define
  parent: Menu | null;
  name: string | null;
  ariaLabel: string | (() => string) | null;
  className: string;
  keepInViewport: boolean;
  scrollInViewport: boolean;
  standalone: boolean;
  anchoredInMenu: boolean;
  minWidth: number;
  container: HTMLElement;
  sections: (() => MenuSection[]) | null;
  itemsAriaLabel: string | (() => string) | null;
}

/**
 * @typedef MenuOptions
 * @property {Menu} [parent=null] Instance of {@link Menu}.
 * @property {string} [name=null] Name of the menu.
 * @property {string|Function} [ariaLabel=null] The accessible name of the menu, or a function that returns it. A
 * function is called each time the menu opens, so the name follows the current language. With no name the menu
 * writes no `aria-label`, and a caller that labels the container itself keeps its label.
 * @property {string} [className=''] Custom class name.
 * @property {boolean} [keepInViewport=true] Determine if should be kept in viewport.
 * @property {boolean} [scrollInViewport=false] For a menu that opens under its own anchor and is not kept in the
 * viewport by `keepInViewport` (the Filters condition list): moves it up when its bottom would lie below the
 * viewport, and caps a menu taller than the viewport to it so it scrolls inside itself, on a desktop browser as
 * well. The menus that rely on the window scroll leave it off.
 * @property {boolean} [standalone] Enabling closing menu when clicked element is not belongs to menu itself.
 * @property {boolean} [anchoredInMenu=false] For a menu with no `parent` whose anchor is an element inside another
 * open menu (the Filters condition list): it watches no reflow itself, and the top-level menu it sits in moves
 * it after moving itself.
 * @property {number} [minWidth=MIN_WIDTH] The minimum width.
 * @property {HTMLElement} [container] The container.
 * @property {Function} [sections=null] Returns the sections to draw beside the items for one open (`MenuSection` in
 * `sections.ts`). Called on each open, after the items are filtered. While a section shows, the menu grid is built
 * in an element of its own inside the container, the container is a `group` named by `ariaLabel`, and the items'
 * `menu` is named by `itemsAriaLabel`.
 * @property {string|Function} [itemsAriaLabel=null] The accessible name of the items while a section shows, or a
 * function that returns it.
 */

/**
 * Where a menu is in its open/close cycle: `closed` -> `opening` -> `opened` -> `closing` -> `closed`.
 */
type MenuLifecycle = 'closed' | 'opening' | 'opened' | 'closing';

/**
 * @private
 * @class Menu
 */
export class Menu {
  /**
   * The Handsontable instance.
   *
   * @type {Core}
   */
  declare hot: HotInstance;
  /**
   * The Menu options.
   *
   * @type {object}
   */
  declare options: MenuOptions;
  /**
   * @type {EventManager}
   */
  declare eventManager: EventManager;
  /**
   * The Menu container element.
   *
   * @type {HTMLElement}
   */
  declare container: HTMLElement;
  /**
   * @type {Positioner}
   */
  declare positioner: Positioner;
  /**
   * The instance of the Handsontable that is used as a menu.
   *
   * @type {Core}
   */
  hotMenu: HotInstance | null = null;
  /**
   * The collection of the Handsontable instances that are used as sub-menus.
   *
   * @type {object}
   */
  hotSubMenus: Record<string, Menu> = {};
  /**
   * If the menu acts as the sub-menu then this property contains the reference to the parent menu.
   *
   * @type {Menu}
   */
  declare parentMenu: Menu | null;
  /**
   * The menu items entries.
   *
   * @type {object[]}
   */
  menuItems: Record<string, unknown>[] | null = null;
  /**
   * @type {boolean}
   */
  origOutsideClickDeselects: GridSettings['outsideClickDeselects'] = undefined;
  /**
   * Registers a local hook listener scoped to this instance. Provided by the `localHooks` mixin.
   */
  declare addLocalHook: (key: string, callback: Function) => object;
  /**
   * Executes all local hook listeners registered under the given name. Provided by the `localHooks` mixin.
   */
  declare runLocalHooks: (key: string, ...args: unknown[]) => void;
  /**
   * Removes all local hook listeners and returns this instance. Provided by the `localHooks` mixin.
   */
  declare clearLocalHooks: () => object;
  /**
   * The controller module that allows modifying the menu item selection positions.
   *
   * @type {Paginator}
   */
  #navigator: ReturnType<typeof createMenuNavigator> | null = null;
  /**
   * The controller module that allows extending the keyboard shortcuts for the menu.
   *
   * @type {KeyboardShortcutsMenuController}
   */
  #shortcutsCtrl: ReturnType<typeof createKeyboardShortcutsCtrl> | null = null;
  /**
   * Where the menu is in its open/close cycle. `isOpened()` and `isClosed()` read this and nothing
   * else - never `hotMenu`, which is assigned partway through opening and cleared partway through
   * closing, so it said "open" about a menu that could not be driven yet (DEV-41).
   *
   * @type {string}
   */
  #lifecycle: MenuLifecycle = 'closed';
  /**
   * Removes the link that makes a key the menu's grid handles count as a key of the host grid
   * (`linkKeyDownSource()`), set while the menu's grid exists.
   */
  #unlinkKeyDownSource: () => void = () => {};
  /**
   * Set by `destroy()`. A build already in flight stops instead of finishing into a menu that
   * nothing holds any more.
   */
  #isDestroyed = false;
  /**
   * The host grid's theme hook. Kept so `destroy()` can take it off the grid again - a sub-menu is
   * built and destroyed on every hover, and each one adds its own.
   */
  #onAfterSetTheme: (themeName: string, firstRun: boolean) => void;
  /**
   * The border width of the table used in the menu.
   *
   * @type {number}
   */
  #tableBorderWidth: number | undefined;
  /**
   * Provides the current anchor rectangle for scroll-follow repositioning, or `null`
   * when the anchor is no longer rendered. Set through `setPosition()`.
   *
   * @type {Function|null}
   */
  #anchorRectProvider: MenuAnchorRectProvider | null = null;
  /**
   * The arguments of the last `setPosition()` call, kept so that the menu can be placed again when a
   * change of its content changes the height the viewport cap leaves it. `null` until the menu is
   * placed, and again once it closes.
   *
   * @type {object|null}
   */
  #lastPosition: LastMenuPosition | null = null;
  /**
   * The height the viewport cap gave the menu's holder, or `null` while the menu is not capped.
   *
   * @type {number|null}
   */
  #cappedHolderHeight: number | null = null;
  /**
   * Position baseline captured when the menu is positioned: the offset between the
   * menu's document coordinates and its anchor (or the grid root when no anchor
   * provider is available). Used to keep the menu attached while outside elements scroll.
   *
   * @type {object|null}
   */
  #scrollFollowBaseline: { offsetLeft: number; offsetTop: number } | null = null;
  /**
   * When `true`, `afterOnCellMouseOver` ignores the hover instead of opening/closing a
   * sub-menu. Armed for a couple of animation frames right after `#followAnchor` moves
   * the menu: repositioning a menu item out from under a stationary mouse cursor makes
   * the browser recompute `:hover` and fire `mouseout`/`mouseover` on the next frame(s)
   * with NO real pointer movement involved — left unguarded, that spurious hover would
   * toggle sub-menus as if the user had moved the mouse (#12719).
   *
   * @type {boolean}
   */
  #suppressHoverSubMenuToggle = false;
  /**
   * The identifier of the latest pending animation frame request that lifts
   * `#suppressHoverSubMenuToggle`, so a new repositioning can cancel and re-arm the
   * window instead of having it cut short by an earlier one (continuous scrolling
   * repositions the menu on every scroll event).
   *
   * @type {number|null}
   */
  #suppressHoverSubMenuToggleFrameId: number | null = null;
  /**
   * The pending hover-driven sub-menu switch. While a sub-menu is open, hovering another
   * row schedules the switch instead of performing it at once, so the pointer can travel
   * across those rows on its way to the open sub-menu without killing it (DEV-66).
   *
   * @type {number|null}
   */
  #subMenuSwitchTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The debounced hover-driven sub-menu open, kept as a field so it can be canceled when
   * the pointer leaves the menu. Assigned in `open()`.
   *
   * @type {Function|null}
   */
  #delayedOpenSubMenu: (((...args: unknown[]) => unknown) & { cancel: () => void }) | null = null;
  /**
   * The sections resolved for the current open. Empty while the menu shows its items only.
   *
   * @type {MenuSection[]}
   */
  #sections: MenuSection[] = [];
  /**
   * The panel of the sections drawn for the current open, and the cleanups their `render()` returned.
   *
   * @type {MountedMenuSections|null}
   */
  #mountedSections: MountedMenuSections | null = null;
  /**
   * Whether the keyboard is in the sections (their shortcuts context is active), not in the items.
   *
   * @type {boolean}
   */
  #keyboardInSections = false;
  /**
   * The row of the item the pointer moved over last while the keyboard was in the sections, or `-1`.
   */
  #hoveredRowInSections = -1;
  /**
   * The row of the item the last `mouseover` named, or `-1` once the pointer is off that cell. It counts as
   * pointed at only once a `mousemove` follows.
   */
  #rowUnderPointer = -1;
  /**
   * The `role` and the `aria-label` the container had before the sections wrote theirs, or `null` while the
   * sections wrote none.
   */
  #containerAriaBeforeSections: { role: string | null; label: string | null } | null = null;
  /**
   * The item row that was highlighted when the focus went to the sections, so a Tab back to the items
   * highlights it again. `-1` for none.
   *
   * @type {number}
   */
  #lastItemRow = -1;
  /**
   * Asked before a Tab past either end of the sections leaves them. A handler that moves the focus
   * itself returns `true`. The Filters panel uses it to keep its own controls in the Tab order.
   */
  #sectionsExitHandler: ((backward: boolean) => boolean) | null = null;
  /**
   * The follower that keeps the menu at its anchor while a document scrolls. Its listeners
   * are added in `open()` (not in the constructor) so that they
   * fire in menu OPEN order: a menu whose anchor lives inside another menu's container
   * (a sub-menu, or the filters condition select menu inside the dropdown menu) always
   * opens after that menu, so its `#followAnchor` runs after the anchor has been moved.
   * Construction order gives no such guarantee — e.g. `updateSettings` recreates the
   * dropdown menu while the condition select menu is long-lived (#13168).
   *
   * @type {PopupFollower}
   */
  #follower: PopupFollower;

  /**
   * Getter for the table border width.
   * This getter retrieves the border width of the table used in the menu.
   *
   * @returns {number} The border width of the table in pixels.
   */
  get tableBorderWidth() {
    if (this.#tableBorderWidth === undefined && this.hotMenu) {
      this.#tableBorderWidth = parseInt(this.hotMenu.rootWindow
        .getComputedStyle(this.hotMenu.view._wt.wtTable.TABLE).borderWidth, 10);
    }

    return this.#tableBorderWidth;
  }

  /**
   * @param {Core} hotInstance Handsontable instance.
   * @param {MenuOptions} [options] Menu options.
   */
  constructor(hotInstance: HotInstance, options?: Partial<MenuOptions>) {
    this.hot = hotInstance;
    this.options = {
      parent: null,
      name: null,
      ariaLabel: null,
      className: '',
      keepInViewport: true,
      scrollInViewport: false,
      standalone: false,
      anchoredInMenu: false,
      minWidth: MIN_WIDTH,
      container: this.hot.rootPortalElement,
      sections: null,
      itemsAriaLabel: null,
      ...options,
    };
    this.container = this.createContainer(this.options.name);
    this.positioner = new Positioner(this.options.keepInViewport, this.options.scrollInViewport);
    this.parentMenu = this.options.parent || null;

    this.eventManager = new EventManager(this);
    // No resize listener: a resize that leaves the grid where it was on the page leaves the menu where it opened. A
    // resize, or a window scroll, that moves the grid on the page reaches the menu through the anchor observer below.
    this.#follower = createPopupFollower({
      hot: this.hot,
      eventManager: this.eventManager,
      onScroll: event => this.onDocumentScroll(event),
      // A reflow that moves the grid moves every anchor in it (a cell, a header button), so the grid's root is
      // the box to watch. A submenu does not watch it: its anchor is a row of its parent menu, which has to move
      // first, so the parent hands the move down (`onAnchorMoved()`). Two observers on the same root deliver in
      // no order a menu can rely on, and a submenu that ran first found its anchor where it had been.
      onAnchorMove: {
        anchor: () => (this.isSubMenu() || this.options.anchoredInMenu ? null : this.hot.rootElement),
        onMove: () => this.onAnchorMoved(),
      },
      scrollInsideGrid: 'report',
      frames: 'ancestors',
    });

    this.registerEvents();

    if (this.isSubMenu()) {
      this.addLocalHook('afterSelectionChange',
        (...args: unknown[]) => this.parentMenu!.runLocalHooks('afterSelectionChange', ...args));
    }

    this.#onAfterSetTheme = (themeName: string, firstRun: boolean) => {
      if (this.options.container !== this.hot.rootPortalElement) {
        const menuContainer = this.options.container;

        removeClass(menuContainer, /ht-theme-.*/g);
        addClass(menuContainer, themeName);
      }

      if (!firstRun) {
        this.close();
      }
    };

    this.hot.addHook('afterSetTheme', this.#onAfterSetTheme);
  }

  /**
   * Register event listeners.
   *
   * @private
   */
  registerEvents() {
    let frame: Window | null = this.hot.rootWindow;

    while (frame) {
      this.eventManager.addEventListener(frame.document, 'mousedown', event => this.onDocumentMouseDown(event));
      this.eventManager.addEventListener(frame.document, 'touchstart', event => this.onDocumentMouseDown(event));
      this.eventManager.addEventListener(frame.document, 'contextmenu', event => this.onDocumentContextMenu(event));

      frame = getParentWindow(frame);
    }

    // Once the pointer is off the menu, no row is being hovered any more, so neither a
    // pending open nor a pending switch reflects what the user is doing. This also covers
    // the sub-menu items that hang BELOW the parent menu: reaching them means leaving the
    // menu and crossing the grid, and without this the switch armed by the last crossed
    // row would still fire and close the sub-menu (DEV-66). A sub-menu container is a
    // SIBLING of this one in the portal, not a descendant, so moving into a sub-menu leaves
    // this container and cancels here too — nothing extra is needed on the sub-menu itself.
    // A pointer that really moved over the menu. A browser also dispatches `mouseover` with no movement when a
    // menu is laid out under a resting pointer (#12719), and WebKit does it under load on a pointer that never
    // entered the page; only a hover that follows a `mousemove` counts as the user pointing at an item.
    this.eventManager.addEventListener(this.container, 'mousemove', (event: Event) => {
      const isOverItems = this.isOpened() && this.#getItemsElement().contains(event.target as Node);

      // The `mouseover` of a real move comes before its `mousemove`, so the row is kept there and counted here.
      if (this.#keyboardInSections && isOverItems && this.#rowUnderPointer >= 0) {
        this.#hoveredRowInSections = this.#rowUnderPointer;
      }
    });
    // `mouseleave` (not `mouseout`) on purpose — `mouseout` also fires when moving between
    // rows inside the menu, which is exactly when the timers must survive.
    this.eventManager.addEventListener(this.container, 'mouseleave', () => {
      // Repositioning the menu under a stationary cursor makes the browser recompute `:hover`
      // and dispatch pointer events with no real movement involved (#12719) — the same reason
      // the two hover guards above exist. A scroll that slides the menu out from under the
      // pointer must not cancel a sub-menu the user is still waiting for.
      if (this.#suppressHoverSubMenuToggle) {
        return;
      }

      this.#clearHoverSubMenuTimers();
    });
  }

  /**
   * Set array of objects which defines menu items.
   *
   * @param {Array} menuItems Menu items to display.
   */
  setMenuItems(menuItems: Record<string, unknown>[]) {
    this.menuItems = menuItems;
  }

  /**
   * Gets the controller object that allows modifying the the menu item selection.
   *
   * @returns {Paginator | undefined}
   */
  getNavigator() {
    return this.#navigator;
  }

  /**
   * Gets the controller object that allows extending the keyboard shortcuts of the menu.
   *
   * @returns {KeyboardShortcutsMenuController | undefined}
   */
  getKeyboardShortcutsCtrl() {
    return this.#shortcutsCtrl;
  }

  /**
   * Returns currently selected menu item. Returns `null` if no item was selected.
   *
   * @returns {object|null}
   */
  getSelectedItem(): Record<string, unknown> | null {
    if (!this.hasSelectedItem()) {
      return null;
    }

    const rowIndex = this.hotMenu!.getSelectedActive()![0];

    return this.#getSourceDataAtRow<Record<string, unknown>>(rowIndex);
  }

  /**
   * Returns the position (row index) of the menu item identified by the provided `key` within the
   * currently rendered menu. Before rendering, `filterSeparators()` and the hidden-item filter run
   * over `menuItems`, so the rendered list can differ from the raw `menuItems` collection - callers
   * that need an index matching the rendered rows must use this method instead of reading
   * `menuItems` directly. Falls back to `menuItems` when the menu has not been rendered yet.
   *
   * @param {string} key The menu item key to look up.
   * @returns {number} The item row index, or `-1` when the item is not found.
   */
  getItemPositionByKey(key: string): number {
    const items = (this.hotMenu?.getSourceData() ?? this.menuItems ?? []) as unknown as { key?: string }[];

    return items.findIndex(item => item.key === key);
  }

  /**
   * Returns the source data at the provided row index typed as `T`.
   *
   * @param {number} row Row index.
   * @returns {T | null} The source data entry or `null` when the row is not available.
   */
  #getSourceDataAtRow<T extends Record<string, unknown>>(row: number): T | null {
    const data = this.hotMenu?.getSourceDataAtRow(row);

    return data ? data as T : null;
  }

  /**
   * Checks if the menu has selected (highlighted) any item from the menu list.
   *
   * @returns {boolean}
   */
  hasSelectedItem() {
    return Array.isArray(this.hotMenu!.getSelectedActive());
  }

  /**
   * Check if menu is using as sub-menu.
   *
   * @returns {boolean}
   */
  isSubMenu() {
    return this.parentMenu !== null;
  }

  /**
   * Open menu.
   *
   * Does nothing unless the menu is closed. Called while it is open, or re-entered from an item
   * callback while it is opening or from a hook while it is closing, it would build a second menu
   * grid over the first.
   *
   * @fires Hooks#beforeContextMenuShow
   * @fires Hooks#afterContextMenuShow
   */
  open() {
    if (!this.isClosed()) {
      return;
    }

    this.#lifecycle = 'opening';

    try {
      this.#open();
    } finally {
      // `#open()` sets `opened` in one place only, once the menu can be driven. Every other exit -
      // the empty-items return, a throw from an item callback or from the menu grid, or anything
      // added later - arrives here still `opening`, so the menu cannot be left claiming to be open.
      if (this.#lifecycle === 'opening') {
        this.#lifecycle = 'closed';
      }
    }
  }

  /**
   * Builds and shows the menu. Only {@link Menu#open} calls this; it owns the lifecycle around it.
   */
  #open() {
    this.runLocalHooks('beforeOpen');

    this.#delayedOpenSubMenu = debounce(
      (...args: unknown[]) => this.openSubMenu(args[0] as number),
      SUB_MENU_HOVER_DELAY,
    );
    const minWidthOfMenu = (Number(this.options.minWidth) || MIN_WIDTH);
    let noItemsDefined = false;

    let filteredItems = arrayFilter<Record<string, unknown>>(this.menuItems!, (item) => {
      if (item.key === NO_ITEMS) {
        noItemsDefined = true;
      }

      return isItemHidden(item, this.hot);
    });
    // Resolving the sections runs the owner's code (which to show, their titles), like the item filter above.
    const sections = this.options.sections?.() ?? [];

    // A menu that shows a section is not empty with no items: it shows the sections alone.
    if (filteredItems.length < 1 && !noItemsDefined && sections.length === 0) {
      filteredItems.push(predefinedItems()[NO_ITEMS]);

    } else if (filteredItems.length === 0 && sections.length === 0) {
      return;
    }

    // Filtering the items ran application code too - each item's `hidden()` - and it can destroy this
    // menu, by switching the plugin off, replacing its settings, or destroying the grid. Checked
    // before the settings below are built, because building them reads the host grid, which throws
    // once that grid is gone. Nothing has been acquired yet, so there is nothing to release either.
    if (this.#isDestroyed) {
      return;
    }

    filteredItems = filterSeparators(filteredItems);
    this.#sections = sections;

    let shouldAutoCloseMenu = false;

    const settings = {
      data: filteredItems,
      colHeaders: false,
      autoColumnSize: true,
      autoWrapRow: false,
      modifyColWidth(width: number) {
        if (isDefined(width) && width < minWidthOfMenu) {
          return minWidthOfMenu;
        }

        return width;
      },
      autoRowSize: false,
      readOnly: true,
      editor: false,
      copyPaste: false,
      hiddenRows: true,
      maxCols: 1,
      columns: [{
        data: 'name',
        renderer: createMenuItemRenderer(this.hot),
      }],
      renderAllRows: true,
      fragmentSelection: false,
      outsideClickDeselects: false,
      disableVisualSelection: 'area',
      layoutDirection: this.hot.isRtl() ? 'rtl' : 'ltr',
      ariaTags: false,
      themeName: this.hot.getCurrentThemeName(),
      // A `uiContainer` can put the menu in another document; inject there exactly when the host injected.
      injectCoreCss: this.hot.stylesHandler.isCoreCssInjectionEnabled(),
      modifyRowHeight: (rowHeight: number, visualRowIndex: number) => {
        const item = this.#getSourceDataAtRow<MenuItemConfig>(visualRowIndex);

        return item && item.name === SEPARATOR ? 1 : rowHeight;
      },
      beforeRefreshDimensions: () => false,
      beforeOnCellMouseOver: (event: MouseEvent, coords: { row: number; col: number }) => {
        // See the matching guard in `afterOnCellMouseOver` below — keeps the keyboard
        // (PageUp/PageDown) page-cursor base row from silently drifting to whatever row
        // the spurious hover lands on.
        if (this.#suppressHoverSubMenuToggle) {
          return;
        }

        this.#navigator!.setPageCursorAt(coords.row);

        this.#rowUnderPointer = coords.row;
      },
      beforeOnCellMouseOut: () => {
        this.#rowUnderPointer = -1;
      },
      afterOnCellMouseOver: (event: MouseEvent, coords: { row: number; col: number }) => {
        // Dropped, not deferred: a genuine hover that lands on a new row while this
        // window is armed gets no submenu toggle at all — the user has to cross another
        // row boundary (a fresh `mouseover`) for the hover to register. Rare in practice
        // (the window is 2 frames) and preferable to replaying a possibly-stale coords.row
        // once the window closes.
        if (this.#suppressHoverSubMenuToggle) {
          return;
        }

        if (this.isAllSubMenusClosed()) {
          // The two timers are alternatives, never both in flight: a switch left armed by an
          // earlier hover would fire after this open and replace the sub-menu the pointer is
          // resting on.
          this.#clearSubMenuSwitchTimer();
          this.#delayedOpenSubMenu!(coords.row);

          return;
        }

        // Back on the row whose sub-menu is open — drop any pending switch. Without this the
        // hover would close and immediately recreate the sub-menu the pointer is already heading
        // for, which reads as a flash.
        // Asked of the sub-menu itself rather than of a remembered row index: `hotSubMenus` keeps
        // its entry after Escape or ArrowLeft (those call `close()` on the sub-menu, not
        // `closeSubMenu()` here), so a remembered index would still name this row and the early
        // return would leave the anchor permanently unresponsive to the mouse. `isOpened()` is
        // false there, so the hover falls through to the switch below, which reopens it.
        if (this.#isSubMenuOpenAtRow(coords.row)) {
          this.#clearSubMenuSwitchTimer();

          return;
        }

        this.#scheduleSubMenuSwitch(coords.row);
      },
      afterOnCellContextMenu: (event: MouseEvent) => {
        event.preventDefault();

        // On the Windows platform, the "contextmenu" is triggered after the "mouseup" so that's
        // why the closing menu is here. (#6507#issuecomment-582392301).
        if (isWindowsOS() && shouldAutoCloseMenu && this.hasSelectedItem()) {
          this.close(true);
        }
      },
      afterSelection: (
        row: number, column: number, row2: number, column2: number, preventScrolling: { value: boolean }
      ) => {
        // do not scroll the viewport when mouse clicks on partially visible menu item
        if (this.hotMenu!.view.isMouseDown()) {
          preventScrolling.value = true;
        }

        // A press on an item while the keyboard was in the sections: the items answer the keys again.
        if (this.#keyboardInSections) {
          this.#keyboardInSections = false;
          this.#shortcutsCtrl?.listen();
        }

        this.runLocalHooks('afterSelectionChange', this.getSelectedItem());
      },
      beforeOnCellMouseUp: (event: MouseEvent) => {
        shouldAutoCloseMenu = false;

        if (this.hasSelectedItem() && !this.#isPressOnFocusedControl(event)) {
          shouldAutoCloseMenu = !this.isCommandPassive(this.getSelectedItem()!);

          if (shouldAutoCloseMenu) {
            this.#endTapBeforeCommand(event);
          }

          this.executeCommand(event);
        }
      },
      afterOnCellMouseUp: (event: MouseEvent) => {
        // If the code runs on the other platform than Windows, the "mouseup" is triggered
        // after the "contextmenu". So then "mouseup" closes the menu. Otherwise, the closing
        // menu responsibility is forwarded to "afterOnCellContextMenu" callback (#6507#issuecomment-582392301).
        if ((!isWindowsOS() || !isRightClick(event)) && shouldAutoCloseMenu && this.hasSelectedItem()) {
          // The timeout is necessary only for mobile devices. For desktop, the click event that is fired
          // right after the mouseup event gets the event element target the same as the mouseup event.
          // For mobile devices, the click event is triggered with native delay (~300ms), so when the mouseup
          // event hides the tapped element, the click event grabs the element below. As a result, the filter
          // by condition menu is closed and immediately open on tapping the "None" item.
          if (isMobileOrIpadOS()) {
            this.hot._registerTimeout(() => this.close(true), 325);
          } else {
            this.close(true);
          }
        }
      },
      afterUnlisten: () => {
        // Restore menu focus, fix for `this.instance.unlisten();` call in the tableView.js@260 file.
        // This prevents losing table responsiveness for keyboard events when filter select menu is closed (#6497).
        if (!this.hasSelectedItem() && this.isOpened()) {
          this.hotMenu!.listen();
        }
      },
    };

    // Everything this menu takes hold of is acquired from here on, and `#rollbackFailedOpen()`
    // releases all of it on a throw: the HOST grid's `outsideClickDeselects`, the visible container,
    // the document scroll listeners and the menu grid. Acquiring anything above this line leaks it
    // instead, because `close()` bails unless the menu is open. Painting the items runs application
    // code again - `name()`, `disabled()`, `checked()` and `ariaLabel()` - and the menu still cannot
    // be stranded "open" (DEV-41): that is set only at the commit point below.
    try {
      this.origOutsideClickDeselects = this.hot.getSettings().outsideClickDeselects;
      this.hot.getSettings().outsideClickDeselects = false;

      // Shown only once the item list is settled. Above this line the menu can still bail - the
      // empty-items return, or a throw from an item's own `hidden()` callback inside the filter -
      // and either used to leave an empty, themed box sitting over the page. It still has to happen
      // before `hotMenu.init()` below, because `updateMenuDimensions()` measures the rendered rows
      // and a `display: none` container measures as zero.
      this.container.removeAttribute('style');
      this.container.style.display = 'block';

      // Registered per-open (and after the empty-items early return, which would leak
      // them) so that scroll listeners fire in menu open order — a menu anchored inside
      // another menu then always repositions AFTER its anchor was moved.
      this.#follower.start();

      if (this.options.anchoredInMenu) {
        if (!OPEN_MENUS_ANCHORED_IN_MENUS.has(this.hot)) {
          OPEN_MENUS_ANCHORED_IN_MENUS.set(this.hot, new Set());
        }

        OPEN_MENUS_ANCHORED_IN_MENUS.get(this.hot)!.add(this);
      }

      this.hotMenu = new (
        this.hot.constructor as new (element: HTMLElement, settings: object) => HotInstance
      )(this.container, settings);
      // The highlighted item holds the DOM focus, and `aria-selected` is not supported on a menu item
      // role, so the menu grid writes no attribute on its selected cells. Set before `init()`, so the
      // first draw already reads the empty list.
      this.hotMenu.selection.highlight.setCellAttributes([]);
      this.hotMenu.addHook('afterInit', () => this.onAfterInit());
      this.hotMenu.init();
      this.#unlinkKeyDownSource = linkKeyDownSource(
        this.hot.getShortcutManager(), this.hotMenu.getShortcutManager(),
      );

      this.#navigator = createMenuNavigator(this.hotMenu as unknown as Record<string, Function>);
      this.#shortcutsCtrl = createKeyboardShortcutsCtrl(this);
      this.#shortcutsCtrl.listen();
      this.#mountSections();
    } catch (error) {
      this.#rollbackFailedOpen();

      // The menu is consistent again, but the caller's own bug still has to reach them.
      throw error;
    }

    // Painting the grid above ran application code once more, and it can destroy this menu the same
    // way. Committing now would leave a menu that reports itself open, holds the keyboard and keeps
    // the host grid's `outsideClickDeselects` switched off, with nothing left that could close it.
    if (this.#isDestroyed) {
      this.#rollbackFailedOpen();

      return;
    }

    // The commit point. From here the menu grid, the navigator and the keyboard controller all
    // exist - exactly what `isOpened()` promises its callers.
    this.#lifecycle = 'opened';

    this.focus();

    if (this.isSubMenu()) {
      this.addLocalHook('afterOpen', () => this.parentMenu!.runLocalHooks('afterSubmenuOpen', this));
    }

    this.runLocalHooks('afterOpen', this);
  }

  /**
   * Releases what {@link Menu#open} acquired before it failed partway through.
   *
   * This is resource cleanup, not what keeps the menu from being stranded "open" - the lifecycle in
   * `open()` guarantees that on its own - so a release missed here leaks instead of breaking the
   * page. Still mirror every new side effect of `#open()` in it. No sub-menu or hover timer exists
   * yet and `setPosition()` has not run, but the container is visible and the document scroll
   * listeners are registered, and `close()` cannot undo either, because it bails unless the menu
   * is open.
   *
   * `afterClose` IS fired, even though `afterOpen` never was. The callers have already announced
   * the menu: `DropdownMenu#open()` runs `beforeDropdownMenuShow` and `ContextMenu#open()` runs
   * `beforeContextMenuShow` before reaching here, so staying silent would leave an application
   * that tracks the documented before/after pair stuck in the "menu showing" state for good. The
   * three listeners on this hook only restore focus and emit the matching `*Hide` hook, which is
   * exactly what a failed open needs. They find the menu closed, as they do after `close()`.
   */
  #rollbackFailedOpen() {
    const menuGrid = this.hotMenu;
    // Taken before the reset, which forgets them: the sections drawn before the open failed still have their
    // cleanups to run, and the panel has its listeners to remove.
    const mountedSections = this.#mountedSections;

    // First, and it must stay throw-free: the menu is back to `closed` before anything else is
    // tried, and a throw here would skip the release below and escape as the caller's error.
    this.#resetToClosed();

    try {
      try {
        this.#unmountSections(mountedSections);
      } finally {
        menuGrid?.destroy();
      }

      this.runLocalHooks('afterClose');
    } catch {
      // Dropped on purpose. `open()` rethrows the error that started this rollback, and that one is
      // the application's own bug. A second failure here - a grid that cannot tear down after a
      // failed init, or a throwing `after*Hide` listener - would replace it, and the real cause
      // would never reach the caller or Sentry.
    }
  }

  /**
   * Close menu.
   *
   * @param {boolean} [closeParent=false] If `true` try to close parent menu if exists.
   */
  close(closeParent = false) {
    if (!this.isOpened()) {
      return;
    }

    if (closeParent && this.isSubMenu()) {
      this.parentMenu!.close();

    } else {
      // Set before the teardown, which runs sub-menu and grid hooks: a `close()` or `open()`
      // re-entered from one of them finds a menu neither open nor closed, and does nothing.
      this.#lifecycle = 'closing';

      let sectionsCleanupError: { error: unknown } | null = null;

      try {
        // Safe because `isOpened()` passed: `opened` is set only after the navigator exists.
        this.#navigator!.clear();
        this.closeAllSubMenus();

        try {
          this.#unmountSections();
        } catch (error) {
          // A cleanup that throws must not leave the menu grid and its document listeners behind, nor skip
          // what follows the teardown: `afterClose` hands the keyboard back to the grid and runs the owner's
          // hide hook. The error is thrown again once all of it has run.
          sectionsCleanupError = { error };
        }

        this.hotMenu!.destroy();
      } finally {
        // The menu's own state returns to `closed` whatever happened above, so it can never be
        // stranded mid-transition - that is the DEV-41 fix. Every line in the `try` runs
        // application code (clearing the navigator deselects through the grid's hooks, sub-menu
        // teardown destroys grids), and an error from it propagates, exactly as it does everywhere
        // else in the grid.
        this.#resetToClosed();
      }

      this.runLocalHooks('afterClose');
      this.#returnToParentMenu();

      if (!this.hot.isDestroyed) {
        refreshFocusCatchers(this.hot);
      }

      if (sectionsCleanupError) {
        throw sectionsCleanupError.error;
      }
    }
  }

  /**
   * Returns the menu's own state to closed once its grid is gone. Plain resets only, so it runs to
   * the end even when the teardown before it threw.
   */
  #resetToClosed() {
    this.#unlinkKeyDownSource();
    this.#unlinkKeyDownSource = () => {};
    this.hotMenu = null;
    this.#lifecycle = 'closed';
    this.container.style.display = 'none';
    // Emptied rather than assumed empty. A teardown that threw before `hotMenu.destroy()` leaves
    // the old grid's DOM behind, and the next open would build a second grid on top of it.
    empty(this.container);
    this.#anchorRectProvider = null;
    this.#lastPosition = null;
    this.#cappedHolderHeight = null;
    this.#scrollFollowBaseline = null;
    this.#sections = [];
    this.#mountedSections = null;
    this.#keyboardInSections = false;
    this.#lastItemRow = -1;
    this.#rowUnderPointer = -1;
    this.#hoveredRowInSections = -1;

    this.container.removeAttribute(SECTIONS_ATTRIBUTE);

    // The group role and its name are the sections' own: the container gets back what it had before they were
    // written. A container the sections wrote nothing on (`ariaTags` off) is left alone, so a role or a name its
    // owner gave it stays.
    if (this.#containerAriaBeforeSections) {
      const { role, label } = this.#containerAriaBeforeSections;

      this.#containerAriaBeforeSections = null;
      this.#restoreContainerAttribute('role', role);
      this.#restoreContainerAttribute('aria-label', label);
    }

    this.#follower.stop();
    OPEN_MENUS_ANCHORED_IN_MENUS.get(this.hot)?.delete(this);

    if (this.#suppressHoverSubMenuToggleFrameId !== null) {
      this.hot.rootWindow.cancelAnimationFrame(this.#suppressHoverSubMenuToggleFrameId);
      this.#suppressHoverSubMenuToggleFrameId = null;
    }

    this.#suppressHoverSubMenuToggle = false;
    // A timer that outlives the menu would call `openSubMenu` on a destroyed `hotMenu`.
    this.#clearHoverSubMenuTimers();

    // Skipped once the host is gone: its methods throw by then, and there is no setting left to
    // restore. Without the guard this reset throws on the way out of a failed open, and that error
    // replaces the application's own - the one `open()` exists to rethrow. `destroy()` guards the
    // host the same way.
    if (!this.hot.isDestroyed) {
      this.hot.getSettings().outsideClickDeselects = this.origOutsideClickDeselects;
    }
  }

  /**
   * After a sub-menu closes, marks its anchor row collapsed and hands the keyboard and the browser
   * focus back to the parent menu. Does nothing for a top-level menu.
   */
  #returnToParentMenu() {
    if (!this.isSubMenu()) {
      return;
    }

    if (this.hot.getSettings().ariaTags) {
      const selection = this.parentMenu!.hotMenu!.getSelectedActive();

      if (selection) {
        const cell = this.parentMenu!.hotMenu!.getCell(selection[0], 0);

        if (cell) {
          setAttribute(cell, [
            A11Y_EXPANDED(false),
          ]);
        }
      }
    }

    const parentGrid = this.parentMenu!.hotMenu!;

    parentGrid.listen();
    // The sub-menu's grid took the focused cell with it; the anchor row's cell gets it back.
    returnFocusToGrid(parentGrid, this.container);
  }

  /**
   * Schedules a hover-driven sub-menu switch for the given row, replacing any pending one.
   * The switch is what closes the currently open sub-menu, so delaying it is what lets the
   * pointer cross the rows between the anchor and the sub-menu (DEV-66).
   *
   * @param {number} row Row index the pointer is hovering.
   */
  #scheduleSubMenuSwitch(row: number) {
    // Both timers, for the same reason the open path clears the switch: they are alternatives.
    this.#clearHoverSubMenuTimers();

    // `_registerTimeout` so the handle is cleared if the grid is destroyed with the menu open.
    // It is the convention here, and the cost is known: a fired handle leaves `hot.timeouts`, but a
    // canceled one stays, so hovering across menu rows adds one each time. They are integers on an
    // array freed with the instance. The alternative (a generation token and a timer that fires and
    // no-ops) trades that for more state and a callback that still runs.
    this.#subMenuSwitchTimer = this.hot._registerTimeout(() => {
      this.#subMenuSwitchTimer = null;
      this.openSubMenu(row);
    }, SUB_MENU_HOVER_DELAY) as ReturnType<typeof setTimeout>;
  }

  /**
   * Whether the row's own sub-menu is currently open on screen.
   *
   * Read from the sub-menu rather than from a remembered row index, because `hotSubMenus` holds
   * an entry until something destroys it and the Escape and ArrowLeft shortcuts close a sub-menu
   * without going through `closeSubMenu()`. A remembered index would go on naming a row whose
   * sub-menu is already gone.
   *
   * @param {number} row Row index to test.
   * @returns {boolean}
   */
  #isSubMenuOpenAtRow(row: number) {
    const key = this.#getSourceDataAtRow<MenuItemConfig>(row)?.key;

    return !!key && !!this.hotSubMenus[key]?.isOpened();
  }

  /**
   * Drops a pending sub-menu switch, leaving the open sub-menu as it is.
   */
  #clearSubMenuSwitchTimer() {
    if (this.#subMenuSwitchTimer !== null) {
      clearTimeout(this.#subMenuSwitchTimer);
      this.#subMenuSwitchTimer = null;
    }
  }

  /**
   * Drops both hover timers. Called when the pointer leaves the menu and when it enters an
   * open sub-menu — in both cases the hover that armed them is no longer what the user is
   * doing, so neither an open nor a switch should still be on its way.
   */
  #clearHoverSubMenuTimers() {
    this.#clearSubMenuSwitchTimer();
    this.#delayedOpenSubMenu?.cancel();
  }

  /**
   * Open sub menu at the provided row index.
   *
   * @param {number} row Row index.
   * @returns {Menu|boolean} Returns created menu or `false` if no one menu was created.
   */
  openSubMenu(row: number) {
    if (!this.hotMenu) {
      return false;
    }

    // Opening a sub-menu — from the keyboard, or because a hover timer just fired — settles what
    // the hover timers were still deciding, so neither may outlive it. The keyboard is the case
    // that matters: hovering does not move the menu selection, so the pointer can be resting on
    // another row (with its switch armed) while ArrowRight or Enter opens the selected row's
    // sub-menu. Left armed, that switch fires 300ms later and tears down what the key just opened.
    this.#clearHoverSubMenuTimers();

    const cell = this.hotMenu.getCell(row, 0);

    this.closeAllSubMenus();

    if (!cell || !hasSubMenu(cell)) {
      return false;
    }

    const dataItem = this.#getSourceDataAtRow<MenuItemConfig>(row)!;
    const itemName = typeof dataItem.name === 'function' ? dataItem.name.call(this.hot) : dataItem.name;
    const subMenu = new Menu(this.hot, {
      parent: this,
      name: itemName,
      // A submenu is named by the item that opens it: by the text the item shows, because an item
      // name may hold markup.
      ariaLabel: cell.textContent?.trim() || itemName,
      className: this.options.className,
      keepInViewport: true,
      container: this.options.container,
    });

    subMenu.setMenuItems(dataItem.submenu!.items);

    try {
      subMenu.open();
      subMenu.setPosition(
        cell.getBoundingClientRect(),
        () => (cell.isConnected ? cell.getBoundingClientRect() : null),
      );
    } catch (error) {
      // `hotSubMenus` is only assigned below, so a sub-menu that throws while opening is
      // unreachable from `closeAllSubMenus()` and from `destroy()` - nothing would ever tear it
      // down, and its `document` listeners and portal container would outlive the grid. Every
      // hover that reaches the row tries again, so each attempt would leak another set.
      try {
        subMenu.destroy();
      } catch {
        // The open error below is the application's own bug; a failed teardown must not replace it.
      }

      throw error;
    }

    this.hotSubMenus[dataItem.key!] = subMenu;

    // Update the accessibility tags on the cell being the base for the submenu.
    if (this.hot.getSettings().ariaTags) {
      setAttribute(cell, [
        A11Y_EXPANDED(true)
      ]);
    }

    return subMenu;
  }

  /**
   * Close sub menu at row index.
   *
   * @param {number} row Row index.
   */
  closeSubMenu(row: number) {
    const dataItem = this.#getSourceDataAtRow<MenuItemConfig>(row)!;
    const menus = this.hotSubMenus[dataItem.key!];

    if (menus) {
      // The parent's own bookkeeping comes first: the sub-menu's teardown runs grid hooks and can
      // throw, and it must not leave a destroyed menu registered here.
      delete this.hotSubMenus[dataItem.key!];

      const cell = this.hotMenu!.getCell(row, 0);

      // Update the accessibility tags on the cell being the base for the submenu.
      if (cell && this.hot.getSettings().ariaTags) {
        setAttribute(cell, [
          A11Y_EXPANDED(false),
        ]);
      }

      menus.destroy();
    }
  }

  /**
   * Closes every open sub menu, and drops the hover timers that would open one or switch to one: with every
   * sub-menu closed on purpose, a hover armed before is no longer what the user does. A throw from one stops the
   * rest and reaches the caller, as every other teardown here does.
   */
  closeAllSubMenus() {
    this.#clearHoverSubMenuTimers();
    arrayEach(this.hotMenu!.getData(), (value: unknown, row: number) => {
      this.closeSubMenu(row);
    });
  }

  /**
   * Checks if all created and opened sub menus are closed.
   *
   * @returns {boolean}
   */
  isAllSubMenusClosed() {
    return Object.keys(this.hotSubMenus).length === 0;
  }

  /**
   * Focus the menu so all keyboard shortcuts become active.
   */
  focus() {
    if (!this.isOpened()) {
      return;
    }

    // A menu that shows its sections alone (no items) gives the focus to the first control of the sections.
    const itemsElement = this.#getItemsElement();

    if (itemsElement.hidden && this.enterSections(false)) {
      return;
    }

    this.#keyboardInSections = false;
    itemsElement.focus({
      preventScroll: true,
    });

    // With `ariaTags` off the items element has no `tabindex`, so it cannot take the focus. A control of the
    // sections must not keep it while the items answer the keys: Enter would then look like a press on that control.
    // The deep one: with the menu in a shadow root, the document reports the shadow host.
    const focused = getDeepActiveElement(this.container.ownerDocument);

    if (focused && this.#mountedSections?.element.contains(focused)) {
      (focused as HTMLElement).blur();
    }

    this.getKeyboardShortcutsCtrl()!.listen();
    this.hotMenu!.listen();
  }

  /**
   * Destroy instance.
   */
  destroy() {
    const menuContainerParentElement = this.container.parentNode;

    this.#isDestroyed = true;

    try {
      // A menu destroyed mid-build still owes its callers the other half of the pair: they ran
      // `before*Show` before `open()` reached here, and `close()` below is a no-op while the menu is
      // opening, so nothing else fires it. Without this the application stays in its "menu showing"
      // state for good, and never gets the focus back.
      if (this.#lifecycle === 'opening') {
        this.runLocalHooks('afterClose');
      }

      this.clearLocalHooks();
      this.close();
    } finally {
      // Released whatever happened above. These document listeners are what carried the DEV-41
      // crash onto the next page of an SPA, and the theme hook holds this menu on the host grid.
      if (!this.hot.isDestroyed) {
        this.hot.removeHook('afterSetTheme', this.#onAfterSetTheme);
      }

      this.parentMenu = null;
      this.eventManager.destroy();

      if (menuContainerParentElement) {
        menuContainerParentElement.removeChild(this.container);
      }
    }
  }

  /**
   * Checks if the menu is open and can be driven.
   *
   * `true` from the moment `open()` finishes building the menu - its grid, navigator and keyboard
   * controller all exist - until `close()` starts tearing it down. `false` while it is still being
   * built, which is when its items are first painted and their callbacks first run (DEV-41).
   *
   * @returns {boolean} Returns `true` if menu was opened.
   */
  isOpened() {
    return this.#lifecycle === 'opened';
  }

  /**
   * Checks if the menu is closed, with no menu grid in play.
   *
   * Not the opposite of {@link Menu#isOpened}: while the menu is opening or closing, both are
   * `false`. Ask this before starting another `open()`; ask `isOpened()` before driving the menu.
   *
   * @returns {boolean} Returns `true` if the menu is closed.
   */
  isClosed() {
    return this.#lifecycle === 'closed';
  }

  /**
   * Ends a tap that runs a command before the browser sends the tap's compatibility mouse events.
   *
   * On a touch screen the menu's grid answers `touchend` with its mouse-up handling, so a tap runs
   * the command from inside `touchend`. The browser then sends the same tap's `mousedown`, `mouseup`
   * and `click` to the menu, which is still open, and that `mousedown` moves the focus onto the menu's
   * cell. A command that put the focus somewhere (the sheets bar's Rename opens an input and focuses
   * it) lost it at once. Canceling the `touchend` is what tells the browser not to send them.
   *
   * A tap on a link or a form control that an item renders keeps its mouse events too: the browser
   * follows the link, or toggles and focuses the control, from the tap's `click`.
   *
   * Only a tap on an item that runs a command and closes the menu is ended this way. A passive row
   * (a Filters control with `isCommand: false`, a disabled item, a submenu parent, a separator) needs
   * the tap's mouse events: the Filters inputs, checkboxes and buttons react to the `click` and take
   * the focus from it, and a submenu opens from the tap's `mouseover`.
   *
   * @param {Event} event The event that ended the press on the item.
   */
  #endTapBeforeCommand(event: Event): void {
    if (event.type !== 'touchend' || !hasTouchList(event) || !event.cancelable) {
      return;
    }

    if (isHTMLElement(event.target) && event.target.closest(TAP_ACTIVATED_CONTROLS) !== null) {
      return;
    }

    event.preventDefault();
  }

  /**
   * Execute menu command.
   *
   * The `executeCommand()` method works only for selected cells.
   *
   * When no cells are selected, `executeCommand()` doesn't do anything.
   *
   * @param {Event} [event] The mouse event object.
   */
  executeCommand(event?: Event) {
    if (!this.isOpened() || !this.hasSelectedItem()) {
      return;
    }
    const selectedItem = this.getSelectedItem();

    this.runLocalHooks('select', selectedItem, event);

    if (this.isCommandPassive(selectedItem!)) {
      return;
    }

    const selRanges = this.hot.getSelectedRange();
    const normalizedSelection = selRanges ? normalizeSelection(selRanges) : [];

    this.runLocalHooks('executeCommand', selectedItem!.key, normalizedSelection, event);

    if (this.isSubMenu()) {
      this.parentMenu!.runLocalHooks('executeCommand', selectedItem!.key, normalizedSelection, event);
    }
  }

  /**
   * Checks if the passed command is passive or not. The command is passive when it's marked as
   * disabled, the descriptor object contains `isCommand` property set to `false`, command
   * is a separator, or the item is recognized as submenu. For passive items the menu is not
   * closed automatically after the user trigger the command through the UI.
   *
   * @param {object} commandDescriptor Selected menu item from the menu data source.
   * @returns {boolean}
   */
  isCommandPassive(commandDescriptor: Record<string, unknown>) {
    return commandDescriptor.isCommand === false ||
           isItemSeparator(commandDescriptor) ||
           isItemDisabled(commandDescriptor, this.hot) ||
           isItemSubMenu(commandDescriptor);
  }

  /**
   * Checks if a mouse event lands on the focused control of a menu item that the grid built itself
   * (a control marked with `data-hot-input`, such as the Filters condition select), or inside it. The
   * rendering engine does not select the cell for a press there, so the highlighted item is not the
   * one under the pointer, and a release must not run its command. A control a custom item renders
   * carries no such mark, so a press on it runs the item's command, as it always did.
   *
   * @param {Event} event The mouse event.
   * @returns {boolean}
   */
  #isPressOnFocusedControl(event: Event): boolean {
    const target = eventTargetEl(event);
    const focused = target ? getDeepActiveElement(target.ownerDocument) : null;

    return !!target && isHTMLElement(focused) && 'hotInput' in focused.dataset && focused.contains(target);
  }

  /**
   * Set offset menu position for specified area (`above`, `below`, `left` or `right`).
   *
   * @param {string} area Specified area name (`above`, `below`, `left` or `right`).
   * @param {number} offset Offset value.
   */
  setOffset(area: string, offset: number = 0) {
    this.positioner.setOffset(area, offset);
  }

  /**
   * Set menu position based on dom event or based on literal object.
   *
   * @param {Event|object} coords Event or literal Object with coordinates.
   * @param {Function} [anchorRectProvider] Returns the current anchor rectangle for
   * scroll-follow repositioning, or `null` when the anchor is no longer rendered.
   */
  setPosition(coords: Event | DOMRect | Record<string, unknown>, anchorRectProvider?: MenuAnchorRectProvider) {
    if (this.isSubMenu()) {
      this.positioner.setParentElement(this.parentMenu!.container);
    }

    this.positioner
      .setElement(this.container)
      .updatePosition(coords);

    this.#anchorRectProvider = anchorRectProvider ?? null;
    const view = this.container.ownerDocument.defaultView;

    this.#lastPosition = {
      coords,
      anchorRectProvider: this.#anchorRectProvider,
      anchorRect: this.#anchorRectProvider?.() ?? null,
      scroll: { x: view?.scrollX ?? 0, y: view?.scrollY ?? 0 },
    };
    this.#captureScrollFollowBaseline();
  }

  /**
   * Captures the offset between the menu's measured document position and its anchor's
   * (or the grid root element's, when no anchor provider is set). Both sides are
   * MEASURED rects — never `style.left/top`, which are not document coordinates when
   * the menu lives in a custom `uiContainer` with its own containing block. Both are read in the
   * viewport of the menu's document: an anchor provider returns its rect there (`getRectInViewportOf()`),
   * because a frame between the grid and the menu can move with a scroll. The offset
   * stays constant while outside elements scroll; repositioning restores it.
   */
  #captureScrollFollowBaseline() {
    const menuRect = this.container.getBoundingClientRect();
    const anchorRect = this.#anchorRectProvider?.() ?? getRectInViewportOf(this.hot.rootElement, this.container);

    this.#scrollFollowBaseline = {
      offsetLeft: menuRect.left - anchorRect.left,
      offsetTop: menuRect.top - anchorRect.top,
    };
  }

  /**
   * Updates the dimensions of the menu based on its content.
   * This method calculates the real height of the menu by summing up the heights of its items,
   * and adjusts the width and height of the menu's holder and hider elements accordingly. A menu taller
   * than the viewport is capped to it and scrolls in itself. The Filters plugin calls the method again
   * once the menu is open, when its content grows or shrinks, so a change of the cap places the menu again.
   */
  updateMenuDimensions() {
    const { wtTable } = this.hotMenu!.view._wt;
    const data = this.hotMenu!.getSettings().data;
    const hiderStyle = wtTable.hider.style;
    const holderStyle = wtTable.holder.style;
    const currentHiderWidth = parseInt(hiderStyle.width, 10);

    const realHeight = arrayReduce<unknown[] | object, number>(data ?? [],
      (accumulator, value, index) => {
        const itemCell = this.hotMenu!.getCell(index, 0);
        const currentRowHeight = itemCell ? outerHeight(itemCell) : 0;
        const isSeparator = hasName(value) && value.name === SEPARATOR;

        return accumulator + (isSeparator ? 1 : currentRowHeight);
      }, 0);

    holderStyle.width = `${currentHiderWidth}px`;
    holderStyle.height = `${realHeight}px`;

    // A cap from an earlier call is dropped here, so a menu that fits again carries no overflow style. Only a
    // capped menu is touched: Walkontable writes `overflow: visible` on the holder of an uncapped one, and
    // clearing it would hand the holder to the stylesheet's `overflow: auto` (scrollbars on a desktop menu).
    if (this.#cappedHolderHeight !== null) {
      holderStyle.overflowX = 'visible';
      holderStyle.overflowY = 'visible';
      holderStyle.overscrollBehavior = '';
      this.#releaseContainerCap();
    }

    hiderStyle.height = holderStyle.height;

    const cappedHeight = this.#capHeightToViewport(realHeight);
    const capChanged = cappedHeight !== this.#cappedHolderHeight;

    this.#cappedHolderHeight = cappedHeight;

    // The menu was placed for the height it had then. A different cap needs a new place (the vertical
    // clamp keeps the top edge, so a menu that grew would otherwise run past the bottom).
    if (capChanged && this.#lastPosition !== null) {
      this.#placeAgain(this.#lastPosition);
    }
  }

  /**
   * Places the menu again from the arguments of its last `setPosition()` call. The point it was placed at is
   * in viewport coordinates (a literal, or an event read at its `clientX` and `clientY`), and the positioner adds
   * the window's scroll offset when it reads one, so replaying it unchanged after the window scrolled would shift
   * the menu by that scroll. The point is moved by the distance the anchor travelled in the viewport meanwhile,
   * which keeps the menu next to its anchor; with no anchor to measure, by the distance the window scrolled, which
   * keeps the menu where it was on the page.
   *
   * @param {object} lastPosition The arguments of the last `setPosition()` call, the anchor's rectangle and the
   * window's scroll offset then.
   */
  #placeAgain({ coords, anchorRectProvider, anchorRect, scroll }: LastMenuPosition) {
    const currentRect = anchorRectProvider?.() ?? null;
    let point: { top: unknown; left: unknown; width: unknown; height: unknown };

    if (coords instanceof Event) {
      const { clientX, clientY } = coords as MouseEvent;
      const target = eventTargetEl(coords);

      point = { top: clientY, left: clientX, width: target?.clientWidth ?? 0, height: target?.clientHeight ?? 0 };
    } else {
      const literal = coords as Record<string, unknown>;

      point = { top: literal.top, left: literal.left, width: literal.width, height: literal.height };
    }

    let shiftX;
    let shiftY;

    if (currentRect !== null && anchorRect !== null) {
      shiftX = currentRect.left - anchorRect.left;
      shiftY = currentRect.top - anchorRect.top;
    } else {
      const view = this.container.ownerDocument.defaultView;

      shiftX = scroll.x - (view?.scrollX ?? 0);
      shiftY = scroll.y - (view?.scrollY ?? 0);
    }

    this.setPosition({
      top: Number.parseFloat(String(point.top)) + shiftY,
      left: Number.parseFloat(String(point.left)) + shiftX,
      height: point.height,
      width: point.width,
    }, anchorRectProvider ?? undefined);
  }

  /**
   * Caps the holder of a menu taller than the viewport to the viewport's height and lets it scroll in
   * itself. Without the cap the part of the menu below the viewport can be reached only by scrolling the
   * window, which a page that does not scroll (an app shell, a frame the size of its content) never does.
   * The hider keeps the height of the whole content, so the holder's scroll range covers every item. A
   * menu that fits is left as it was: no height change and no overflow style.
   *
   * On the first call it runs before `setPosition()`, which places the menu from the height this leaves. Only a
   * touch device and a menu with `scrollInViewport` get the cap.
   *
   * @param {number} contentHeight The summed height of the menu items.
   * @returns {number|null} The height given to the holder, or `null` when the menu fits and is not capped.
   */
  #capHeightToViewport(contentHeight: number): number | null {
    // A desktop browser reveals the rest of a tall menu by scrolling the window, and the keyboard shortcuts of
    // the menu rely on it. A touch device is where that scroll fails, so it gets the cap. A menu the positioner
    // does not keep in the viewport is placed where its anchor puts it, so a viewport-sized cap would still leave
    // its end outside: such a menu is capped only when it also asks to be moved into the viewport
    // (`scrollInViewport`, the Filters condition list), on a desktop browser as well.
    const capped = this.options.scrollInViewport || (isMobileOrIpadOS() && this.options.keepInViewport);

    if (!capped) {
      return null;
    }

    if (this.#mountedSections) {
      return this.#capContainerToViewport();
    }

    const { holder } = this.hotMenu!.view._wt.wtTable;
    const holderStyle = holder.style;
    const viewportHeight = this.container.ownerDocument.documentElement.clientHeight;
    // The border and the vertical padding of the menu box around the holder are measured, so that every theme's
    // tokens count. The holder's own height is subtracted, not the content's: a stylesheet can cap a holder below its content
    // (the sheets bar menu has a `max-height`), and the content height would then read as negative chrome. It is
    // the holder's USED `height` (what `style.height` takes), not its `offsetHeight`: the sheets bar menu gives
    // the content-box holder block padding, which sits outside `style.height` and so belongs to the chrome.
    const holderHeight = Number.parseFloat(this.container.ownerDocument.defaultView!.getComputedStyle(holder).height);
    const chromeHeight = this.container.offsetHeight - holderHeight;
    const maxHolderHeight = viewportHeight - chromeHeight;

    // A viewport that reports no height (a hidden frame) has no room to measure against, and a holder with no
    // used height (`auto` while it is not rendered) has no chrome to measure.
    if (viewportHeight <= 0 || !Number.isFinite(maxHolderHeight) || maxHolderHeight <= 0 ||
        contentHeight <= maxHolderHeight) {
      return null;
    }

    holderStyle.height = `${maxHolderHeight}px`;
    holderStyle.overflowY = 'auto';
    holderStyle.overflowX = 'hidden';
    // The end of the menu's scroll range must not hand the swipe on to the page, which would move the
    // open menu away from its anchor.
    holderStyle.overscrollBehavior = 'contain';
    // A scrollbar that takes room from the content must not clip the items' right edge.
    holderStyle.width = `${parseInt(holderStyle.width, 10) + (holder.offsetWidth - holder.clientWidth)}px`;

    return maxHolderHeight;
  }

  /**
   * Caps a menu that shows sections as a whole: the items and the sections scroll together in the container, so
   * neither is cut off and neither runs past the viewport. Capping the grid's holder alone, as a menu without
   * sections is capped, would count the sections as the menu's frame and leave them unscrollable.
   *
   * @returns {number|null} The height given to the container, or `null` when the menu fits and is not capped.
   */
  #capContainerToViewport(): number | null {
    const viewportHeight = this.container.ownerDocument.documentElement.clientHeight;
    const menuHeight = this.container.offsetHeight;

    if (viewportHeight <= 0 || menuHeight <= viewportHeight) {
      return null;
    }

    const containerStyle = this.container.style;
    const computed = this.container.ownerDocument.defaultView!.getComputedStyle(this.container);
    // `max-height` sizes the content box of a `content-box` container, so its padding and border are taken from
    // the viewport first, or they hang past the viewport's bottom edge. They are theme tokens, so they are read.
    const chromeHeight = computed.boxSizing === 'border-box' ? 0 : [
      computed.paddingTop, computed.paddingBottom, computed.borderTopWidth, computed.borderBottomWidth,
    ].reduce((sum, value) => sum + (Number.parseFloat(value) || 0), 0);
    const maxHeight = viewportHeight - chromeHeight;

    if (maxHeight <= 0) {
      return null;
    }

    containerStyle.maxHeight = `${maxHeight}px`;
    containerStyle.overflowY = 'auto';
    containerStyle.overflowX = 'hidden';
    containerStyle.overscrollBehavior = 'contain';

    return maxHeight;
  }

  /**
   * Drops the cap `#capContainerToViewport()` set, so a menu that fits again carries no cap style.
   */
  #releaseContainerCap() {
    const containerStyle = this.container.style;

    containerStyle.maxHeight = '';
    containerStyle.overflowY = '';
    containerStyle.overflowX = '';
    containerStyle.overscrollBehavior = '';
  }

  /**
   * Create container/wrapper for handsontable.
   *
   * @private
   * @param {string} [name] Class name.
   * @returns {HTMLElement}
   */
  createContainer(name: string | null = null): HTMLElement {
    const menuContainer = this.options.container;
    const doc = menuContainer.ownerDocument;
    let className: string | null = name;
    let container: HTMLElement | null = null;

    if (className) {
      className = className.replace(/[^A-Za-z0-9]/g, '_');
      className = `${this.options.className}Sub_${className}`;

      container = doc.querySelector<HTMLElement>(`.${this.options.className}.${className}`);
    }

    if (!container) {
      container = doc.createElement('div');

      addClass(container, `htMenu handsontable ${this.options.className}`);

      if (className) {
        addClass(container, className);
      }

      menuContainer.appendChild(container);
    }

    return container;
  }

  /**
   * On after init listener.
   *
   * @private
   */
  onAfterInit() {
    this.updateMenuDimensions();

    // Replace the default accessibility tags with the context menu's
    const itemsElement = this.#getItemsElement();

    // A menu that shows its sections alone has no items: the items' box stays out of the page and the tree.
    if (this.#sections.length > 0 && this.hotMenu!.countRows() === 0) {
      itemsElement.hidden = true;

      return;
    }

    if (this.hot.getSettings().ariaTags) {
      // While a section shows, the container is the group named by `ariaLabel` (`#mountSections()`), and the
      // `menu` role moves to the box of the items, with a name of its own, so the sections sit beside it.
      const ariaLabel = this.#sections.length > 0
        ? this.#resolveLabel(this.options.itemsAriaLabel)
        : this.#resolveAriaLabel();

      setAttribute(itemsElement, [
        A11Y_MENU(),
        A11Y_TABINDEX(-1),
        // Written only when the menu was given a name: a caller may label the container itself.
        ...(ariaLabel ? [A11Y_LABEL(ariaLabel)] : []),
      ]);

      this.#markOwnTablesAsPresentational();
    }
  }

  /**
   * Puts an attribute of the container back to the value it had, or removes it when it had none.
   *
   * @param {string} name The attribute's name.
   * @param {string|null} value The value to restore.
   */
  #restoreContainerAttribute(name: string, value: string | null) {
    if (value === null) {
      this.container.removeAttribute(name);
    } else {
      this.container.setAttribute(name, value);
    }
  }

  /**
   * Resolves the accessible name the menu was given through the `ariaLabel` option.
   *
   * @returns {string|null} The name, or `null` when the menu has none.
   */
  #resolveAriaLabel(): string | null {
    return this.#resolveLabel(this.options.ariaLabel);
  }

  /**
   * Resolves a name given as a string or as a function that returns one.
   *
   * @param {string|Function|null} label The name, or a function that returns it.
   * @returns {string|null} The name, or `null` for none.
   */
  #resolveLabel(label: string | (() => string) | null): string | null {
    const resolved: unknown = typeof label === 'function' ? label() : label;

    return typeof resolved === 'string' && resolved !== '' ? resolved : null;
  }

  /**
   * Returns the element that holds the menu's items: the grid's root, as it always was, or, while a section shows,
   * the master table's box inside it, so the sections drawn next to that box sit beside the `menu` role and not
   * inside it. The overlay clones of a menu grid hold no cells.
   *
   * @returns {HTMLElement}
   */
  #getItemsElement(): HTMLElement {
    const root = this.hotMenu!.rootElement;

    if (this.#sections.length === 0) {
      return root;
    }

    return root.querySelector<HTMLElement>(':scope > .ht_master') ?? root;
  }

  /**
   * Draws the sections resolved for this open after the menu grid, names the container as a group, and wires the
   * keyboard, the focus and the pointer of the sections. Runs inside `#open()`'s guard, so a `render()` that throws
   * rolls the open back.
   */
  #mountSections() {
    if (this.#sections.length === 0) {
      return;
    }

    const doc = this.container.ownerDocument;
    const mounted: MountedMenuSections = { element: doc.createElement('div'), cleanups: [] };

    this.#mountedSections = mounted;
    // The state the stylesheet reads: the menu's box moves from the grid to the container, around the sections too.
    this.container.setAttribute(SECTIONS_ATTRIBUTE, '');

    if (this.hot.getSettings().ariaTags) {
      const ariaLabel = this.#resolveAriaLabel();

      this.#containerAriaBeforeSections = {
        role: this.container.getAttribute('role'),
        label: this.container.getAttribute('aria-label'),
      };
      this.container.setAttribute('role', 'group');

      // A menu with no name of its own keeps the name its owner gave the container.
      if (ariaLabel) {
        this.container.setAttribute('aria-label', ariaLabel);
      }
    }

    mounted.cleanups.push(
      this.eventManager.addEventListener(mounted.element, 'focusin', () => this.#onSectionsFocusIn()),
      this.eventManager.addEventListener(mounted.element, 'mouseenter', () => this.#onSectionsPointerEnter()),
      // The container scrolls only while it is capped to the viewport. Its items then move under an open
      // sub-menu, which would stay where it was, as a scroll of a capped holder does in a menu with no section.
      this.eventManager.addEventListener(this.container, 'scroll', () => this.closeAllSubMenus()),
    );

    this.#shortcutsCtrl!.getContext(SECTIONS_SHORTCUTS_CONTEXT).addShortcuts([{
      keys: [['Escape']],
      callback: () => this.close(),
    }, {
      keys: [['Tab'], ['Shift', 'Tab']],
      // The menu moves the focus itself, never the browser: Safari's default Tab skips buttons and links, so a
      // browser Tab from a field before a button left the menu for the page behind it.
      callback: (event: KeyboardEvent, keys?: string[]) => this.#onSectionsTab(event, !!keys?.includes('shift')),
    }], { group: SECTIONS_SHORTCUTS_CONTEXT });

    mountMenuSections(this.container, this.#sections, mounted);

    // The sections take the width of the items, so a control never makes the menu wider than its items do.
    const gridWidth = Number.parseInt(this.hotMenu!.view._wt.wtTable.hider.style.width, 10);
    const minWidth = Number(this.options.minWidth) || MIN_WIDTH;

    mounted.element.style.width = `${Number.isFinite(gridWidth) && gridWidth > 0 ? gridWidth : minWidth}px`;

    // Measured again with the sections in place: the cap of a touch device counts them.
    this.updateMenuDimensions();
  }

  /**
   * Runs the cleanups the sections' `render()` returned. Every one runs, and the first error is rethrown after
   * the last, so one failing cleanup does not leave the others' listeners behind.
   *
   * @param {MountedMenuSections|null} [mounted] The sections to unmount. A failed open passes the ones it took
   * before the menu's state was reset.
   */
  #unmountSections(mounted: MountedMenuSections | null = this.#mountedSections) {
    this.#mountedSections = null;
    this.#keyboardInSections = false;

    if (!mounted) {
      return;
    }

    let firstError: unknown = null;

    mounted.cleanups.forEach((cleanup) => {
      try {
        cleanup();
      } catch (error) {
        firstError ??= error;
      }
    });

    if (firstError !== null) {
      throw firstError;
    }
  }

  /**
   * Tells whether the open menu shows a section with a control the keyboard can reach.
   *
   * @returns {boolean}
   */
  hasFocusableSections(): boolean {
    return this.#mountedSections !== null && getTabbableSectionElements(this.#mountedSections.element).length > 0;
  }

  /**
   * Closes the menu for a Tab that leaves it, with its parent menus, and moves the grid's selection by `tabMoves`
   * (backward for Shift+Tab), as Tab does in the grid.
   *
   * @private
   * @param {KeyboardEvent} event The key event, passed to a `tabMoves` function.
   * @param {boolean} backward `true` for Shift+Tab.
   */
  closeByTab(event: KeyboardEvent, backward: boolean) {
    const settings = this.hot.getSettings();
    const tabMoves = typeof settings.tabMoves === 'function' ? settings.tabMoves(event) : settings.tabMoves;

    if (tabMoves) {
      const direction = backward ? -1 : 1;

      // This moves the grid's own selection, so flag it as Tab navigation for the same reason the grid's Tab
      // commands do: mergeCells must keep the entry row rather than snap to the merge's top row (it reads
      // `isDuringTabNavigation()`). `markEndSource()` clears the flag after the transform; the next command's
      // `markSource()` is the leak fence if this path throws.
      this.hot.selection.markTabNavigation();
      this.hot.selection.transformStart(direction * tabMoves.row, direction * tabMoves.col);
      this.hot.selection.markEndSource();
    }

    this.close(true);
  }

  /**
   * Sets the function asked before a Tab past either end of the sections leaves them. It gets `true` for
   * Shift+Tab and returns `true` when it moved the focus itself. `null` removes it.
   *
   * @private
   * @param {Function|null} handler The handler.
   */
  setSectionsExitHandler(handler: ((backward: boolean) => boolean) | null) {
    this.#sectionsExitHandler = handler;
  }

  /**
   * Moves the keyboard from the items to the sections: the first control of the sections, or the last one for a
   * Shift+Tab. The highlighted item is remembered, so a Tab back to the items highlights it again.
   *
   * @param {boolean} backward `true` for Shift+Tab.
   * @returns {boolean} `true` when the focus moved, `false` when no section shows or none has a control to focus.
   */
  enterSections(backward: boolean): boolean {
    if (!this.#mountedSections) {
      return false;
    }

    const controls = getTabbableSectionElements(this.#mountedSections.element);

    if (controls.length === 0) {
      return false;
    }

    this.#rememberHighlightedItem();
    this.#hoveredRowInSections = -1;
    this.#keyboardInSections = true;
    this.#shortcutsCtrl!.listen(SECTIONS_SHORTCUTS_CONTEXT);
    this.hotMenu!.listen();
    this.#focusSectionControl(controls[backward ? controls.length - 1 : 0]);

    return true;
  }

  /**
   * Gives the focus to a control of the sections and brings it into view. The focus itself scrolls nothing, so
   * the page and the grid stay where they are. The menu does scroll: a menu taller than the window, or than its
   * cap on a touch device, scrolls inside its container, and a control below the fold would take the focus unseen.
   *
   * @param {HTMLElement} control The control to focus.
   */
  #focusSectionControl(control: HTMLElement) {
    control.focus({ preventScroll: true });

    for (let node = control.parentElement; node; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight) {
        const top = node.getBoundingClientRect().top + node.clientTop;
        const { top: controlTop, bottom: controlBottom } = control.getBoundingClientRect();

        if (controlTop < top) {
          node.scrollTop -= top - controlTop;

        } else if (controlBottom > top + node.clientHeight) {
          node.scrollTop += controlBottom - top - node.clientHeight;
        }
      }

      if (node === this.container) {
        break;
      }
    }
  }

  /**
   * Remembers the highlighted item and takes the highlight off, as the keyboard leaves the items.
   */
  #rememberHighlightedItem() {
    const active = this.hotMenu!.getSelectedActive();

    if (active) {
      this.#lastItemRow = active[0];
    }

    this.#navigator!.clear();
  }

  /**
   * Answers Tab and Shift+Tab inside the sections, in every engine the same way: the focus moves to the next or
   * the previous control of the sections, in document order. A Tab past the last control leaves the menu, as a
   * Tab on an item does in a menu without sections: the menu closes and the selection moves by `tabMoves`. Tab
   * can leave every surface it can enter. A Shift+Tab before the first control goes back to the items, or to the
   * last control when the menu shows no items.
   *
   * @param {KeyboardEvent} event The key event.
   * @param {boolean} backward `true` for Shift+Tab.
   */
  #onSectionsTab(event: KeyboardEvent, backward: boolean) {
    // The pointer moved over an item while the keyboard was in the sections: that item is the one the Shift+Tab
    // before the first control returns to (#10603).
    if (this.#hoveredRowInSections >= 0) {
      this.#lastItemRow = this.#hoveredRowInSections;
      this.#hoveredRowInSections = -1;
    }

    const controls = getTabbableSectionElements(this.#mountedSections!.element);
    // The deep one: with the menu in a shadow root, the document reports the shadow host, no control would
    // match it, and every Tab would land on the first control again.
    const focused = getDeepActiveElement(this.container.ownerDocument);
    const index = controls.findIndex(control => control === focused);
    let next: number;

    if (index === -1 && focused && this.#mountedSections!.element.contains(focused)) {
      // The focus is on an element that is no Tab stop (a value of a list the arrow keys move in): the move
      // starts from its place in the document.
      const elements = Array.from(this.#mountedSections!.element.querySelectorAll('*'));
      const focusedAt = elements.indexOf(focused);
      const following = controls.findIndex(control => elements.indexOf(control) > focusedAt);
      const after = following === -1 ? controls.length : following;

      next = backward ? after - 1 : after;

    } else if (index === -1) {
      next = backward ? controls.length - 1 : 0;
    } else {
      next = backward ? index - 1 : index + 1;
    }

    if (next >= 0 && next < controls.length) {
      this.#focusSectionControl(controls[next]);

      return;
    }

    if (this.#sectionsExitHandler?.(backward)) {
      // The handler took the keyboard elsewhere in the popup: a later press in the sections must enter them again.
      this.#keyboardInSections = false;

      return;
    }

    if (!backward) {
      this.closeByTab(event, false);

      return;
    }

    if (this.#getItemsElement().hidden) {
      const control = controls[controls.length - 1];

      if (control) {
        this.#focusSectionControl(control);
      }

      return;
    }

    const row = this.#lastItemRow;

    this.focus();

    if (row >= 0) {
      this.#navigator!.setCurrentPage(row);
    }

    // A row the keyboard cannot stop on (a separator or a disabled item the pointer moved over) selects nothing:
    // the first item takes the highlight, so the keys still have an item to start from.
    if (!this.hotMenu!.getSelectedActive()) {
      this.#navigator!.toFirstItem();
    }
  }

  /**
   * A control of the sections took the focus (a press, or a script): the keyboard follows it there, so the
   * items' keys stop answering and Escape and Tab are the sections'.
   */
  #onSectionsFocusIn() {
    // Not skipped while the keyboard is already there: another owner of the menu's keys (the Filters panel) may
    // have taken the shortcut context since, and a press back in a section has to take it again.
    if (!this.isOpened()) {
      return;
    }

    this.#rememberHighlightedItem();
    this.#hoveredRowInSections = -1;
    this.#keyboardInSections = true;
    this.#shortcutsCtrl!.listen(SECTIONS_SHORTCUTS_CONTEXT);
    this.hotMenu!.listen();
  }

  /**
   * The pointer moved from the items onto the sections. An open sub-menu closes after the hover delay, as it
   * does when the pointer rests on an item with no sub-menu, and a pending open is dropped.
   */
  #onSectionsPointerEnter() {
    if (this.#suppressHoverSubMenuToggle) {
      return;
    }

    this.#clearHoverSubMenuTimers();

    if (this.isAllSubMenusClosed()) {
      return;
    }

    this.#subMenuSwitchTimer = this.hot._registerTimeout(() => {
      this.#subMenuSwitchTimer = null;
      this.closeAllSubMenus();
    }, SUB_MENU_HOVER_DELAY) as ReturnType<typeof setTimeout>;
  }

  /**
   * Takes the table markup of the menu grid out of the accessibility tree, so the items are the
   * children of the `menu` role: `role="presentation"` on the `table`, `thead` and `tbody` of the
   * master table and of every overlay clone, and no `tabindex` on their holders (a focusable element
   * between a menu and its items is not an allowed child). The elements come from the menu grid's
   * own Walkontable tables, never from a descendant query, which would also reach a grid nested in
   * a menu cell (the Filters value list).
   */
  #markOwnTablesAsPresentational() {
    markOwnTablesAsPresentational(this.hotMenu!);
    removeOwnHoldersTabIndex(this.hotMenu!);
  }

  /**
   * Document mouse down listener.
   *
   * @private
   * @param {Event} event The mouse event object.
   */
  onDocumentMouseDown(event: Event) {
    if (!this.isOpened()) {
      return;
    }

    // Close menu when clicked element is not belongs to menu itself
    if (this.options.standalone && this.hotMenu && !isChildOf(eventTargetEl(event)!, this.hotMenu.rootElement)) {
      this.close(true);

      // Automatically close menu when clicked element is not belongs to menu or submenu (not necessarily to itself)
    } else if ((this.isAllSubMenusClosed() || this.isSubMenu()) && !this.#isInsideAnyMenu(eventTargetEl(event)!)) {
      this.close(true);
    }
  }

  /**
   * Tells whether an element belongs to a menu: it sits in one, or in a popup of the shared UI
   * layer that was opened from one (the list of a select in a menu row). Such a popup is appended
   * to the portal, outside every `.htMenu`.
   *
   * @param {HTMLElement} element The element to place.
   * @returns {boolean}
   */
  #isInsideAnyMenu(element: HTMLElement) {
    return isChildOf(element, '.htMenu') || isInsidePopupAnchoredIn(element, '.htMenu');
  }

  /**
   * Document's scroll listener (capture phase). When an element outside of the menu
   * is scrolled, repositions the menu so it stays visually attached to its anchor
   * (column header, cell, or parent menu item) — the menu is rendered in a portal
   * positioned in document coordinates, so it would otherwise stay stranded (#12719).
   * Closes the menu when the anchor is scrolled out of the rendered viewport.
   * Ignored: page/document scroll (document coordinates already track it), scrolls
   * within the menu, and scrolls of elements that contain the menu (custom
   * `uiContainer` — the menu moves natively with its container).
   *
   * @private
   * @param {Event} event The scroll event object.
   */
  onDocumentScroll(event: Event) {
    if (!this.isOpened() || this.#scrollFollowBaseline === null) {
      return;
    }

    if (!isHTMLElement(event.target)) {
      return;
    }

    if (isChildOf(event.target, '.htMenu')) {
      // A capped menu scrolls its own rows under an open submenu, which would stay where it was.
      if (event.target === this.hotMenu?.view._wt.wtTable.holder && !this.isAllSubMenusClosed()) {
        this.closeAllSubMenus();
      }

      return;
    }

    this.#followAnchor(event.target);
  }

  /**
   * Runs when the grid moved on the page without a scroll to report it (the follower calls it for a reflow, not
   * for a scroll of the window, which the menu rides along with in its document coordinates). Keeps the menu at
   * its anchor the way a scroll of an outside element does, and with no scrolled element. A submenu, and a menu
   * anchored in another menu, have no anchor of their own and follow the grid's root, which moved as much as the
   * row they opened from. A top-level menu opened at a point with no anchor (an `open()` through the API with a
   * literal, or with an event from outside the grid) stays where it was put.
   *
   * @private
   */
  onAnchorMoved() {
    if (!this.isOpened() || this.#scrollFollowBaseline === null) {
      return;
    }

    if (!this.#anchorRectProvider && !this.isSubMenu() && !this.options.anchoredInMenu) {
      return;
    }

    // The grid left the document, or something hid it (a closed tab or accordion panel): its cells measure as
    // empty boxes at the page's corner, which is no place to follow, and nothing would bring the menu back.
    if (!isVisible(this.hot.rootElement)) {
      this.close(true);

      return;
    }

    this.#followAnchor();

    // The anchor of a submenu is a row of this menu, which was moved just now, and the submenu does not watch
    // the grid on its own. Neither does a menu anchored in this one (the Filters condition list).
    if (this.isOpened()) {
      Object.values(this.hotSubMenus).forEach(subMenu => subMenu.onAnchorMoved());

      if (!this.isSubMenu() && !this.options.anchoredInMenu) {
        Array.from(OPEN_MENUS_ANCHORED_IN_MENUS.get(this.hot) ?? []).forEach(menu => menu.onAnchorMoved());
      }
    }
  }

  /**
   * Repositions the menu to restore its captured offset to the anchor. The correction
   * is computed from MEASURED rects (desired document position minus actual document
   * position) and applied as an increment to the current inline `left`/`top` styles,
   * which keeps the math correct in any containing block (default body portal or a
   * custom `uiContainer`) and makes scrolls the menu already follows natively a no-op.
   * Closes the menu when the anchor provider reports the anchor as no longer rendered,
   * or — when no provider is available — when the scroll happened inside the grid root
   * element (an anchor-less menu cannot track content movement within the grid).
   *
   * @param {HTMLElement} [scrolledElement] The element whose scroll triggered the update. Missing for a move
   * no scroll reported.
   */
  #followAnchor(scrolledElement?: HTMLElement) {
    let anchorRect: DOMRect | null;

    if (this.#anchorRectProvider) {
      anchorRect = this.#anchorRectProvider();
    } else if (
      scrolledElement &&
      (scrolledElement === this.hot.rootElement || isChildOf(scrolledElement, this.hot.rootElement))
    ) {
      this.close(true);

      return;
    } else {
      anchorRect = getRectInViewportOf(this.hot.rootElement, this.container);
    }

    if (anchorRect === null) {
      this.close(true);

      return;
    }

    const { offsetLeft, offsetTop } = this.#scrollFollowBaseline!;
    const menuRect = this.container.getBoundingClientRect();
    const correctionLeft = (anchorRect.left + offsetLeft) - menuRect.left;
    const correctionTop = (anchorRect.top + offsetTop) - menuRect.top;

    if (correctionLeft === 0 && correctionTop === 0) {
      return;
    }

    this.container.style.left = `${(Number.parseFloat(this.container.style.left) || 0) + correctionLeft}px`;
    this.container.style.top = `${(Number.parseFloat(this.container.style.top) || 0) + correctionTop}px`;

    this.#armHoverSuppression();
  }

  /**
   * Arms `#suppressHoverSubMenuToggle` for two animation frames. The browser recomputes
   * `:hover` (and dispatches the resulting `mouseout`/`mouseover`) on a frame AFTER the
   * layout-affecting style change that just moved menu content out from under the
   * pointer, not synchronously with it — one frame is not reliably enough to outlast it.
   * Re-arming cancels a still-pending lift so continuous scrolling keeps the window open.
   */
  #armHoverSuppression() {
    this.#suppressHoverSubMenuToggle = true;

    if (this.#suppressHoverSubMenuToggleFrameId !== null) {
      this.hot.rootWindow.cancelAnimationFrame(this.#suppressHoverSubMenuToggleFrameId);
    }

    this.#suppressHoverSubMenuToggleFrameId = this.hot.rootWindow.requestAnimationFrame(() => {
      this.#suppressHoverSubMenuToggleFrameId = this.hot.rootWindow.requestAnimationFrame(() => {
        this.#suppressHoverSubMenuToggle = false;
        this.#suppressHoverSubMenuToggleFrameId = null;
      });
    });
  }

  /**
   * Document's contextmenu listener.
   *
   * @private
   * @param {MouseEvent} event The mouse event object.
   */
  onDocumentContextMenu(event: Event) {
    if (!this.isOpened()) {
      return;
    }

    if (hasClass(eventTargetEl(event)!, 'htCore') && isChildOf(eventTargetEl(event)!, this.hotMenu!.rootElement)) {
      event.preventDefault();
    }
  }
}

mixin(Menu, localHooks);
