import type { PivotPreview } from '../../../engine';
import { SMALL_COLUMNS, compactNumber, cutPreview, everydayHeader } from '../smallPreview';
import { englishWords } from './helpers/words';

const words = englishWords();

describe('everydayHeader', () => {
  it('puts the engine value labels in everyday words', () => {
    expect(everydayHeader('Sum of Revenue', words)).toBe('Total Revenue');
    expect(everydayHeader('Average of Units', words)).toBe('Average Units');
    expect(everydayHeader('Min of Units', words)).toBe('Smallest Units');
    expect(everydayHeader('Max of Revenue', words)).toBe('Largest Revenue');
    expect(everydayHeader('Count of Category', words)).toBe('Count of Category');
    expect(everydayHeader('Count of records', words)).toBe('Number of orders');
    expect(everydayHeader('Distinct Count of Product', words)).toBe('Unique count of Product');
    expect(everydayHeader('Median of Revenue', words)).toBe('Middle value of Revenue');
  });

  it('puts the dates and the shares in everyday words, and keeps what the wizard cannot say', () => {
    expect(everydayHeader('Earliest Order date', words)).toBe('Earliest Order date');
    expect(everydayHeader('Latest Order date', words)).toBe('Latest Order date');
    expect(everydayHeader('Number of days in Order date', words)).toBe('Number of days in Order date');
    expect(everydayHeader('Latest Order date (% of Grand Total)', words))
      .toBe('Latest Order date (share of the total)');
    expect(everydayHeader('Number of days in Order date (% of Row Total)', words))
      .toBe('Number of days in Order date (share of each row)');
    expect(everydayHeader('Count of Order date', words)).toBe('Count of Order date');
    expect(everydayHeader('Sum of Revenue (% of Grand Total)', words)).toBe('Total Revenue (share of the total)');
    expect(everydayHeader('Sum of Revenue 2 (% of Grand Total)', words)).toBe('Total Revenue 2 (share of the total)');
    expect(everydayHeader('Latest Order date 2', words)).toBe('Latest Order date 2');
    expect(everydayHeader('Count of records (% of Column Total)', words))
      .toBe('Number of orders (share of each column)');
    expect(everydayHeader('Average of Units (% of Row Total)', words)).toBe('Average Units (share of each row)');
    expect(everydayHeader('StdDev of Revenue', words)).toBe('StdDev of Revenue');
    expect(everydayHeader('Sum of Revenue (Difference From)', words)).toBe('Total Revenue (Difference From)');
  });

  it('keeps field values and totals', () => {
    expect(everydayHeader('2023', words)).toBe('2023');
    expect(everydayHeader('Grand total', words)).toBe('Grand total');
    expect(everydayHeader('Europe', words)).toBe('Europe');
  });
});

describe('cutPreview', () => {
  const preview: PivotPreview = {
    headers: [
      [{ label: '', colspan: 1 }, { label: 'Year', colspan: 6 }],
      [
        { label: 'Row labels', colspan: 1 },
        ...['2020', '2021', '2022', '2023', '2024'].map(label => ({ label, colspan: 1 })),
        { label: 'Grand total', colspan: 1 },
      ],
    ],
    rows: Array.from({ length: 5 }, (_, i) => ({
      level: 0, kind: 'leaf' as const, cells: [`R${i}`, '1', '2', '3', '4', '5', '15'],
    })),
    totalRows: 9,
  };

  const labels = (small: { headers: { label: string; colspan: number; rowspan?: number }[][] }) => small.headers
    .map(level => level.map(c => [c.label, c.colspan, c.rowspan ?? 1]));

  it('keeps 5 rows and the given data columns (4 here), with no "…" column; a "…" row says rows were cut', () => {
    const small = cutPreview(preview, words, 5, 4);

    expect(small.rows.map(r => r.cells)).toContainEqual(['R0', '1', '2', '3', '4']);
    expect(small.rows).toHaveLength(5);
    expect(small.moreRows).toBe(true);
    expect(small.moreColumns).toBe(true);
  });

  it('keeps the grid\'s header levels cut by position: one empty corner, the title row, the items', () => {
    expect(labels(cutPreview(preview, words, 5, 4))).toEqual([
      [['', 1, 2], ['Year', 4, 1]],
      [['2020', 1, 1], ['2021', 1, 1], ['2022', 1, 1], ['2023', 1, 1]],
    ]);
  });

  it('says the value names in everyday words under each item (two numbers)', () => {
    const values: PivotPreview = {
      headers: [
        [{ label: '', colspan: 1 }, { label: 'Year', colspan: 4 }],
        [{ label: '', colspan: 1 }, { label: '2023', colspan: 2 }, { label: 'Grand total', colspan: 2 }],
        [
          { label: 'Row labels', colspan: 1 },
          ...['Sum of Revenue', 'Average of Units', 'Sum of Revenue', 'Average of Units']
            .map(label => ({ label, colspan: 1 })),
        ],
      ],
      rows: [],
      totalRows: 0,
    };

    expect(labels(cutPreview(values, words))).toEqual([
      [['', 1, 3], ['Year', 3, 1]],
      [['2023', 2, 1], ['Grand total', 1, 1]],
      [['Total Revenue', 1, 1], ['Average Units', 1, 1], ['Total Revenue', 1, 1]],
    ]);
  });

  it('skips the slots under a cell spanning header rows', () => {
    const spanned: PivotPreview = {
      headers: [
        [{ label: '', colspan: 1 }, { label: 'Year › Quarter', colspan: 5 }],
        [
          { label: '', colspan: 1 }, { label: 'A', colspan: 2 }, { label: 'Grand total', colspan: 1, rowspan: 2 },
          { label: 'B', colspan: 2 },
        ],
        [
          { label: 'Row labels', colspan: 1 }, { label: 'a1', colspan: 1 }, { label: 'a2', colspan: 1 },
          { label: 'b1', colspan: 1 }, { label: 'b2', colspan: 1 },
        ],
      ],
      rows: [],
      totalRows: 0,
    };

    expect(labels(cutPreview(spanned, words, 5, 4))).toEqual([
      [['', 1, 3], ['Year › Quarter', 4, 1]],
      [['A', 2, 1], ['Grand total', 1, 2], ['B', 1, 1]],
      [['a1', 1, 1], ['a2', 1, 1], ['b1', 1, 1]],
    ]);
  });

  it('leaves a small preview whole; nothing across the top keeps the number names in one row', () => {
    const narrow: PivotPreview = {
      headers: [[{ label: 'Row labels', colspan: 1 }, { label: 'Sum of Revenue', colspan: 1 }]],
      rows: [{ level: 0, kind: 'leaf', cells: ['A', '1'] }],
      totalRows: 1,
    };
    const small = cutPreview(narrow, words);

    expect(small.moreRows).toBe(false);
    expect(small.moreColumns).toBe(false);
    expect(small.headers).toEqual([[{ label: '', colspan: 1 }, { label: 'Total Revenue', colspan: 1 }]]);
  });

  it('keeps 3 data columns by default', () => {
    expect(SMALL_COLUMNS).toBe(3);
  });

  it('shortens numbers in data cells but not the row labels', () => {
    expect(compactNumber('2,442,626.18')).toBe('2.4M');
    expect(compactNumber('10.82')).toBe('10.8');
    expect(compactNumber('Americas')).toBe('Americas');
    expect(compactNumber('')).toBe('');
  });
});
