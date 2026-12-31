import Handsontable from 'handsontable/base';
import { AutoColumnSize, ContextMenu, DropdownMenu, Filters, HiddenRows, registerPlugin } from 'handsontable/plugins';
import { CheckboxCellType, registerCellType } from 'handsontable/cellTypes';
import { registerLanguageDictionary, plPL } from 'handsontable/i18n';
import { Menu } from 'handsontable/utils/menu/menu';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

registerPlugin(AutoColumnSize);
registerPlugin(ContextMenu);
registerPlugin(DropdownMenu);
registerPlugin(Filters);
registerPlugin(HiddenRows);
registerCellType(CheckboxCellType);
registerLanguageDictionary(plPL);

describe('Menu: roles and names', () => {
  let container;
  let hot;

  /**
   * Builds a grid with both menus enabled.
   *
   * @param {object} [settings] Extra settings.
   * @returns {object} The Handsontable instance.
   */
  function createGrid(settings = {}) {
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      data: [['A1', 'B1'], ['A2', 'B2']],
      colHeaders: true,
      contextMenu: true,
      dropdownMenu: true,
      ...settings,
    });

    return hot;
  }

  /**
   * Opens the menu of a plugin and returns the menu instance.
   *
   * @param {string} pluginName The plugin name.
   * @returns {Menu} The opened menu.
   */
  function openMenu(pluginName) {
    const plugin = hot.getPlugin(pluginName);

    hot.selectCell(0, 0);
    plugin.open({ top: 0, left: 0 });

    return plugin.menu;
  }

  /**
   * Returns the list that holds the items of an open menu.
   *
   * @param {Menu} menu The opened menu.
   * @returns {HTMLUListElement}
   */
  function getItemsList(menu) {
    return menu.container.querySelector(':scope > ul.ht-menu__list');
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (hot) {
      hot.destroy();
      hot = null;
    }

    container.remove();
  });

  it('should name the context menu with its translated phrase', () => {
    createGrid();

    const menu = openMenu('contextMenu');

    expect(menu.container.getAttribute('role')).toBe('menu');
    expect(menu.container.getAttribute('aria-label')).toBe('Context menu');
  });

  it('should name the dropdown menu with its translated phrase', () => {
    createGrid();

    const menu = openMenu('dropdownMenu');

    expect(menu.container.getAttribute('role')).toBe('menu');
    expect(menu.container.getAttribute('aria-label')).toBe('Column menu');
  });

  it('should resolve the name when the menu opens, so it follows a language changed later', () => {
    createGrid();

    const plugin = hot.getPlugin('contextMenu');

    hot.selectCell(0, 0);
    plugin.open({ top: 0, left: 0 });
    plugin.close();

    hot.updateSettings({ language: 'pl-PL' });
    hot.selectCell(0, 0);
    hot.getPlugin('contextMenu').open({ top: 0, left: 0 });

    expect(hot.getPlugin('contextMenu').menu.container.getAttribute('aria-label'))
      .toBe('Menu kontekstowe');
  });

  it('should name a submenu by the item that opens it', () => {
    createGrid();

    const menu = openMenu('contextMenu');
    const alignmentRow = menu.getItemPositionByKey('alignment');
    const subMenu = menu.openSubMenu(alignmentRow);

    expect(subMenu).not.toBe(false);
    expect(subMenu.container.getAttribute('role')).toBe('menu');
    expect(subMenu.container.getAttribute('aria-label')).toBe('Alignment');
  });

  it('should keep an open submenu under `subMenus`, and under the legacy `hotSubMenus` name', () => {
    createGrid();

    const menu = openMenu('contextMenu');
    const subMenu = menu.openSubMenu(menu.getItemPositionByKey('alignment'));

    expect(menu.subMenus.alignment).toBe(subMenu);
    expect(menu.hotSubMenus).toBe(menu.subMenus);
    expect(menu.hotSubMenus.alignment.isOpened()).toBe(true);

    menu.closeAllSubMenus();

    expect(menu.hotSubMenus).toEqual({});
  });

  it('should mark collapsed the item that opened a submenu, not the current item, when the submenu closes', () => {
    createGrid();

    const menu = openMenu('contextMenu');
    const alignmentRow = menu.getItemPositionByKey('alignment');
    const rowAboveRow = menu.getItemPositionByKey('row_above');

    // The keys are on "Insert row above" while a hover opens the Alignment submenu.
    menu.getNavigator().setCurrentPage(rowAboveRow);

    const subMenu = menu.openSubMenu(alignmentRow, { focus: false });

    expect(menu.getItemElement(alignmentRow).getAttribute('aria-expanded')).toBe('true');

    subMenu.close();

    expect(menu.getItemElement(alignmentRow).getAttribute('aria-expanded')).toBe('false');
    expect(menu.getItemElement(rowAboveRow).hasAttribute('aria-expanded')).toBe(false);
  });

  it('should make the item that opened a submenu current when the submenu gives it the focus back', () => {
    createGrid();

    const menu = openMenu('contextMenu');
    const alignmentRow = menu.getItemPositionByKey('alignment');

    expect(menu.getSelectedIndex()).toBe(-1);

    const subMenu = menu.openSubMenu(alignmentRow, { focus: false });

    subMenu.focus();
    subMenu.close();

    const anchor = menu.getItemElement(alignmentRow);

    expect(document.activeElement).toBe(anchor);
    expect(menu.getSelectedIndex()).toBe(alignmentRow);
    expect(anchor.hasAttribute('data-ht-active')).toBe(true);
  });

  it('should not open the submenu of an item that disables its selection', () => {
    createGrid({
      contextMenu: {
        items: {
          more: {
            name: 'More',
            disableSelection: true,
            submenu: { items: [{ key: 'more:one', name: 'One' }] },
          },
        },
      },
    });

    const menu = openMenu('contextMenu');

    expect(menu.openSubMenu(menu.getItemPositionByKey('more'))).toBe(false);
    expect(menu.subMenus).toEqual({});
  });

  it('should name a submenu by the text of its item when the item name holds markup', () => {
    createGrid({
      contextMenu: {
        items: {
          more: {
            name: '<b>More</b> &amp; less',
            submenu: {
              items: [{ key: 'more:one', name: 'One' }],
            },
          },
        },
      },
    });

    const menu = openMenu('contextMenu');
    const subMenu = menu.openSubMenu(0);

    expect(subMenu).not.toBe(false);
    expect(subMenu.container.getAttribute('aria-label')).toBe('More & less');
  });

  it('should write no name on a menu that was given none, and keep a name its owner wrote', () => {
    createGrid();

    const menu = new Menu(hot, { className: 'htCustomMenu' });

    menu.container.setAttribute('aria-label', 'Named by the owner');
    menu.setMenuItems([{ key: 'one', name: 'One' }]);
    menu.open();

    expect(menu.container.getAttribute('role')).toBe('menu');
    expect(menu.container.getAttribute('aria-label')).toBe('Named by the owner');

    menu.destroy();

    const unnamedMenu = new Menu(hot, { className: 'htOtherMenu' });

    unnamedMenu.setMenuItems([{ key: 'one', name: 'One' }]);
    unnamedMenu.open();

    expect(unnamedMenu.container.hasAttribute('aria-label')).toBe(false);

    unnamedMenu.destroy();
  });

  it('should draw the items as a list, with the list between the menu and its items presentational', () => {
    createGrid();

    const menu = openMenu('contextMenu');
    const list = getItemsList(menu);
    const items = Array.from(list.children);

    expect(menu.container.querySelector('table')).toBe(null);
    expect(list.getAttribute('role')).toBe('presentation');
    expect(list.hasAttribute('tabindex')).toBe(false);
    expect(items.length).toBeGreaterThan(0);
    items.forEach(item => expect(item.tagName).toBe('LI'));
    expect(items.filter(item => item.getAttribute('role') === 'separator').length).toBeGreaterThan(0);
  });

  it('should write no role into a list held in a section (the Filters value list)', () => {
    createGrid({ filters: true });

    const menu = openMenu('dropdownMenu');
    const valueList = menu.container.querySelector('.ht-filters-value-list');
    const values = Array.from(valueList.children);

    expect(valueList.tagName).toBe('UL');
    expect(values.length).toBeGreaterThan(0);
    expect(valueList.hasAttribute('role')).toBe(false);
    values.forEach(value => expect(value.hasAttribute('role')).toBe(false));
    // With a section the list of the items is the `menu`.
    expect(getItemsList(menu).getAttribute('role')).toBe('menu');
  });

  it('should write no role when the host grid has `ariaTags` off', () => {
    createGrid({ ariaTags: false });

    const menu = openMenu('contextMenu');
    const list = getItemsList(menu);

    expect(menu.container.hasAttribute('role')).toBe(false);
    expect(menu.container.hasAttribute('aria-label')).toBe(false);
    expect(list.hasAttribute('role')).toBe(false);
    expect(list.children[0].hasAttribute('role')).toBe(false);
    // The menu still takes the focus while no item is current.
    expect(menu.container.getAttribute('tabindex')).toBe('-1');
  });

  it('should not write `aria-selected` on the highlighted item', () => {
    createGrid();

    const menu = openMenu('contextMenu');

    menu.getNavigator().setCurrentPage(0);

    const highlighted = menu.getItemElement(0);

    expect(highlighted.classList.contains('current')).toBe(true);
    expect(highlighted.getAttribute('role')).toBe('menuitem');
    expect(document.activeElement).toBe(highlighted);
    expect(menu.container.querySelectorAll('[aria-selected]').length).toBe(0);
  });

  it('should not write `aria-selected` on the highlighted item when the host grid has `ariaTags` off', () => {
    createGrid({ ariaTags: false });

    const menu = openMenu('contextMenu');

    menu.getNavigator().setCurrentPage(0);

    expect(menu.getItemElement(0).classList.contains('current')).toBe(true);
    expect(menu.container.querySelectorAll('[aria-selected]').length).toBe(0);
  });

  it('should give the container back the role and the name it had once the menu closes', () => {
    createGrid();

    const menu = openMenu('contextMenu');

    expect(menu.container.getAttribute('role')).toBe('menu');

    menu.close();

    expect(menu.container.hasAttribute('role')).toBe(false);
    expect(menu.container.hasAttribute('aria-label')).toBe(false);
    expect(menu.container.hasAttribute('tabindex')).toBe(false);
  });

  it('should keep `aria-selected` on the selected cell of the host grid while a menu is open and after it closes', () => {
    createGrid();

    const menu = openMenu('contextMenu');

    menu.getNavigator().setCurrentPage(0);

    expect(menu.container.querySelectorAll('[aria-selected]').length).toBe(0);
    expect(hot.getCell(0, 0).getAttribute('aria-selected')).toBe('true');

    hot.render();

    expect(hot.getCell(0, 0).getAttribute('aria-selected')).toBe('true');

    menu.close();
    hot.selectCell(1, 1);

    expect(hot.getCell(1, 1).getAttribute('aria-selected')).toBe('true');
    expect(hot.getCell(0, 0).hasAttribute('aria-selected')).toBe(false);
  });
});
