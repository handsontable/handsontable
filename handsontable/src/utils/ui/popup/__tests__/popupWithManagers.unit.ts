import EventManager from '../../../../eventManager';
import type { HotInstance } from '../../../../core/types';
import { createFocusScopeManager, type FocusScopeManager } from '../../../../focusManager/scopeManager';
import { createShortcutManager } from '../../../../shortcuts/manager';
import { isInGridScope } from '../../../../focusManager/scopes/grid';
import { isInsideFocusOwnerOf } from '../marker';
import { createPopup } from '../popup';
import type { PopupFocusOptions, PopupOptions } from '../types';

// Each stand-in gets an id of its own, as each grid does.
let gridCount = 0;

/**
 * The popup on the grid's real focus scope manager and shortcut manager, with a grid scope that
 * answers through the real one's `isInGridScope()` (`focusManager/scopes/grid.ts`). The other unit files stub both
 * managers, so they cannot show how the popup's scope and the grid's scope answer the same event.
 *
 * @returns {object} The grid stand-in, its managers, and a popup builder.
 */
function setup() {
  const wrapper = document.createElement('div');
  const container = document.createElement('div');
  const portal = document.createElement('div');
  let isListening = false;

  wrapper.appendChild(container);
  document.body.append(wrapper, portal);

  gridCount += 1;

  const members: Record<string, unknown> = {
    guid: `ht_real${gridCount}`,
    rootDocument: document,
    rootWindow: window,
    rootWrapperElement: wrapper,
    rootPortalElement: portal,
    rootElement: container,
    isDestroyed: false,
    listen: () => {
      isListening = true;
    },
    unlisten: () => {
      isListening = false;
    },
    isListening: () => isListening,
    isRtl: () => false,
    getCurrentThemeName: () => 'ht-theme-main',
    stylesHandler: { isCoreCssInjectionEnabled: () => false },
    addHook: () => {},
    removeHook: () => {},
    getSelectedRangeActive: () => undefined,
    getFocusManager: () => ({ focusOnHighlightedCell: () => {} }),
  };
  // The managers read a handful of members; a whole instance is not needed to run them.
  const hot = members as unknown as HotInstance;
  const shortcutManager = createShortcutManager({
    ownerWindow: window,
    handleEvent: () => isListening,
    beforeKeyDown: () => {},
    afterKeyDown: () => {},
  });

  shortcutManager.addContext('grid');
  members.getShortcutManager = () => shortcutManager;

  const manager: FocusScopeManager = createFocusScopeManager(hot);

  members.getFocusScopeManager = () => manager;
  manager.registerScope('grid', container, {
    // The grid scope's own answer (`focusManager/scopes/grid.ts`), not a copy of it.
    contains: (target: HTMLElement) => isInGridScope(container, portal, target),
  });

  /**
   * Builds a popup whose content is one button, which takes the focus on open.
   *
   * @param {string} id The popup's id.
   * @param {string} contextName Its shortcuts context.
   * @param {HTMLElement} anchor The element it is opened from.
   * @param {object} [options] Popup options to replace.
   * @param {object} [focus] Focus options to replace.
   * @returns {object} The popup, its button, and its close callback.
   */
  const createTestPopup = (
    id: string, contextName: string, anchor: HTMLElement,
    options: Partial<PopupOptions> = {}, focus: Partial<PopupFocusOptions> = {}
  ) => {
    const content = document.createElement('button');
    const onClose = jest.fn();
    const popup = createPopup({
      rootDocument: document,
      eventManager: new EventManager({}),
      ariaTags: true,
      hot,
      id,
      content,
      getAnchor: () => anchor,
      profile: { position: 'absolute', place: () => {} },
      onClose,
      focus: {
        shortcutsContextName: contextName,
        fallbackShortcutsContextName: 'grid',
        focusOnOpen: () => content.focus(),
        ...focus,
      },
      ...options,
    });

    return { popup, content, onClose };
  };

  return { hot, container, portal, manager, shortcutManager, createTestPopup, isListening: () => isListening };
}

/**
 * Clicks an element as a pointer does: a press, a release, and the click.
 *
 * @param {Element} element The element.
 */
function click(element: Element) {
  ['mousedown', 'mouseup', 'click'].forEach((type) => {
    element.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true }));
  });
}

/**
 * Presses a key on an element.
 *
 * @param {Element} element The element.
 * @param {string} key The key.
 */
function keyDown(element: Element, key: string) {
  element.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true }));
}

beforeEach(() => {
  jest.spyOn(document, 'hasFocus').mockReturnValue(true);
});

afterEach(() => {
  jest.restoreAllMocks();
  document.body.replaceChildren();
});

describe('a popup on the real focus scope and shortcut managers', () => {
  it('keeps its scope and its context when a button inside the grid opens it in a click handler', async() => {
    const { container, manager, shortcutManager, createTestPopup } = setup();
    const button = container.appendChild(document.createElement('button'));
    const { popup, content, onClose } = createTestPopup('panel', 'popup:panel', button);

    button.addEventListener('click', () => popup.open());
    click(button);

    // The manager judges the click by its target, which is in the grid's scope; the popup takes
    // the scope back, because the focus is in the popup.
    expect(popup.isOpened()).toBe(true);
    expect(document.activeElement).toBe(content);
    expect(manager.getActiveScopeId()).toBe('panel');
    expect(shortcutManager.getActiveContextName()).toBe('popup:panel');

    keyDown(content, 'Escape');

    expect(onClose.mock.calls).toEqual([['escape']]);
    // The click did not focus the button (the body had the focus when the popup opened), so the
    // focus goes back to the anchor, the button, which is in the grid's scope.
    expect(document.activeElement).toBe(button);
    expect(manager.getActiveScopeId()).toBe('grid');
    expect(shortcutManager.getActiveContextName()).toBe('grid');
  });

  it('closes when a grid shortcut moved the focus out of it', async() => {
    const { container, manager, createTestPopup } = setup();
    const cell = container.appendChild(document.createElement('button'));
    const { popup, onClose } = createTestPopup('panel', 'popup:panel', container);

    popup.open();
    // A command of the fallback context (select all) focuses a cell: the grid's scope takes over.
    cell.focus();

    // Open with the keyboard elsewhere, the popup could not be closed by a key any more.
    expect(onClose.mock.calls).toEqual([['outside']]);
    expect(popup.isOpened()).toBe(false);
    expect(document.activeElement).toBe(cell);
    expect(manager.getActiveScopeId()).toBe('grid');
  });

  it('answers Escape when it opens while the grid does not listen', async() => {
    const { container, createTestPopup, isListening } = setup();
    const { popup, content, onClose } = createTestPopup('panel', 'popup:panel', container);

    expect(isListening()).toBe(false);

    popup.open();
    keyDown(content, 'Escape');

    expect(onClose.mock.calls).toEqual([['escape']]);
  });

  it('stops listening again when a page button opened it and the focus goes back to that button', async() => {
    const { container, manager, createTestPopup, isListening } = setup();
    const pageButton = document.createElement('button');
    const { popup, content } = createTestPopup('panel', 'popup:panel', container);

    document.body.appendChild(pageButton);

    for (let cycle = 0; cycle < 3; cycle++) {
      pageButton.focus();
      popup.open();

      expect(isListening()).toBe(true);

      keyDown(content, 'Escape');

      expect(document.activeElement).toBe(pageButton);
      expect(isListening()).toBe(false);
      expect(manager.getActiveScopeId()).toBe(null);
    }
  });

  it('returns the focus and the listening state when it closes with a popup opened from it still open', async() => {
    const { container, createTestPopup, isListening } = setup();
    const pageButton = document.createElement('button');
    const parent = createTestPopup('panel', 'popup:panel', container);

    document.body.appendChild(pageButton);
    pageButton.focus();
    parent.popup.open();

    const child = createTestPopup('list', 'popup:list', parent.content);

    // The owner closes the child when the parent closes, after the parent returned the focus.
    parent.onClose.mockImplementation(() => child.popup.close('api'));
    child.popup.open();

    expect(document.activeElement).toBe(child.content);

    parent.popup.close('api');

    expect(document.activeElement).toBe(pageButton);
    expect(isListening()).toBe(false);
  });

  it('keeps the grid listening when the focus returns into a shadow tree inside the grid', async() => {
    const { container, createTestPopup, isListening } = setup();
    const host = document.createElement('div');
    const inner = document.createElement('button');

    // A web component in a cell: the focused element sits behind a shadow root.
    host.attachShadow({ mode: 'open' }).appendChild(inner);
    container.appendChild(host);
    inner.focus();

    const { popup, content } = createTestPopup('panel', 'popup:panel', container);

    popup.open();
    keyDown(content, 'Escape');

    expect(host.shadowRoot!.activeElement).toBe(inner);
    expect(isListening()).toBe(true);
  });

  it('keeps the grid listening when it listened before the popup opened', async() => {
    const { hot, container, createTestPopup, isListening } = setup();
    const pageButton = document.createElement('button');
    const { popup, content } = createTestPopup('panel', 'popup:panel', container);

    document.body.appendChild(pageButton);
    pageButton.focus();
    hot.listen();
    popup.open();
    keyDown(content, 'Escape');

    expect(document.activeElement).toBe(pageButton);
    expect(isListening()).toBe(true);
  });

  it('keeps Tab away from the grid\'s shortcuts, and leaves the browser\'s move alone', async() => {
    const { container, shortcutManager, createTestPopup } = setup();
    const gridTab = jest.fn();

    shortcutManager.getContext('grid')!.addShortcut({
      keys: [['Tab'], ['Shift', 'Tab']], group: 'test', callback: gridTab,
    });

    const { popup, content } = createTestPopup('panel', 'popup:panel', container);

    popup.open();

    const tab = new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true });

    content.dispatchEvent(tab);

    // The fallback context would move the grid's selection and take the focus out of the popup.
    expect(gridTab).not.toHaveBeenCalled();
    // The browser still moves the focus to the popup's next control.
    expect(tab.defaultPrevented).toBe(false);
    expect(popup.isOpened()).toBe(true);

    popup.close('api');
    content.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true }));

    // Closed, the popup claims nothing: the key is the grid's again.
    expect(gridTab).toHaveBeenCalledTimes(1);
  });

  it('puts the cells out of the keyboard\'s reach while it is open, and gives them back', async() => {
    const { container, manager, createTestPopup } = setup();
    const { popup } = createTestPopup('panel', 'popup:panel', container);

    expect(manager.isGridBodyCovered()).toBe(false);

    popup.open();

    // The editor manager and the content shortcuts ask this before they touch a cell.
    expect(manager.isGridBodyCovered()).toBe(true);

    popup.close('escape');

    expect(manager.isGridBodyCovered()).toBe(false);
  });

  it('adds no element to the popup: its scope has no focus catchers', async() => {
    const { container, createTestPopup } = setup();
    const { popup, content } = createTestPopup('panel', 'popup:panel', container);

    popup.open();

    expect(Array.from(popup.element.children)).toEqual([content]);
  });

  it('closes one popup per Escape when a popup and its child share a context', async() => {
    const { container, createTestPopup } = setup();
    const parent = createTestPopup('menu', 'popup:menu', container);

    parent.popup.open();

    const child = createTestPopup('submenu', 'popup:menu', parent.content);

    child.popup.open();
    keyDown(child.content, 'Escape');

    expect(child.onClose.mock.calls).toEqual([['escape']]);
    expect(parent.onClose).not.toHaveBeenCalled();
    // The focus went back to the parent's button, and the parent holds the scope again.
    expect(document.activeElement).toBe(parent.content);

    click(parent.content);
    keyDown(parent.content, 'Escape');

    expect(parent.onClose.mock.calls).toEqual([['escape']]);
  });

  it('closes one popup per Escape also when the child was created before its parent', async() => {
    const { container, createTestPopup } = setup();
    const slot = document.createElement('button');
    // The shortcut manager reaches the child's Escape first, then the parent's, for one press.
    const child = createTestPopup('submenu', 'popup:menu', slot);
    const parent = createTestPopup('menu', 'popup:menu', container);

    parent.popup.element.appendChild(slot);
    parent.popup.open();
    child.popup.open();
    keyDown(child.content, 'Escape');

    expect(child.onClose.mock.calls).toEqual([['escape']]);
    expect(parent.onClose).not.toHaveBeenCalled();
    expect(parent.popup.isOpened()).toBe(true);
  });

  it('counts a press in a child popup as its own inside a shadow root', async() => {
    const { container, createTestPopup } = setup();
    const host = document.body.appendChild(document.createElement('div'));
    const shadowContainer = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
    const parent = createTestPopup('menu', 'popup:menu', container, { container: shadowContainer });

    parent.popup.open();

    const child = createTestPopup('submenu', 'popup:submenu', parent.content, { container: shadowContainer });

    child.popup.open();
    child.content.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));

    expect(parent.onClose).not.toHaveBeenCalled();
    expect(child.onClose).not.toHaveBeenCalled();
  });

  it('keeps the popups of two grids apart when they use the same ids', async() => {
    const first = setup();
    const second = setup();
    const build = ({ container, createTestPopup }: ReturnType<typeof setup>) => {
      const parent = createTestPopup('menu', 'popup:menu', container);

      parent.popup.open();

      const child = createTestPopup('submenu', 'popup:submenu', parent.content);

      child.popup.open();

      return { parent, child };
    };
    const one = build(first);
    const two = build(second);

    expect(one.parent.popup.element.id).not.toBe(two.parent.popup.element.id);

    two.child.content.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));

    // The press is in the second grid's child: its parent stays open.
    expect(two.parent.onClose).not.toHaveBeenCalled();
    expect(two.child.onClose).not.toHaveBeenCalled();
  });

  it('stays open on a press inside a popup opened from it, however deep', async() => {
    const { container, createTestPopup } = setup();
    const first = createTestPopup('first', 'popup:first', container);

    first.popup.open();

    const second = createTestPopup('second', 'popup:second', first.content);

    second.popup.open();

    const third = createTestPopup('third', 'popup:third', second.content);

    third.popup.open();
    third.content.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));

    expect(first.onClose).not.toHaveBeenCalled();
    expect(second.onClose).not.toHaveBeenCalled();
    expect(third.onClose).not.toHaveBeenCalled();

    // A press elsewhere in the first popup (not on the button that opens the second) is outside
    // the two opened from it.
    const elsewhere = first.popup.element.appendChild(document.createElement('span'));

    elsewhere.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));

    expect(first.onClose).not.toHaveBeenCalled();
    expect(second.onClose.mock.calls).toEqual([['outside']]);
    expect(third.onClose.mock.calls).toEqual([['outside']]);
  });

  it('keeps its scope when it renders inside the grid\'s own element', async() => {
    const { container, manager, createTestPopup } = setup();
    const { popup, content } = createTestPopup('list', 'popup:list', container, { container });

    popup.open();
    // A focus that comes back into the popup, with no click: the layer's click listener would take
    // the scope back and hide what the grid scope answered.
    content.blur();
    content.focus();

    // The grid's scope is registered first and contains the popup's element; it must not claim it.
    expect(manager.getActiveScopeId()).toBe('list');
  });

  it('leaves a listening grid and the focus alone when its profile closes it during the placement', async() => {
    const { hot, container, createTestPopup, isListening } = setup();
    const pageButton = document.body.appendChild(document.createElement('button'));
    const { popup } = createTestPopup('panel', 'popup:panel', container, {
      profile: { position: 'absolute', place: () => popup.close('api') },
    });

    pageButton.focus();
    hot.listen();
    popup.open();

    expect(popup.isOpened()).toBe(false);
    expect(isListening()).toBe(true);
    expect(document.activeElement).toBe(pageButton);
  });

  it('takes no scope and makes no grid listen when `focusOnOpen()` closes it', async() => {
    const { container, manager, createTestPopup, isListening } = setup();
    const { popup } = createTestPopup('panel', 'popup:panel', container, {}, {
      focusOnOpen: () => popup.close('api'),
    });

    popup.open();

    expect(popup.isOpened()).toBe(false);
    expect(manager.getActiveScopeId()).toBeNull();
    expect(isListening()).toBe(false);
  });

  it('gives no focus and no listening state back when `focusOnOpen()` closes it over a focusable anchor', async() => {
    const { container, manager, createTestPopup, isListening } = setup();
    // Inside the grid's wrapper: a focus returned here would make the grid listen.
    const anchor = container.appendChild(document.createElement('button'));
    const { popup } = createTestPopup('panel', 'popup:panel', anchor, {}, {
      focusOnOpen: () => popup.close('api'),
    });

    popup.open();

    expect(popup.isOpened()).toBe(false);
    expect(document.activeElement).toBe(document.body);
    expect(manager.getActiveScopeId()).toBeNull();
    expect(isListening()).toBe(false);
  });

  it('opens and closes as usual after a `focusOnOpen()` that closed it once', async() => {
    const { container, manager, createTestPopup, isListening } = setup();
    const pageButton = document.body.appendChild(document.createElement('button'));
    let closesOnOpen = true;
    const { popup, content } = createTestPopup('panel', 'popup:panel', container, {}, {
      focusOnOpen: () => (closesOnOpen ? popup.close('api') : content.focus()),
    });

    pageButton.focus();
    popup.open();
    closesOnOpen = false;
    popup.open();

    expect(manager.getActiveScopeId()).toBe('panel');
    expect(isListening()).toBe(true);

    popup.close('api');

    expect(manager.getActiveScopeId()).not.toBe('panel');
    expect(document.activeElement).toBe(pageButton);
    expect(isListening()).toBe(false);
  });

  it('gives the listening state back when two popups that are not nested close one after the other', async() => {
    const { container, manager, createTestPopup, isListening } = setup();
    const pageButton = document.body.appendChild(document.createElement('button'));
    const otherButton = document.body.appendChild(document.createElement('button'));
    const first = createTestPopup('panel', 'popup:panel', container);
    // Opened through the API while the first one is open, and not from inside it.
    const second = createTestPopup('dialog', 'popup:dialog', container, {}, {
      returnFocus: () => otherButton.focus(),
    });

    pageButton.focus();
    first.popup.open();
    second.popup.open();

    // The second one took the focus and the scope, so the first one closed. It is not the last
    // open layer: the grid keeps listening for the second one.
    expect(first.onClose.mock.calls).toEqual([['outside']]);
    expect(isListening()).toBe(true);

    second.popup.close('api');

    expect(document.activeElement).toBe(otherButton);
    // No scope was active when the focus landed on the page, so the scope manager stopped nothing.
    expect(manager.getActiveScopeId()).toBeNull();
    // The second one opened while the first had made the grid listen: the state from before both
    // is the one given back.
    expect(isListening()).toBe(false);
  });

  it('lets a popup of each of two grids answer one Escape', async() => {
    const first = setup();
    const second = setup();
    const one = first.createTestPopup('panel', 'popup:panel', first.container);
    // Opened through the API with the focus left where it is, so the first popup keeps its scope.
    const two = second.createTestPopup('panel', 'popup:panel', second.container, {}, { focusOnOpen: () => {} });

    one.popup.open();
    two.popup.open();
    keyDown(one.content, 'Escape');

    expect(one.onClose.mock.calls).toEqual([['escape']]);
    expect(two.onClose.mock.calls).toEqual([['escape']]);
  });

  it('gives the listening state back when the parent closes first and its child closes last', async() => {
    const { container, createTestPopup, isListening } = setup();
    const pageButton = document.body.appendChild(document.createElement('button'));
    const parent = createTestPopup('panel', 'popup:panel', container);

    pageButton.focus();
    parent.popup.open();

    const child = createTestPopup('list', 'popup:list', parent.content);

    child.popup.open();
    // The owner does not close the child here: the parent returns the focus to the page button, the
    // child loses it and closes itself, last.
    parent.popup.close('api');

    expect(child.onClose.mock.calls).toEqual([['outside']]);
    expect(document.activeElement).toBe(pageButton);
    // The child opened while its parent had made the grid listen; the state from before both is kept.
    expect(isListening()).toBe(false);
  });

  it('takes no scope when its profile closes it during the placement', async() => {
    const { container, manager, shortcutManager, createTestPopup } = setup();
    const { popup } = createTestPopup('panel', 'popup:panel', container, {
      profile: { position: 'absolute', place: () => popup.close('api') },
    });

    popup.open();

    expect(popup.isOpened()).toBe(false);
    expect(manager.getActiveScopeId()).toBeNull();
    expect(shortcutManager.getActiveContextName()).toBe('grid');
  });
});

describe('isInsideFocusOwnerOf', () => {
  it('finds a focus owner between the container and the element, and nothing else', async() => {
    const container = document.createElement('div');
    const owner = container.appendChild(document.createElement('div'));
    const inside = owner.appendChild(document.createElement('button'));
    const beside = container.appendChild(document.createElement('button'));

    owner.setAttribute('data-ht-focus-layer', '');

    expect(isInsideFocusOwnerOf(container, inside)).toBe(true);
    expect(isInsideFocusOwnerOf(container, owner)).toBe(true);
    expect(isInsideFocusOwnerOf(container, beside)).toBe(false);

    // A container that is itself a focus owner (a menu's own grid) keeps its elements.
    const menu = document.createElement('div');
    const item = menu.appendChild(document.createElement('button'));

    menu.className = 'ht-menu';

    expect(isInsideFocusOwnerOf(menu, item)).toBe(false);
    // An owner outside the container is not this container's business.
    expect(isInsideFocusOwnerOf(container, item)).toBe(false);
  });
});
