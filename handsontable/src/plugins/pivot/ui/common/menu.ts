import type { HotInstance } from '../../../../core/types';
import { getDeepActiveElement, setAttribute } from '../../../../helpers/dom/element';
import { createIcon } from '../../../../themes/engine/icons';
import { Menu } from '../../../../utils/menu/menu';
import { getDocumentOffsetByElement, getRectInViewportOf } from '../../../../utils/menu/utils';
import { isSeparator } from './menus';
import type { PivotMenuItem } from './menus';

/**
 * The class of every menu the pivot fields UI opens.
 */
export const PIVOT_MENU_CLASS = 'htPivotMenu';

/**
 * What joins the keys of an item's ancestors and its own key into the key the menu runs it by.
 */
export const MENU_KEY_SEPARATOR = ':';

/**
 * The part of the pivot UI context a menu needs.
 */
export interface PivotMenuHost {
  /**
   * The source grid: the menu takes its theme, its portal, and its language from it.
   */
  readonly hot: HotInstance;
}

/**
 * Options of `openPivotMenu`.
 */
export interface PivotMenuOptions {
  /**
   * The accessible name of the menu.
   */
  ariaLabel?: string;
  /**
   * Whether the first item is selected on opening. Set it for a keyboard opening only: the selection
   * is what a screen reader announces, and a pointer user did not ask for a pressed row.
   */
  selectFirstItem?: boolean;
  /**
   * The element the menu lines up under, when that is not the anchor.
   */
  positionTarget?: HTMLElement;
  /**
   * Looks up the element that takes the focus when the menu closes. A pick can re-render the anchor,
   * and a detached element cannot take the focus. Defaults to the anchor.
   */
  resolveFocusTarget?: () => HTMLElement | null;
  /**
   * Runs after the menu closed and the focus went back, for a pick, Escape, or an outside press.
   */
  onClose?: () => void;
}

/**
 * An open pivot menu.
 */
export interface PivotMenuHandle {
  /**
   * The menu component. Tests and hosts drive it through its navigator.
   */
  readonly menu: Menu;
  /**
   * Closes the menu. Does nothing once it is closed.
   */
  close(): void;
  /**
   * Whether this opening is still the open one.
   */
  isOpened(): boolean;
}

/**
 * What one opening remembers until it closes.
 */
interface OpenState {
  anchor: HTMLElement;
  callbacks: Map<string, () => void>;
  options: PivotMenuOptions;
}

/**
 * The menu of one grid: one component for the life of the fields UI, refilled on every opening.
 */
interface MenuState {
  menu: Menu;
  open: OpenState | null;
}

/**
 * The menu of each grid that opened one. The entry goes with `destroyPivotMenu()`, or with the grid.
 */
const STATES = new WeakMap<HotInstance, MenuState>();

/**
 * Writes an item's name into its row as text, with the check mark of a checked item. Field labels and
 * base items are data of the grid, and the menu writes a plain `name` as markup.
 *
 * @param {HotInstance} hot The source grid.
 * @param {HTMLElement} wrapper The row's item wrapper, supplied by the menu renderer.
 * @param {PivotMenuItem} item The item.
 * @returns {HTMLElement}
 */
function renderItem(hot: HotInstance, wrapper: HTMLElement, item: PivotMenuItem): HTMLElement {
  const menuDocument = wrapper.ownerDocument;
  const label = menuDocument.createElement('span');

  label.className = 'ht-pivot-menu__item-name';
  label.textContent = item.name;
  wrapper.replaceChildren(label);

  if (item.checked === true) {
    const mark = menuDocument.createElement('span');

    mark.className = 'selected';
    mark.appendChild(createIcon(hot, 'check', { document: menuDocument }));
    setAttribute(mark, [['aria-hidden', 'true']]);
    wrapper.insertBefore(mark, label);
  }

  return wrapper;
}

/**
 * Turns builder items into the items the menu takes: each key becomes the path of keys from the root
 * (`show_as:show_as_differenceFrom:base_year:item_0`), so a pick at any depth names one item, and each
 * name is rendered as text. The callbacks are collected by that path.
 *
 * @param {HotInstance} hot The source grid.
 * @param {PivotMenuItem[]} items The builder items of one level.
 * @param {Map<string, Function>} callbacks Receives the callback of every command, by key path.
 * @param {string} [parentKey] The key path of the item that owns this level.
 * @returns {PivotMenuItem[]}
 */
function prepareItems(
  hot: HotInstance, items: PivotMenuItem[], callbacks: Map<string, () => void>, parentKey?: string,
): PivotMenuItem[] {
  return items.map((item, index) => {
    if (isSeparator(item)) {
      return { name: item.name };
    }

    const ownKey = item.key ?? `item_${index}`;
    const key = parentKey === undefined ? ownKey : `${parentKey}${MENU_KEY_SEPARATOR}${ownKey}`;
    const { callback, submenu, ...rest } = item;
    const prepared: PivotMenuItem = {
      ...rest,
      key,
      renderer: (_menuHot: unknown, wrapper: HTMLElement) => renderItem(hot, wrapper, item),
    };

    if (submenu) {
      // A parent of a submenu is no checkable item: the renderer still draws its mark from the builder
      // item, but the menu must announce it as `menuitem`, not as an unchecked `menuitemcheckbox`.
      delete prepared.checked;
      delete prepared.radio;
      prepared.submenu = { items: prepareItems(hot, submenu.items, callbacks, key) };
    } else if (callback) {
      callbacks.set(key, callback);
    }

    return prepared;
  });
}

/**
 * An entry of a menu the grid owns: a builder item with the key path the menu runs it by.
 */
export type MenuEntry = PivotMenuItem & { key: string };

/**
 * Makes one key of a builder item safe as a segment of a key path: the menu splits a command key at
 * every separator, and a key built from a field key may hold one.
 *
 * @param {string} key The key of a builder item.
 * @returns {string}
 */
function toKeySegment(key: string): string {
  return key.split(MENU_KEY_SEPARATOR).join('_');
}

/**
 * Turns builder items into entries of a menu the grid owns (the column menu of the source grid and of
 * the pivot view), for `registerMenuEntries()` or the default options hook of the menu. Each entry is
 * a new object with the key path the menu runs it by, its name as text, and its own `callback`, at any
 * submenu depth. `checked` stays on a command, so the menu announces it as `menuitemcheckbox`; the
 * parent of a submenu draws its mark itself, as in `openPivotMenu()`.
 *
 * @param {HotInstance} hot The source grid (the icons of the marks come from its theme).
 * @param {PivotMenuItem[]} items The builder items of one level.
 * @param {string} [parentKey] The key path of the entry that owns this level.
 * @returns {MenuEntry[]}
 */
export function toMenuEntries(hot: HotInstance, items: PivotMenuItem[], parentKey?: string): MenuEntry[] {
  return items.map((item, index) => {
    const ownKey = toKeySegment(item.key ?? `item_${index}`);
    const key = parentKey === undefined ? ownKey : `${parentKey}${MENU_KEY_SEPARATOR}${ownKey}`;

    if (isSeparator(item)) {
      return { key, name: item.name };
    }

    const { callback, submenu, ...rest } = item;
    const entry: MenuEntry = {
      ...rest,
      key,
      renderer: (_menuHot: unknown, wrapper: HTMLElement) => renderItem(hot, wrapper, item),
    };

    if (submenu) {
      delete entry.checked;
      delete entry.radio;
      entry.submenu = { items: toMenuEntries(hot, submenu.items, key) };
    } else if (callback) {
      entry.callback = () => callback();
    }

    return entry;
  });
}

/**
 * Hands the focus back to the element the menu was opened from, unless something else took it: a pick
 * can move the focus on purpose (a filter popup), and that wins.
 *
 * @param {HotInstance} hot The source grid.
 * @param {Menu} menu The closed menu.
 * @param {HTMLElement|null} target The element to focus.
 */
function restoreFocus(hot: HotInstance, menu: Menu, target: HTMLElement | null): void {
  if (!target?.isConnected) {
    return;
  }

  const activeElement = getDeepActiveElement(hot.rootDocument);
  const claimedElsewhere = activeElement !== null
    && activeElement !== hot.rootDocument.body
    && activeElement !== target
    && !menu.container?.contains(activeElement);

  if (!claimedElsewhere) {
    target.focus({ preventScroll: true });
  }
}

/**
 * Builds the menu of a grid and wires its two hooks once: a pick runs the callback the open items
 * hold for its key path, and closing hands the focus back.
 *
 * @param {HotInstance} hot The source grid.
 * @returns {MenuState}
 */
function createState(hot: HotInstance): MenuState {
  const menu = new Menu(hot, {
    className: PIVOT_MENU_CLASS,
    keepInViewport: true,
    standalone: true,
    container: hot.rootPortalElement,
  });
  const state: MenuState = { menu, open: null };

  menu.addLocalHook('executeCommand', (key: string) => {
    state.open?.callbacks.get(key)?.();
  });
  menu.addLocalHook('afterClose', () => {
    const { open } = state;

    if (!open) {
      return;
    }

    state.open = null;

    if (hot.isDestroyed) {
      return;
    }

    if (open.anchor.isConnected && hot.getSettings().ariaTags) {
      open.anchor.setAttribute('aria-expanded', 'false');
    }

    restoreFocus(hot, menu, open.options.resolveFocusTarget?.() ?? open.anchor);
    open.options.onClose?.();
  });

  return state;
}

/**
 * Places an open menu below its anchor, at the anchor's inline start (the menu's positioner mirrors
 * it in a right-to-left layout and flips it above when there is no room below).
 *
 * @param {HotInstance} hot The source grid.
 * @param {Menu} menu The open menu.
 * @param {HTMLElement} target The element the menu lines up under.
 */
function placeMenu(hot: HotInstance, menu: Menu, target: HTMLElement): void {
  const offset = getDocumentOffsetByElement(menu.container, hot.rootDocument);
  const rect = target.getBoundingClientRect();

  // A 4px gap on both sides of the anchor: below, the positioner adds one pixel of its own; above, it
  // aligns the menu's bottom with the anchor's bottom edge, so the menu is lifted by the anchor's
  // height, capped by the room the viewport has.
  menu.setOffset('below', 3);
  menu.setOffset('above', Math.max(-(rect.height + 4), (menu.container?.offsetHeight ?? 0) - rect.bottom));
  menu.setOffset('left', rect.width);
  menu.setOffset('right', 0);
  menu.setPosition(
    { left: rect.left + offset.left, top: rect.bottom + offset.top },
    () => (target.isConnected ? getRectInViewportOf(target, menu.container) : null),
  );
}

/**
 * Opens a menu of the pivot fields UI below `anchor`, a button outside the cells. One menu is open per
 * grid: opening another closes the first. The anchor gets `aria-expanded` while the menu is open and
 * the focus when it closes. A pick runs the item's `callback`, at any submenu depth.
 *
 * @param {PivotMenuHost} ctx The pivot UI context (its `hot`).
 * @param {HTMLElement} anchor The control the menu is opened from.
 * @param {PivotMenuItem[]} items The items, as the builders of `menus.ts` and `totalsMenus.ts` return them.
 * @param {PivotMenuOptions} [options] The name, the placement, and the close callback.
 * @returns {PivotMenuHandle}
 */
export function openPivotMenu(
  ctx: PivotMenuHost, anchor: HTMLElement, items: PivotMenuItem[], options: PivotMenuOptions = {},
): PivotMenuHandle {
  const { hot } = ctx;
  const state = STATES.get(hot) ?? createState(hot);
  const { menu } = state;
  const callbacks: Map<string, () => void> = new Map();
  const open: OpenState = { anchor, callbacks, options };

  STATES.set(hot, state);
  menu.close();
  state.open = open;
  menu.setMenuItems(prepareItems(hot, items, callbacks));

  if (hot.getSettings().ariaTags) {
    anchor.setAttribute('aria-expanded', 'true');
  }

  menu.open();

  if (hot.getSettings().ariaTags && options.ariaLabel !== undefined && menu.container) {
    setAttribute(menu.container, [['aria-label', options.ariaLabel]]);
  }

  placeMenu(hot, menu, options.positionTarget ?? anchor);

  if (options.selectFirstItem) {
    menu.getNavigator()?.toFirstItem();
  }

  return {
    menu,
    close: () => {
      if (state.open === open) {
        menu.close();
      }
    },
    isOpened: () => state.open === open,
  };
}

/**
 * Closes the open menu of the grid, if any.
 *
 * @param {PivotMenuHost} ctx The pivot UI context.
 */
export function closePivotMenu(ctx: PivotMenuHost): void {
  STATES.get(ctx.hot)?.menu.close();
}

/**
 * Tells whether a menu of the grid is open.
 *
 * @param {PivotMenuHost} ctx The pivot UI context.
 * @returns {boolean}
 */
export function isPivotMenuOpened(ctx: PivotMenuHost): boolean {
  return (STATES.get(ctx.hot)?.open ?? null) !== null;
}

/**
 * Closes and destroys the menu of the grid. The fields UI calls it when it is unmounted (the plugin is
 * disabled or the grid is destroyed), because the menu component keeps a hook on the grid.
 *
 * @param {PivotMenuHost} ctx The pivot UI context.
 */
export function destroyPivotMenu(ctx: PivotMenuHost): void {
  const state = STATES.get(ctx.hot);

  if (!state) {
    return;
  }

  STATES.delete(ctx.hot);
  state.menu.close();
  state.menu.destroy();
}
