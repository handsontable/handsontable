import Handsontable from 'handsontable';

// A date format and a collation for the same locale are not a language of the grid.
const format = new Intl.DateTimeFormat('sr-SP');
const number = (1234.5).toLocaleString('sr-SP');
const collator = new Intl.Collator('sr-SP');

new Handsontable(document.querySelector('#grid'), { data: [[1]], locale: 'sr-SP' });
