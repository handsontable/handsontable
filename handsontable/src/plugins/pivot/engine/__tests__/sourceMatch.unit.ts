import { BLANK } from '../labels';
import { matchSourceRows, resolveColumnPath } from '../sourceMatch';
import type { SourceRow } from '../types';

const rows: SourceRow[] = [
  { region: 'Europe', country: 'Germany', year: 2023, quarter: 1 },
  { region: 'Europe', country: 'France', year: 2023, quarter: 2 },
  { region: 'Europe', country: 'Germany', year: 2024, quarter: 1 },
  { region: 'Asia', country: null, year: 2023, quarter: 1 },
  { region: '', country: undefined, year: null, quarter: 1 },
  { region: 'Asia', country: 'Japan', year: '2023', quarter: 1 },
];

describe('matchSourceRows', () => {
  it('matches a leaf row × a leaf column', () => {
    expect(matchSourceRows(
      rows,
      [{ field: 'region', key: 'Europe' }, { field: 'country', key: 'Germany' }],
      [{ field: 'year', key: 2023 }, { field: 'quarter', key: 1 }],
    )).toEqual([0]);
  });

  it('matches a group row × a group total column by their prefixes', () => {
    expect(matchSourceRows(rows, [{ field: 'region', key: 'Europe' }], [{ field: 'year', key: 2023 }])).toEqual([0, 1]);
  });

  it('matches every row for the Grand total row × Grand total column', () => {
    expect(matchSourceRows(rows, [], [])).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('matches the Grand total row against one column and one row against Grand total', () => {
    expect(matchSourceRows(rows, [], [{ field: 'year', key: 2024 }])).toEqual([2]);
    expect(matchSourceRows(rows, [{ field: 'region', key: 'Asia' }], [])).toEqual([3, 5]);
  });

  it('matches blanks to null, undefined, and empty strings', () => {
    expect(matchSourceRows(rows, [{ field: 'region', key: BLANK }], [])).toEqual([4]);
    expect(matchSourceRows(rows, [{ field: 'country', key: BLANK }], [])).toEqual([3, 4]);
    expect(matchSourceRows(rows, [], [{ field: 'year', key: BLANK }])).toEqual([4]);
  });

  it('keeps a number and a numeric string apart on a row step, as row grouping does', () => {
    expect(matchSourceRows(rows, [{ field: 'year', key: 2023 }], [{ field: 'region', key: 'Asia' }])).toEqual([3]);
    expect(matchSourceRows(rows, [{ field: 'year', key: '2023' }], [{ field: 'region', key: 'Asia' }])).toEqual([5]);
  });

  it('matches a column step by label, as the column layout groups (2023 and "2023" are one column)', () => {
    expect(matchSourceRows(rows, [{ field: 'region', key: 'Asia' }], [{ field: 'year', key: 2023 }])).toEqual([3, 5]);
    expect(matchSourceRows(rows, [{ field: 'region', key: 'Asia' }], [{ field: 'year', key: '2023' }])).toEqual([3, 5]);
  });

  it('returns nothing when no row matches', () => {
    expect(matchSourceRows(rows, [{ field: 'region', key: 'Africa' }], [])).toEqual([]);
  });
});

describe('resolveColumnPath', () => {
  it('turns column labels back into the raw keys of the rows', () => {
    expect(resolveColumnPath(rows, ['year', 'quarter'], ['2024', '1'])).toEqual([
      { field: 'year', key: 2024 }, { field: 'quarter', key: 1 },
    ]);
  });

  it('resolves (blank) to the blank key', () => {
    expect(resolveColumnPath(rows, ['year'], ['(blank)'])).toEqual([{ field: 'year', key: BLANK }]);
  });

  it('prefers the key of a row that matches the outer levels', () => {
    const data: SourceRow[] = [{ a: 'x', b: '1' }, { a: 'y', b: 1 }];

    expect(resolveColumnPath(data, ['a', 'b'], ['y', '1'])).toEqual([{ field: 'a', key: 'y' }, { field: 'b', key: 1 }]);
  });

  it('falls back to the label when no row has it', () => {
    expect(resolveColumnPath(rows, ['year'], ['1999'])).toEqual([{ field: 'year', key: '1999' }]);
  });

  it('returns an empty path for no labels', () => {
    expect(resolveColumnPath(rows, ['year'], [])).toEqual([]);
  });
});
