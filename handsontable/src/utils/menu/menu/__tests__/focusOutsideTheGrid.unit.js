import Handsontable from '../../../../index';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

/**
 * A script that moves the focus out of a grid with an open menu: to an element of the page, the menu keeps the
 * keys (#6550); to another grid, that grid gets them.
 */
describe('Menu: a focus moved out of the grid while the menu is open', () => {
  let first;
  let second;

  beforeEach(() => {
    const settings = { data: [['A1', 'B1'], ['A2', 'B2']], licenseKey: TEST_LICENSE_KEY, contextMenu: true };

    first = new Handsontable(document.body.appendChild(document.createElement('div')), settings);
    second = new Handsontable(document.body.appendChild(document.createElement('div')), settings);
  });

  afterEach(() => {
    first.destroy();
    second.destroy();
    document.body.innerHTML = '';
  });

  /**
   * Opens the first grid's context menu.
   */
  function openMenu() {
    first.selectCell(0, 0);
    first.getPlugin('contextMenu').open({ top: 0, left: 0 });

    expect(first.getPlugin('contextMenu').menu.isOpened()).toBe(true);
  }

  it('should keep the keys with the menu when the focus moves to an element of the page', async() => {
    const input = document.body.appendChild(document.createElement('input'));

    openMenu();
    input.focus();
    await Promise.resolve();
    await Promise.resolve();

    expect(first.isListening()).toBe(true);
    expect(first.getShortcutManager().getActiveContextName())
      .toBe(first.getPlugin('contextMenu').menu.shortcutsContextName);
  });

  it('should leave the keys with another grid the focus moves to', async() => {
    openMenu();
    second.selectCell(1, 1);
    await Promise.resolve();
    await Promise.resolve();

    expect(second.isListening()).toBe(true);
    expect(first.isListening()).toBe(false);
  });
});
