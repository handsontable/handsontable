import Handsontable from '../../../../index';
import type { HotInstance } from '../../../../core/types';
import * as C from '../../../../i18n/constants';
import plPL from '../../../../i18n/languages/pl-PL';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';
import { InputUI } from '../input';

describe('InputUI: the Filters text field over the shared text input', () => {
  let hot: Handsontable;

  beforeEach(() => {
    hot = new Handsontable(document.body.appendChild(document.createElement('div')), {
      data: [['A1']],
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot.destroy();
    document.body.innerHTML = '';
  });

  it('follows the grid\'s language with its hidden label and its placeholder', () => {
    const field = new InputUI(hot as unknown as HotInstance, {
      label: C.FILTERS_DIVS_FILTER_BY_VALUE,
      placeholder: C.FILTERS_BUTTONS_PLACEHOLDER_SEARCH,
      search: true,
    });

    document.body.appendChild(field.element!);

    const input = field.getInputElement()!;
    const label = () => document.querySelector(`label[for="${input.id}"]`)!.textContent;

    expect(label()).toBe('Filter by value');
    expect(input.placeholder).toBe('Search');

    Handsontable.languages.registerLanguageDictionary(plPL);
    hot.updateSettings({ language: 'pl-PL' });

    expect(field.element).not.toBe(null);
    expect(label()).toBe('Filtruj wg wartości');
    expect(input.placeholder).toBe('Szukaj');
  });

  it('names a field with no label by its placeholder, in the grid\'s language', () => {
    const field = new InputUI(hot as unknown as HotInstance, { placeholder: C.FILTERS_BUTTONS_PLACEHOLDER_VALUE });

    document.body.appendChild(field.element!);

    const input = field.getInputElement()!;
    const label = () => document.querySelector(`label[for="${input.id}"]`)!.textContent;

    expect(label()).toBe('Value');

    Handsontable.languages.registerLanguageDictionary(plPL);
    hot.updateSettings({ language: 'pl-PL' });

    expect(field.element).not.toBe(null);
    expect(label()).toBe('Wartość');
  });
});
