// TODO(handsontable-codemod 16.0.0/container-theme-selector): Check where the theme class of this grid comes from. See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#introducing-the-new-dom-structure
export const themed = () => document.querySelector('#grid.ht-theme-main') !== null;
