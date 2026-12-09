import type { PivotConfig } from '../../../engine';
import { movedFocusId } from '../moveFocus';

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

describe('movedFocusId', () => {
  it('keeps the id of an axis pill that moved within its zone', () => {
    expect(movedFocusId(
      { zone: 'rows', field: 'region' },
      config({ rows: ['region', 'country'] }),
      config({ rows: ['country', 'region'] })
    )).toBe('chip:rows:region');
  });

  it('names the other axis for an axis pill that moved there', () => {
    expect(movedFocusId(
      { zone: 'rows', field: 'region' }, config({ rows: ['region'] }), config({ columns: ['region'] })
    )).toBe('chip:columns:region');
  });

  it('names the last value for an axis pill that moved to Values', () => {
    expect(movedFocusId(
      { zone: 'rows', field: 'units' },
      config({ rows: ['units'], values: [SUM_REVENUE] }),
      config({ values: [SUM_REVENUE, SUM_UNITS] })
    )).toBe('chip:values:1');
  });

  it('names the new index of a value that moved within Values', () => {
    const before = config({ values: [SUM_REVENUE, SUM_UNITS, { field: 'units', aggregation: 'avg' }] });

    expect(movedFocusId({ zone: 'values', index: 0 }, before, config({
      values: [SUM_UNITS, { field: 'units', aggregation: 'avg' }, SUM_REVENUE],
    }))).toBe('chip:values:2');
    expect(movedFocusId({ zone: 'values', index: 2 }, before, config({
      values: [SUM_REVENUE, { field: 'units', aggregation: 'avg' }, SUM_UNITS],
    }))).toBe('chip:values:1');
  });

  it('tells two equal values apart by the place that moved', () => {
    const before = config({ values: [SUM_REVENUE, SUM_REVENUE, SUM_UNITS] });

    expect(movedFocusId({ zone: 'values', index: 1 }, before, config({
      values: [SUM_REVENUE, SUM_UNITS, SUM_REVENUE],
    }))).toBe('chip:values:2');
  });

  it('names the axis for a value that moved to it', () => {
    expect(movedFocusId(
      { zone: 'values', index: 1 },
      config({ rows: ['region'], values: [SUM_REVENUE, SUM_UNITS] }),
      config({ rows: ['region'], columns: ['units'], values: [SUM_REVENUE] })
    )).toBe('chip:columns:units');
  });

  it('keeps the id when nothing changed', () => {
    const same = config({ rows: ['region'], values: [SUM_REVENUE] });

    expect(movedFocusId({ zone: 'values', index: 0 }, same, same)).toBe('chip:values:0');
    expect(movedFocusId({ zone: 'rows', field: 'region' }, same, same)).toBe('chip:rows:region');
  });
});
