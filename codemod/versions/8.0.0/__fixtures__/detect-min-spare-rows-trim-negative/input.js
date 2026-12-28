import Handsontable from 'handsontable';

new Handsontable(first, { data, minSpareRows: 2 });
new Handsontable(second, { data, trimRows: [1] });
new Handsontable(third, { data, minRows: 5, trimRows: false });
