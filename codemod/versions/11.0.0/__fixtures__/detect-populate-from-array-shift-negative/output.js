import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const form = { populateFromArray() {} };

hot.populateFromArray(0, 0, [['a']], 0, 0, 'fill', 'overwrite');
hot.populateFromArray(0, 0, [['shift_down_later']]);
form.populateFromArray('shift_down');
