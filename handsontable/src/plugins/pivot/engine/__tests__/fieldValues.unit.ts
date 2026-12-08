import { fieldItems, fieldValueLabels, labelsOfValues, valuesForLabels } from '../fieldValues';
import { BLANK } from '../labels';
import type { FieldDescriptor } from '../types';

const region: FieldDescriptor = { key: 'region', label: 'Region', kind: 'string' };
const year: FieldDescriptor = { key: 'year', label: 'Year', kind: 'number' };
const date: FieldDescriptor = { key: 'orderDate', label: 'Order date', kind: 'date' };

describe('fieldValueLabels', () => {
  it('lists distinct display labels in display order, (blank) last', () => {
    const rows = [{ region: 'Europe' }, { region: null }, { region: 'Asia' }, { region: '' }, { region: 'Europe' }, {}];

    expect(fieldValueLabels(rows, region)).toEqual(['Asia', 'Europe', '(blank)']);
  });

  it('orders numbers numerically and shows them as the engine does', () => {
    const rows = [{ year: 2024 }, { year: 9 }, { year: 10 }, { year: 1234.5 }];

    expect(fieldValueLabels(rows, year)).toEqual(['9', '10', '1234.5', '2024']);
  });

  it('orders dates chronologically', () => {
    const rows = [{ orderDate: '2024-01-10' }, { orderDate: '2023-12-31' }, { orderDate: '2024-01-02' }];

    expect(fieldValueLabels(rows, date)).toEqual(['2023-12-31', '2024-01-02', '2024-01-10']);
  });

  it('lists a label once when a number and a numeric string share it', () => {
    expect(fieldValueLabels([{ year: 2023 }, { year: '2023' }], year)).toEqual(['2023']);
  });
});

describe('valuesForLabels', () => {
  it('maps display labels to the raw values the by-value filter compares, blanks as an empty string', () => {
    const values = [2023, '2023', 2024, null, undefined, '', 2022];

    expect(valuesForLabels(values, ['2023', '(blank)'])).toEqual([2023, '2023', '']);
  });

  it('drops labels no value has', () => {
    expect(valuesForLabels(['a', 'b'], ['b', 'zzz'])).toEqual(['b']);
  });
});

describe('labelsOfValues', () => {
  it('turns filter values back into display labels, once each, in display order', () => {
    expect(labelsOfValues([2024, '', 2023, '2023'], year)).toEqual(['2023', '2024', '(blank)']);
  });
});

describe('fieldItems', () => {
  it('lists each label once with its grouping key, in display order, (blank) last', () => {
    const rows = [{ year: 2024 }, { year: null }, { year: 9 }, { year: '2024' }, { year: 2023 }];

    expect(fieldItems(rows, year)).toEqual([
      { key: 9, label: '9' }, { key: 2023, label: '2023' }, { key: 2024, label: '2024' }, {
        key: BLANK, label: '(blank)'
      },
    ]);
  });

  it('keeps string keys for text fields', () => {
    expect(fieldItems([{ region: 'b' }, { region: 'a' }], region)).toEqual(
      [{ key: 'a', label: 'a' }, { key: 'b', label: 'b' }]
    );
  });
});
