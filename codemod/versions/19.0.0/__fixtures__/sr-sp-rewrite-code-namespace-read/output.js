import Handsontable from 'handsontable';
import * as languages from 'handsontable/i18n/languages';

// TODO(handsontable-codemod 19.0.0/sr-sp-language-code): Replace "handsontable/i18n/languages" here by hand. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#the-sr-sp-language-code-is-deprecated
Handsontable.languages.registerLanguageDictionary(languages.srSP);
