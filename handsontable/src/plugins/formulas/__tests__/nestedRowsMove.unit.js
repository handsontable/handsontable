import HyperFormula from 'hyperformula';
import Handsontable from 'handsontable/base';
import { registerPlugin, Formulas, ManualRowMove, NestedRows, TrimRows, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(Formulas);
registerPlugin(ManualRowMove);
registerPlugin(NestedRows);
registerPlugin(TrimRows);
registerPlugin(UndoRedo);

/**
 * A nested move rewrites the source under fixed row indexes, so the engine has to move the same source rows, also when
 * trimmed rows sit between the visible ones.
 */
describe('Formulas with moves of nested rows', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    data = [
      { name: 'Eng', __children: [{ name: 'x1' }, { name: 'x2' }, { name: 'x3' }] },
      { name: 'Sales', __children: [{ name: 'y1' }] },
      { name: 'Ops', __children: [{ name: 'xz' }] },
    ];
    hot = new Handsontable(container, {
      data,
      columns: [{ data: 'name' }],
      rowHeaders: true,
      nestedRows: true,
      manualRowMove: true,
      trimRows: [4, 5],
      formulas: { engine: HyperFormula },
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  const sourceNames = (rows = data) => rows
    .flatMap(({ name, __children: children }) => [name, ...sourceNames(children ?? [])]);
  const engineNames = () => {
    const { engine, sheetId } = hot.getPlugin('formulas');

    return engine.getSheetValues(sheetId).map(([name]) => name);
  };
  const rowOf = name => hot.getDataAtCol(0).indexOf(name);
  const drag = (moved, dropIndex) => hot.getPlugin('manualRowMove').dragRows(moved.map(rowOf), dropIndex);
  const moves = () => hot.getPlugin('nestedRows').getTreeMoves();

  it.each([
    ['a drag down', () => drag(['x1'], rowOf('Ops')), 'Eng x2 x3 x1 Sales y1 Ops xz'],
    ['a drag up', () => drag(['xz'], rowOf('Ops')), 'Eng x1 x2 x3 xz Sales y1 Ops'],
    ['a step up', () => moves().run(() => drag(['xz'], rowOf('Ops'))), 'Eng x1 x2 x3 xz Sales y1 Ops'],
    ['a drag past the trimmed rows', () => drag(['x1'], rowOf('xz')), 'Eng x2 x3 Sales y1 Ops x1 xz'],
    ['a drag of several rows', () => drag(['x1', 'x3'], rowOf('xz')), 'Eng x2 Sales y1 Ops x1 x3 xz'],
  ])('keeps the rows of the engine on the rows of the source after %s', (_, move, expected) => {
    move();

    expect(sourceNames().join(' ')).toBe(expected);
    expect(engineNames()).toEqual(sourceNames());
  });

  it('moves the rows of the engine back when the rows return to separate places', () => {
    const before = sourceNames();
    const origin = moves().captureOrigin([rowOf('x1'), rowOf('x3')]);

    moves().run(() => drag(['x1', 'x3'], rowOf('xz')));
    moves().restore(origin, () => drag(['x1', 'x3'], 1));

    expect(sourceNames()).toEqual(before);
    expect(engineNames()).toEqual(before);
  });

  it.each([
    ['a move', () => drag(['x1', 'x3'], rowOf('xz')), 'Eng x2 Sales y1 Ops x1 x3 xz'],
    ['a detach', () => hot.getPlugin('nestedRows').dataManager.detachFromParent([rowOf('x2'), 0, rowOf('x2'), 0]),
      'Eng x1 x3 Sales y1 Ops xz x2'],
  ])('keeps the rows of the engine on the rows of the source through an undo and a redo of %s', (_, act, expected) => {
    const before = sourceNames();

    act();
    expect(sourceNames().join(' ')).toBe(expected);
    expect(engineNames()).toEqual(sourceNames());

    hot.getPlugin('undoRedo').undo();
    expect(sourceNames()).toEqual(before);
    expect(engineNames()).toEqual(before);

    hot.getPlugin('undoRedo').redo();
    expect(sourceNames().join(' ')).toBe(expected);
    expect(engineNames()).toEqual(sourceNames());
  });

  it('moves nothing in the engine for a refused move after a made one', () => {
    drag(['x1'], rowOf('Ops'));
    drag(['x1'], 0);

    expect(sourceNames().join(' ')).toBe('Eng x2 x3 x1 Sales y1 Ops xz');
    expect(engineNames()).toEqual(sourceNames());
  });

  describe('with formulas', () => {
    const createGrid = (rows, settings = {}) => {
      hot.destroy();
      data = rows;
      hot = new Handsontable(container, {
        data,
        columns: [{ data: 'name' }, { data: 'value' }],
        rowHeaders: true,
        nestedRows: true,
        manualRowMove: true,
        formulas: { engine: HyperFormula },
        licenseKey: TEST_LICENSE_KEY,
        ...settings,
      });
    };
    const detach = name => hot.getPlugin('nestedRows').dataManager.detachFromParent([rowOf(name), 0, rowOf(name), 0]);
    const valueOf = name => hot.getDataAtCell(rowOf(name), 1);

    it.each([
      ['nothing trimmed', {}, () => {}],
      ['a trimmed row', { trimRows: [1] }, () => {}],
      ['a collapsed parent', {}, () => hot.getPlugin('nestedRows').collapseParent(rowOf('Q'))],
    ])('keeps every row in the engine after a detach to a grandparent, with %s', (_, settings, prepare) => {
      createGrid([{
        name: 'R',
        __children: [
          { name: 'P', __children: [{ name: 'c1', value: 5 }, { name: 'c2' }] },
          { name: 'Q', __children: [{ name: 'q1' }] },
          { name: 'z', value: '=B3*2' },
        ],
      }], settings);
      prepare();

      const onAfterCreateRow = jest.fn();

      hot.addHook('afterCreateRow', (index, amount) => onAfterCreateRow(hot.toPhysicalRow(index), amount));
      expect(valueOf('z')).toBe(10);

      detach('c1');

      expect(sourceNames().join(' ')).toBe('R P c2 Q q1 z c1');
      expect(onAfterCreateRow.mock.calls).toEqual([[6, 1]]);
      expect(engineNames()).toEqual(sourceNames());

      hot.getPlugin('undoRedo').undo();
      expect(engineNames()).toEqual(sourceNames());
      expect(valueOf('z')).toBe(10);

      hot.getPlugin('undoRedo').redo();
      expect(sourceNames().join(' ')).toBe('R P c2 Q q1 z c1');
      expect(engineNames()).toEqual(sourceNames());
    });

    it('keeps a reference to a moved row through a settings update, an undo and a redo', () => {
      createGrid([
        { name: 'A', __children: [{ name: 'a1', value: 1 }, { name: 'a2', value: 2 }, { name: 'a3', value: 3 }] },
        { name: 'B', __children: [{ name: 'b1' }, { name: 'b2', value: '=B2*100' }] },
      ]);
      expect(valueOf('b2')).toBe(100);

      drag(['a1'], rowOf('b2'));
      expect(sourceNames().join(' ')).toBe('A a2 a3 B b1 a1 b2');
      expect(valueOf('b2')).toBe(100);
      expect(data[1].__children[2].value).toBe('=B6*100');

      hot.updateSettings({});
      expect(valueOf('b2')).toBe(100);

      hot.getPlugin('undoRedo').undo();
      expect(valueOf('b2')).toBe(100);
      expect(data[1].__children[1].value).toBe('=B2*100');

      hot.getPlugin('undoRedo').redo();
      expect(valueOf('b2')).toBe(100);
    });
  });
});
