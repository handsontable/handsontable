import Handsontable from 'handsontable';

const hot = new Handsontable(container, {});
const helper = { selectCellByProp() {} };

helper.selectCellByProp(0, 'name');
hot.selectCell(0, 'name');
log('selectCellByProp');
