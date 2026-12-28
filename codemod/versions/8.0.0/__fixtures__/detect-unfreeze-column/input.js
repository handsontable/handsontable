import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, manualColumnFreeze: true });

hot.getPlugin('manualColumnFreeze').unfreezeColumn(0);
