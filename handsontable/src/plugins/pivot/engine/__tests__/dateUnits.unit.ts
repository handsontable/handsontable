import { autoDateUnits, dateUnit, dateUnitLabel } from '../dateUnits';

describe('dateUnit', () => {
  it('reads each unit of an ISO date', () => {
    expect(dateUnit('2023-05-17', 'years')).toBe(2023);
    expect(dateUnit('2023-05-17', 'quarters')).toBe(2);
    expect(dateUnit('2023-05-17', 'months')).toBe(5);
    expect(dateUnit('2023-01-01', 'days')).toBe(1);
    expect(dateUnit('2023-12-31T10:00', 'quarters')).toBe(4);
  });

  it('keys days by the day of a leap year, so a day is the same day in every year', () => {
    expect(dateUnit('2024-02-29', 'days')).toBe(60);
    expect(dateUnit('2023-03-01', 'days')).toBe(61);
    expect(dateUnit('2024-03-01', 'days')).toBe(61);
    expect(dateUnit('2023-12-31', 'days')).toBe(366);
  });

  it('returns null for blank or unreadable input', () => {
    expect(dateUnit(null, 'years')).toBeNull();
    expect(dateUnit('', 'months')).toBeNull();
    expect(dateUnit('n/a', 'days')).toBeNull();
    expect(dateUnit('2023-02-30', 'months')).toBeNull();
    expect(dateUnit(45000, 'years')).toBeNull();
  });
});

describe('dateUnitLabel', () => {
  it('labels units as Excel does', () => {
    expect(dateUnitLabel('years', 2023)).toBe('2023');
    expect(dateUnitLabel('quarters', 3)).toBe('Qtr3');
    expect(dateUnitLabel('months', 1)).toBe('Jan');
    expect(dateUnitLabel('months', 12)).toBe('Dec');
    expect(dateUnitLabel('days', 1)).toBe('1-Jan');
    expect(dateUnitLabel('days', 60)).toBe('29-Feb');
    expect(dateUnitLabel('days', 366)).toBe('31-Dec');
  });

  it('names months in the given locale', () => {
    expect(dateUnitLabel('months', 5, 'de-DE')).toBe('Mai');
  });
});

describe('autoDateUnits', () => {
  const rowsOf = (...dates: unknown[]) => dates.map(d => ({ d }));

  it('groups a span over several years by years, quarters, months', () => {
    expect(autoDateUnits(rowsOf('2022-01-03', '2024-12-30', null), 'd')).toEqual(['years', 'quarters', 'months']);
  });

  it('groups a span over a month by months and days', () => {
    expect(autoDateUnits(rowsOf('2024-01-10', '2024-03-01'), 'd')).toEqual(['months', 'days']);
  });

  it('leaves a span of a month or less ungrouped', () => {
    expect(autoDateUnits(rowsOf('2024-01-10', '2024-02-10'), 'd')).toEqual([]);
    expect(autoDateUnits(rowsOf('x', null), 'd')).toEqual([]);
  });

  it('groups dates in more than one calendar year by years, quarters, months, as Excel does', () => {
    expect(autoDateUnits(rowsOf('2023-01-01', '2024-01-01'), 'd')).toEqual(['years', 'quarters', 'months']);
    expect(autoDateUnits(rowsOf('2023-12-30', '2024-01-02'), 'd')).toEqual(['years', 'quarters', 'months']);
  });

  it('groups one full calendar year by years, quarters, months, and less of it by months and days', () => {
    expect(autoDateUnits(rowsOf('2024-01-01', '2024-12-31'), 'd')).toEqual(['years', 'quarters', 'months']);
    expect(autoDateUnits(rowsOf('2024-01-02', '2024-12-31'), 'd')).toEqual(['months', 'days']);
  });

  it('adds months up to the month end, never into the month after', () => {
    // 31 January + 1 month is 29 February 2024, so 1 March is more than a month.
    expect(autoDateUnits(rowsOf('2024-01-31', '2024-03-01'), 'd')).toEqual(['months', 'days']);
  });
});
