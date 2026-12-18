import Handsontable from '../../../../index';
import type { HotInstance } from '../../../../core/types';
import * as C from '../../../../i18n/constants';
import plPL from '../../../../i18n/languages/pl-PL';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';
import { RadioGroupUI } from '../radioGroup';

describe('RadioGroupUI: the Filters operator group over the shared radio group', () => {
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

  it('follows the grid\'s language with its legend and its choice labels', () => {
    const group = new RadioGroupUI(hot as unknown as HotInstance, {
      legend: C.FILTERS_LABELS_OPERATOR,
      choices: [
        { value: 'conjunction', label: C.FILTERS_LABELS_CONJUNCTION },
        { value: 'disjunction', label: C.FILTERS_LABELS_DISJUNCTION },
      ],
      value: 'conjunction',
    });

    document.body.appendChild(group.element!);

    const legend = () => document.querySelector('legend')!.textContent;
    const labels = () => Array.from(document.querySelectorAll('.ht-radio__label')).map(label => label.textContent);

    expect(legend()).toBe('Combine conditions');
    expect(labels()).toEqual(['And', 'Or']);

    Handsontable.languages.registerLanguageDictionary(plPL);
    hot.updateSettings({ language: 'pl-PL' });

    expect(group.element).not.toBe(null);
    expect(legend()).toBe('Łączenie warunków');
    expect(labels()).toEqual(['Oraz', 'Lub']);
    expect(group.getValue()).toBe('conjunction');
  });
});
