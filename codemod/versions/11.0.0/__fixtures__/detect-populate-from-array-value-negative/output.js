import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

hot.populateFromArray(0, 0, [['shift_down']], 1, 1, 'edit', 'overwrite');
