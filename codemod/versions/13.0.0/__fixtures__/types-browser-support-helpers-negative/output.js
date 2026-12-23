import Handsontable from 'handsontable';

const helper = { isClassListSupported: () => true };

export const a = Handsontable.helper.isNumeric('1');
export const b = helper.isClassListSupported();
