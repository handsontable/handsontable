// TODO(handsontable-codemod 16.0.0/container-selectors): Change this selector, because it matches nothing from 16.0 on, unless you set the class yourself. See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#introducing-the-new-dom-structure
export const master = () => document.querySelector('#grid > .ht_master');
// TODO(handsontable-codemod 16.0.0/container-selectors): Change this selector, because it matches nothing from 16.0 on, unless you set the class yourself. See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#introducing-the-new-dom-structure
export const menu = () => document.querySelector('body > .handsontable.htDropdownMenu');
// TODO(handsontable-codemod 16.0.0/container-selectors): Change this selector, because it matches nothing from 16.0 on, unless you set the class yourself. See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#introducing-the-new-dom-structure
export const grid = () => document.querySelectorAll('#grid.handsontable').length;
