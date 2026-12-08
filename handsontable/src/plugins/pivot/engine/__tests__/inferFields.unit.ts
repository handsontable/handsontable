import { columnLetter, inferFields, inferKind, isHeaderRow, usedRange } from '../inferFields';

describe('isHeaderRow', () => {
  it('is a header row when every cell is non-empty text', () => {
    expect(isHeaderRow(['Team', 'Score', 'Played on'])).toBe(true);
  });

  it('is a data row with a blank, a number, a numeric string, or a date', () => {
    expect(isHeaderRow(['Team', ''])).toBe(false);
    expect(isHeaderRow(['Team', null])).toBe(false);
    expect(isHeaderRow(['Team', 5])).toBe(false);
    expect(isHeaderRow(['Team', '5'])).toBe(false);
    expect(isHeaderRow(['Team', '2026-01-05'])).toBe(false);
    expect(isHeaderRow(['Team', '   '])).toBe(false);
    expect(isHeaderRow([])).toBe(false);
  });
});

describe('columnLetter', () => {
  it('names columns like a spreadsheet', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnLetter)).toEqual(
      ['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA']
    );
  });
});

describe('inferKind', () => {
  it('reads numbers and numeric strings as number, blanks ignored', () => {
    expect(inferKind([1, '2', ' 3.5 ', null, '', undefined, -4])).toBe('number');
  });

  it('reads ISO dates as date', () => {
    expect(inferKind(['2026-01-05', null, '2026-02-28', '2026-03-01T10:30'])).toBe('date');
  });

  it('reads anything else, a mix, or an impossible date as string', () => {
    expect(inferKind([1, 'two'])).toBe('string');
    expect(inferKind(['2026-01-05', 3])).toBe('string');
    expect(inferKind(['2026-02-30'])).toBe('string');
    expect(inferKind(['01/05/2026'])).toBe('string');
    expect(inferKind([true])).toBe('string');
  });

  it('reads a column with no value as string', () => {
    expect(inferKind([])).toBe('string');
    expect(inferKind([null, '', '  '])).toBe('string');
  });
});

describe('inferFields', () => {
  const data = [
    ['Team', 'Score', 'Played on', null],
    ['Red', '5', '2026-01-05', null],
    ['Blue', 7, '2026-01-06', null],
    ['Red', '', '2026-01-07', null],
  ];

  it('labels fields from the header row and keys them by column index; the header row is not a source row', () => {
    expect(inferFields({ data, columns: 4, headerRow: 0, rows: null })).toEqual([
      { key: '0', label: 'Team', kind: 'string' },
      { key: '1', label: 'Score', kind: 'number' },
      { key: '2', label: 'Played on', kind: 'date' },
      { key: '3', label: 'D', kind: 'string' },
    ]);
  });

  it('names fields A, B, C without a header row, and reads every row for the kinds', () => {
    expect(
      inferFields({ data: data.slice(1), columns: 3, headerRow: null, rows: null }).map(f => [f.label, f.kind])
    ).toEqual([
      ['A', 'string'], ['B', 'number'], ['C', 'date'],
    ]);
    // The text header in row 0 makes Score text when it is read as data.
    expect(inferFields({ data, columns: 2, headerRow: null, rows: null })[1]?.kind).toBe('string');
  });

  it('reads the kinds from the given source rows only', () => {
    const typed = [...data, ['Green', 'n/a', 'soon', null]];

    expect(inferFields({ data: typed, columns: 3, headerRow: 0, rows: [1, 2, 3] }).map(f => f.kind)).toEqual(
      ['string', 'number', 'date']
    );
    expect(inferFields({ data: typed, columns: 3, headerRow: 0, rows: null }).map(f => f.kind)).toEqual(
      ['string', 'string', 'string']
    );
  });

  it('never reads the header row as data, even when it is in the rows', () => {
    expect(inferFields({ data, columns: 2, headerRow: 0, rows: [0, 1, 2] })[1]?.kind).toBe('number');
  });

  it('treats short and missing rows as blank cells', () => {
    expect(
      inferFields({ data: [['a'], undefined, ['b', 2]], columns: 2, headerRow: null, rows: null }).map(f => f.kind)
    ).toEqual(['string', 'number']);
  });
});

describe('usedRange', () => {
  it('returns the block that holds every non-blank cell', () => {
    expect(usedRange([[null, null, null], [null, 'a', null], [null, null, 3], [null, null, null]]))
      .toEqual({ firstRow: 1, lastRow: 2, firstColumn: 1, lastColumn: 2 });
  });

  it('returns null for a blank sheet', () => {
    expect(usedRange([[null, ''], [' ', undefined]])).toBeNull();
    expect(usedRange([])).toBeNull();
  });
});
