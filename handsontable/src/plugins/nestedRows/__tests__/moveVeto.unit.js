import Handsontable from 'handsontable/base';
import {
  registerPlugin, Formulas, ManualRowMove, MergeCells, NestedRows, UndoRedo,
} from 'handsontable/plugins';
import { HyperFormula } from 'hyperformula';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(NestedRows);
registerPlugin(ManualRowMove);
registerPlugin(UndoRedo);
registerPlugin(Formulas);
registerPlugin(MergeCells);

/**
 * `false` from a `beforeRowMove` listener cancels a move of nested rows, wherever the listener is in the queue.
 */
describe('NestedRows row move canceled by `beforeRowMove`', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    data = [
      { name: 'A', __children: [{ name: 'A1' }, { name: 'A2' }, { name: 'A3' }] },
      { name: 'B', __children: [{ name: 'B1' }] },
    ];
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  const createGrid = (settings = {}) => {
    hot = new Handsontable(container, {
      data,
      columns: [{ data: 'name' }, { data: 'value' }],
      rowHeaders: true,
      nestedRows: true,
      manualRowMove: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  };
  const names = () => hot.getDataAtCol(0).join(' ');
  const drag = () => hot.getPlugin('manualRowMove').dragRows([1], 3);
  const step = () => hot.getPlugin('nestedRows').getTreeMoves().run(drag);

  describe.each([
    ['before the listeners of the plugins', -1],
    ['after the listeners of the plugins', 1],
  ])('by a listener that runs %s', (_, orderIndex) => {
    it.each([['a drag', drag], ['a keyboard step', step]])('leaves the grid as it was on %s', (__, move) => {
      createGrid();

      const afterRowMove = jest.fn();

      hot.addHook('beforeRowMove', () => false, orderIndex);
      hot.addHook('afterRowMove', afterRowMove);
      hot.selectCell(4, 1);

      expect(move()).toBe(false);
      expect(names()).toBe('A A1 A2 A3 B B1');
      expect(hot.getSelected()).toEqual([[4, 1, 4, 1]]);
      expect(afterRowMove).not.toHaveBeenCalled();
      expect(hot.getPlugin('undoRedo').isUndoAvailable()).toBe(false);
    });
  });

  it('hands every listener the rows and the tree from before the move', () => {
    createGrid();

    const calls = [];

    hot.addHook('beforeRowMove', (rows, finalIndex, dropIndex, movePossible) => {
      calls.push([[...rows], finalIndex, dropIndex, movePossible, names()]);
    });

    drag();

    expect(calls).toEqual([[[1], 2, 3, true, 'A A1 A2 A3 B B1']]);
    expect(names()).toBe('A A2 A1 A3 B B1');
  });

  it('moves the rows that were asked for when a listener returns something else than `false`', () => {
    createGrid();
    hot.addHook('beforeRowMove', () => true);

    drag();

    expect(names()).toBe('A A2 A1 A3 B B1');
  });

  it.each([
    ['formulas', { formulas: { engine: HyperFormula } }],
    ['mergeCells', { mergeCells: true }],
  ])('does not throw in the listeners of %s that run after the veto', (_, settings) => {
    createGrid(settings);
    hot.addHook('beforeRowMove', () => false, -1);

    expect(drag).not.toThrow();
    expect(names()).toBe('A A1 A2 A3 B B1');
  });

  it.each([
    ['formulas', { formulas: { engine: HyperFormula } }],
    ['mergeCells', { mergeCells: true }],
  ])('does not throw in the listeners of %s without nested rows', (_, settings) => {
    data = [{ name: 'A' }, { name: 'B' }, { name: 'C' }];
    createGrid({ nestedRows: false, ...settings });
    hot.addHook('beforeRowMove', () => false, -1);

    expect(() => hot.getPlugin('manualRowMove').moveRow(0, 1)).not.toThrow();
    expect(names()).toBe('A B C');
  });
});
