import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 9.0.0/autofill-hooks): Check the parameters of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#autofill-hooks
  beforeAutofill(first: any, second: any) {
    save(first, second);
  },
});

// TODO(handsontable-codemod 9.0.0/autofill-hooks): Check the parameters of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#autofill-hooks
hot.addHook('afterAutofill', (first, second) => save(first, second));
