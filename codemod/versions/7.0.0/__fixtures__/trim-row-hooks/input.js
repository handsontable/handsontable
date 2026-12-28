import Handsontable from 'handsontable';

const hot = new Handsontable(container, {
  trimRows: [1],
  afterTrimRow(rows) {},
  afterUntrimRow: rows => rows.length,
});

hot.addHook('afterTrimRow', rows => save(rows));
