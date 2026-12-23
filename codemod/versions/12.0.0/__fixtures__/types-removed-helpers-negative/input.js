import Handsontable from 'handsontable';
import { translateRowsToColumns } from './arrays';

export const columns = translateRowsToColumns([[1, 2]]);
export const name = Handsontable.helper.spreadsheetColumnLabel(1);
