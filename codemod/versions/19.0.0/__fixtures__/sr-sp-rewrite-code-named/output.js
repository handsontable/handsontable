import Handsontable from 'handsontable';
import { registerLanguageDictionary } from 'handsontable/i18n';
import { srLatnRS } from 'handsontable/i18n/languages';
import { srLatnRS as serbian, plPL } from 'handsontable/languages';

registerLanguageDictionary(srLatnRS);
registerLanguageDictionary(serbian);
registerLanguageDictionary(plPL);

new Handsontable(document.body, { data: [[1]], language: srLatnRS.languageCode });
