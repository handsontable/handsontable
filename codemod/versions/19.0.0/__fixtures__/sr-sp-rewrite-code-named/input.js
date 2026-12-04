import Handsontable from 'handsontable';
import { registerLanguageDictionary } from 'handsontable/i18n';
import { srSP } from 'handsontable/i18n/languages';
import { srSP as serbian, plPL } from 'handsontable/languages';

registerLanguageDictionary(srSP);
registerLanguageDictionary(serbian);
registerLanguageDictionary(plPL);

new Handsontable(document.body, { data: [[1]], language: srSP.languageCode });
