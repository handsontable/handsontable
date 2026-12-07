import { countListeners, createTestContext } from '../../__tests__/testContext';
import { FOCUS_LAYER_ATTRIBUTE, FOCUS_OWNER_SELECTOR } from '../marker';
import { createPopup } from '../popup';
import type { PopupFocusOptions, PopupOptions } from '../types';
import { createHotStub } from './hotStub';

/**
 * Builds a popup with a focus layer: a button inside it takes the focus on open, and a button
 * outside it holds the focus before.
 *
 * @param {object} [focus] Focus options to replace.
 * @param {object} [options] Popup options to replace.
 * @returns {object} The popup and what the test asserts on.
 */
function setup(focus: Partial<PopupFocusOptions> = {}, options: Partial<PopupOptions> = {}) {
  const stub = createHotStub();
  const context = createTestContext();
  const content = document.createElement('button');
  const opener = document.createElement('button');
  const elsewhere = document.createElement('input');
  const onClose = jest.fn();

  document.body.append(opener, elsewhere);
  opener.focus();

  const popup = createPopup({
    ...context,
    hot: stub.hot,
    id: 'panel',
    content,
    getAnchor: () => opener,
    profile: { position: 'absolute', place: jest.fn() },
    onClose,
    focus: {
      shortcutsContextName: 'popup:panel',
      focusOnOpen: () => content.focus(),
      ...focus,
    },
    ...options,
  });

  /**
   * Presses an element, as a pointer does before its click.
   *
   * @param {Element} element The pressed element.
   * @param {string} [type] The event type.
   */
  const press = (element: Element, type = 'mousedown') => {
    element.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true }));
  };

  return { ...stub, eventManager: context.eventManager, popup, content, opener, elsewhere, onClose, press };
}

beforeEach(() => {
  // jsdom reports no focus for a document whose focus is on the body; a browser window does.
  jest.spyOn(document, 'hasFocus').mockReturnValue(true);
});

afterEach(() => {
  jest.restoreAllMocks();
  document.body.replaceChildren();
});

describe('the focus layer of a popup', () => {
  it('marks the popup as a focus owner the focus manager recognizes', async() => {
    const { popup } = setup();

    expect(popup.element.hasAttribute(FOCUS_LAYER_ATTRIBUTE)).toBe(true);
    expect(popup.element.matches(FOCUS_OWNER_SELECTOR)).toBe(true);
  });

  it('registers one focus scope under the popup\'s id, enabled only while the popup is open', async() => {
    const { popup, scopeManager } = setup({ fallbackShortcutsContextName: 'grid' });
    const [id, container, scope] = scopeManager.registerScope.mock.calls[0];

    expect(scopeManager.registerScope).toHaveBeenCalledTimes(1);
    expect(id).toBe('panel');
    expect(container).toBe(popup.element);
    expect(scope.shortcutsContextName).toBe('popup:panel');
    expect(scope.fallbackShortcutsContextName).toBe('grid');
    expect(scope.type).toBe('inline');
    // No catchers: they would be two extra children of the popup, and tab stops with no role.
    expect(scope.enableFocusCatchers).toBe(false);
    // The grid starts no edit and runs no content shortcut on the cells while the popup is open.
    expect(scope.coversGridBody).toBe(true);
    expect(scope.runOnlyIf()).toBe(false);

    popup.open();

    expect(scope.runOnlyIf()).toBe(true);
  });

  it('registers a modal scope with no fallback context for a modal popup', async() => {
    const { scopeManager } = setup({ modal: true });
    const [, , scope] = scopeManager.registerScope.mock.calls[0];

    expect(scope.type).toBe('modal');
    expect(scope.fallbackShortcutsContextName).toBeUndefined();
  });

  it('moves the focus into the popup, then activates the scope, when the popup opens', async() => {
    const { popup, content, scopeManager } = setup();
    let focusedAtActivation: Element | null = null;

    scopeManager.activateScope.mockImplementation(() => {
      focusedAtActivation = document.activeElement;
    });
    popup.open();

    expect(document.activeElement).toBe(content);
    expect(scopeManager.activateScope).toHaveBeenCalledWith('panel');
    expect(focusedAtActivation).toBe(content);
  });

  it('closes on Escape through one shortcut in the popup\'s context, only while open', async() => {
    const { popup, shortcutManager, shortcuts, onClose } = setup();

    expect(shortcutManager.getOrCreateContext).toHaveBeenCalledWith('popup:panel');
    expect(shortcuts.map(shortcut => shortcut.keys)).toEqual([[['Escape']], [['Tab'], ['Shift', 'Tab']]]);
    expect(shortcuts[0].runOnlyIf!()).toBe(false);

    popup.open();

    expect(shortcuts[0].runOnlyIf!()).toBe(true);

    shortcuts[0].callback(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(onClose.mock.calls).toEqual([['escape']]);
  });

  it('leaves Escape to another popup while that one holds the scope', async() => {
    const { popup, shortcuts, scopeManager } = setup();

    popup.open();
    // A popup opened from this one, in the same context, took the scope.
    scopeManager.activateScope('submenu');

    expect(shortcuts[0].runOnlyIf!()).toBe(false);
  });

  it('leaves Tab to another popup while that one holds the scope', async() => {
    const { popup, shortcuts, scopeManager } = setup();

    popup.open();

    expect(shortcuts[1].runOnlyIf!()).toBe(true);

    scopeManager.activateScope('submenu');

    expect(shortcuts[1].runOnlyIf!()).toBe(false);
  });

  it('makes the grid listen when it opens, so the shortcuts run', async() => {
    const { popup, hot } = setup();

    popup.open();

    expect(hot.listen).toHaveBeenCalledTimes(1);
  });

  it('closes on a press outside the popup, by mouse and by touch', async() => {
    const { popup, elsewhere, onClose, press } = setup();

    popup.open();
    press(elsewhere);

    expect(onClose.mock.calls).toEqual([['outside']]);

    popup.open();
    press(elsewhere, 'touchstart');

    expect(onClose.mock.calls).toEqual([['outside'], ['outside']]);
  });

  it('stays open on a press inside the popup and on a press on the element that opens it', async() => {
    const { popup, content, opener, onClose, press } = setup();

    popup.open();
    press(content);
    // The opener's own handler answers that press: closing here would make its click open again.
    press(opener);

    expect(onClose).not.toHaveBeenCalled();
  });

  it('listens for a press only while the popup is open', async() => {
    const { popup, eventManager, elsewhere, onClose, press } = setup();

    expect(countListeners(eventManager, document as unknown as Element)).toBe(0);

    popup.open();

    // A press by mouse, a press by touch, the click that takes the scope back, and the release
    // that makes the grid listen again.
    expect(countListeners(eventManager, document as unknown as Element)).toBe(4);

    popup.close('api');
    press(elsewhere);

    expect(countListeners(eventManager, document as unknown as Element)).toBe(0);
    expect(onClose.mock.calls).toEqual([['api']]);
  });

  it('closes on a press in the parent page of a grid in a frame', async() => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const stub = createHotStub({ rootDocument: frame.contentDocument, rootWindow: frame.contentWindow });
    const content = document.createElement('button');
    const onClose = jest.fn();
    const popup = createPopup({
      ...createTestContext(),
      hot: stub.hot,
      id: 'panel',
      content,
      getAnchor: () => frame.contentDocument!.body,
      profile: { position: 'absolute', place: jest.fn() },
      onClose,
      focus: { shortcutsContextName: 'popup:panel', focusOnOpen: () => content.focus() },
    });
    const parentButton = document.body.appendChild(document.createElement('button'));

    popup.open();
    parentButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));

    expect(onClose.mock.calls).toEqual([['outside']]);

    popup.destroy();
  });

  it('takes the scope back after a click in its own document when the grid lives in a frame', async() => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const stub = createHotStub({ rootDocument: frame.contentDocument, rootWindow: frame.contentWindow });
    const content = document.createElement('button');
    const popup = createPopup({
      ...createTestContext(),
      hot: stub.hot,
      id: 'panel',
      content,
      getAnchor: () => frame.contentDocument!.body,
      profile: { position: 'absolute', place: jest.fn() },
      onClose: jest.fn(),
      focus: { shortcutsContextName: 'popup:panel', focusOnOpen: () => content.focus() },
    });

    popup.open();
    stub.scopeManager.activateScope('grid');
    // A click on the popup's own button, in the parent page: it never reaches the frame's document.
    content.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(stub.scopeManager.getActiveScopeId()).toBe('panel');

    popup.destroy();
  });

  it('is destroyed without an error after its grid, and removes its element', async() => {
    const { popup, stub, scopeManager } = setup();
    const gone = () => {
      throw new TypeError('Cannot read properties of null (reading \'activeElement\')');
    };

    popup.open();
    // A destroyed grid: its managers read documents that are gone.
    stub.isDestroyed = true;
    scopeManager.deactivateScope.mockImplementation(gone);
    scopeManager.unregisterScope.mockImplementation(gone);

    expect(() => popup.destroy()).not.toThrow();
    expect(popup.element.isConnected).toBe(false);
  });

  it('falls back to the opener when the highlighted cell is rendered and does not take the focus', async() => {
    const { popup, opener, content, focusManager } = setup({ returnFocus: 'highlighted-cell' });

    // A cell editor open on the cell keeps the focus manager from moving the focus to it.
    focusManager.focusOnHighlightedCell.mockImplementation(() => {});
    popup.open();

    expect(document.activeElement).toBe(content);

    popup.close('escape');

    expect(document.activeElement).toBe(opener);
  });

  it('stops the walk up the frames at a parent page of another origin, and opens', async() => {
    const readParentDocument = jest.fn(() => {
      throw new Error('SecurityError');
    });
    // A grid in a frame whose parent page is of another origin: the browser gives the frame no
    // `frameElement`, and reading the parent's `document` throws.
    const frameWindow = {
      document,
      frameElement: null,
      parent: Object.defineProperty(Object.create(null), 'document', { get: readParentDocument }),
    };
    const stub = createHotStub({ rootWindow: frameWindow });
    const content = document.createElement('button');
    const popup = createPopup({
      ...createTestContext(),
      hot: stub.hot,
      id: 'panel',
      content,
      getAnchor: () => document.body,
      profile: { position: 'absolute', place: jest.fn() },
      onClose: jest.fn(),
      focus: { shortcutsContextName: 'popup:panel', focusOnOpen: () => content.focus() },
    });

    expect(() => popup.open()).not.toThrow();
    expect(popup.isOpened()).toBe(true);
    expect(readParentDocument).not.toHaveBeenCalled();

    popup.destroy();
  });

  it('deactivates the scope and returns the focus to the opener on close', async() => {
    const { popup, opener, scopeManager } = setup();

    popup.open();
    popup.close('escape');

    expect(scopeManager.deactivateScope).toHaveBeenCalledWith('panel');
    expect(document.activeElement).toBe(opener);
  });

  it('returns the focus when it fell to the document body', async() => {
    const { popup, content, opener } = setup();

    popup.open();
    content.blur();

    expect(document.activeElement).toBe(document.body);

    popup.close('command');

    expect(document.activeElement).toBe(opener);
  });

  it('returns no focus after a press outside: the press decides where the focus goes', async() => {
    const { popup, content, elsewhere, press } = setup();

    popup.open();
    press(elsewhere);

    expect(popup.isOpened()).toBe(false);
    expect(document.activeElement).toBe(content);
  });

  it('returns no focus into a document that lost the focus to another one', async() => {
    const { popup, content } = setup();

    popup.open();
    // The parent page of a frame took the focus; the frame's active element stays on the popup.
    jest.spyOn(document, 'hasFocus').mockReturnValue(false);
    popup.close('scroll');

    expect(document.activeElement).toBe(content);
  });

  it('takes the scope back after a click that the manager gave to another scope', async() => {
    const { popup, opener, scopeManager } = setup();

    popup.open();
    // The manager judged the opening click by its target, a button in the grid's scope.
    scopeManager.activateScope('grid');
    opener.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(scopeManager.getActiveScopeId()).toBe('panel');
  });

  it('takes the scope back after a click in the grid\'s document when the popup renders in another one', async() => {
    const frame = document.createElement('iframe');

    document.body.appendChild(frame);

    const frameDocument = frame.contentDocument!;
    const stub = createHotStub({ rootDocument: frameDocument, rootWindow: frame.contentWindow });
    const content = document.createElement('button');
    const gridButton = frameDocument.createElement('button');

    frameDocument.body.appendChild(gridButton);

    // The grid lives in the frame; the popup renders in the parent page (`uiContainer`).
    const popup = createPopup({
      ...createTestContext(),
      hot: stub.hot,
      id: 'panel',
      content,
      getAnchor: () => gridButton,
      profile: { position: 'absolute', place: jest.fn() },
      onClose: jest.fn(),
      focus: { shortcutsContextName: 'popup:panel', focusOnOpen: () => content.focus() },
    });

    popup.open();
    // The click that opened the popup is dispatched in the frame, where the manager listens.
    stub.scopeManager.activateScope('grid');
    gridButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(popup.element.ownerDocument).toBe(document);
    expect(stub.scopeManager.getActiveScopeId()).toBe('panel');

    popup.destroy();
  });

  it('leaves the scope alone after a click while the focus is outside the popup', async() => {
    const { popup, elsewhere, scopeManager } = setup();

    popup.open();
    elsewhere.focus();
    scopeManager.activateScope('grid');
    elsewhere.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(scopeManager.getActiveScopeId()).toBe('grid');
  });

  it('leaves the focus on an element that took it before the popup closed', async() => {
    const { popup, elsewhere, focusManager } = setup({ returnFocus: 'highlighted-cell' });

    popup.open();
    // A command of the popup put the focus on a real element.
    elsewhere.focus();
    popup.close('command');

    expect(document.activeElement).toBe(elsewhere);
    expect(focusManager.focusOnHighlightedCell).not.toHaveBeenCalled();
  });

  it('returns the focus to the rendered highlighted cell through the focus manager, and listens', async() => {
    const { popup, cell, hot, focusManager } = setup({ returnFocus: 'highlighted-cell' });

    popup.open();
    popup.close('escape');

    expect(focusManager.focusOnHighlightedCell).toHaveBeenCalledWith(cell);
    expect(document.activeElement).toBe(cell);
    // Once for the open, once for the focus that came back into the grid.
    expect(hot.listen).toHaveBeenCalledTimes(2);
  });

  it('does not wait for a highlighted cell that is not rendered, and goes back to the opener', async() => {
    const { popup, opener, stub, focusManager } = setup({ returnFocus: 'highlighted-cell' });

    stub.getCell.mockReturnValue(null);
    popup.open();
    popup.close('escape');

    // The focus manager would wait for the next scroll and take the focus then.
    expect(focusManager.focusOnHighlightedCell).not.toHaveBeenCalled();
    // The focus does not stay in the hidden popup while the element it came from is there.
    expect(document.activeElement).toBe(opener);
  });

  it('leaves the focus alone when no cell is rendered and the opener and the anchor are gone', async() => {
    const { popup, opener, content, stub, focusManager } = setup(
      { returnFocus: 'highlighted-cell' }, { getAnchor: () => null }
    );

    stub.getCell.mockReturnValue(null);
    popup.open();
    opener.remove();
    popup.close('escape');

    expect(focusManager.focusOnHighlightedCell).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(content);
  });

  it('hands the focus return to the owner\'s function, with the reason', async() => {
    const returnFocus = jest.fn();
    const { popup, content } = setup({ returnFocus });

    popup.open();
    popup.close('tab');

    expect(returnFocus.mock.calls).toEqual([['tab']]);
    expect(document.activeElement).toBe(content);
  });

  it('falls back to the highlighted cell when the opener left the document', async() => {
    const { popup, opener, cell } = setup();

    popup.open();
    opener.remove();
    popup.close('escape');

    expect(document.activeElement).toBe(cell);
  });

  it('falls back to the highlighted cell when the opener cannot take the focus', async() => {
    const { popup, opener, cell } = setup();

    popup.open();
    // Hidden with its parent popup, or disabled meanwhile.
    opener.disabled = true;
    popup.close('escape');

    expect(document.activeElement).toBe(cell);
  });

  it('returns the focus to the anchor when no element had the focus at the open', async() => {
    const { popup, opener } = setup();

    // A press on a button does not focus it in every browser, and not inside the grid: the body
    // has the focus when the popup opens. The anchor is the button the user pressed.
    opener.blur();
    popup.open();
    popup.close('escape');

    expect(document.activeElement).toBe(opener);
  });

  it('records the opener again on every open', async() => {
    const { popup, opener, elsewhere } = setup();

    popup.open();
    popup.close('escape');

    expect(document.activeElement).toBe(opener);

    elsewhere.focus();
    popup.open();
    popup.close('escape');

    expect(document.activeElement).toBe(elsewhere);
  });

  it('removes the press listeners when it is destroyed while open', async() => {
    const { popup, eventManager } = setup();

    popup.open();
    popup.destroy();

    expect(countListeners(eventManager, document as unknown as Element)).toBe(0);
  });

  it('removes the scope, the shortcut, and the marker when the popup is destroyed', async() => {
    const { popup, scopeManager, shortcuts, context } = setup();

    popup.open();
    popup.destroy();

    expect(scopeManager.unregisterScope).toHaveBeenCalledWith('panel');
    expect(context.removeShortcutsByGroup).toHaveBeenCalledWith('popup:panel');
    expect(shortcuts.length).toBe(0);
    expect(popup.element.hasAttribute(FOCUS_LAYER_ATTRIBUTE)).toBe(false);
  });
});
