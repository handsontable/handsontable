import Handsontable from 'handsontable/base';
import {
  registerPlugin,
  Pivot,
} from 'handsontable/plugins';

describe('Pivot', () => {
  describe('plugins dependencies', () => {
    it('should have defined list of dependencies', () => {
      expect(Pivot.PLUGIN_DEPS).toEqual([
        'plugin:NestedRows',
        'plugin:NestedHeaders',
        'plugin:CollapsibleColumns',
        'plugin:ColumnSorting',
      ]);
    });

    it('should throw an error about the missing dependencies', () => {
      registerPlugin(Pivot);

      let hot;

      expect(() => {
        hot = new Handsontable(document.createElement('div'), {});
      }).toThrowWithCause(`The Pivot plugin requires the following modules:
 - NestedRows (plugin)
 - NestedHeaders (plugin)
 - CollapsibleColumns (plugin)
 - ColumnSorting (plugin)

You have to import and register them manually.`, { handsontable: true });
      expect(hot).toBeUndefined();
    });
  });
});
