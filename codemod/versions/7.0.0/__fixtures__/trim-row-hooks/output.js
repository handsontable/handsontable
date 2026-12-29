import Handsontable from 'handsontable';

const hot = new Handsontable(container, {
  trimRows: [1],
  // TODO(handsontable-codemod 7.0.0/trim-row-hooks): Check this listener, because 7.0 changed its arguments. See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#trim-rows-and-hidden-rows-and-columns-hooks-changed
  afterTrimRow(rows) {},
  // TODO(handsontable-codemod 7.0.0/trim-row-hooks): Check this listener, because 7.0 changed its arguments. See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#trim-rows-and-hidden-rows-and-columns-hooks-changed
  afterUntrimRow: rows => rows.length,
});

// TODO(handsontable-codemod 7.0.0/trim-row-hooks): Check this listener, because 7.0 changed its arguments. See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#trim-rows-and-hidden-rows-and-columns-hooks-changed
hot.addHook('afterTrimRow', rows => save(rows));
