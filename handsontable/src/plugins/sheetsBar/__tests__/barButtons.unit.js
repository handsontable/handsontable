import { SheetsBarUI } from '../ui/bar';
import * as C from '../../../i18n/constants';
import { syncIcon } from '../../../themes/engine/icons';
import { getIconClassName } from '../../../themes/engine/utils/icons';
import { createTestContext } from '../../../utils/ui/__tests__/testContext';

// No `themeManager` on the stub `hot`: `syncIcon()` falls back to plain glyph classes, as for a grid
// built without a `theme` config object.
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
 * Builds the bar into a host element of its own.
 *
 * @param {object} [options] What to change.
 * @param {boolean} [options.ariaTags=true] The grid's `ariaTags`.
 * @param {Function} [options.iconSync] The `syncIcon()` the bar keeps its icons with.
 * @param {object} [options.iconHost] The icon host of the layer's context.
 * @returns {{ ui: SheetsBarUI, host: HTMLElement }}
 */
function createBar({ ariaTags = true, iconSync = stubSyncIcon, iconHost } = {}) {
  const host = document.createElement('div');

  document.body.appendChild(host);

  const ui = new SheetsBarUI({
    rootDocument: document,
    uiContainer: host,
    isRtl: false,
    themeName: undefined,
    phraseTranslator: key => `${key}-text`,
    a11yAnnouncer: () => {},
    ariaTags,
    syncIcon: iconSync,
    uiContext: createTestContext({ ariaTags, iconHost }),
  });

  return { ui, host };
}

const BUTTONS = [
  {
    ref: 'addButton',
    className: 'ht-sheets-bar__add',
    icon: 'ht-icon-plus',
    flips: false,
    phrase: C.SHEETS_BAR_ADD_SHEET,
  },
  {
    ref: 'allButton',
    className: 'ht-sheets-bar__all',
    icon: 'ht-icon-menu-list',
    flips: false,
    phrase: C.SHEETS_BAR_ALL_SHEETS,
  },
  {
    ref: 'pagePrev',
    className: 'ht-sheets-bar__page-prev',
    icon: 'ht-icon-arrow-left',
    flips: true,
    phrase: C.SHEETS_BAR_PAGE_PREV,
  },
  {
    ref: 'pageNext',
    className: 'ht-sheets-bar__page-next',
    icon: 'ht-icon-arrow-right',
    flips: true,
    phrase: C.SHEETS_BAR_PAGE_NEXT,
  },
];

describe('SheetsBarUI buttons', () => {
  let ui;
  let host;

  afterEach(() => {
    ui?.destroy();
    host?.remove();
    ui = null;
    host = null;
  });

  it('builds the four buttons with the shared button control, keeping the 19.x classes', () => {
    ({ ui, host } = createBar());

    const refs = ui.getRefs();

    BUTTONS.forEach(({ ref, className }) => {
      const button = refs[ref];

      expect(button.tagName).toBe('BUTTON');
      expect(button.type).toBe('button');
      expect(Array.from(button.classList).sort()).toEqual([
        'ht-button', 'ht-button--ghost', 'ht-button--icon-only', 'ht-sheets-bar__button', className,
      ].sort());
      expect(host.querySelector(`.${className}`)).toBe(button);
    });
  });

  it('keeps the buttons in their sections and in the 19.x order', () => {
    ({ ui, host } = createBar());

    const { controls, pagingSection, addButton, allButton, pagePrev, pageNext } = ui.getRefs();

    expect(Array.from(controls.children)).toEqual([addButton, allButton]);
    expect(Array.from(pagingSection.children)).toEqual([pagePrev, pageNext]);
  });

  it('gives each button one icon with the slot class, also after the icons are refreshed', () => {
    ({ ui, host } = createBar());

    for (let i = 0; i < 3; i++) {
      ui.refreshIcons();
    }

    const refs = ui.getRefs();

    BUTTONS.forEach(({ ref, icon, flips }) => {
      const icons = refs[ref].querySelectorAll('.ht-icon');

      expect(icons.length).toBe(1);
      expect(icons[0].classList.contains(icon)).toBe(true);
      expect(icons[0].classList.contains('ht-sheets-bar__button-icon')).toBe(true);
      expect(icons[0].classList.contains('ht-button__icon')).toBe(true);
      expect(icons[0].classList.contains('ht-icon--flip-rtl')).toBe(flips);
    });
  });

  it('names the buttons with the translated phrases, with ariaTags off too', () => {
    ({ ui, host } = createBar({ ariaTags: false }));

    const refs = ui.getRefs();

    BUTTONS.forEach(({ ref, phrase }) => {
      expect(refs[ref].getAttribute('aria-label')).toBe(`${phrase}-text`);
    });
    // The popup state of the all-sheets button is an ARIA state, so it follows `ariaTags`.
    expect(refs.allButton.hasAttribute('aria-haspopup')).toBe(false);
    expect(refs.allButton.hasAttribute('aria-expanded')).toBe(false);
  });

  it('marks the all-sheets button as the opener of a menu while ariaTags is on', () => {
    ({ ui, host } = createBar());

    const { allButton } = ui.getRefs();

    expect(allButton.getAttribute('aria-haspopup')).toBe('menu');
    expect(allButton.getAttribute('aria-expanded')).toBe('false');
  });

  it('renames the buttons on refreshLabels()', () => {
    let suffix = 'en';
    const uiHost = document.createElement('div');

    document.body.appendChild(uiHost);
    host = uiHost;
    ui = new SheetsBarUI({
      rootDocument: document,
      uiContainer: uiHost,
      isRtl: false,
      themeName: undefined,
      phraseTranslator: key => `${key}-${suffix}`,
      a11yAnnouncer: () => {},
      syncIcon: stubSyncIcon,
      uiContext: createTestContext(),
    });

    suffix = 'pl';
    ui.refreshLabels();

    const refs = ui.getRefs();

    BUTTONS.forEach(({ ref, phrase }) => {
      expect(refs[ref].getAttribute('aria-label')).toBe(`${phrase}-pl`);
    });
  });

  it('runs the add and all-sheets hooks on a click', () => {
    ({ ui, host } = createBar());

    const onAdd = jest.fn();
    const onAll = jest.fn();

    ui.addLocalHook('addSheetClick', onAdd);
    ui.addLocalHook('allSheetsClick', onAll);
    ui.getRefs().addButton.click();
    ui.getRefs().allButton.click();

    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAll).toHaveBeenCalledTimes(1);
  });
  it('keeps the shared button icon class on the icons a theme rewrites', () => {
    const themed = createThemedSyncIcon();

    ({ ui, host } = createBar({ iconSync: themed.syncIcon }));

    const iconClasses = () => BUTTONS.map(({ ref }) => Array.from(
      ui.getRefs()[ref].querySelector('.ht-icon').classList
    ).sort());
    const expected = BUTTONS.map(({ icon, flips }) => [
      'ht-button__icon', 'ht-icon', icon, 'ht-sheets-bar__button-icon', ...(flips ? ['ht-icon--flip-rtl'] : []),
    ].sort());

    // The first install already goes through the theme manager, which rewrites every class.
    expect(iconClasses()).toEqual(expected);

    themed.moveRevision();
    ui.refreshIcons();

    expect(iconClasses()).toEqual(expected);
  });
  it('does not apply the theme a second time to the icons it drew on the build', () => {
    const themed = createThemedSyncIcon();

    ({ ui, host } = createBar({ iconSync: themed.syncIcon, iconHost: themed.iconHost }));

    const buttonIcons = () => BUTTONS.map(({ ref }) => ui.getRefs()[ref].querySelector('.ht-icon'));
    const appliedTo = () => themed.applyIcon.mock.calls.map(([element]) => element);
    const icons = buttonIcons();

    ui.refreshIcons();

    expect(appliedTo()).toEqual([]);
    expect(buttonIcons()).toEqual(icons);

    themed.moveRevision();
    ui.refreshIcons();

    expect(appliedTo()).toEqual(expect.arrayContaining(icons));
  });
});
