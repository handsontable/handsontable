import Handsontable from '../../../../index';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

/**
 * A script that moves the focus out of a grid with an open menu: to an element of the page, the menu keeps the
 * keys (#6550); to another grid, that grid gets them. A `click` with no press before it does the same.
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

  it('should keep the keys with the menu after a click no press came before, on the grid or the page', async() => {
    // Firefox sends the `click` of a button released after a drag that began before the menu opened to the common
    // ancestor of the press and the release, which can be an element of the grid.
    const targets = [
      first.rootElement,
      first.rootElement.querySelector('.ht_master .wtHolder'),
      first.rootWrapperElement.parentElement,
      document.documentElement,
    ];

    for (const target of targets) {
      openMenu();

      const { menu } = first.getPlugin('contextMenu');

      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();

      expect(first.isListening()).toBe(true);
      expect(first.getShortcutManager().getActiveContextName()).toBe(menu.shortcutsContextName);

      menu.close();
    }
  });

  it('should leave the keys with another grid a click without a press lands in', async() => {
    openMenu();
    second.selectCell(1, 1);
    second.rootElement.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await Promise.resolve();
    await Promise.resolve();

    expect(second.isListening()).toBe(true);
    expect(first.isListening()).toBe(false);
  });

  it('should leave the keys with another grid the focus moves to', async() => {
    openMenu();
    second.selectCell(1, 1);
    await Promise.resolve();
    await Promise.resolve();

    expect(second.isListening()).toBe(true);
    expect(first.isListening()).toBe(false);
  });

  describe('with each grid in a shadow root', () => {
    let shadowFirst;
    let shadowSecond;

    /**
     * Builds a grid inside the shadow root of a new host element.
     *
     * @returns {object} The Handsontable instance.
     */
    function createShadowGrid() {
      const host = document.body.appendChild(document.createElement('div'));
      const root = host.attachShadow({ mode: 'open' });

      return new Handsontable(root.appendChild(document.createElement('div')), {
        data: [['A1', 'B1'], ['A2', 'B2']],
        licenseKey: TEST_LICENSE_KEY,
        contextMenu: true,
      });
    }

    beforeEach(() => {
      shadowFirst = createShadowGrid();
      shadowSecond = createShadowGrid();
    });

    afterEach(() => {
      shadowFirst.destroy();
      shadowSecond.destroy();
    });

    it('should leave the keys with another grid the focus moves to', async() => {
      shadowFirst.selectCell(0, 0);
      shadowFirst.getPlugin('contextMenu').open({ top: 0, left: 0 });

      expect(shadowFirst.getPlugin('contextMenu').menu.isOpened()).toBe(true);

      shadowSecond.selectCell(1, 1);
      shadowSecond.rootElement.querySelector('td').dispatchEvent(new FocusEvent('focusin', {
        bubbles: true, composed: true,
      }));
      await Promise.resolve();
      await Promise.resolve();

      expect(shadowSecond.isListening()).toBe(true);
      expect(shadowFirst.isListening()).toBe(false);
    });

    it('should leave the keys with another grid a click without a press lands in', async() => {
      shadowFirst.selectCell(0, 0);
      shadowFirst.getPlugin('contextMenu').open({ top: 0, left: 0 });
      shadowSecond.selectCell(1, 1);
      shadowSecond.rootElement.querySelector('td').dispatchEvent(new MouseEvent('click', {
        bubbles: true, cancelable: true, composed: true,
      }));
      await Promise.resolve();
      await Promise.resolve();

      expect(shadowSecond.isListening()).toBe(true);
      expect(shadowFirst.isListening()).toBe(false);
    });
  });
});
