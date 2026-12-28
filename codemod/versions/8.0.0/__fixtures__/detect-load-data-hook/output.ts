import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 8.0.0/load-data-hook): Check the parameters of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#different-arguments-order-in-handsontables-loaddata-hooks
  afterLoadData(first: any, second: any) {
    save(first, second);
  },
});

