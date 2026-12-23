import Handsontable from 'handsontable';

export const columns = Handsontable.helper.translateRowsToColumns([[1, 2]]);
export const lookup = Handsontable.helper.cellMethodLookupFactory('renderer');
