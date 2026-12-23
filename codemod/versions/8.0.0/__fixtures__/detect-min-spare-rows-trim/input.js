import Handsontable from 'handsontable';

new Handsontable(first, {
  data,
  minSpareRows: 2,
  trimRows: [1, 2],
});

new Handsontable(second, {
  trimRows: true,
  minRows: 10,
});
