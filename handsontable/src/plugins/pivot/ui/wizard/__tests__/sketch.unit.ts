import type { FieldDescriptor, PivotConfig } from '../../../engine';
import { buildSketch, type ValuesOf } from '../sketch';
import { englishWords } from './helpers/words';

const words = englishWords();

const VALUES: Record<string, string[]> = {
  region: ['Americas', 'Asia', 'Europe', 'Middle East', 'Oceania', 'Africa'],
  country: ['Brazil', 'Canada', 'France'],
  year: ['2022', '2023', '2024'],
  quarter: ['1', '2', '3', '4'],
};
const valuesOf: ValuesOf = (field, limit) => ({
  values: (VALUES[field] ?? []).slice(0, limit), total: (VALUES[field] ?? []).length,
});
const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'country', label: 'Country', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
  { key: 'units', label: 'Units', kind: 'number' },
];
const config = (partial: Partial<PivotConfig>): PivotConfig => ({
  rows: [], columns: [], values: [], sort: null, ...partial,
});

describe('buildSketch', () => {
  it('is null for an empty layout', () => {
    expect(buildSketch(config({}), valuesOf, fields, words)).toBeNull();
  });

  it('lists one level of row labels, at most 5, then "…"', () => {
    const sketch = buildSketch(config({ rows: ['region'] }), valuesOf, fields, words);

    expect(sketch?.rows.map(r => r.label)).toEqual(['Americas', 'Asia', 'Europe', 'Middle East', 'Oceania', '…']);
    expect(sketch?.header).toEqual([]);
    expect(sketch?.width).toBe(1);
  });

  it('indents the second level under the first', () => {
    const sketch = buildSketch(config({ rows: ['region', 'country'] }), valuesOf, fields, words);

    expect(sketch?.rows.slice(0, 5)).toEqual([
      { label: 'Americas', level: 0 }, { label: 'Brazil', level: 1 }, { label: 'Canada', level: 1 },
      { label: '…', level: 1 },
      { label: 'Asia', level: 0 },
    ]);
    expect(sketch?.rows[sketch.rows.length - 1]).toEqual({ label: '…', level: 0 });
  });

  it('with the real row tree, nests the children of each parent (2 each, then "…")', () => {
    const tree = [
      { label: 'Americas', level: 0 }, { label: 'Brazil', level: 1 }, { label: 'Canada', level: 1 },
      { label: 'USA', level: 1 },
      { label: 'Asia', level: 0 }, { label: 'India', level: 1 },
      { label: 'Europe', level: 0 }, { label: 'France', level: 1 },
    ];
    const sketch = buildSketch(config({ rows: ['region', 'country'] }), valuesOf, fields, words, () => tree);

    expect(sketch?.rows.map(r => `${r.level}:${r.label}`)).toEqual([
      '0:Americas', '1:Brazil', '1:Canada', '1:…', '0:Asia', '1:India', '0:…',
    ]);
  });

  const labels = (header: { label: string; colspan: number; rowspan?: number }[][] | undefined) => header
    ?.map(level => level.map(c => [c.label, c.colspan, c.rowspan ?? 1]));

  it('mirrors the grid\'s header levels: an empty corner, the title row, then the items, cells still empty', () => {
    const sketch = buildSketch(config({ rows: ['region'], columns: ['year'] }), valuesOf, fields, words);

    expect(labels(sketch?.header)).toEqual([
      [['', 1, 2], ['Year', 3, 1]],
      [['2022', 1, 1], ['2023', 1, 1], ['2024', 1, 1]],
    ]);
    expect(sketch?.width).toBe(3);
  });

  it('keeps 3 columns with no "…" column, like the small preview', () => {
    const sketch = buildSketch(config({ rows: ['year'], columns: ['region'] }), valuesOf, fields, words);

    expect(labels(sketch?.header)).toEqual([
      [['', 1, 2], ['Region', 3, 1]],
      [['Americas', 1, 1], ['Asia', 1, 1], ['Europe', 1, 1]],
    ]);
    expect(sketch?.width).toBe(3);
  });

  it('two numbers add their names under each item, cut by position', () => {
    const sketch = buildSketch(config({
      rows: ['region'],
      columns: ['year'],
      values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'units', aggregation: 'sum' }],
    }), valuesOf, fields, words);

    expect(labels(sketch?.header)).toEqual([
      [['', 1, 3], ['Year', 3, 1]],
      [['2022', 2, 1], ['2023', 1, 1]],
      [['Total Revenue', 1, 1], ['Total Units', 1, 1], ['Total Revenue', 1, 1]],
    ]);
    expect(sketch?.width).toBe(3);
  });

  it('a second field across the top: title "Year › Quarter" and one item row per level', () => {
    const sketch = buildSketch(config({ columns: ['year', 'quarter'] }), valuesOf, fields, words);

    expect(labels(sketch?.header)).toEqual([
      [['', 1, 3], ['Year › Quarter', 3, 1]],
      [['2022', 2, 1], ['2023', 1, 1]],
      [['1', 1, 1], ['2', 1, 1], ['1', 1, 1]],
    ]);
    expect(sketch?.width).toBe(3);
    expect(sketch?.rows).toEqual([{ label: 'Total', level: 0 }]);
  });
});
