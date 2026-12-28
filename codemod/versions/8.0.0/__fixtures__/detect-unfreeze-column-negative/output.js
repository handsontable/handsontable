import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, manualColumnFreeze: true });

hot.getPlugin('manualColumnFreeze').freezeColumn(2);
sheet.unfreezeColumn(0);
