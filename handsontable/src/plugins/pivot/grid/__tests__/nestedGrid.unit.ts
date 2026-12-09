import Handsontable from '../../../../base';
import { registerAllModules } from '../../../../registry';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';
import type { HotInstance } from '../../../../core/types';
import plPL from '../../../../i18n/languages/pl-PL';
import { registerLanguageDictionary } from '../../../../i18n/registry';
import { isRootInstance } from '../../../../utils/rootInstance';
import { applyNestedGridTheme, createNestedGrid } from '../nestedGrid';

registerAllModules();
registerLanguageDictionary(plPL);

const containers: HTMLElement[] = [];
const grids: HotInstance[] = [];

/**
 * Builds a source grid. The `afterEach` destroys it.
 *
 * @param {object} [settings] Settings merged over the defaults.
 * @returns {HotInstance}
 */
function mountSource(settings: Record<string, unknown> = {}): HotInstance {
  const container = document.createElement('div');

  document.body.appendChild(container);
  containers.push(container);

  const hot = new Handsontable(container, {
    data: [[1, 2], [3, 4]],
    licenseKey: TEST_LICENSE_KEY,
    injectCoreCss: false,
    ...settings,
  } as never) as unknown as HotInstance;

  grids.push(hot);

  return hot;
}

/**
 * Builds a grid nested in `hot`, in a new element of the body. The `afterEach` destroys it.
 *
 * @param {HotInstance} hot The source grid.
 * @param {object} [settings] The settings of the nested grid.
 * @returns {{ grid: HotInstance, element: HTMLElement }}
 */
function mountNested(hot: HotInstance, settings: object = {}): { grid: HotInstance; element: HTMLElement } {
  const element = document.createElement('div');

  document.body.appendChild(element);
  containers.push(element);

  const grid = createNestedGrid(hot, element, { data: [['a', 'b'], ['c', 'd'], ['e', 'f']], ...settings });

  grids.unshift(grid);

  return { grid, element };
}

afterEach(() => {
  grids.splice(0).forEach((grid) => {
    if (!grid.isDestroyed) {
      grid.destroy();
    }
  });
  containers.splice(0).forEach(container => container.remove());
});

describe('createNestedGrid', () => {
  it('builds an initialized grid in the element, with the given settings', () => {
    const hot = mountSource();
    const { grid, element } = mountNested(hot, { readOnly: true });

    expect(grid).not.toBe(hot);
    expect(grid.rootElement).toBe(element);
    expect(grid.countRows()).toBe(3);
    expect(grid.getData()).toEqual([['a', 'b'], ['c', 'd'], ['e', 'f']]);
    expect(grid.getSettings().readOnly).toBe(true);
    expect(grid.view).toBeDefined();
    expect(element.querySelector('table')).not.toBeNull();
  });

  it('builds a grid that is not a root instance, and leaves the source grid alone', () => {
    const hot = mountSource();
    const { grid } = mountNested(hot);

    expect(isRootInstance(hot)).toBe(true);
    expect(isRootInstance(grid)).toBe(false);
    expect(hot.getData()).toEqual([[1, 2], [3, 4]]);

    grid.destroy();
    expect(hot.isDestroyed).toBe(false);
  });

  it('takes the theme, the direction, the language, and the locale of the source grid', () => {
    const hot = mountSource({ layoutDirection: 'rtl', language: 'pl-PL', locale: 'de-DE' });
    const { grid } = mountNested(hot);
    const themeName = hot.getCurrentThemeName();

    expect(themeName).toMatch(/^ht-theme-/);
    expect(grid.getCurrentThemeName()).toBe(themeName);
    expect(grid.isRtl()).toBe(true);
    expect(grid.getSettings().layoutDirection).toBe('rtl');
    expect(grid.getSettings().language).toBe('pl-PL');
    expect(grid.getSettings().locale).toBe('de-DE');
  });

  it('builds a left-to-right grid in a left-to-right source grid', () => {
    const { grid } = mountNested(mountSource());

    expect(grid.isRtl()).toBe(false);
    expect(grid.getSettings().layoutDirection).toBe('ltr');
  });

  it('lets the given settings replace what the source grid gives', () => {
    const hot = mountSource({ locale: 'de-DE' });
    const { grid } = mountNested(hot, { locale: 'fr-FR' });

    expect(grid.getSettings().locale).toBe('fr-FR');
  });
});

describe('applyNestedGridTheme', () => {
  it('puts the theme class and the scope class of the source grid on the nested root', () => {
    const hot = mountSource();
    const { grid } = mountNested(hot);
    const themeName = hot.getCurrentThemeName() as string;
    const scopeClassName = hot.themeManager?.scopeClassName as string;

    expect(scopeClassName).toMatch(/^ht-scope-/);
    expect(grid.rootElement.classList.contains(scopeClassName)).toBe(false);

    applyNestedGridTheme(hot, grid, themeName);

    expect(grid.rootElement.classList.contains(themeName)).toBe(true);
    expect(grid.rootElement.classList.contains(scopeClassName)).toBe(true);
    expect(grid.getCurrentThemeName()).toBe(themeName);
  });

  it('replaces the classes of the previous theme', () => {
    const hot = mountSource();
    const { grid } = mountNested(hot);
    const scopeClassName = hot.themeManager?.scopeClassName as string;

    applyNestedGridTheme(hot, grid, 'ht-theme-main');
    applyNestedGridTheme(hot, grid, 'ht-theme-horizon');

    expect(grid.rootElement.classList.contains('ht-theme-main')).toBe(false);
    expect(grid.rootElement.classList.contains('ht-theme-horizon')).toBe(true);
    expect([...grid.rootElement.classList].filter(name => name === scopeClassName)).toHaveLength(1);
    expect(grid.getCurrentThemeName()).toBe('ht-theme-horizon');
  });

  it('takes the theme classes off for no theme', () => {
    const hot = mountSource();
    const { grid } = mountNested(hot);
    const useTheme = jest.spyOn(grid, 'useTheme');
    // Core warns about the name when a grid drops its theme.
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    applyNestedGridTheme(hot, grid, hot.getCurrentThemeName());

    [null, undefined].forEach((themeName) => {
      expect(() => applyNestedGridTheme(hot, grid, themeName)).not.toThrow();
      expect(useTheme).toHaveBeenLastCalledWith(null);
      expect([...grid.rootElement.classList].filter(name => /^ht-scope-/.test(name))).toEqual([]);
    });
    warn.mockRestore();
  });
});
