import type { HotInstance } from '../../../core/types';
import { applyUiContainerTheme } from '../../../utils/uiContainerTheme';

/**
 * The constructor of the source grid, which also builds the nested grids.
 */
type HotConstructor = new (element: HTMLElement, settings: object) => HotInstance;

/**
 * Builds a grid nested in the source grid, the way core builds its own nested grids
 * (`new hot.constructor(element, settings)` and `init()`). The nested grid is not a root instance: it has
 * no layout manager, no Dialog, and no license check. It takes the theme, the direction, the language,
 * and the locale of the source grid; the color scheme and the density are CSS variables of the root
 * wrapper (or of the portal) it sits in.
 *
 * The pivot view and the drill-through dialog both build their grid here.
 *
 * @param {HotInstance} hot The source grid.
 * @param {HTMLElement} element The element the nested grid is built in.
 * @param {object} settings The settings of the nested grid.
 * @returns {HotInstance}
 */
export function createNestedGrid(hot: HotInstance, element: HTMLElement, settings: object): HotInstance {
  const source = hot.getSettings() as unknown as Record<string, unknown>;
  const grid = new (hot.constructor as unknown as HotConstructor)(element, {
    themeName: hot.getCurrentThemeName(),
    layoutDirection: hot.isRtl() ? 'rtl' : 'ltr',
    language: source.language,
    locale: source.locale,
    ...settings,
  });

  grid.init();

  return grid;
}

/**
 * Applies a theme the source grid switched to, or its new color scheme and density (the theme engine
 * reports those with the same theme name), to a nested grid.
 *
 * `useTheme()` puts the theme class on the root element of the nested grid. The theme engine writes
 * the color scheme and the density of the source grid under that class doubled with the scope class
 * of the grid, so the nested root takes both classes, before the nested grid measures its rows.
 *
 * @param {HotInstance} hot The source grid.
 * @param {HotInstance} grid The nested grid.
 * @param {string|null|undefined} themeName The theme class name.
 */
export function applyNestedGridTheme(hot: HotInstance, grid: HotInstance, themeName: string | null | undefined): void {
  applyUiContainerTheme(grid.rootElement, themeName ?? undefined, hot.themeManager?.scopeClassName);
  grid.useTheme(themeName ?? null);
}
