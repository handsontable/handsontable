import Handsontable from 'handsontable';

new Handsontable(first, {
  data,
  // TODO(handsontable-codemod 9.0.0/formulas-without-engine): Pass a HyperFormula engine to the formulas option. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#plugin-initialization
  formulas: true,
});

new Handsontable(second, {
  data,
  // TODO(handsontable-codemod 9.0.0/formulas-without-engine): Pass a HyperFormula engine to the formulas option. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#plugin-initialization
  formulas: { variables: { RATE: 3 } },
});
