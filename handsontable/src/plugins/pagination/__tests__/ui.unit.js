import { PaginationUI } from '../ui';
import { syncIcon } from '../../../themes/engine/icons';

// No `themeManager` on the stub `hot` - `syncIcon()` falls back to plain glyph classes, exactly
// like a grid built without a `theme` config object (the common case).
const stubSyncIcon = (container, slotClass, name, options) =>
  syncIcon({ rootDocument: document, themeManager: undefined }, container, slotClass, name, options);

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
    expect(buttons.map(button => Array.from(button.classList).join(' '))).toEqual([
      'ht-page-navigation-section__button ht-page-first',
      'ht-page-navigation-section__button ht-page-prev',
      'ht-page-navigation-section__button ht-page-next',
      'ht-page-navigation-section__button ht-page-last',
    ]);

    // Each button carries exactly one directional icon, and it mirrors under RTL. `ht-page-icon`
    // is the `syncIcon()` slot class a theme refresh finds the icon by.
    expect(buttons.map((button) => {
      const icon = button.querySelector('.ht-icon');

      return icon ? Array.from(icon.classList).sort().join(' ') : null;
    })).toEqual([
      'ht-icon ht-icon--flip-rtl ht-icon-arrow-left-with-bar ht-page-icon',
      'ht-icon ht-icon--flip-rtl ht-icon-arrow-left ht-page-icon',
      'ht-icon ht-icon--flip-rtl ht-icon-arrow-right ht-page-icon',
      'ht-icon ht-icon--flip-rtl ht-icon-arrow-right-with-bar ht-page-icon',
    ]);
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

    const wrapper = uiContainer.querySelector('.ht-page-size-section__select-wrapper');

    expect(wrapper.querySelectorAll('.ht-icon').length).toBe(1);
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
});
