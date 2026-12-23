import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, manualRowMove: true });

hot.getPlugin('manualRowMove').dragRows([0], 3);
board.moveRow(0, 3);
playlist.moveColumns([1], 2);
