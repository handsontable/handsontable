import Handsontable from 'handsontable';
import { registerLanguageDictionary } from 'handsontable/i18n';
import srSP from 'handsontable/i18n/languages/sr-Latn-RS';
import { srLatnRS } from 'handsontable/i18n/languages';

registerLanguageDictionary(srSP);
registerLanguageDictionary(srLatnRS);

new Handsontable(document.querySelector('#grid'), { data: [[1]], language: 'sr-Latn-RS' });

// The new code stays.
new Handsontable(document.querySelector('#other'), { data: [[1]], language: 'sr-Latn-RS' });
