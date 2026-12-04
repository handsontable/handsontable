import Handsontable from 'handsontable';

// Not a Handsontable option object, and a name that the file reads.
const picker = { language: 'sr-SP' };
const settings = { data: [[1]], language: 'sr-SP' };

console.log(settings.language);
new Handsontable(document.querySelector('#grid'), settings);
