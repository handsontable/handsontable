import Handsontable from '../../../../index';
import EventManager from '../../../../eventManager';
import type { HotInstance } from '../../../../core/types';
import { createPopup } from '../../../ui/popup/popup';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';

/**
 * A popup of the shared UI layer opened from an element of an open menu, on a real grid. The popup
 * is appended to the grid's portal, outside every `.ht-menu`, so the menu must be told that a press
 * in it is not a press outside the menu.
 */
describe('Menu: a popup of the shared UI layer opened from a menu', () => {
  let hot: Handsontable;
  let outside: HTMLElement;

  beforeEach(() => {
    const container = document.body.appendChild(document.createElement('div'));

    outside = document.body.appendChild(document.createElement('button'));
    hot = new Handsontable(container, {
      data: [['A1', 'B1'], ['A2', 'B2']],
      licenseKey: TEST_LICENSE_KEY,
      contextMenu: true,
    });
  });

  afterEach(() => {
    hot.destroy();
    document.body.innerHTML = '';
  });

  /**
   * Opens the context menu and a popup placed against the given element.
   *
   * @param {function(HTMLElement): HTMLElement} pickAnchor Returns the popup's anchor, given the
   * menu's container.
   * @param {string} [id] The popup's id.
   * @returns {object} The menu, the popup, and the popup's content.
   */
  function openMenuWithPopup(pickAnchor: (menuContainer: HTMLElement) => HTMLElement, id = 'list') {
    const plugin = hot.getPlugin('contextMenu');

    hot.selectCell(0, 0);
    plugin.open({ top: 0, left: 0 });

    const menu = plugin.menu!;
    const content = document.createElement('ul');
    const anchor = pickAnchor(menu.container);
    const popup = createPopup({
      rootDocument: document,
      eventManager: new EventManager({}),
      ariaTags: true,
      hot: hot as unknown as HotInstance,
      id,
      content,
      getAnchor: () => anchor,
      profile: { position: 'absolute', place: () => {} },
    });

    popup.open();

    return { menu, popup, content };
  }

  /**
   * Presses a mouse button on an element.
   *
   * @param {Element} element The element.
   */
  function press(element: Element) {
    element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));
  }

  it('should stay open on a press in a popup that was opened from inside the menu', () => {
    const { menu, popup, content } = openMenuWithPopup(menuContainer => menuContainer.querySelector('li')!);

    expect(content.closest('.ht-menu')).toBe(null);

    press(content);

    expect(menu.isOpened()).toBe(true);

    popup.destroy();
  });

  it('should stay open on a press in a popup that was opened from a popup of the menu', () => {
    const first = openMenuWithPopup(menuContainer => menuContainer.querySelector('li')!);
    const nestedContent = document.createElement('ul');
    const nested = createPopup({
      rootDocument: document,
      eventManager: new EventManager({}),
      ariaTags: true,
      hot: hot as unknown as HotInstance,
      id: 'nested',
      content: nestedContent,
      getAnchor: () => first.content,
      profile: { position: 'absolute', place: () => {} },
    });

    nested.open();
    press(nestedContent);

    expect(first.menu.isOpened()).toBe(true);

    nested.destroy();
    first.popup.destroy();
  });

  it('should stay open on a press in a popup whose anchor was built by another document', () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    // As with `uiContainer` in a parent page: the grid's document builds the control, and the
    // control sits in the menu's document.
    const foreign = frame.contentDocument!.createElement('button');
    const { menu, popup, content } = openMenuWithPopup(
      menuContainer => menuContainer.querySelector('li')!.appendChild(foreign)
    );

    expect(foreign instanceof HTMLElement).toBe(false);

    press(content);

    expect(menu.isOpened()).toBe(true);

    popup.destroy();
  });

  it('should close, and not throw, on a press dispatched on the document itself', () => {
    const { menu, popup } = openMenuWithPopup(menuContainer => menuContainer.querySelector('li')!);

    expect(() => {
      document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    }).not.toThrow();
    expect(menu.isOpened()).toBe(false);

    popup.destroy();
  });

  it('should close on a press in a popup that was opened from outside the menu', () => {
    const { menu, popup, content } = openMenuWithPopup(() => outside);

    press(content);

    expect(menu.isOpened()).toBe(false);

    popup.destroy();
  });

  it('should close on a press outside the menu and its popup', () => {
    const { menu, popup } = openMenuWithPopup(menuContainer => menuContainer.querySelector('li')!);

    press(outside);

    expect(menu.isOpened()).toBe(false);

    popup.destroy();
  });
});
