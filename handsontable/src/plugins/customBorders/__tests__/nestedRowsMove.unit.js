import Handsontable from 'handsontable/base';
import { registerPlugin, CustomBorders, ManualRowMove, NestedRows, TrimRows, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

[CustomBorders, ManualRowMove, NestedRows, TrimRows, UndoRedo].forEach(plugin => registerPlugin(plugin));

/**
 * NestedRows moves rows by rewriting the source, so the row index does not tell which rows the borders belong to.
 */
describe('CustomBorders with moves of nested rows', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  const createGrid = (borderedRow, settings = {}) => {
    hot = new Handsontable(container, {
      data: [
        { name: 'A', __children: [{ name: 'A1', __children: [{ name: 'a' }, { name: 'b' }] }, { name: 'A2' }] },
        { name: 'B', __children: [{ name: 'B1' }, { name: 'B2' }] },
      ],
      columns: [{ data: 'name' }],
      rowHeaders: true,
      nestedRows: true,
      manualRowMove: true,
      undo: true,
      renderAllRows: true,
      customBorders: [{ row: borderedRow, col: 0, top: { width: 2, color: 'red' } }],
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  };
  const rowOf = name => hot.getDataAtCol(0).indexOf(name);
  const drag = (name, dropIndex) => hot.getPlugin('manualRowMove').dragRows([rowOf(name)], dropIndex);
  const detach = name => hot.getPlugin('nestedRows').dataManager
    .detachFromParent([rowOf(name), 0, rowOf(name), 0]);
  // The names of the rows with a border: in the model of the plugin, and in the selections that draw the borders.
  const bordered = () => {
    hot.render();

    const names = hot.getDataAtCol(0);

    return {
      model: hot.getPlugin('customBorders').getBorders().map(({ row }) => names[row]),
      drawn: hot.selection.highlight.customSelections
        .map(({ visualCellRange }) => names[visualCellRange.highlight.row]),
    };
  };
  const only = name => ({ model: [name], drawn: [name] });

  it.each([
    ['the dragged row', 'A2', 4, {}, () => drag('A2', rowOf('B2'))],
    ['a row the dragged one passes', 'B1', 6, {}, () => drag('A2', rowOf('B2'))],
    ['a row dragged past a trimmed one', 'A2', 3, { trimRows: [2] }, () => drag('A2', rowOf('B2'))],
    ['a row below one that is detached to a grandparent', 'A2', 4, {}, () => detach('a')],
    ['a row below one that is detached to the top level', 'B', 5, {}, () => detach('A2')],
  ])('keeps the border on %s, through an undo and a redo', (_, name, row, settings, act) => {
    createGrid(row, settings);

    const before = hot.getDataAtCol(0);

    expect(bordered()).toEqual(only(name));

    act();
    expect(hot.getDataAtCol(0)).not.toEqual(before);
    expect(bordered()).toEqual(only(name));

    hot.getPlugin('undoRedo').undo();
    expect(hot.getDataAtCol(0)).toEqual(before);
    expect(bordered()).toEqual(only(name));

    hot.getPlugin('undoRedo').redo();
    expect(hot.getDataAtCol(0)).not.toEqual(before);
    expect(bordered()).toEqual(only(name));
  });
});
