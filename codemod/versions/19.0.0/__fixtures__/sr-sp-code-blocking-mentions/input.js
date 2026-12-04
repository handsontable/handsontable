import Handsontable from 'handsontable';
import { registerLanguageDictionary } from 'handsontable/i18n';

const LANG = 'sr-SP';
const dictionary = Handsontable.languages.getLanguageDictionary('sr-SP');
const same = Handsontable.languages.getLanguageDictionary(LANG).languageCode === 'sr-SP';
registerLanguageDictionary({ languageCode: 'sr-SP', 'Common:ok': 'U redu' });
jest.mock('handsontable/i18n/languages/sr-SP');

new Handsontable(document.body, { data: [[1]], language: 'sr-SP', locale: 'sr-SP' });
