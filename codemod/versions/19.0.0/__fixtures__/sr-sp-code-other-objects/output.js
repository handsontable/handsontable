import Handsontable from 'handsontable';

// Not a Handsontable option object, and a name that the file reads.
// TODO(handsontable-codemod 19.0.0/sr-sp-language-code): Replace the sr-SP language code with sr-Latn-RS. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-sr-sp-language-code-is-deprecated
const picker = { language: 'sr-SP' };
// TODO(handsontable-codemod 19.0.0/sr-sp-language-code): Replace the sr-SP language code with sr-Latn-RS. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-sr-sp-language-code-is-deprecated
const settings = { data: [[1]], language: 'sr-SP' };

console.log(settings.language);
new Handsontable(document.querySelector('#grid'), settings);
