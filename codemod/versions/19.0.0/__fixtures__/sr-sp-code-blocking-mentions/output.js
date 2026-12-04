import Handsontable from 'handsontable';
import { registerLanguageDictionary } from 'handsontable/i18n';

// TODO(handsontable-codemod 19.0.0/sr-sp-language-code): Replace the sr-SP language code with sr-Latn-RS. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-sr-sp-language-code-is-deprecated
const LANG = 'sr-SP';
// TODO(handsontable-codemod 19.0.0/sr-sp-language-code): Replace the sr-SP language code with sr-Latn-RS. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-sr-sp-language-code-is-deprecated
const dictionary = Handsontable.languages.getLanguageDictionary('sr-SP');
// TODO(handsontable-codemod 19.0.0/sr-sp-language-code): Replace the sr-SP language code with sr-Latn-RS. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-sr-sp-language-code-is-deprecated
const same = Handsontable.languages.getLanguageDictionary(LANG).languageCode === 'sr-SP';
// TODO(handsontable-codemod 19.0.0/sr-sp-language-code): Replace the sr-SP language code with sr-Latn-RS. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-sr-sp-language-code-is-deprecated
registerLanguageDictionary({ languageCode: 'sr-SP', 'Common:ok': 'U redu' });
// TODO(handsontable-codemod 19.0.0/sr-sp-language-code): Replace the sr-SP language code with sr-Latn-RS. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-sr-sp-language-code-is-deprecated
jest.mock('handsontable/i18n/languages/sr-SP');

new Handsontable(document.body, { data: [[1]], language: 'sr-Latn-RS', locale: 'sr-SP' });
