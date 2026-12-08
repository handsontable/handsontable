import Handsontable from 'handsontable/base';
import { AutoColumnSize, ContextMenu, registerPlugin } from 'handsontable/plugins';
import { Menu } from 'handsontable/utils/menu/menu';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

registerPlugin(AutoColumnSize);
registerPlugin(ContextMenu);

describe('Menu: following an anchor that moved', () => {
  let container;
  let hot;
  const restores = [];

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      data: [['A1', 'B1'], ['A2', 'B2']],
      contextMenu: true,
    });
  });

  afterEach(() => {
    restores.splice(0).reverse().forEach(restore => restore());
    hot?.destroy();
    hot = null;
    document.body.innerHTML = '';
  });

  /**
   * Gives an object's property a fixed value for one test.
   *
   * @param {object} target The object.
   * @param {string} property The property.
   * @param {*} value The value, or a function that reads it.
   */
  function stubProperty(target, property, value) {
    const own = Object.getOwnPropertyDescriptor(target, property);
    const get = typeof value === 'function' ? value : () => value;

    Object.defineProperty(target, property, { configurable: true, get });
    restores.push(() => {
      if (own) {
        Object.defineProperty(target, property, own);
      } else {
        delete target[property];
      }
    });
  }

  /**
   * Opens the context menu at an event through the API (`open(event)`; a right-click on a cell passes a
   * rectangle literal instead).
   *
   * @param {number} clientX The pointer's x in the viewport.
   * @param {number} clientY The pointer's y in the viewport.
   * @returns {object} The menu.
   */
  function openAtEvent(clientX, clientY) {
    const plugin = hot.getPlugin('contextMenu');
    const event = new MouseEvent('contextmenu', { clientX, clientY });

    // The event needs a target (the positioner reads its size); one outside the document reaches no listener.
    document.createElement('span').dispatchEvent(event);
    hot.selectCell(0, 0);
    plugin.open(event);

    return plugin.menu;
  }

  /**
   * Makes the menu's next `updateMenuDimensions()` cap its height: jsdom lays nothing out, so the menu's rows,
   * its box and the viewport get sizes, and the menu asks for the cap the way the Filters condition list does.
   *
   * @param {object} menu The menu.
   */
  function makeNextMeasureCap(menu) {
    menu.options.scrollInViewport = true;

    for (let row = 0; row < menu.hotMenu.countRows(); row++) {
      const cell = menu.hotMenu.getCell(row, 0);

      if (cell) {
        stubProperty(cell, 'offsetHeight', 300);
      }
    }

    const { holder } = menu.hotMenu.view._wt.wtTable;

    // The menu box is its holder plus a 10px border.
    stubProperty(menu.container, 'offsetHeight', () => Number.parseFloat(holder.style.height) + 10);
    stubProperty(document.documentElement, 'clientHeight', 400);
  }

  describe('a menu placed at an event, placed again after the window scrolled', () => {
    it('keeps the point it was placed at on the page', () => {
      stubProperty(window, 'scrollX', 0);
      stubProperty(window, 'scrollY', 0);

      const menu = openAtEvent(40, 30);
      const updatePosition = jest.spyOn(menu.positioner, 'updatePosition');

      stubProperty(window, 'scrollX', 15);
      stubProperty(window, 'scrollY', 100);
      makeNextMeasureCap(menu);
      menu.updateMenuDimensions();

      // The positioner adds the current scroll to a viewport point, so the point moves back by the scroll.
      expect(updatePosition).toHaveBeenCalledTimes(1);
      expect(updatePosition).toHaveBeenLastCalledWith(expect.objectContaining({ top: -70, left: 25 }));
    });

    it('is not moved when the window did not scroll', () => {
      stubProperty(window, 'scrollX', 0);
      stubProperty(window, 'scrollY', 0);

      const menu = openAtEvent(40, 30);
      const updatePosition = jest.spyOn(menu.positioner, 'updatePosition');

      makeNextMeasureCap(menu);
      menu.updateMenuDimensions();

      expect(updatePosition).toHaveBeenLastCalledWith(expect.objectContaining({ top: 30, left: 40 }));
    });
  });

  describe('a menu anchored inside another menu', () => {
    /**
     * Opens a menu anchored inside the open context menu, the way the Filters condition list opens under its select.
     *
     * @returns {object} The menu.
     */
    function openAnchoredMenu() {
      const menu = new Menu(hot, { className: 'htAnchoredMenu', anchoredInMenu: true, standalone: true });

      menu.setMenuItems([{ key: 'one', name: 'One' }]);
      menu.open();

      return menu;
    }

    it('is moved by the top-level menu, after the top-level menu moved', () => {
      const parent = openAtEvent(40, 30);
      const anchored = openAnchoredMenu();
      const calls = [];

      jest.spyOn(anchored, 'onAnchorMoved').mockImplementation(() => calls.push('anchored'));
      jest.spyOn(parent.positioner, 'updatePosition').mockImplementation(() => {
        calls.push('parent');

        return parent.positioner;
      });

      parent.onAnchorMoved();

      expect(calls[calls.length - 1]).toBe('anchored');
      expect(calls.filter(call => call === 'anchored')).toHaveLength(1);

      anchored.destroy();
    });

    it('is not moved once it closed', () => {
      const parent = openAtEvent(40, 30);
      const anchored = openAnchoredMenu();
      const onAnchorMoved = jest.spyOn(anchored, 'onAnchorMoved');

      anchored.close();
      parent.onAnchorMoved();

      expect(onAnchorMoved).not.toHaveBeenCalled();

      anchored.destroy();
    });

    it('does not hand a move on to another anchored menu', () => {
      openAtEvent(40, 30);
      const first = openAnchoredMenu();
      const second = openAnchoredMenu();
      const onSecondMoved = jest.spyOn(second, 'onAnchorMoved');

      first.onAnchorMoved();

      expect(onSecondMoved).not.toHaveBeenCalled();

      first.destroy();
      second.destroy();
    });
  });
});
