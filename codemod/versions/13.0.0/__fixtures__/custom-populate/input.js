import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

hot.populateFromArray(0, 0, [['a']], 2, 2, 'fill', 'overwrite', 'down', [[1]]);
hot.populateFromArray(0, 0, [['a']], 2, 2, 'fill', 'overwrite', 'down');
