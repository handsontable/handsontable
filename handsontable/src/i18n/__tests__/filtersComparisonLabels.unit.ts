import * as allLanguages from 'handsontable/i18n/languages';
import * as constants from 'handsontable/i18n/constants';

describe('i18n: labels of the filters comparison conditions', () => {
  const dictionaries = Object.getOwnPropertyNames(allLanguages)
    .map(exportName => (allLanguages as Record<string, Record<string, string>>)[exportName])
    .filter(dictionary => typeof dictionary?.languageCode === 'string');

  it('should have at least one dictionary to check', () => {
    expect(dictionaries.length).toBeGreaterThan(0);
  });

  // The conditions sit in one list, so two identical labels hide which one filters the opposite way.
  it.each(dictionaries.map(dictionary => [dictionary.languageCode, dictionary]))(
    'should give each comparison condition its own label in %s',
    (languageCode, dictionary) => {
      const labels = [
        dictionary[constants.FILTERS_CONDITIONS_GREATER_THAN],
        dictionary[constants.FILTERS_CONDITIONS_GREATER_THAN_OR_EQUAL],
        dictionary[constants.FILTERS_CONDITIONS_LESS_THAN],
        dictionary[constants.FILTERS_CONDITIONS_LESS_THAN_OR_EQUAL],
      ];

      expect(new Set(labels).size).toBe(labels.length);
    }
  );
});
