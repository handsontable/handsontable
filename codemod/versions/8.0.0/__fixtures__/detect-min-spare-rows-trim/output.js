import Handsontable from 'handsontable';

new Handsontable(first, {
  data,
  // TODO(handsontable-codemod 8.0.0/min-spare-rows-trim): Check the number of rows this grid shows. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#using-the-minsparerows-option-with-the-trimrows-plugin
  minSpareRows: 2,
  trimRows: [1, 2],
});

new Handsontable(second, {
  trimRows: true,
  // TODO(handsontable-codemod 8.0.0/min-spare-rows-trim): Check the number of rows this grid shows. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#using-the-minsparerows-option-with-the-trimrows-plugin
  minRows: 10,
});
