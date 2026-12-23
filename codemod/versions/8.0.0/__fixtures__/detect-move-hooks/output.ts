import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 8.0.0/move-hooks): Check the parameters of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#manualrowmove-and-manualcolumnmove-changes
  beforeRowMove(first: any, second: any) {
    save(first, second);
  },
});

// TODO(handsontable-codemod 8.0.0/move-hooks): Check the parameters of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#manualrowmove-and-manualcolumnmove-changes
hot.addHook('afterRowMove', (first, second) => save(first, second));
// TODO(handsontable-codemod 8.0.0/move-hooks): Check the parameters of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#manualrowmove-and-manualcolumnmove-changes
hot.addHook('beforeColumnMove', (first, second) => save(first, second));
// TODO(handsontable-codemod 8.0.0/move-hooks): Check the parameters of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#manualrowmove-and-manualcolumnmove-changes
hot.addHook('afterColumnMove', (first, second) => save(first, second));
