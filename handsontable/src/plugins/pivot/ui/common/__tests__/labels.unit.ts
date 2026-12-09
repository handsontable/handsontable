import { englishLabels } from './helpers/labels';
import * as C from '../../../../../i18n/constants';
import enUS from '../../../../../i18n/languages/en-US';
import plPL from '../../../../../i18n/languages/pl-PL';
import {
  AGGREGATIONS, AGGREGATION_LABELS, DATE_UNITS, DATE_UNIT_LABELS, SHOW_AS_LABELS, SHOW_AS_TYPES,
} from '../../../engine';
import type { FieldKind } from '../../../engine';
import { createLabels, valueChipLabel, valueChipLabels } from '../labels';

const labels = englishLabels();

describe('labels', () => {
  it('names every aggregation and Show values as type', () => {
    expect(labels.aggregation('distinctCount')).toBe('Distinct Count');
    expect(labels.aggregation('stdDevP')).toBe('StdDevp');
    expect(labels.aggregation('max', 'number')).toBe('Max');
    expect(labels.aggregation('max', 'date')).toBe('Latest');
    expect(labels.aggregation('min', 'date')).toBe('Earliest');
    expect(labels.aggregation('distinctCount', 'date')).toBe('Number of days');
    expect(labels.showAs('percentOfGrandTotal')).toBe('% of Grand Total');
    expect(labels.showAs('rankDescending')).toBe('Rank Largest to Smallest');
  });

  it('has the menu strings of the aggregations spec', () => {
    expect(labels.more).toBe('More');
    expect(labels.showValuesAs).toBe('Show values as');
    expect(labels.noCalculation).toBe('No Calculation');
    expect(labels.previous).toBe('(previous)');
    expect(labels.next).toBe('(next)');
    expect(labels.needsBaseField('% Of')).toBe('% Of (needs a row or column field)');
    expect(labels.moreValues(23)).toBe('… 23 more');
  });

  it('labels a value with the Show values as suffix', () => {
    const fields = [{ key: 'revenue', label: 'Revenue', kind: 'number' as const }];

    expect(
      valueChipLabel({ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }, fields)
    ).toBe('Sum of Revenue (% of Grand Total)');
    expect(valueChipLabel({ field: 'revenue', aggregation: 'median' }, fields)).toBe('Median of Revenue');
  });

  it('numbers the copies of a repeated value', () => {
    const fields = [{ key: 'revenue', label: 'Revenue', kind: 'number' as const }];
    const sum = { field: 'revenue', aggregation: 'sum' as const };

    expect(
      valueChipLabels([sum, { ...sum, aggregation: 'avg' }, sum], fields)
    ).toEqual(['Sum of Revenue', 'Average of Revenue', 'Sum of Revenue 2']);
  });

  it('labels a date value with its date names', () => {
    const fields = [{ key: 'orderDate', label: 'Order date', kind: 'date' as const }];

    expect(valueChipLabel({ field: 'orderDate', aggregation: 'max' }, fields)).toBe('Latest Order date');
    expect(
      valueChipLabel(
        { field: 'orderDate', aggregation: 'distinctCount', showAs: { type: 'percentOfRowTotal' } }, fields
      )
    )
      .toBe('Number of days in Order date (% of Row Total)');
  });
});

describe('createLabels', () => {
  it('reads a string from the dictionary on each access, so a language change shows', () => {
    let language: Record<string, string> = enUS as unknown as Record<string, string>;
    const live = createLabels(key => language[key]);

    expect(live.reset).toBe('Reset');
    expect(live.zone('rows')).toBe('Rows');
    expect(live.aggregation('max', 'date')).toBe('Latest');

    language = plPL as unknown as Record<string, string>;

    expect(live.reset).toBe(language[C.PIVOT_RESET]);
    expect(live.zone('rows')).toBe(language[C.PIVOT_ZONE_ROWS]);
    expect(live.aggregation('max', 'date')).toBe(language[C.PIVOT_AGGREGATION_DATE_MAX]);
    expect(live.reset).not.toBe('Reset');
  });

  it('has the strings of the field list, the pane, the toolbar, and the value filter', () => {
    expect(labels.view).toEqual({
      search: 'Search fields…',
      searchName: 'Search fields',
      fields: 'Fields',
      noMatch: 'No fields match',
      filtered: 'Filtered',
    });
    expect(labels.pivot).toBe('Pivot');
    expect(labels.pivotFields).toBe('Pivot fields');
    expect(labels.moreOptions).toBe('More options');
    expect(labels.expandPanel).toBe('Expand pivot panel');
    expect(labels.collapsePanel).toBe('Collapse pivot panel');
    expect(labels.addTo('values')).toBe('Add to Values');
    expect(labels.addFieldButton('rows')).toBe('Add rows field');
    expect(labels.removePill('Sum of Revenue')).toBe('Remove Sum of Revenue');
    expect(labels.filterField('Region')).toBe('Filter Region…');
    expect(labels.filterOf('Region')).toBe('Filter Region');
    expect(labels.searchIn('Region')).toBe('Search: Region');
    expect(labels.onlyOuterFields('Subtotals')).toBe('Subtotals (only for outer fields)');
    expect(labels.dateUnit('quarters')).toBe('Quarters');
    expect(['string', 'number', 'date'].map(kind => labels.kindBadge(kind as FieldKind)))
      .toEqual(['ABC', '123', 'DATE']);
  });

  it('builds the announcements with the field, the zone, and the position', () => {
    expect(labels.announce.added('Region', 'rows')).toBe('Region added to Rows');
    expect(labels.announce.removed('Region', 'columns')).toBe('Region removed from Columns');
    expect(labels.announce.removedField('Region')).toBe('Region removed');
    expect(labels.announce.moved('Sum of Revenue', 'values', 2, 3))
      .toBe('Sum of Revenue moved to Values, position 2 of 3');
    expect(labels.announce.swapped()).toBe('Rows and columns swapped');
    expect(labels.announce.reset()).toBe('Pivot layout reset');
    expect(labels.announce.filterCleared('Region')).toBe('Filter cleared: Region');
    expect(labels.announce.filtersCleared()).toBe('All filters cleared');
  });

  it('names every aggregation, Show values as type, and date unit in every language', () => {
    const dictionary = plPL as unknown as Record<string, string>;
    const polish = createLabels(key => dictionary[key]);

    AGGREGATIONS.forEach(aggregation => expect(polish.aggregation(aggregation)).toEqual(expect.any(String)));
    SHOW_AS_TYPES.forEach(type => expect(polish.showAs(type)).toEqual(expect.any(String)));
    DATE_UNITS.forEach(unit => expect(polish.dateUnit(unit)).toEqual(expect.any(String)));
    AGGREGATIONS.forEach(aggregation => expect(labels.aggregation(aggregation)).toBe(AGGREGATION_LABELS[aggregation]));
    SHOW_AS_TYPES.forEach(type => expect(labels.showAs(type)).toBe(SHOW_AS_LABELS[type]));
    DATE_UNITS.forEach(unit => expect(labels.dateUnit(unit)).toBe(DATE_UNIT_LABELS[unit]));
  });
});
