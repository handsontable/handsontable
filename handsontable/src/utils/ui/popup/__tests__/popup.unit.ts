import { injectRealCoreStyles, removeRealCoreStyles } from '../../../../../test/helpers/realCoreStyles';
import { createTestContext } from '../../__tests__/testContext';
import { FOCUS_LAYER_ATTRIBUTE } from '../marker';
import { createPopup } from '../popup';
import type { PopupOptions, PopupPlacementProfile } from '../types';
import { createHotStub } from './hotStub';

/**
 * Builds a popup on a stubbed grid, with a profile that records each placement.
 *
 * @param {object} [options] Options to replace.
 * @param {object} [hotOverrides] Members of the grid stub to replace.
 * @returns {object} The popup and what the test asserts on.
 */
function setup(options: Partial<PopupOptions> = {}, hotOverrides: Record<string, unknown> = {}) {
  const stub = createHotStub(hotOverrides);
  const content = document.createElement('div');
  const anchor = document.createElement('button');
  const profile: PopupPlacementProfile & { place: jest.Mock } = { position: 'absolute', place: jest.fn() };
  const onClose = jest.fn();

  document.body.appendChild(anchor);

  const popup = createPopup({
    ...createTestContext(),
    hot: stub.hot,
    id: 'popup-1',
    content,
    getAnchor: () => anchor,
    profile,
    onClose,
    ...options,
  });

  return { ...stub, popup, content, anchor, profile, onClose };
}

afterEach(() => {
  document.body.replaceChildren();
  document.getElementById('handsontable-core-styles')?.remove();
});

describe('createPopup', () => {
  it('builds a closed popup in the grid\'s portal, with the content, the id, the direction, and the position', async() => {
    const { popup, portal, content } = setup({ className: 'htFiltersConditionsMenu' });

    expect(popup.element.parentElement).toBe(portal);
    expect(popup.element.className).toBe('ht-popup handsontable htFiltersConditionsMenu');
    // The grid's id comes first: the DOM id is page-wide, the popup's id is the grid's own.
    expect(popup.element.id).toBe('ht_stub-popup-1');
    expect(popup.element.dir).toBe('ltr');
    expect(popup.element.style.position).toBe('absolute');
    expect(popup.element.firstChild).toBe(content);
    expect(popup.element.hasAttribute('data-ht-open')).toBe(false);
    expect(popup.isOpened()).toBe(false);
    // The grid's own document is the grid's to style: the popup injects nothing into it.
    expect(document.getElementById('handsontable-core-styles')).toBeNull();
  });

  it('takes the direction of an RTL grid and the position of its profile', async() => {
    const { popup } = setup({ profile: { position: 'fixed', place: jest.fn() } }, { isRtl: () => true });

    expect(popup.element.dir).toBe('rtl');
    expect(popup.element.style.position).toBe('fixed');
  });

  it('leaves the theme to the portal, which has it already', async() => {
    const { popup, hot } = setup();

    expect(popup.element.classList.contains('ht-theme-main')).toBe(false);
    expect(hot.addHook).not.toHaveBeenCalled();
  });

  it('carries the grid\'s theme in another container and follows a theme change until it is destroyed', async() => {
    const container = document.createElement('div');

    document.body.appendChild(container);

    const { popup, runHooks, countHooks } = setup({ container });

    expect(popup.element.parentElement).toBe(container);
    expect(popup.element.classList.contains('ht-theme-main')).toBe(true);

    runHooks('afterSetTheme', 'ht-theme-horizon');

    expect(popup.element.classList.contains('ht-theme-main')).toBe(false);
    expect(popup.element.classList.contains('ht-theme-horizon')).toBe(true);

    popup.destroy();

    expect(countHooks('afterSetTheme')).toBe(0);
    expect(popup.element.isConnected).toBe(false);
  });

  it('adds no theme class for a grid without a theme', async() => {
    const container = document.createElement('div');
    const { popup } = setup({ container }, { getCurrentThemeName: () => null });

    expect(popup.element.className).toBe('ht-popup handsontable');
  });

  it('injects the core styles into another document once, and only when the grid injects its own', async() => {
    // A frame's document: its elements are no instances of this window's classes, as in a real
    // host page around an iframe.
    const frame = document.body.appendChild(document.createElement('iframe'));
    const other = frame.contentDocument as Document;
    const container = other.body.appendChild(other.createElement('div'));

    setup({ container, id: 'popup-a' });
    setup({ container, id: 'popup-b' });

    expect(other.head.querySelectorAll('#handsontable-core-styles').length).toBe(1);
    // The grid's own document is the grid's to style.
    expect(document.getElementById('handsontable-core-styles')).toBeNull();

    const silent = document.implementation.createHTMLDocument('host');

    setup(
      { container: silent.body.appendChild(silent.createElement('div')) },
      { stylesHandler: { isCoreCssInjectionEnabled: () => false } }
    );

    expect(silent.getElementById('handsontable-core-styles')).toBeNull();
  });

  it('shows the popup before it places it, against the anchor of that moment', async() => {
    const { popup, profile, anchor, hot } = setup();
    let wasShownAtPlacement = false;

    profile.place.mockImplementation(({ element }) => {
      wasShownAtPlacement = element.hasAttribute('data-ht-open');
    });
    popup.open();

    // A profile reads the popup's size, which a hidden popup does not have.
    expect(wasShownAtPlacement).toBe(true);
    expect(profile.place).toHaveBeenCalledTimes(1);
    expect(profile.place).toHaveBeenCalledWith({ hot, element: popup.element, anchor });
    expect(popup.isOpened()).toBe(true);
  });

  it('draws the popup opened last on top of the ones opened before it', async() => {
    const stub = createHotStub();
    const build = (id: string) => createPopup({
      ...createTestContext(),
      hot: stub.hot,
      id,
      content: document.createElement('div'),
      getAnchor: () => document.body,
      profile: { position: 'absolute', place: jest.fn() },
    });
    // A select inside a panel is built before the panel's own popup.
    const list = build('list');
    const panel = build('panel');

    panel.open();
    list.open();

    // Popups share one stacking level, so the later sibling is the one on top.
    expect(Array.from(stub.portal.children).map(child => child.id)).toEqual(['ht_stub-panel', 'ht_stub-list']);

    panel.close();
    panel.open();

    expect(Array.from(stub.portal.children).map(child => child.id)).toEqual(['ht_stub-list', 'ht_stub-panel']);
  });

  it('places an open popup again on open() and on updatePosition(), and never a closed one', async() => {
    const { popup, profile } = setup();

    popup.updatePosition();

    expect(profile.place).not.toHaveBeenCalled();

    popup.open();
    popup.open();
    popup.updatePosition();

    expect(profile.place).toHaveBeenCalledTimes(3);
  });

  it('closes with the reason, once, and "api" by default', async() => {
    const { popup, onClose } = setup();

    popup.close('escape');

    expect(onClose).not.toHaveBeenCalled();

    popup.open();
    popup.close('scroll');
    popup.close('escape');

    expect(onClose.mock.calls).toEqual([['scroll']]);
    expect(popup.element.hasAttribute('data-ht-open')).toBe(false);
    expect(popup.isOpened()).toBe(false);

    popup.open();
    popup.close();

    expect(onClose).toHaveBeenLastCalledWith('api');
  });

  it('has no focus scope, no shortcut, and no outside-press listener without a focus layer', async() => {
    const { popup, scopeManager, shortcutManager, onClose } = setup();

    popup.open();
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));

    expect(popup.element.hasAttribute(FOCUS_LAYER_ATTRIBUTE)).toBe(false);
    expect(scopeManager.registerScope).not.toHaveBeenCalled();
    expect(shortcutManager.getOrCreateContext).not.toHaveBeenCalled();
    // The owner of such a popup (an input over a list) closes it.
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves nothing behind when its focus scope cannot be registered', async() => {
    const stub = createHotStub();
    const container = document.createElement('div');
    const content = document.createElement('div');

    stub.scopeManager.registerScope.mockImplementation(() => {
      throw new Error('Scope with id "popup-1" already exists');
    });

    expect(() => createPopup({
      ...createTestContext(),
      hot: stub.hot,
      id: 'popup-1',
      container,
      content,
      getAnchor: () => document.body,
      profile: { position: 'absolute', place: jest.fn() },
      focus: { shortcutsContextName: 'popup:1', focusOnOpen: () => {} },
    })).toThrow();
    expect(container.children.length).toBe(0);
    expect(stub.countHooks('afterSetTheme')).toBe(0);
    // The content stays where the caller had it, and no shortcuts context was made for the popup.
    expect(content.parentElement).toBeNull();
    expect(stub.shortcutManager.getOrCreateContext).not.toHaveBeenCalled();
  });

  it('removes no hook from a grid that is destroyed already', async() => {
    const container = document.body.appendChild(document.createElement('div'));
    const { popup, hot, stub } = setup({ container });

    stub.isDestroyed = true;
    popup.destroy();

    expect(hot.removeHook).not.toHaveBeenCalled();
    expect(popup.element.isConnected).toBe(false);
  });

  describe('with the core stylesheet', () => {
    beforeEach(() => injectRealCoreStyles());
    afterEach(() => removeRealCoreStyles());

    it('is not displayed while closed, is displayed while open, and sits above a modal of the page', async() => {
      const { popup } = setup();

      expect(getComputedStyle(popup.element).display).toBe('none');

      popup.open();

      expect(getComputedStyle(popup.element).display).not.toBe('none');
      expect(getComputedStyle(popup.element).zIndex).toBe('1060');

      popup.close();

      expect(getComputedStyle(popup.element).display).toBe('none');
    });
  });

  it('closes an open popup when it is destroyed', async() => {
    const { popup, onClose } = setup();

    popup.open();
    popup.destroy();

    expect(onClose.mock.calls).toEqual([['api']]);
  });
});
