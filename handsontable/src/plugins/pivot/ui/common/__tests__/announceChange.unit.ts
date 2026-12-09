import { generateSales } from '../../../engine/__tests__/fixtures';
import type { PivotConfig } from '../../../engine';
import { describeChange } from '../announceChange';
import { englishLabels } from './helpers/labels';

const labels = englishLabels();
const { fields } = generateSales({ rows: 1, seed: 1 });
const SUM_REVENUE = { field: 'revenue', aggregation: 'sum' } as const;
const SUM_UNITS = { field: 'units', aggregation: 'sum' } as const;

/**
 * Builds a config from the lists a test names.
 *
 * @param {object} partial The lists.
 * @returns {PivotConfig}
 */
function config(partial: Partial<PivotConfig>): PivotConfig {
  return { rows: [], columns: [], values: [], ...partial } as PivotConfig;
}

/**
 * Describes the change between two configs.
 *
 * @param {object} previous The lists before.
 * @param {object} next The lists after.
 * @returns {string|null}
 */
function describeLists(previous: Partial<PivotConfig>, next: Partial<PivotConfig>): string | null {
  return describeChange(labels, config(previous), config(next), fields);
}

describe('describeChange', () => {
  it('says nothing when the zones hold the same fields in the same order', () => {
    expect(describeLists({ rows: ['region'], values: [SUM_REVENUE] }, { rows: ['region'], values: [SUM_REVENUE] }))
      .toBeNull();
    expect(describeLists(
      { values: [SUM_REVENUE] }, { values: [{ field: 'revenue', aggregation: 'count' }] }
    )).toBeNull();
  });

  it('names a field added to a zone', () => {
    expect(describeLists({ rows: ['region'] }, { rows: ['region', 'country'] }))
      .toBe(labels.announce.added('Country', 'rows'));
    expect(describeLists({}, { values: [SUM_REVENUE] })).toBe(labels.announce.added('Sum of Revenue', 'values'));
  });

  it('names a field removed from a zone', () => {
    const message = describeLists({ rows: ['region', 'country'] }, { rows: ['region'] });

    expect(typeof message).toBe('string');
    expect(message).toContain('Country');
    expect(message).not.toBe(labels.announce.added('Country', 'rows'));
  });

  it('names a reorder with the new position and the count', () => {
    expect(describeLists({ rows: ['region', 'country', 'category'] }, { rows: ['country', 'category', 'region'] }))
      .toBe(labels.announce.moved('Region', 'rows', 3, 3));
    expect(describeLists({ values: [SUM_REVENUE, SUM_UNITS] }, { values: [SUM_UNITS, SUM_REVENUE] }))
      .toContain(labels.zone('values'));
  });

  it('names a move to another zone with its position there', () => {
    expect(describeLists({ rows: ['region', 'country'], columns: ['category'] },
      { rows: ['region'], columns: ['category', 'country'] }))
      .toBe(labels.announce.moved('Country', 'columns', 2, 2));
  });

  it('names a swap of rows and columns', () => {
    expect(describeLists({ rows: ['region', 'country'], columns: ['category'] },
      { rows: ['category'], columns: ['region', 'country'] }))
      .toBe(labels.announce.swapped());
  });
});
