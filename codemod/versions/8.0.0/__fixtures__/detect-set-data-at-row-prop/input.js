import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

hot.setDataAtRowProp(0, 'available', true);
