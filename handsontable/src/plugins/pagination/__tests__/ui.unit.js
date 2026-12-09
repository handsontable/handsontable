import { PaginationUI } from '../ui';
import * as C from '../../../i18n/constants';
import { syncIcon } from '../../../themes/engine/icons';
import { getIconClassName } from '../../../themes/engine/utils/icons';
import EventManager from '../../../eventManager';
import { countListeners, createTestContext } from '../../../utils/ui/__tests__/testContext';

// No `themeManager` on the stub `hot` - `syncIcon()` falls back to plain glyph classes, exactly
// like a grid built without a `theme` config object (the common case).
const stubSyncIcon = (container, slotClass, name, options) =>
  syncIcon({ rootDocument: document, themeManager: undefined }, container, slotClass, name, options);

/**
 * A `syncIcon()` bound to a stub theme manager that rewrites an icon's classes the way the real
 * one does (`ThemeManager#applyIcon()`), with an icons revision the test can move.
 *
 * @returns {{ syncIcon: Function, moveRevision: Function, iconHost: object, applyIcon: Function }}
 */
function createThemedSyncIcon() {
  let revision = 1;
  const writeClasses = (element, name, options = {}) => {
    element.className = [
      'ht-icon',
      getIconClassName(name),
      options.flipInRtl ? 'ht-icon--flip-rtl' : '',
      options.className ?? '',
    ].filter(Boolean).join(' ');
  };
  const themeManager = {
    getIconsRevision: () => revision,
    applyIcon: jest.fn(writeClasses),
    createIcon: (name, options) => {
      const element = document.createElement('i');

      writeClasses(element, name, options);

      return element;
    },
  };
  const iconHost = { rootDocument: document, themeManager };

  return {
    syncIcon: (container, slotClass, name, options) =>
      syncIcon(iconHost, container, slotClass, name, options),
    moveRevision: () => {
      revision += 1;
    },
    iconHost,
    applyIcon: themeManager.applyIcon,
  };
}

/**
 * A pagination state on the given page of the given number of pages, ten rows to a page.
 *
 * @param {number} currentPage The page.
 * @param {number} totalPages The number of pages.
 * @returns {object}
 */
function stateOn(currentPage, totalPages) {
  return {
    currentPage,
    totalPages,
    firstVisibleRowIndex: (currentPage - 1) * 10,
    lastVisibleRowIndex: (currentPage * 10) - 1,
    totalRenderedRows: totalPages * 10,
    pageSizeList: [10],
    pageSize: 10,
    autoPageSize: false,
  };
}

describe('PaginationUI', () => {
  let rootElement;
  let uiContainer;
  let ui;

  beforeEach(() => {
    rootElement = document.createElement('div');
    uiContainer = document.createElement('div');
    document.body.appendChild(rootElement);
    document.body.appendChild(uiContainer);

    ui = new PaginationUI({
      rootElement,
      uiContainer,
      isRtl: false,
      themeName: 'ht-theme-main',
      phraseTranslator: key => String(key),
      a11yAnnouncer: () => {},
      syncIcon: stubSyncIcon,
      uiContext: createTestContext(),
      pageSizeSelectId: 'page-size-1',
    });
  });

  afterEach(() => {
    ui.destroy();
    rootElement.remove();
    uiContainer.remove();
  });

  // This template was retyped by hand from an HTML string when the string templates became DOM
  // specs, and nothing in the suite read the result. A dropped class or a missing `name="pageSize"`
  // would have shipped silently, so the structure is pinned here rather than described.
  it('should build the documented element structure', () => {
    const container = uiContainer.querySelector('.ht-pagination');

    expect(container).not.toBe(null);
    // `ht-theme-main` is added by `install()` from the passed theme name, so the exact set also
    // pins that the theme reaches the container at all.
    expect(Array.from(container.classList).sort())
      .toEqual(['handsontable', 'ht-pagination', 'ht-theme-main']);
    expect(container.querySelectorAll('.ht-pagination__inner').length).toBe(1);
    expect(container.querySelectorAll('.ht-page-size-section').length).toBe(1);
    expect(container.querySelectorAll('.ht-page-size-section__label').length).toBe(1);
    expect(container.querySelectorAll('.ht-page-size-section__select-wrapper').length).toBe(1);
    expect(container.querySelectorAll('.ht-page-counter-section').length).toBe(1);
    expect(container.querySelectorAll('nav.ht-page-navigation-section').length).toBe(1);
    expect(container.querySelectorAll('.ht-page-navigation-section__label').length).toBe(1);
  });

  it('should keep the page-size select addressable by name and by the input marker', () => {
    const select = uiContainer.querySelector('.ht-pagination select');

    // `name="pageSize"` and `data-hot-input` are both behavioral: the first is how the control is
    // identified, the second is how the grid recognizes its own inputs in event handling.
    expect(select.tagName).toBe('SELECT');
    expect(select.getAttribute('name')).toBe('pageSize');
    expect(select.hasAttribute('data-hot-input')).toBe(true);
  });

  it('should build the four navigation buttons in document order', () => {
    const buttons = Array.from(
      uiContainer.querySelectorAll('.ht-page-navigation-section button')
    );

    expect(buttons.map(button => button.tagName)).toEqual(['BUTTON', 'BUTTON', 'BUTTON', 'BUTTON']);
    expect(buttons.map(button => button.type)).toEqual(['button', 'button', 'button', 'button']);
    // The buttons are ghost icon-only buttons of the shared UI layer, and keep the classes the
    // 19.x markup had, so a selector written against those still matches.
    expect(buttons.map(button => Array.from(button.classList).sort().join(' '))).toEqual([
      'ht-button ht-button--ghost ht-button--icon-only ht-page-first ht-page-navigation-section__button',
      'ht-button ht-button--ghost ht-button--icon-only ht-page-navigation-section__button ht-page-prev',
      'ht-button ht-button--ghost ht-button--icon-only ht-page-navigation-section__button ht-page-next',
      'ht-button ht-button--ghost ht-button--icon-only ht-page-last ht-page-navigation-section__button',
    ]);
    // The label sits between the previous and the next button, as before.
    expect(Array.from(uiContainer.querySelector('nav.ht-page-navigation-section').children)
      .map(child => (child.classList.contains('ht-page-navigation-section__label') ? 'label' : child.tagName)))
      .toEqual(['BUTTON', 'BUTTON', 'label', 'BUTTON', 'BUTTON']);

    // Each button carries exactly one directional icon, and it mirrors under RTL. `ht-page-icon`
    // is the `syncIcon()` slot class a theme refresh finds the icon by.
    expect(buttons.map((button) => {
      const icon = button.querySelector('.ht-icon');

      return icon ? Array.from(icon.classList).sort().join(' ') : null;
    })).toEqual([
      'ht-button__icon ht-icon ht-icon--flip-rtl ht-icon-arrow-left-with-bar ht-page-icon',
      'ht-button__icon ht-icon ht-icon--flip-rtl ht-icon-arrow-left ht-page-icon',
      'ht-button__icon ht-icon ht-icon--flip-rtl ht-icon-arrow-right ht-page-icon',
      'ht-button__icon ht-icon ht-icon--flip-rtl ht-icon-arrow-right-with-bar ht-page-icon',
    ]);
  });

  it('should name the navigation buttons after the translated phrases, with ariaTags off too', () => {
    const plain = new PaginationUI({
      rootElement,
      uiContainer,
      isRtl: false,
      themeName: 'ht-theme-main',
      phraseTranslator: key => `${key}-text`,
      a11yAnnouncer: () => {},
      syncIcon: stubSyncIcon,
      uiContext: createTestContext({ ariaTags: false }),
      pageSizeSelectId: 'page-size-2',
    });
    const container = plain.getContainer();

    plain.setNavigationSectionVisibility(true);
    plain.updateState(stateOn(2, 3));

    expect(container.querySelector('.ht-page-first').getAttribute('aria-label'))
      .toBe(`${C.PAGINATION_FIRST_PAGE}-text`);
    expect(container.querySelector('.ht-page-prev').getAttribute('aria-label'))
      .toBe(`${C.PAGINATION_PREV_PAGE}-text`);
    expect(container.querySelector('.ht-page-next').getAttribute('aria-label'))
      .toBe(`${C.PAGINATION_NEXT_PAGE}-text`);
    expect(container.querySelector('.ht-page-last').getAttribute('aria-label'))
      .toBe(`${C.PAGINATION_LAST_PAGE}-text`);

    plain.destroy();
  });

  it('should run the navigation hooks on a click of an enabled button only', () => {
    const hooks = {
      firstPageClick: jest.fn(),
      prevPageClick: jest.fn(),
      nextPageClick: jest.fn(),
      lastPageClick: jest.fn(),
    };

    Object.entries(hooks).forEach(([name, listener]) => ui.addLocalHook(name, listener));
    ui.setNavigationSectionVisibility(true);
    ui.updateState(stateOn(1, 3));

    // `click()` on a natively disabled button dispatches nothing, so the event is dispatched
    // directly: the listener itself must skip a disabled button.
    ['first', 'prev', 'next', 'last'].forEach((name) => {
      uiContainer.querySelector(`.ht-page-${name}`).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // First and previous are disabled on the first page.
    expect(hooks.firstPageClick).not.toHaveBeenCalled();
    expect(hooks.prevPageClick).not.toHaveBeenCalled();
    expect(hooks.nextPageClick).toHaveBeenCalledTimes(1);
    expect(hooks.lastPageClick).toHaveBeenCalledTimes(1);
  });

  it('should remove the navigation button listeners from the event manager on destroy', () => {
    const eventManager = new EventManager({});
    const own = new PaginationUI({
      rootElement,
      uiContainer,
      isRtl: false,
      themeName: 'ht-theme-main',
      phraseTranslator: key => String(key),
      a11yAnnouncer: () => {},
      syncIcon: stubSyncIcon,
      uiContext: createTestContext({ eventManager }),
      pageSizeSelectId: 'page-size-3',
    });
    const buttons = Array.from(own.getContainer().querySelectorAll('.ht-page-navigation-section button'));

    expect(buttons.map(button => countListeners(eventManager, button))).toEqual([1, 1, 1, 1]);

    own.destroy();

    expect(buttons.map(button => countListeners(eventManager, button))).toEqual([0, 0, 0, 0]);
  });

  it('should build the page-size select through the shared UI layer, named by a hidden label', () => {
    const section = uiContainer.querySelector('.ht-page-size-section');
    const field = section.querySelector(':scope > .ht-field');
    const box = field.querySelector(':scope > .ht-field__control');
    const select = box.querySelector(':scope > select');
    const label = field.querySelector(':scope > label');

    // The visible text stays the section's own span, ahead of the field.
    expect(section.firstElementChild.className).toBe('ht-page-size-section__label');
    expect(Array.from(box.classList)).toEqual([
      'ht-field__control', 'ht-field__control--select', 'ht-page-size-section__select-wrapper',
    ]);
    expect(select.className).toBe('ht-select');
    expect(select.id).toBe('page-size-1');
    expect(select.hasAttribute('aria-label')).toBe(false);
    expect(label.htmlFor).toBe('page-size-1');
    expect(label.classList.contains('ht-field__label--hidden')).toBe(true);
  });

  it('should keep the visible page-size text out of the accessibility tree, so the name is heard once', () => {
    expect(uiContainer.querySelector('.ht-page-size-section__label').getAttribute('aria-hidden')).toBe('true');

    const plain = new PaginationUI({
      rootElement,
      uiContainer: document.createElement('div'),
      isRtl: false,
      themeName: 'ht-theme-main',
      phraseTranslator: key => String(key),
      a11yAnnouncer: () => {},
      syncIcon: stubSyncIcon,
      uiContext: createTestContext({ ariaTags: false }),
      pageSizeSelectId: 'page-size-2',
    });

    expect(plain.getContainer().querySelector('.ht-page-size-section__label').hasAttribute('aria-hidden'))
      .toBe(false);

    plain.destroy();
  });

  it('should write the select options and pick the page size', () => {
    const select = uiContainer.querySelector('.ht-pagination select');
    const state = {
      currentPage: 1,
      totalPages: 3,
      firstVisibleRowIndex: 0,
      lastVisibleRowIndex: 9,
      totalRenderedRows: 30,
      pageSizeList: ['auto', 10, 20],
      pageSize: 20,
      autoPageSize: false,
    };

    ui.updateState(state);

    expect(Array.from(select.options).map(option => [option.value, option.textContent])).toEqual([
      ['auto', String(C.PAGINATION_PAGE_SIZE_AUTO)],
      ['10', '10'],
      ['20', '20'],
    ]);
    expect(select.value).toBe('20');

    ui.updateState({ ...state, autoPageSize: true });

    expect(select.value).toBe('auto');

    // A page size the list does not hold shows the first item, as a list rebuilt from scratch does.
    ui.updateState({ ...state, pageSize: 50 });

    expect(select.value).toBe('auto');
  });

  it('should name the select with the translated phrase on every update', () => {
    const label = uiContainer.querySelector('.ht-page-size-section label');

    expect(label.textContent).toBe(String(C.PAGINATION_PAGE_SIZE_SECTION));

    ui.updateState({
      currentPage: 1,
      totalPages: 1,
      firstVisibleRowIndex: 0,
      lastVisibleRowIndex: 0,
      totalRenderedRows: 1,
      pageSizeList: [10],
      pageSize: 10,
      autoPageSize: false,
    });

    expect(label.textContent).toBe(String(C.PAGINATION_PAGE_SIZE_SECTION));
    expect(uiContainer.querySelector('.ht-page-size-section__label').textContent)
      .toBe(`${C.PAGINATION_PAGE_SIZE_SECTION}:`);
  });

  it('should report a page size the user chooses', () => {
    const select = uiContainer.querySelector('.ht-pagination select');
    const listener = jest.fn();

    ui.addLocalHook('pageSizeChange', listener);
    ui.updateState({
      currentPage: 1,
      totalPages: 1,
      firstVisibleRowIndex: 0,
      lastVisibleRowIndex: 0,
      totalRenderedRows: 1,
      pageSizeList: ['auto', 10],
      pageSize: 10,
      autoPageSize: false,
    });

    select.value = 'auto';
    select.dispatchEvent(new Event('change'));
    select.value = '10';
    select.dispatchEvent(new Event('change'));

    expect(listener.mock.calls).toEqual([['auto'], [10]]);
  });

  it('should install the page-size select caret as a single, non-mirrored icon', () => {
    const wrapper = uiContainer.querySelector('.ht-page-size-section__select-wrapper');
    const icons = wrapper.querySelectorAll('.ht-icon');

    expect(icons.length).toBe(1);
    expect(icons[0].classList.contains('ht-icon-arrow-down')).toBe(true);
    expect(icons[0].classList.contains('ht-icon--flip-rtl')).toBe(false);
  });

  it('should keep exactly one icon per button after refreshIcons() runs repeatedly', () => {
    for (let i = 0; i < 3; i++) {
      ui.refreshIcons();
    }

    const buttons = Array.from(uiContainer.querySelectorAll('.ht-page-navigation-section button'));

    expect(buttons.map(button => button.querySelectorAll('.ht-icon').length)).toEqual([1, 1, 1, 1]);
    // A rebuilt icon keeps the class the shared button centers it by.
    expect(buttons.map(button => button.querySelector('.ht-icon').classList.contains('ht-button__icon')))
      .toEqual([true, true, true, true]);

    const wrapper = uiContainer.querySelector('.ht-page-size-section__select-wrapper');
    const icons = wrapper.querySelectorAll('.ht-icon');

    // The refresh reuses the layer's arrow and keeps the classes that place it.
    expect(icons.length).toBe(1);
    expect(icons[0].classList.contains('ht-field__icon')).toBe(true);
    expect(icons[0].classList.contains('ht-field__icon--end')).toBe(true);
    expect(icons[0].classList.contains('ht-page-icon')).toBe(true);
  });

  // Hiding the section and disabling its select must stay coupled: the stylesheet drops the
  // select's disabled background (the fill lives on the wrapper `<div>`, which has no `:disabled`),
  // so a disabled-but-visible select would render undimmed. The section is never visible while the
  // select is disabled, which is what keeps that safe.
  it('should disable the page-size select exactly when it hides the section', () => {
    const section = uiContainer.querySelector('.ht-page-size-section');
    const select = section.querySelector('select');

    ui.setPageSizeSectionVisibility(false);

    expect(section.style.display).toBe('none');
    expect(select.disabled).toBe(true);

    ui.setPageSizeSectionVisibility(true);

    expect(section.style.display).toBe('');
    expect(select.disabled).toBe(false);
  });

  it('should mirror the disabled state on the select box', () => {
    const box = uiContainer.querySelector('.ht-page-size-section__select-wrapper');

    ui.setPageSizeSectionVisibility(false);

    expect(box.hasAttribute('data-ht-disabled')).toBe(true);

    ui.setPageSizeSectionVisibility(true);

    expect(box.hasAttribute('data-ht-disabled')).toBe(false);
  });

  it('should remove the select listener on destroy', () => {
    const select = uiContainer.querySelector('.ht-pagination select');
    const listener = jest.fn();

    ui.addLocalHook('pageSizeChange', listener);
    ui.destroy();
    select.dispatchEvent(new Event('change'));

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('PaginationUI without a custom container', () => {
  let rootElement;
  let wrapperElement;
  let ui;

  beforeEach(() => {
    rootElement = document.createElement('div');
    wrapperElement = document.createElement('div');
    wrapperElement.className = 'ht-wrapper';
    rootElement.appendChild(wrapperElement);
    document.body.appendChild(rootElement);

    ui = new PaginationUI({
      rootElement,
      uiContainer: null,
      isRtl: false,
      themeName: 'ht-theme-main',
      phraseTranslator: key => String(key),
      a11yAnnouncer: () => {},
      syncIcon: stubSyncIcon,
      uiContext: createTestContext(),
      pageSizeSelectId: 'page-size-1',
    });
  });

  afterEach(() => {
    ui.destroy();
    rootElement.remove();
  });

  it('should mark the root wrapper while a section is visible', () => {
    expect(wrapperElement.classList.contains('htPagination')).toBe(false);

    ui.setNavigationSectionVisibility(true);

    expect(wrapperElement.classList.contains('htPagination')).toBe(true);
  });

  it('should take the marker off the root wrapper when the UI is destroyed', () => {
    ui.setNavigationSectionVisibility(true);
    ui.destroy();

    expect(wrapperElement.classList.contains('htPagination')).toBe(false);
  });
});

describe('PaginationUI#updateState() announcements', () => {
  let rootElement;
  let uiContainer;
  let announcer;
  let ui;

  const state = {
    currentPage: 2,
    totalPages: 5,
    firstVisibleRowIndex: 10,
    lastVisibleRowIndex: 19,
    totalRenderedRows: 50,
    pageSizeList: [10, 20],
    pageSize: 10,
    autoPageSize: false,
  };

  beforeEach(() => {
    rootElement = document.createElement('div');
    uiContainer = document.createElement('div');
    document.body.appendChild(rootElement);
    document.body.appendChild(uiContainer);
    announcer = jest.fn();

    ui = new PaginationUI({
      rootElement,
      uiContainer,
      isRtl: false,
      themeName: 'ht-theme-main',
      phraseTranslator: (key, args) => (args ? `${key} ${args.currentPage}/${args.totalPages}` : String(key)),
      a11yAnnouncer: announcer,
      syncIcon: stubSyncIcon,
      uiContext: createTestContext(),
      pageSizeSelectId: 'page-size-1',
    });
  });

  afterEach(() => {
    ui.destroy();
    rootElement.remove();
    uiContainer.remove();
  });

  it('should announce the page label when the plugin asks for it', () => {
    ui.updateState({ ...state, announcePage: true });

    expect(announcer).toHaveBeenCalledTimes(1);
    expect(announcer.mock.calls[0][0]).toMatch(/ 2\/5$/);
  });

  it('should update the label and announce nothing when the plugin does not ask for it', () => {
    ui.updateState({ ...state });
    ui.updateState({ ...state, announcePage: false });

    expect(announcer).not.toHaveBeenCalled();
    expect(uiContainer.querySelector('.ht-page-navigation-section__label').textContent).toMatch(/ 2\/5$/);
  });
  it('should keep the shared button icon class on the icons a theme rewrites', () => {
    const themed = createThemedSyncIcon();
    const own = new PaginationUI({
      rootElement,
      uiContainer: document.createElement('div'),
      isRtl: false,
      themeName: 'ht-theme-main',
      phraseTranslator: key => String(key),
      a11yAnnouncer: () => {},
      syncIcon: themed.syncIcon,
      uiContext: createTestContext(),
      pageSizeSelectId: 'page-size-themed',
    });
    const iconClasses = () => ['first', 'prev', 'next', 'last'].map(name => Array.from(
      own.getContainer().querySelector(`.ht-page-${name} .ht-icon`).classList
    ).sort().join(' '));
    const expected = [
      'ht-button__icon ht-icon ht-icon--flip-rtl ht-icon-arrow-left-with-bar ht-page-icon',
      'ht-button__icon ht-icon ht-icon--flip-rtl ht-icon-arrow-left ht-page-icon',
      'ht-button__icon ht-icon ht-icon--flip-rtl ht-icon-arrow-right ht-page-icon',
      'ht-button__icon ht-icon ht-icon--flip-rtl ht-icon-arrow-right-with-bar ht-page-icon',
    ];

    // The first install already goes through the theme manager, which rewrites every class.
    expect(iconClasses()).toEqual(expected);

    themed.moveRevision();
    own.refreshIcons();

    expect(iconClasses()).toEqual(expected);

    own.destroy();
  });

  it('should not apply the theme a second time to the button icons it drew on the build', () => {
    const themed = createThemedSyncIcon();
    const own = new PaginationUI({
      rootElement,
      uiContainer: document.createElement('div'),
      isRtl: false,
      themeName: 'ht-theme-main',
      phraseTranslator: key => String(key),
      a11yAnnouncer: () => {},
      syncIcon: themed.syncIcon,
      uiContext: createTestContext({ iconHost: themed.iconHost }),
      pageSizeSelectId: 'page-size-themed-once',
    });
    const buttonIcons = () => ['first', 'prev', 'next', 'last'].map(name =>
      own.getContainer().querySelector(`.ht-page-${name} .ht-icon`));
    const appliedTo = () => themed.applyIcon.mock.calls.map(([element]) => element);
    const icons = buttonIcons();

    own.refreshIcons();

    expect(appliedTo()).toEqual([]);
    expect(buttonIcons()).toEqual(icons);

    themed.moveRevision();
    own.refreshIcons();

    expect(appliedTo()).toEqual(expect.arrayContaining(icons));

    own.destroy();
  });
});
