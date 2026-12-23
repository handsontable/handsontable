import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

// TODO(handsontable-codemod 11.0.0/populate-from-array-shift): Check the code that reacts to this call. See https://handsontable.com/docs/javascript-data-grid/migration-from-10.0-to-11.0#adapt-to-the-populatefromarray-methods-changes
hot.populateFromArray(0, 0, [['a']], 0, 0, 'fill', 'shift_down');
// TODO(handsontable-codemod 11.0.0/populate-from-array-shift): Check the code that reacts to this call. See https://handsontable.com/docs/javascript-data-grid/migration-from-10.0-to-11.0#adapt-to-the-populatefromarray-methods-changes
hot.populateFromArray(0, 0, [['a']], 0, 0, 'fill', 'shift_right');
