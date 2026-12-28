import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 8.0.0/resize-hooks): Check the order of the parameters of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#different-arguments-order-in-handsontables-column-resizing-and-row-resizing-hooks
  afterColumnResize(first: any, second: any) {
    save(first, second);
  },
});

// TODO(handsontable-codemod 8.0.0/resize-hooks): Check the order of the parameters of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#different-arguments-order-in-handsontables-column-resizing-and-row-resizing-hooks
hot.addHook('beforeColumnResize', (first, second) => save(first, second));
// TODO(handsontable-codemod 8.0.0/resize-hooks): Check the order of the parameters of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#different-arguments-order-in-handsontables-column-resizing-and-row-resizing-hooks
hot.addHook('beforeRowResize', (first, second) => save(first, second));
// TODO(handsontable-codemod 8.0.0/resize-hooks): Check the order of the parameters of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#different-arguments-order-in-handsontables-column-resizing-and-row-resizing-hooks
hot.addHook('afterRowResize', (first, second) => save(first, second));
