import Handsontable from 'handsontable';
import { srSP, registerLanguageDictionary } from 'handsontable/i18n';

registerLanguageDictionary(srSP);
new Handsontable(document.body, { data: [[1]], language: 'sr-SP' });
