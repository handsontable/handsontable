import Handsontable from 'handsontable/base';
import { registerPlugin } from 'handsontable/plugins';
import { NestedRows } from 'handsontable/plugins/nestedRows';
import { TrimRows } from 'handsontable/plugins/trimRows';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';

registerPlugin(NestedRows);
registerPlugin(TrimRows);

/**
 * `getSourceDataAtCol()` reads one value per source row. With NestedRows, or with a
 * `modifySourceLength` listener, the number of source rows differs from the length of the source
 * array, so a loop over that array returned the wrong number of values.
 */
describe('Core#getSourceDataAtCol() row count', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Builds a grid.
   *
   * @param {object} settings Settings merged over the defaults.
   * @returns {object} The Handsontable instance.
   */
  function build(settings) {
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot;
  }

  /**
   * Builds the three-level tree `P1 > C11 > G1`, `P2 > C21` (5 rows, 2 top-level records).
   *
   * @returns {object} The Handsontable instance.
   */
  function buildTree() {
    return build({
      nestedRows: true,
      rowHeaders: true,
      columns: [{ data: 'name' }],
      data: [
        { name: 'P1', __children: [{ name: 'C11', __children: [{ name: 'G1' }] }] },
        { name: 'P2', __children: [{ name: 'C21' }] },
      ],
    });
  }

  /**
   * Reads the first column cell by cell, for every source row.
   *
   * @returns {Array} The column values.
   */
  function firstColumnFromCells() {
    return Array.from({ length: hot.countSourceRows() }, (_, row) => hot.getSourceDataAtCell(row, 0));
  }

  it('should return every row of a multi-level tree, later parents included', () => {
    buildTree();

    const expected = ['P1', 'C11', 'G1', 'P2', 'C21'];

    expect(firstColumnFromCells()).toEqual(expected);
    expect(hot.getSourceDataAtCol(0)).toEqual(expected);
  });

  it('should include the children of a collapsed parent', () => {
    buildTree();

    hot.getPlugin('nestedRows').collapseParent(0);

    expect(hot.countRows()).toBe(3);
    expect(hot.getSourceDataAtCol(0)).toEqual(['P1', 'C11', 'G1', 'P2', 'C21']);
  });

  it('should follow the new source order after a child is detached from its parent', () => {
    buildTree();

    const plugin = hot.getPlugin('nestedRows');

    plugin.dataManager.detachFromParent(plugin.dataManager.getDataObject(1));

    const expected = ['P1', 'P2', 'C21', 'C11', 'G1'];

    expect(firstColumnFromCells()).toEqual(expected);
    expect(hot.getSourceDataAtCol(0)).toEqual(expected);
  });

  it('should return every row when a `modifySourceLength` listener reports more rows than the source', () => {
    build({ data: [['a'], ['b']] });
    // Added with `addHook()`, because the settings ignore a hook name that nothing has registered yet.
    hot.addHook('modifySourceLength', () => 4);

    expect(hot.countSourceRows()).toBe(4);
    expect(hot.getSourceDataAtCol(0)).toEqual(['a', 'b', null, null]);
  });

  it('should stop at the row count when a `modifySourceLength` listener reports fewer rows than the source', () => {
    build({ data: [['a'], ['b']] });
    hot.addHook('modifySourceLength', () => 1);

    expect(hot.countSourceRows()).toBe(1);
    expect(hot.getSourceDataAtCol(0)).toEqual(['a']);
  });

  describe('grids without NestedRows keep their results', () => {
    it('should return every row of an array of arrays', () => {
      build({ data: [['a', 1], ['b', 2], ['c', 3]] });

      expect(hot.getSourceDataAtCol(1)).toEqual([1, 2, 3]);
    });

    it('should return every row of an array of objects', () => {
      build({ data: [{ name: 'a' }, { name: 'b' }], columns: [{ data: 'name' }] });

      expect(hot.getSourceDataAtCol(0)).toEqual(['a', 'b']);
    });

    it('should return an empty array for an empty data set', () => {
      build({ data: [] });

      expect(hot.getSourceDataAtCol(0)).toEqual([]);
    });

    it('should include trimmed rows', () => {
      build({ data: [['a'], ['b'], ['c']], trimRows: [1] });

      expect(hot.countRows()).toBe(2);
      expect(hot.getSourceDataAtCol(0)).toEqual(['a', 'b', 'c']);
    });
  });
});
