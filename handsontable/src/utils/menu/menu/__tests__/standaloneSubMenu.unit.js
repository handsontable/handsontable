import Handsontable from 'handsontable/base';
import { Menu } from 'handsontable/utils/menu/menu';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

describe('Menu: a standalone menu with a sub-menu', () => {
  let container;
  let hot;
  let menu;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      data: [['A1', 'B1'], ['A2', 'B2']],
    });
    menu = new Menu(hot, { className: 'htStandaloneTestMenu', standalone: true, container: hot.rootPortalElement });
    menu.setMenuItems([
      { key: 'parent', name: 'Parent', submenu: { items: [{ key: 'parent:child', name: 'Child' }] } },
      { key: 'other', name: 'Other' },
    ]);
    menu.open();
  });

  afterEach(() => {
    menu.destroy();
    hot.destroy();
    container.remove();
  });

  /**
   * Dispatches a `mousedown` that bubbles to the document.
   *
   * @param {EventTarget} target The pressed element.
   */
  function press(target) {
    target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  }

  it('should stay open on a press on an item of its sub-menu', () => {
    const subMenu = menu.openSubMenu(0);

    press(subMenu.hotMenu.getCell(0, 0));

    expect(menu.isOpened()).toBe(true);
    expect(menu.containsElement(subMenu.hotMenu.getCell(0, 0))).toBe(true);
  });

  it('should close on a press outside the menu and its sub-menu', () => {
    menu.openSubMenu(0);

    press(document.body);

    expect(menu.isOpened()).toBe(false);
  });

  it('should not count an element outside as its own', () => {
    expect(menu.containsElement(document.body)).toBe(false);
    expect(menu.containsElement(menu.hotMenu.getCell(1, 0))).toBe(true);
  });
});
