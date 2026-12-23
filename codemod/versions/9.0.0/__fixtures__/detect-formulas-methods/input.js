import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, formulas: true });
const formulas = hot.getPlugin('formulas');

formulas.recalculateFull();
formulas.setVariable('RATE', 3);
export const value = formulas.getCellValue(0, 0);
export const computed = hot.getPlugin('formulas').hasComputedCellValue(0, 0);
