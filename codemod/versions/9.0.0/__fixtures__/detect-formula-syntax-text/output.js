import Handsontable from 'handsontable';

new Handsontable(el, {
  data: [
    // TODO(handsontable-codemod 9.0.0/formula-syntax): Check the syntax of this formula. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#available-functions
    ['=IF(A1="x";1;2)'],
    // TODO(handsontable-codemod 9.0.0/formula-syntax): Check the syntax of this formula. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#available-functions
    ['=CONCATENATE("a";"b")'],
    // TODO(handsontable-codemod 9.0.0/formula-syntax): Check the syntax of this formula. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#available-functions
    ['=CEILING(SUM(A1:A2))'],
    // TODO(handsontable-codemod 9.0.0/formula-syntax): Check the syntax of this formula. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#available-functions
    ['=CEILING(MAX(SUM(A1:A2), 3))'],
  ],
});
