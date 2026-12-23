import Handsontable from 'handsontable';

new Handsontable(el, {
  data: [
    // TODO(handsontable-codemod 9.0.0/formula-function-names): Replace a function of this formula, because HyperFormula does not have it under this name. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#available-functions
    ['="Total: "&POW(A1, 2)'],
  ],
});
