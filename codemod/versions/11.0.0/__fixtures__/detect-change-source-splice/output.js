import Handsontable from 'handsontable';

export const hot = new Handsontable(document.body, {
  afterChange(changes, source) {
    // TODO(handsontable-codemod 11.0.0/change-source-splice): Check whether this comparison must also handle 'populateFromArray'. See https://handsontable.com/docs/javascript-data-grid/migration-from-10.0-to-11.0#adapt-to-the-populatefromarray-methods-changes
    if (source === 'spliceRow') {
      log(changes[0]);
    }

    // TODO(handsontable-codemod 11.0.0/change-source-splice): Check whether this comparison must also handle 'populateFromArray'. See https://handsontable.com/docs/javascript-data-grid/migration-from-10.0-to-11.0#adapt-to-the-populatefromarray-methods-changes
    if (source === 'spliceCol') {
      log(changes[0]);
    }
  },
});
