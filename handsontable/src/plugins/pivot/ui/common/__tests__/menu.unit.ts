import { mountPivot } from '../../../__tests__/helpers/mount';
import type { MountedPivot } from '../../../__tests__/helpers/mount';
import type { PivotConfig } from '../../../engine';
import type { Menu } from '../../../../../utils/menu/menu';
import { englishLabels } from './helpers/labels';
import {
  PIVOT_MENU_CLASS, closePivotMenu, destroyPivotMenu, isPivotMenuOpened, openPivotMenu,
} from '../menu';
import { aggregationItems, separator } from '../menus';
import type { MenuContext, PivotMenuItem } from '../menus';
import { moreItems } from '../totalsMenus';

const LAYOUT: Partial<PivotConfig> = {
  rows: ['region'], columns: [], values: [{ field: 'revenue', aggregation: 'sum' }],
};

/**
 * Opens the submenu of the item with the given key path and returns it.
 */
function openSubMenu(menu: Menu, key: string): Menu {
  return menu.openSubMenu(menu.getItemPositionByKey(key)) as Menu;
}

/**
 * Selects the item with the given key path in a menu and runs it, as a click or Enter does.
 */
function pick(menu: Menu, key: string): void {
  menu.hotMenu!.selectCell(menu.getItemPositionByKey(key), 0);
  menu.executeCommand();
}

describe('openPivotMenu', () => {
  let mounted: MountedPivot;
  let host: HTMLElement;
  let anchor: HTMLButtonElement;
  const labels = englishLabels();
  const menuContext = (calls: Partial<PivotConfig>[]): MenuContext => ({
    config: mounted.controller.getConfig(),
    fields: mounted.controller.getFields(),
    labels,
    change: partial => calls.push(partial),
    fieldItems: (field, limit) => mounted.controller.getFieldItems(field, limit),
  });

  beforeAll(() => {
    host = document.createElement('div');
    host.dataset.shared = '';
    document.body.appendChild(host);
    mounted = mountPivot({}, host);
    anchor = document.createElement('button');
    host.appendChild(anchor);
  });

  beforeEach(() => {
    mounted.controller.setConfig(LAYOUT);
  });

  afterEach(() => {
    closePivotMenu({ hot: mounted.raw });
  });

  afterAll(() => {
    destroyPivotMenu({ hot: mounted.raw });
    mounted.raw.destroy();
    host.remove();
  });

  it('opens one menu in the portal, marks the anchor expanded, and names the menu', () => {
    const ctx = { hot: mounted.raw };
    const handle = openPivotMenu(ctx, anchor, moreItems(menuContext([])), { ariaLabel: 'More options' });

    expect(handle.isOpened()).toBe(true);
    expect(isPivotMenuOpened(ctx)).toBe(true);
    expect(anchor.getAttribute('aria-expanded')).toBe('true');
    expect(handle.menu.container?.classList.contains(PIVOT_MENU_CLASS)).toBe(true);
    expect(mounted.raw.rootPortalElement.contains(handle.menu.container)).toBe(true);
    expect(handle.menu.container?.getAttribute('aria-label')).toBe('More options');

    handle.close();

    expect(handle.isOpened()).toBe(false);
    expect(isPivotMenuOpened(ctx)).toBe(false);
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
  });

  it('runs the callback of a first-level pick, closes, and returns the focus to the anchor', () => {
    const calls: Partial<PivotConfig>[] = [];
    const onClose = jest.fn();
    const handle = openPivotMenu({ hot: mounted.raw }, anchor, moreItems(menuContext(calls)), { onClose });

    pick(handle.menu, 'include_filtered');
    handle.menu.close(true);

    expect(calls).toHaveLength(1);
    expect(calls[0].totals?.includeFiltered).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(anchor);
  });

  it('runs a pick three levels deep (Show values as, Running Total In, Region)', () => {
    const calls: Partial<PivotConfig>[] = [];
    const handle = openPivotMenu({ hot: mounted.raw }, anchor, aggregationItems(0, menuContext(calls)));
    const showAs = openSubMenu(handle.menu, 'show_as');
    const type = openSubMenu(showAs, 'show_as:show_as_runningTotalIn');

    pick(type, 'show_as:show_as_runningTotalIn:base_region');

    expect(calls).toHaveLength(1);
    expect(calls[0].values).toEqual([
      { field: 'revenue', aggregation: 'sum', showAs: { type: 'runningTotalIn', field: 'region' } },
    ]);
  });

  it('runs a pick four levels deep (Show values as, Difference From, Region, a value)', () => {
    const calls: Partial<PivotConfig>[] = [];
    const ctx = menuContext(calls);
    const first = mounted.controller.getFieldItems('region', 1).items[0];
    const handle = openPivotMenu({ hot: mounted.raw }, anchor, aggregationItems(0, ctx));
    const showAs = openSubMenu(handle.menu, 'show_as');
    const type = openSubMenu(showAs, 'show_as:show_as_differenceFrom');
    const base = openSubMenu(type, 'show_as:show_as_differenceFrom:base_region');

    pick(base, 'show_as:show_as_differenceFrom:base_region:item_0');
    base.close(true);

    expect(calls).toHaveLength(1);
    expect(calls[0].values?.[0].showAs).toEqual({
      type: 'differenceFrom', field: 'region', item: { kind: 'value', key: first.key },
    });
    expect(handle.isOpened()).toBe(false);
  });

  it('tells apart the same key under two parents', () => {
    const picked: string[] = [];
    const items: PivotMenuItem[] = ['a', 'b'].map(parent => ({
      key: parent,
      name: parent,
      submenu: { items: [{ key: 'agg_sum', name: 'Sum', callback: () => picked.push(parent) }] },
    }));
    const handle = openPivotMenu({ hot: mounted.raw }, anchor, items);

    pick(openSubMenu(handle.menu, 'b'), 'b:agg_sum');

    expect(picked).toEqual(['b']);
  });

  it('stays open on a press inside its submenu and closes on a press outside both', () => {
    const items: PivotMenuItem[] = [{
      key: 'parent', name: 'Parent', submenu: { items: [{ key: 'child', name: 'Child', callback: () => {} }] },
    }];
    const handle = openPivotMenu({ hot: mounted.raw }, anchor, items);
    const subMenu = openSubMenu(handle.menu, 'parent');
    const press = (target: EventTarget) => target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    press(subMenu.hotMenu!.getCell(0, 0) as HTMLElement);

    expect(handle.isOpened()).toBe(true);

    press(document.body);

    expect(handle.isOpened()).toBe(false);
  });

  it('announces the parent of a submenu as a plain menu item, checked or not', () => {
    const items: PivotMenuItem[] = [{
      key: 'parent',
      name: 'Parent',
      checked: false,
      submenu: { items: [{ key: 'child', name: 'Child', checked: true, callback: () => {} }] },
    }];
    const handle = openPivotMenu({ hot: mounted.raw }, anchor, items);
    const cell = handle.menu.hotMenu!.getCell(0, 0) as HTMLElement;

    expect(cell.getAttribute('role')).toBe('menuitem');
    expect(cell.hasAttribute('aria-checked')).toBe(false);
  });

  it('renders a name as text, with a check mark on a checked item', () => {
    const items: PivotMenuItem[] = [
      { key: 'markup', name: '<img src=x onerror=alert(1)>', checked: true, callback: () => {} },
      separator(),
      { key: 'plain', name: 'Plain', checked: false, callback: () => {} },
    ];
    const handle = openPivotMenu({ hot: mounted.raw }, anchor, items);
    const cell = handle.menu.hotMenu!.getCell(0, 0) as HTMLElement;
    const plain = handle.menu.hotMenu!.getCell(handle.menu.getItemPositionByKey('plain'), 0) as HTMLElement;

    expect(cell.querySelector('img')).toBeNull();
    expect(cell.querySelector('.ht-pivot-menu__item-name')?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(cell.querySelector('.selected')).not.toBeNull();
    expect(cell.getAttribute('role')).toBe('menuitemcheckbox');
    expect(cell.getAttribute('aria-checked')).toBe('true');
    expect(plain.querySelector('.selected')).toBeNull();
    expect(plain.getAttribute('aria-checked')).toBe('false');
  });

  it('closes the first menu when a second opens, and keeps one open per grid', () => {
    const other = document.createElement('button');
    const onClose = jest.fn();

    host.appendChild(other);

    const first = openPivotMenu({ hot: mounted.raw }, anchor, moreItems(menuContext([])), { onClose });
    const second = openPivotMenu({ hot: mounted.raw }, other, moreItems(menuContext([])));

    expect(first.isOpened()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(anchor.getAttribute('aria-expanded')).toBe('false');
    expect(second.isOpened()).toBe(true);
    expect(other.getAttribute('aria-expanded')).toBe('true');

    first.close();

    expect(second.isOpened()).toBe(true);
    other.remove();
  });

  it('selects the first item for a keyboard opening only', () => {
    const byPointer = openPivotMenu({ hot: mounted.raw }, anchor, moreItems(menuContext([])));

    expect(byPointer.menu.hasSelectedItem()).toBe(false);

    const byKeyboard = openPivotMenu(
      { hot: mounted.raw }, anchor, moreItems(menuContext([])), { selectFirstItem: true },
    );

    expect(byKeyboard.menu.getSelectedItem()?.key).toBe('grand_row');
  });

  it('returns the focus to the element the host resolves when the anchor is gone', () => {
    const gone = document.createElement('button');
    const next = document.createElement('button');

    host.append(gone, next);

    const handle = openPivotMenu({ hot: mounted.raw }, gone, moreItems(menuContext([])), {
      resolveFocusTarget: () => next,
    });

    gone.remove();
    handle.close();

    expect(document.activeElement).toBe(next);
    next.remove();
  });

  it('keeps a focus a pick moved elsewhere', () => {
    const field = document.createElement('input');

    host.appendChild(field);

    const handle = openPivotMenu({ hot: mounted.raw }, anchor, [
      { key: 'focus', name: 'Focus the field', callback: () => field.focus() },
    ]);

    pick(handle.menu, 'focus');
    handle.menu.close(true);

    expect(document.activeElement).toBe(field);
    field.remove();
  });
});

describe('destroyPivotMenu', () => {
  it('closes the open menu and lets the grid be destroyed', () => {
    const mounted = mountPivot();
    const anchor = document.createElement('button');
    const onClose = jest.fn();

    document.body.appendChild(anchor);

    const handle = openPivotMenu({ hot: mounted.raw }, anchor, [{ key: 'a', name: 'A', callback: () => {} }], {
      onClose,
    });

    destroyPivotMenu({ hot: mounted.raw });

    expect(handle.isOpened()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(isPivotMenuOpened({ hot: mounted.raw })).toBe(false);
    expect(() => mounted.raw.destroy()).not.toThrow();

    anchor.remove();
    mounted.container.remove();
  });
});
