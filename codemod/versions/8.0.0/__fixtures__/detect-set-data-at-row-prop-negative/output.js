import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

hot.setSourceDataAtCell(0, 'available', true);
hot.getDataAtRowProp(0, 'available');
