import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 10.0.0/render-hooks): Check which render this hook must follow. See https://handsontable.com/docs/javascript-data-grid/migration-from-9.0-to-10.0#rename-your-handsontable-hooks
  beforeRender(first: any, second: any) {
    save(first, second);
  },
});

// TODO(handsontable-codemod 10.0.0/render-hooks): Check which render this hook must follow. See https://handsontable.com/docs/javascript-data-grid/migration-from-9.0-to-10.0#rename-your-handsontable-hooks
hot.addHook('afterRender', (first, second) => save(first, second));
