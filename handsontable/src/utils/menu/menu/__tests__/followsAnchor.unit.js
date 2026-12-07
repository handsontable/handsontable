import Handsontable from 'handsontable/base';
import { AutoColumnSize, ContextMenu, registerPlugin } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

registerPlugin(AutoColumnSize);
registerPlugin(ContextMenu);

describe('Menu: the scroll listeners that keep an open menu at its anchor', () => {
  let container;
  let outside;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    outside = document.createElement('div');
    document.body.append(container, outside);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    document.body.innerHTML = '';
  });

  /**
   * Builds a grid with the context menu in the given container.
   *
   * @param {HTMLElement} element The grid's container.
   * @param {object} [contextMenu] The `contextMenu` setting.
   * @returns {object} The Handsontable instance.
   */
  function createGrid(element, contextMenu = true) {
    hot = new Handsontable(element, {
      licenseKey: TEST_LICENSE_KEY,
      data: [['A1', 'B1'], ['A2', 'B2']],
      contextMenu,
    });

    return hot;
  }

  /**
   * Opens the context menu and returns its menu.
   *
   * @returns {object} The menu.
   */
  function openMenu() {
    const plugin = hot.getPlugin('contextMenu');

    hot.selectCell(0, 0);
    plugin.open({ top: 0, left: 0 });

    return plugin.menu;
  }

  /**
   * Counts the `scroll` listeners the menu holds through its event manager.
   *
   * @param {object} menu The menu.
   * @returns {number}
   */
  function countScrollListeners(menu) {
    return menu.eventListeners.filter(entry => entry.event === 'scroll').length;
  }

  /**
   * Dispatches a `scroll` the way a scrolled element does: it does not bubble.
   *
   * @param {EventTarget} target The scrolled element.
   */
  function scroll(target) {
    target.dispatchEvent(new Event('scroll', { bubbles: false }));
  }

  it('follows a scroll of the parent page when the grid sits in an iframe', () => {
    const iframe = document.createElement('iframe');

    document.body.appendChild(iframe);
    // jsdom gives a frame window none of the stand-ins the test setup puts on the main one.
    iframe.contentWindow.ResizeObserver = window.ResizeObserver;

    const frameContainer = iframe.contentDocument.createElement('div');

    iframe.contentDocument.body.appendChild(frameContainer);
    createGrid(frameContainer);

    const menu = openMenu();
    const onDocumentScroll = jest.spyOn(menu, 'onDocumentScroll');

    scroll(outside);

    expect(onDocumentScroll).toHaveBeenCalledTimes(1);
    expect(onDocumentScroll.mock.calls[0][0].target).toBe(outside);
  });

  it('adds its scroll listeners on open and removes them on close, every time', () => {
    createGrid(container);

    const menu = openMenu();
    const whileOpen = countScrollListeners(menu);

    expect(whileOpen).toBeGreaterThan(0);

    menu.close();

    expect(countScrollListeners(menu)).toBe(0);

    openMenu();

    expect(countScrollListeners(menu)).toBe(whileOpen);

    menu.close();

    expect(countScrollListeners(menu)).toBe(0);
  });

  it('removes its scroll listeners when an open fails partway through', () => {
    createGrid(container, {
      items: {
        broken: {
          name() {
            throw new Error('An item that cannot be painted');
          },
        },
      },
    });

    expect(() => openMenu()).toThrow('An item that cannot be painted');

    const { menu } = hot.getPlugin('contextMenu');

    expect(menu.isOpened()).toBe(false);
    expect(countScrollListeners(menu)).toBe(0);
  });
});
