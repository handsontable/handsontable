import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const form = { populateFromArray() {} };

hot.populateFromArray(0, 0, [['a']], 2, 2, 'fill', 'overwrite');
hot.populateFromArray(0, 0, [['a']]);
form.populateFromArray(1, 2, 3, 4, 5, 6, 7, 8, 9);
