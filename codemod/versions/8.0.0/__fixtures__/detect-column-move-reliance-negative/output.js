import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, manualColumnFreeze: true, manualColumnMove: true });

hot.getPlugin('manualColumnMove').dragColumn(2, 0);
