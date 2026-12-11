import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

/**
 * The `handsontable` option configured the nested grid of the old list. The list of the `autocomplete`
 * and `dropdown` cell types is a listbox now, so the option does nothing. A cell that still sets it is told
 * once, and a cell that does not is left alone.
 */
describe('AutocompleteEditor handsontable option', () => {
  const MESSAGE = 'The "handsontable" option no longer applies';
  let container;
  let hot;
  let warn;

  /**
   * Builds a grid whose first column is a cell type with the given extra settings.
   *
   * @param {string} type The cell type.
   * @param {object} columnSettings The settings of the column.
   * @returns {Handsontable} The grid.
   */
  function build(type, columnSettings) {
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      columns: [{ type, source: ['a', 'c'], ...columnSettings }, { type: 'text' }],
      licenseKey: TEST_LICENSE_KEY,
    });

    return hot;
  }

  /**
   * @returns {number} How many times the console received the warning.
   */
  function warningCount() {
    return warn.mock.calls.filter(([text]) => String(text).includes(MESSAGE)).length;
  }

  beforeEach(() => {
    container = document.body.appendChild(document.createElement('div'));
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    hot?.destroy();
    hot = undefined;
    container.remove();
    warn.mockRestore();
  });

  ['autocomplete', 'dropdown'].forEach((type) => {
    it(`should warn once when the ${type} cell sets the handsontable option`, () => {
      build(type, { handsontable: { colHeaders: ['x'] } });

      hot.selectCell(0, 0);
      hot.selectCell(1, 0);
      hot.selectCell(0, 0);

      expect(warningCount()).toBe(1);
      expect(warn.mock.calls.find(([text]) => String(text).includes(MESSAGE))[0])
        .toContain('migration-from-19.0-to-20.0');
    });

    it(`should not warn for the ${type} cell without the handsontable option`, () => {
      build(type, {});

      hot.selectCell(0, 0);
      hot.selectCell(1, 0);

      expect(warningCount()).toBe(0);
    });
  });
});
