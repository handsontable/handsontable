import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, formulas: true });
const formulas = hot.getPlugin('formulas');

// TODO(handsontable-codemod 9.0.0/formulas-methods): Replace this method, because 9.0 removed it from the formulas plugin. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#available-methods
formulas.recalculateFull();
// TODO(handsontable-codemod 9.0.0/formulas-methods): Replace this method, because 9.0 removed it from the formulas plugin. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#available-methods
formulas.setVariable('RATE', 3);
// TODO(handsontable-codemod 9.0.0/formulas-methods): Replace this method, because 9.0 removed it from the formulas plugin. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#available-methods
export const value = formulas.getCellValue(0, 0);
// TODO(handsontable-codemod 9.0.0/formulas-methods): Replace this method, because 9.0 removed it from the formulas plugin. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#available-methods
export const computed = hot.getPlugin('formulas').hasComputedCellValue(0, 0);
