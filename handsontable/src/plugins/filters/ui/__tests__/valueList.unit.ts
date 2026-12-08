import { createTestContext } from '../../../../utils/ui/__tests__/testContext';
import { createValueList } from '../valueList';

afterEach(() => {
  document.body.replaceChildren();
});

describe('Filters createValueList', () => {
  it('draws the shared value list under the class names of the Filters menu', async() => {
    const items = [
      { checked: true, value: 'a', visualValue: 'A' },
      { checked: false, value: 'b', visualValue: 'B' },
    ];
    const list = createValueList({ ...createTestContext(), getItems: () => items, viewportHeight: 100 });

    document.body.append(list.element);
    list.render();

    const rows = Array.from(list.element.children);
    const inputs = Array.from(list.element.querySelectorAll('input'));

    expect(list.element.classList.contains('ht-filters-value-list')).toBe(true);
    expect(list.element.classList.contains('ht-value-list')).toBe(true);
    expect(rows.map(row => row.classList.contains('ht-filters-value-list__item'))).toEqual([true, true]);
    expect(inputs.map(input => input.checked)).toEqual([true, false]);

    list.destroy();
  });
});
