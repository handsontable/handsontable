import Handsontable from 'handsontable';
import { srLatnRS, registerLanguageDictionary } from 'handsontable/i18n';

registerLanguageDictionary(srLatnRS);
new Handsontable(document.body, { data: [[1]], language: 'sr-Latn-RS' });
