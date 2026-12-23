import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

hot.populateFromArray(0, 0, [['a']], 0, 0, 'fill', 'shift_down');
hot.populateFromArray(0, 0, [['a']], 0, 0, 'fill', 'shift_right');
