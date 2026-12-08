import type { ThemeIconsConfig, IconRenderer, IconKey } from '../types';

const svg: ThemeIconsConfig = { arrowRight: '<svg viewBox="0 0 16 16"></svg>' };
const dataUri: ThemeIconsConfig = { arrowRight: 'data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E' };
const classes: ThemeIconsConfig = { arrowRight: 'ti ti-chevron-right' };
const renderer: IconRenderer = (element, name) => {
  element.textContent = name;
};
const callback: ThemeIconsConfig = { chipClose: renderer, search: renderer };

// The icons of the pivot UI are slots of the icon set, so a theme can replace each of them.
const pivotUi: ThemeIconsConfig = {
  grip: renderer,
  edit: renderer,
  delete: renderer,
  swap: renderer,
  more: renderer,
  pivotFilters: renderer,
  pivotColumns: renderer,
  pivotRows: renderer,
  pivotValues: renderer,
};
const pivotUiKeys: IconKey[] = [
  'grip', 'edit', 'delete', 'swap', 'more', 'pivotFilters', 'pivotColumns', 'pivotRows', 'pivotValues',
];

// @ts-expect-error – numbers are not icon values
const invalid: ThemeIconsConfig = { arrowRight: 12 };

export { svg, dataUri, classes, callback, pivotUi, pivotUiKeys, invalid };
