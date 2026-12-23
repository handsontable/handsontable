import Handsontable from '../../../../index';
import type { HotInstance } from '../../../../core/types';
import * as C from '../../../../i18n/constants';
import plPL from '../../../../i18n/languages/pl-PL';
import { SEPARATOR } from '../../../../utils/menu/predefinedItems';
import { TEST_LICENSE_KEY } from '../../../../../test/helpers/licenseKey';
import { SelectUI } from '../select';

const ITEMS = [
  { key: 'none', name: C.FILTERS_CONDITIONS_NONE },
  { name: SEPARATOR },
  { key: 'empty', name: C.FILTERS_CONDITIONS_EMPTY },
  { key: 'not_empty', name: C.FILTERS_CONDITIONS_NOT_EMPTY },
  { name: SEPARATOR },
  { key: 'eq', name: C.FILTERS_CONDITIONS_EQUAL, inputsCount: 1 },
];

describe('SelectUI: the Filters condition select over the list select', () => {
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

  /**
   * Builds a select with the test items and mounts it.
   *
   * @param {object} [options] The options of the select.
   * @returns {object} The select and its parts.
   */
  function setup(options: Record<string, unknown> = {}) {
    const select = new SelectUI(hot as unknown as HotInstance, options);

    // A copy: `setItems()` translates the names in place.
    select.setItems(ITEMS.map(item => ({ ...item })));
    document.body.appendChild(select.element!);

    const button = select.element!.querySelector<HTMLElement>('.ht-select')!;
    const shown = () => button.querySelector('.ht-select__value')!.textContent;
    const readOptions = () => Array.from(document.querySelectorAll('.htFiltersConditionsMenu li'));
    const press = (key: string) => button.dispatchEvent(new KeyboardEvent('keydown', {
      key, bubbles: true, cancelable: true,
    }));

    return { select, button, shown, listOptions: readOptions, press };
  }

  it('keeps the wrapper class and draws a named combobox button that is a Tab stop', () => {
    const { select, button } = setup();
    const label = document.querySelector(`label[for="${button.id}"]`)!;

    expect(select.element!.classList.contains('htUISelect')).toBe(true);
    expect(button.getAttribute('role')).toBe('combobox');
    expect(button.tabIndex).toBe(0);
    expect(button.dataset.hotInput).toBe('true');
    expect(label.textContent).toBe('Filter by condition');
  });

  it('names the select with the label it was given', () => {
    const { button } = setup({ label: C.FILTERS_LABELS_SECOND_CONDITION });

    expect(document.querySelector(`label[for="${button.id}"]`)!.textContent).toBe('Second condition');
  });

  it('shows the first item while no condition is chosen', () => {
    const { shown } = setup();

    expect(shown()).toBe('None');
  });

  it('turns a separator into the line above the option that follows it', () => {
    const { listOptions, press } = setup();

    press('ArrowDown');

    expect(listOptions().map(option => option.textContent))
      .toEqual(['None', 'Is empty', 'Is not empty', 'Is equal to']);
    expect(listOptions().map(option => option.classList.contains('ht-listbox__option--separated')))
      .toEqual([false, true, false, true]);
  });

  it('keeps the popup classes the list had as a menu', () => {
    const { press } = setup();

    press('ArrowDown');

    const popup = document.querySelector('.ht-popup[data-ht-open]')!;

    expect(popup.classList.contains('htFiltersConditionsMenu')).toBe(true);
    expect(popup.classList.contains('htSelectUI')).toBe(true);
  });

  it('shows the value set from code, and gives the item object back', () => {
    const { select, shown } = setup();
    const item = { key: 'eq', name: 'Is equal to', inputsCount: 1 };

    select.setValue(item);

    expect(shown()).toBe('Is equal to');
    expect(select.getValue()).toBe(item);
  });

  it('keeps showing a condition the list does not offer', () => {
    const { select, shown, listOptions, press } = setup();
    const item = { key: 'between', name: 'Is between', inputsCount: 2 };

    select.setValue(item);

    expect(shown()).toBe('Is between');
    expect(select.getValue()).toBe(item);

    // Read again, as a menu render does: the shown text stays.
    expect(select.element).not.toBe(null);
    expect(shown()).toBe('Is between');

    press('ArrowDown');

    expect(listOptions().map(option => option.textContent)).not.toContain('Is between');
  });

  it('writes a condition the list does not offer once, and not again on every read', () => {
    const { select, button, shown, press } = setup();

    select.setValue({ key: 'between', name: 'Is between', inputsCount: 2 });
    press('ArrowDown');

    const writes = new MutationObserver(() => {});

    writes.observe(button, { childList: true, characterData: true, subtree: true });
    writes.observe(document.querySelector('.htFiltersConditionsMenu')!, {
      childList: true, characterData: true, attributes: true, subtree: true,
    });

    // A menu render reads the element, which runs `update()`: nothing is written again, on the
    // button or in the open list.
    expect(select.element).not.toBe(null);
    expect(select.element).not.toBe(null);

    // The count, not the records: a failed comparison of DOM records is too large to print.
    expect(writes.takeRecords().length).toBe(0);
    expect(shown()).toBe('Is between');

    writes.disconnect();
  });

  it('follows the grid\'s language with its name, on the button and on the list', () => {
    const { select, button } = setup();
    const label = document.querySelector(`label[for="${button.id}"]`)!;
    const list = document.querySelector('.htFiltersConditionsMenu [aria-label]')!;

    expect(label.textContent).toBe('Filter by condition');

    Handsontable.languages.registerLanguageDictionary(plPL);
    hot.updateSettings({ language: 'pl-PL' });
    // The next read of the element, as the menu makes when it opens.
    expect(select.element).not.toBe(null);

    expect(label.textContent).not.toBe('Filter by condition');
    expect(label.textContent).toBe(hot.getTranslatedPhrase(C.FILTERS_DIVS_FILTER_BY_CONDITION));
    expect(list.getAttribute('aria-label')).toBe(label.textContent);
  });

  it('takes the option the user chose as the value and tells the owner, after the list closed', () => {
    const { select, shown, press } = setup();
    const calls: unknown[] = [];

    select.addLocalHook('afterClose', () => calls.push('afterClose'));
    select.addLocalHook('select', (item: { key: string }) => calls.push(item.key));

    press('ArrowDown');
    press('End');
    press('Enter');

    expect(calls).toEqual(['afterClose', 'eq']);
    expect(shown()).toBe('Is equal to');
    expect((select.getValue() as { key: string; inputsCount: number })).toEqual(
      expect.objectContaining({ key: 'eq', inputsCount: 1 })
    );
  });

  it('tells the owner about a choice of the condition already chosen, as the menu grid of 19.x did', () => {
    const { select, press } = setup();
    const onSelect = jest.fn();

    select.addLocalHook('select', onSelect);

    // The list opens on the chosen condition ("None"), and Enter chooses it again.
    press('ArrowDown');
    press('Enter');

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ key: 'none' }));
  });

  it('opens and closes the list from code, and tells the owner about a close with no choice', () => {
    const { select, button } = setup();
    const onClose = jest.fn();
    const onSelect = jest.fn();

    select.addLocalHook('afterClose', onClose);
    select.addLocalHook('select', onSelect);
    select.openOptions();

    expect(button.getAttribute('aria-expanded')).toBe('true');

    // Open already: a second call does not toggle it.
    select.openOptions();

    expect(button.getAttribute('aria-expanded')).toBe('true');

    select.closeOptions();

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('focuses the button and reports the focus to the owner', () => {
    const { select, button } = setup();
    const onFocus = jest.fn();

    select.addLocalHook('focus', onFocus);
    select.focus();

    expect(document.activeElement).toBe(button);
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it('draws the new items, and keeps the list closed, when the items are replaced', () => {
    const { select, listOptions, press, shown } = setup();

    select.setItems([
      { key: 'none', name: C.FILTERS_CONDITIONS_NONE },
      { key: 'eq', name: C.FILTERS_CONDITIONS_EQUAL },
    ]);

    expect(shown()).toBe('None');

    press('ArrowDown');

    expect(listOptions().map(option => option.textContent)).toEqual(['None', 'Is equal to']);
  });

  it('removes the popup and the button on destroy', () => {
    const { select } = setup();

    select.destroy();

    expect(document.querySelector('.htFiltersConditionsMenu')).toBe(null);
    expect(document.querySelector('.htUISelect')).toBe(null);
  });
});
