import { test, expect, THEMES_TAG } from '../fixtures/test';
import { MenuRolesPage, type MenuListAria } from '../fixtures/pages/MenuRolesPage';
import { CONTEXT_MENU, DROPDOWN_MENU, ALIGNMENT_SUBMENU } from '../fixtures/pages/MenuSeparatorRolePage';
import { FiltersConditionListViewportPage } from '../fixtures/pages/FiltersConditionListViewportPage';
import { MENU_SELECTOR } from '../fixtures/pages/MenuViewportClampPage';

/**
 * The context menu, the column menu, and their submenus are menus to assistive technology. A menu used
 * to be drawn as a Handsontable grid, so its items sat under a table row, a focusable scroll container
 * sat between the menu and its items, and the highlighted item carried `aria-selected`, which a menu
 * item does not support. A menu is now a list: with `ariaTags` on, the container is the named `menu`,
 * the list between it and the items is presentational and takes no focus, no table markup is left, and
 * the highlighted item is the focused element and nothing more. Every menu is opened and walked with
 * the keyboard only.
 */
test.describe('menu roles', { tag: THEMES_TAG }, () => {
  let menu: MenuRolesPage;

  /**
   * Assert that the menu's items are its children in the accessibility tree: the container is the
   * `menu`, the list between it and the items is presentational and no tab stop, every item is a menu
   * item or a separator, and no table markup or scroll holder of the old menu grid is left.
   *
   * @param {MenuListAria} aria The markup of one menu.
   */
  function expectItemsHeldByMenu(aria: MenuListAria): void {
    expect(aria.itemRoles.length).toBeGreaterThan(0);
    expect(aria).toEqual({
      containerRole: 'menu',
      containerTabindex: '-1',
      listRole: 'presentation',
      listTabindex: null,
      itemRoles: aria.itemRoles.map(role => (
        ['menuitem', 'menuitemcheckbox', 'separator'].includes(role ?? '') ? role : `unexpected: ${role}`
      )),
      gridNodes: 0,
    });
  }

  test.beforeEach(async({ page, theme, bundle }) => {
    menu = new MenuRolesPage(page, theme, bundle);
  });

  test('exposes the context menu as a named menu that holds its items directly', async() => {
    await menu.goto();
    await menu.openContextMenuByKeyboard();

    const contextMenu = menu.menuNamed('Context menu');

    await expect(contextMenu).toBeVisible();
    await expect(contextMenu.getByRole('menuitem', { name: 'Insert row below', exact: true })).toBeVisible();
    await expect(contextMenu.getByRole('menuitemcheckbox', { name: 'Read only', exact: true })).toBeVisible();
    // The items are children of the menu in the accessibility tree: no table, row group, or row between.
    await expect(contextMenu).toMatchAriaSnapshot(`
      - menu "Context menu":
        - menuitem "Insert row above"
        - menuitem "Insert row below"
    `);
    // A separator draws its line on the item and holds no element (no empty label `div`).
    await expect(contextMenu.getByRole('separator').first()).toBeAttached();
    expect(await contextMenu.getByRole('separator').evaluateAll(items => items.every(item => item.childElementCount === 0)))
      .toBe(true);
    await expect(contextMenu.getByRole('table')).toHaveCount(0);
    await expect(contextMenu.getByRole('rowgroup')).toHaveCount(0);
    await expect(contextMenu.getByRole('row')).toHaveCount(0);
    expectItemsHeldByMenu(await menu.ownListAria(CONTEXT_MENU));
  });

  test('keeps the focus on the highlighted item, which carries no `aria-selected`', async() => {
    await menu.goto();
    await menu.openContextMenuByKeyboard();
    await menu.page.keyboard.press('ArrowDown');

    const contextMenu = menu.menuNamed('Context menu');
    const highlighted = menu.highlightedItem(CONTEXT_MENU);

    await expect(highlighted).toHaveText('Insert row below');
    await expect(highlighted).toBeFocused();
    await expect(highlighted).toHaveAttribute('role', 'menuitem');
    await expect(highlighted).not.toHaveAttribute('aria-selected');
    await expect(contextMenu.locator('[aria-selected]')).toHaveCount(0);

    await menu.page.keyboard.press('ArrowUp');

    await expect(menu.highlightedItem(CONTEXT_MENU)).toHaveText('Insert row above');
    await expect(menu.highlightedItem(CONTEXT_MENU)).toBeFocused();
    await expect(contextMenu.locator('[aria-selected]')).toHaveCount(0);
  });

  test('names a submenu by the item that opens it', async() => {
    await menu.goto();
    await menu.openContextMenuByKeyboard();
    await menu.openAlignmentSubmenuByKeyboard();

    const submenu = menu.menuNamed('Alignment');

    await expect(submenu).toBeVisible();
    await expect(submenu.getByRole('menuitem', { name: 'Left', exact: true })).toBeVisible();
    await expect(submenu).toMatchAriaSnapshot(`
      - menu "Alignment":
        - menuitem "Left"
        - menuitem "Center"
    `);
    await expect(submenu.getByRole('row')).toHaveCount(0);
    await expect(menu.highlightedItem(ALIGNMENT_SUBMENU)).toBeFocused();
    await expect(submenu.locator('[aria-selected]')).toHaveCount(0);
    expectItemsHeldByMenu(await menu.ownListAria(ALIGNMENT_SUBMENU));
    // The parent stays a menu of its own while the submenu is open.
    await expect(menu.menuNamed('Context menu')).toBeVisible();
    // The item that opened it says it opens a menu, and that the menu is open.
    const opener = menu.menuNamed('Context menu').getByRole('menuitem', { name: 'Alignment', exact: true });

    await expect(opener).toHaveAttribute('aria-haspopup', 'menu');
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
  });

  test('exposes the column menu as a named menu that holds its items directly', async() => {
    await menu.goto();
    await menu.openDropdownMenuByKeyboard();

    const columnMenu = menu.menuNamed('Column menu');

    await expect(columnMenu).toBeVisible();
    await expect(columnMenu.getByRole('menuitem', { name: 'Insert column left', exact: true })).toBeVisible();
    await expect(columnMenu).toMatchAriaSnapshot(`
      - menu "Column menu":
        - menuitem "Insert column left"
        - menuitem "Insert column right"
    `);
    await expect(columnMenu.getByRole('row')).toHaveCount(0);
    await expect(menu.highlightedItem(DROPDOWN_MENU)).toBeFocused();
    await expect(columnMenu.locator('[aria-selected]')).toHaveCount(0);
    expectItemsHeldByMenu(await menu.ownListAria(DROPDOWN_MENU));
  });

  test('moves the focus to the next cell on Tab from the context menu, never to a scroll container', async() => {
    await menu.goto();
    await menu.openContextMenuByKeyboard();
    await menu.page.keyboard.press('ArrowDown');
    await expect(menu.highlightedItem(CONTEXT_MENU)).toBeFocused();

    await menu.page.keyboard.press('Tab');

    await expect(menu.cell(1, 2)).toBeFocused();
    await expect(menu.focused()).not.toHaveClass(/\bht-menu__list\b/);
    await expect(menu.container(CONTEXT_MENU)).toBeHidden();
  });

  test('moves the focus to the previous cell on Shift+Tab from the context menu', async() => {
    await menu.goto();
    await menu.openContextMenuByKeyboard();
    await menu.page.keyboard.press('ArrowDown');
    await expect(menu.highlightedItem(CONTEXT_MENU)).toBeFocused();

    await menu.page.keyboard.press('Shift+Tab');

    await expect(menu.cell(1, 0)).toBeFocused();
    await expect(menu.focused()).not.toHaveClass(/\bht-menu__list\b/);
    await expect(menu.container(CONTEXT_MENU)).toBeHidden();
  });

  test('moves the focus to the next cell on Tab from a submenu and from the column menu', async() => {
    await menu.goto();
    await menu.openContextMenuByKeyboard();
    await menu.openAlignmentSubmenuByKeyboard();
    await expect(menu.highlightedItem(ALIGNMENT_SUBMENU)).toBeFocused();

    await menu.page.keyboard.press('Tab');

    await expect(menu.cell(1, 2)).toBeFocused();
    await expect(menu.container(ALIGNMENT_SUBMENU)).toBeHidden();
    await expect(menu.container(CONTEXT_MENU)).toBeHidden();

    await menu.openDropdownMenuByKeyboard();
    await expect(menu.highlightedItem(DROPDOWN_MENU)).toBeFocused();

    await menu.page.keyboard.press('Tab');

    // The column menu selects its column, so Tab leaves from the column's first cell.
    await expect(menu.cell(0, 2)).toBeFocused();
    await expect(menu.focused()).not.toHaveClass(/\bht-menu__list\b/);
    await expect(menu.container(DROPDOWN_MENU)).toBeHidden();
  });

  test('writes no menu role, name, or presentational role when `ariaTags` is off', async() => {
    await menu.goto(false);
    await menu.openContextMenuByKeyboard();
    await menu.page.keyboard.press('ArrowDown');

    const container = menu.container(CONTEXT_MENU);
    const aria = await menu.ownListAria(CONTEXT_MENU);

    await expect(menu.highlightedItem(CONTEXT_MENU)).toHaveText('Insert row below');
    await expect(container).not.toHaveAttribute('role');
    await expect(container).not.toHaveAttribute('aria-label');
    await expect(container.locator('[aria-selected]')).toHaveCount(0);
    expect(aria.itemRoles.length).toBeGreaterThan(0);
    expect(aria).toEqual({
      containerRole: null,
      containerTabindex: aria.containerTabindex,
      listRole: null,
      listTabindex: aria.listTabindex,
      itemRoles: aria.itemRoles.map(() => null),
      gridNodes: 0,
    });
  });
});

/**
 * A menu capped to the viewport scrolls in its own scroll container, and a scroll container with no
 * `tabindex` is a tab stop of its own in Chromium. The menu handles Tab itself while the focus is in
 * it, so a key press never reaches that stop. The fixture runs with `?page=locked` in a viewport
 * shorter than the Filters condition list, which is what caps the list. The list's height is a theme
 * token, so the spec runs on every theme and each test starts from the measured cap.
 */
test.describe('menu roles on a capped menu', { tag: THEMES_TAG }, () => {
  test.use({ viewport: { width: 800, height: 180 } });

  let grid: FiltersConditionListViewportPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FiltersConditionListViewportPage(page, theme, bundle, 'ltr', 'locked');
    await grid.goto();
    await grid.openConditionList();

    const scroll = await grid.scrollState('conditions');

    // The precondition: the list is capped, so its scroll container really scrolls.
    expect(scroll.overflowY).toBe('auto');
    expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
    await expect(grid.list().locator('.ht-listbox')).not.toHaveAttribute('tabindex');
    // The focus stays on the select's button, which names the current option of the list.
    await expect(select()).toBeFocused();
    await expect(select()).toHaveAttribute('aria-activedescendant', await optionId(0));
  });

  /**
   * The button of the first condition select.
   *
   * @returns {Locator}
   */
  function select() {
    return grid.page.locator(`${MENU_SELECTOR.dropdown} .htFiltersMenuCondition .ht-select`).first();
  }

  /**
   * The id of an option of the open list.
   *
   * @param {number} index The index of the option.
   * @returns {Promise<string>}
   */
  async function optionId(index: number): Promise<string> {
    return (await grid.items().nth(index).getAttribute('id')) ?? '';
  }

  test('moves the focus from the capped list to the next control of the column menu on Tab', async() => {
    await grid.page.keyboard.press('ArrowDown');
    await expect(select()).toHaveAttribute('aria-activedescendant', await optionId(1));

    await grid.page.keyboard.press('Tab');

    // "Is empty" takes no value, so the next control after the condition select is the OK button.
    await expect(grid.page.locator(`${MENU_SELECTOR.dropdown} .htFiltersMenuActionBar .htUIButtonOK button`))
      .toBeFocused();
    await expect(grid.page.locator(':focus')).not.toHaveClass(/\bht-menu__list\b/);
    // The list is closed. Its options stay in the DOM, hidden, until the select is destroyed.
    await expect(select()).toHaveAttribute('aria-expanded', 'false');
    await expect(grid.items().first()).toBeHidden();
  });

  test('moves the focus from the capped list to the last control of the column menu on Shift+Tab', async() => {
    await grid.page.keyboard.press('ArrowDown');
    await expect(select()).toHaveAttribute('aria-activedescendant', await optionId(1));

    await grid.page.keyboard.press('Shift+Tab');

    // The menu lists no item, so Shift+Tab on the panel's first control goes around to its last one.
    await expect(grid.page.locator(`${MENU_SELECTOR.dropdown} .htFiltersMenuActionBar .htUIButtonCancel button`))
      .toBeFocused();
    await expect(grid.page.locator(':focus')).not.toHaveClass(/\bht-menu__list\b/);
    // The list is closed. Its options stay in the DOM, hidden, until the select is destroyed.
    await expect(select()).toHaveAttribute('aria-expanded', 'false');
    await expect(grid.items().first()).toBeHidden();
  });
});
