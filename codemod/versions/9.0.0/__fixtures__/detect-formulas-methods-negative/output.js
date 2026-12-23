import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

hot.getPlugin('formulas').enablePlugin();
hot.getPlugin('formulas').getCellType(0, 0);
sheet.getCellValue(0, 0);
