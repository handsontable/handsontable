import Handsontable from 'handsontable/base';
import {
  registerPlugin, AutoColumnSize, ContextMenu, HiddenRows, ManualRowMove, NestedRows, TrimRows, UndoRedo,
} from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(NestedRows);
registerPlugin(ManualRowMove);
registerPlugin(TrimRows);
registerPlugin(HiddenRows);
registerPlugin(UndoRedo);
registerPlugin(AutoColumnSize);
registerPlugin(ContextMenu);

/**
 * The keyboard move and the menu items of ManualRowMove ask NestedRows where a row can go, and make each step and the
 * move back through it (`getTreeMoves()`).
 */
describe('NestedRows tree moves', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    data = [
      { name: 'A',
        __children: [
          { name: 'A1', __children: [{ name: 'a' }, { name: 'b' }] },
          { name: 'A2' },
          { name: 'A3' },
        ] },
      { name: 'B', __children: [{ name: 'B1' }, { name: 'B2' }] },
      { name: 'T' },
      { name: 'C', __children: [{ name: 'C1' }] },
    ];
    hot = new Handsontable(container, {
      data,
      columns: [{ data: 'name' }],
      rowHeaders: true,
      nestedRows: true,
      manualRowMove: true,
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  const tree = (rows = data) => rows
    .map(({ name, __children: children }) => (children?.length ? `${name}(${tree(children)})` : name)).join(' ');
  const rowOf = name => hot.getDataAtCol(0).indexOf(name);
  const names = () => hot.getDataAtCol(0).join(' ');
  const collapse = name => hot.getPlugin('nestedRows').collapseParent(rowOf(name));
  const drag = (moved, dropIndex) => () => hot.getPlugin('manualRowMove').dragRows(moved.map(rowOf), dropIndex);
  const moves = () => hot.getPlugin('nestedRows').getTreeMoves();

  it('is null while the plugin is off', () => {
    expect(moves()).not.toBeNull();

    hot.updateSettings({ nestedRows: false });

    expect(hot.getPlugin('nestedRows').getTreeMoves()).toBeNull();
  });

  it('lets only rows without children that have a parent move', () => {
    expect(moves().canMove([rowOf('a')])).toBe(true);
    expect(moves().canMove([rowOf('A2'), rowOf('A3')])).toBe(true);
    expect(moves().canMove([rowOf('A1')])).toBe(false);
    expect(moves().canMove([rowOf('T')])).toBe(false);
    expect(moves().canMove([rowOf('A3'), rowOf('B')])).toBe(false);
  });

  it('refuses a drop on top of the grid, and one that lands in a collapsed parent', () => {
    expect(moves().canDrop(0)).toBe(false);
    expect(moves().canDrop(rowOf('T'))).toBe(true);
    expect(moves().canDrop(hot.countRows())).toBe(true);

    collapse('B');
    collapse('C');

    expect(moves().canDrop(rowOf('B'))).toBe(true); // the last child of A
    expect(moves().canDrop(rowOf('T'))).toBe(false); // the last child of B
    expect(moves().canDrop(rowOf('C'))).toBe(true); // the first child of T
    expect(moves().canDrop(hot.countRows())).toBe(false); // the last child of C
  });

  it('refuses a drop after a collapsed parent whose own last child is a parent', () => {
    drag(['A2', 'A3'], rowOf('B1'))();
    expect(tree()).toBe('A(A1(a b)) B(A2 A3 B1 B2) T C(C1)');
    collapse('A');

    expect(moves().canDrop(rowOf('B'))).toBe(false);
  });

  it('tells a move it made from one it refused', () => {
    expect(moves().run(drag(['A2'], rowOf('B1')))).toBe(true);
    expect(tree()).toBe('A(A1(a b) A3) B(A2 B1 B2) T C(C1)');

    expect(moves().run(drag(['B1'], 0))).toBe(false);
    expect(tree()).toBe('A(A1(a b) A3) B(A2 B1 B2) T C(C1)');
  });

  it('counts a move as made when an `afterRowMove` listener throws', () => {
    hot.addHookOnce('afterRowMove', () => {
      throw new Error('from the listener');
    });

    expect(() => moves().run(drag(['A2'], rowOf('B1')))).toThrow('from the listener');
    expect(moves().hasMoved()).toBe(true);
    expect(tree()).toBe('A(A1(a b) A3) B(A2 B1 B2) T C(C1)');
  });

  it('keeps every collapsed parent collapsed when a row moves in front of one', () => {
    collapse('A1');
    collapse('B');

    drag(['A2'], rowOf('A1'))();

    expect(tree()).toBe('A(A2 A1(a b) A3) B(B1 B2) T C(C1)');
    expect(names()).toBe('A A2 A1 A3 B T C C1');
  });

  it('tells that the tree is being changed while the parents expand and collapse, and not in the move hooks', () => {
    const during = [];
    const inHooks = [];
    const onCacheUpdate = () => during.push(moves().isRewriting());

    collapse('B');
    hot.addHook('afterRowSequenceCacheUpdate', onCacheUpdate);
    hot.addHook('afterRowMove', () => inHooks.push(moves().isRewriting()));

    moves().run(drag(['A2'], rowOf('A1')));
    hot.removeHook('afterRowSequenceCacheUpdate', onCacheUpdate);

    expect(during).toEqual([true, true]);
    expect(inHooks).toEqual([false]);
    expect(moves().isRewriting()).toBe(false);
  });

  it('a step keeps the selection on the moved row while a parent above it is collapsed', () => {
    collapse('A1');
    hot.selectRows(rowOf('B1'));

    moves().run(drag(['B1'], rowOf('T')));

    expect(tree()).toBe('A(A1(a b) A2 A3) B(B2 B1) T C(C1)');
    expect(hot.getSelected()).toEqual([[rowOf('B1'), -1, rowOf('B1'), 0]]);
  });

  it('a drag reports one selection, of the moved rows, and does not select them twice', () => {
    const onSelection = jest.fn();

    collapse('A1');
    hot.selectRows(rowOf('B1'));
    hot.addHook('afterSelection', (row, column) => onSelection(hot.getDataAtCell(row, 0), column));

    drag(['B1'], rowOf('T'))();

    expect(onSelection.mock.calls).toEqual([['B1', 0]]);
    expect(hot.getSelected()).toEqual([[rowOf('B1'), 0, rowOf('B1'), 0]]);
  });

  it('restores the tree, the cell meta and the row heights, and fires the move hooks for it', () => {
    const afterRowMove = jest.fn();

    hot.updateSettings({ rowHeights: [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51] });
    hot.setCellMeta(rowOf('A2'), 0, 'mark', 'A2');
    hot.setCellMeta(rowOf('A3'), 0, 'mark', 'A3');
    hot.setCellMeta(rowOf('T'), 0, 'mark', 'T');

    const marks = () => hot.getDataAtCol(0).flatMap((name, row) => {
      const { mark } = hot.getCellMeta(row, 0);

      return mark ? [`${name}=${mark}`] : [];
    });
    const heights = () => hot.getDataAtCol(0).map((name, row) => hot.getRowHeight(row));
    const initialHeights = heights();
    const origin = moves().captureOrigin([rowOf('A2'), rowOf('A3')]);

    moves().run(drag(['A2', 'A3'], rowOf('C')));
    expect(tree()).toBe('A(A1(a b)) B(B1 B2) T(A2 A3) C(C1)');
    expect(marks()).toEqual(['T=T', 'A2=A2', 'A3=A3']);
    expect(moves().isAtOrigin(origin, [rowOf('A2'), rowOf('A3')])).toBe(false);

    hot.addHook('afterRowMove', afterRowMove);
    expect(moves().restore(origin, drag(['A2', 'A3'], 4))).toBe(true);

    expect(tree()).toBe('A(A1(a b) A2 A3) B(B1 B2) T C(C1)');
    expect(data[2]).toEqual({ name: 'T' });
    expect(marks()).toEqual(['A2=A2', 'A3=A3', 'T=T']);
    expect(heights()).toEqual(initialHeights);
    expect(moves().isAtOrigin(origin, [rowOf('A2'), rowOf('A3')])).toBe(true);
    expect(afterRowMove).toHaveBeenCalledTimes(1);
  });

  it('moves the rows back by their index when a row was added since, and loses no row', () => {
    const origin = moves().captureOrigin([rowOf('A2')]);

    moves().run(drag(['A2'], rowOf('B1')));
    hot.alter('insert_row_below', hot.countRows() - 1);
    hot.setDataAtCell(hot.countRows() - 1, 0, 'new');
    moves().restore(origin, drag(['A2'], rowOf('A3')));

    expect(tree()).toBe('A(A1(a b) A2 A3) B(B1 B2) T C(C1 new)');
  });

  it('names the parent by its row header, and gives the level and the place among its children', () => {
    expect(moves().getPosition(rowOf('b'))).toEqual({ parent: '2', level: 3, childPosition: 2, childCount: 2 });
    expect(moves().getPosition(rowOf('T'))).toBeNull();
  });

  describe('with trimmed or hidden rows', () => {
    const physicalNames = (rows = data) => rows
      .flatMap(({ name, __children: children }) => [name, ...physicalNames(children ?? [])]);
    const tagged = () => physicalNames()
      .map((name, row) => hot._getMetaManager().getCellMetaKeyState(row, 0, 'tag').value ?? `${name} lost`);
    const tagRows = () => {
      physicalNames().forEach((name, row) => hot.setCellMeta(row, 0, 'tag', name));
    };

    it('keeps the same rows trimmed when a row is dragged past them', () => {
      tagRows();
      hot.updateSettings({ trimRows: [physicalNames().indexOf('A2'), physicalNames().indexOf('B1')] });

      drag(['B2'], rowOf('A1'))();

      expect(tree()).toBe('A(B2 A1(a b) A2 A3) B(B1) T C(C1)');
      expect(names()).toBe('A B2 A1 a b A3 B T C C1');
    });

    it('keeps the same rows hidden when a row is dragged past them', () => {
      hot.updateSettings({ hiddenRows: { rows: [physicalNames().indexOf('A2')] } });

      drag(['A3'], rowOf('A1'))();

      expect(tree()).toBe('A(A3 A1(a b) A2) B(B1 B2) T C(C1)');
      expect(hot.getPlugin('hiddenRows').getHiddenRows().map(row => hot.getDataAtCell(row, 0))).toEqual(['A2']);
    });

    it('keeps the cell meta on its rows when the dragged rows have trimmed rows around and between them', () => {
      tagRows();
      hot.updateSettings({ trimRows: ['a', 'A2'].map(name => physicalNames().indexOf(name)) });

      drag(['b'], rowOf('B1'))();
      expect(tagged()).toEqual(physicalNames());

      drag(['A3'], rowOf('A1'))();
      expect(tree()).toBe('A(A3 A1(a) A2) B(b B1 B2) T C(C1)');
      expect(tagged()).toEqual(physicalNames());
    });

    it('moves the trimmed rows and the cell meta back with one undo', () => {
      tagRows();
      hot.updateSettings({ trimRows: [physicalNames().indexOf('A2')] });

      const before = names();

      drag(['A3'], rowOf('A1'))();
      hot.getPlugin('undoRedo').undo();

      expect(tree()).toBe('A(A1(a b) A2 A3) B(B1 B2) T C(C1)');
      expect(names()).toBe(before);
      expect(tagged()).toEqual(physicalNames());

      hot.getPlugin('undoRedo').redo();

      expect(tree()).toBe('A(A3 A1(a b) A2) B(B1 B2) T C(C1)');
      expect(names()).toBe('A A3 A1 a b B B1 B2 T C C1');
      expect(tagged()).toEqual(physicalNames());
    });

    it('moves a row among its siblings while their parent is trimmed, and names no parent', () => {
      hot.updateSettings({ trimRows: [physicalNames().indexOf('B')] });

      expect(moves().canDrop(rowOf('T'))).toBe(true);
      expect(moves().run(drag(['B1'], rowOf('T')))).toBe(true);

      expect(tree()).toBe('A(A1(a b) A2 A3) B(B2 B1) T C(C1)');
      expect(moves().getPosition(rowOf('B1'))).toBeNull();
      expect(moves().getPosition(rowOf('A2'))).toMatchObject({ parent: '1', childPosition: 2, childCount: 3 });
    });

    it('steps past trimmed parents to the place next to the visible row above, never into one of them', () => {
      const all = physicalNames();

      hot.updateSettings({ trimRows: ['B', 'B1', 'B2', 'C', 'C1'].map(name => all.indexOf(name)) });

      // Past the last child of A: the rows in between belong to B, which nobody sees.
      expect(moves().canDrop(rowOf('T'))).toBe(true);
      expect(moves().run(drag(['A2'], rowOf('T')))).toBe(true);
      expect(tree()).toBe('A(A1(a b) A3 A2) B(B1 B2) T C(C1)');
      expect(names()).toBe('A A1 a b A3 A2 T');
      expect(moves().getPosition(rowOf('A2'))).toMatchObject({ parent: '1', childPosition: 3, childCount: 3 });

      // To the end of the grid: the last source row belongs to C.
      expect(moves().canDrop(hot.countRows())).toBe(true);
      expect(moves().run(drag(['A2'], hot.countRows()))).toBe(true);
      expect(tree()).toBe('A(A1(a b) A3) B(B1 B2) T(A2) C(C1)');
      expect(names()).toBe('A A1 a b A3 T A2');

      expect(moves().run(drag(['A2'], rowOf('T')))).toBe(true);
      expect(tree()).toBe('A(A1(a b) A3 A2) B(B1 B2) T C(C1)');
    });

    it.each(['trimRows', 'hiddenRows'])('a menu step never lands in a top-level row that %s leaves out', (plugin) => {
      const all = physicalNames();
      const leaveOut = (rows) => {
        const indexes = rows.map(name => all.indexOf(name));

        hot.updateSettings({ contextMenu: true, [plugin]: plugin === 'trimRows' ? indexes : { rows: indexes } });
      };
      const step = direction => hot.getPlugin('contextMenu').executeCommand(`move_row_${direction}`);
      const selectedName = () => hot.getDataAtCell(hot.getSelected()[0][0], 0);

      leaveOut(['T']);
      hot.selectRows(rowOf('C1'));
      step('up');

      expect(tree()).toBe('A(A1(a b) A2 A3) B(B1 B2 C1) T C');
      expect(selectedName()).toBe('C1');
      expect(moves().getPosition(rowOf('C1'))).toMatchObject({ childPosition: 3, childCount: 3 });

      step('up');

      expect(tree()).toBe('A(A1(a b) A2 A3) B(B1 C1 B2) T C');
      expect(selectedName()).toBe('C1');
    });

    it('a menu step steps over a hidden parent with its children, and reports where the row landed', () => {
      const onRowMove = jest.fn();
      const hiddenNames = () => hot.getPlugin('hiddenRows').getHiddenRows().map(row => hot.getDataAtCell(row, 0));

      hot.updateSettings({
        contextMenu: true, hiddenRows: { rows: ['B', 'B1', 'B2', 'T'].map(name => physicalNames().indexOf(name)) },
      });
      hot.addHook('afterRowMove', (rows, finalIndex) => onRowMove(finalIndex));
      hot.selectRows(rowOf('C1'));
      hot.getPlugin('contextMenu').executeCommand('move_row_up');

      expect(tree()).toBe('A(A1(a b) A2 A3 C1) B(B1 B2) T C');
      expect(onRowMove.mock.calls).toEqual([[rowOf('C1')]]);
      expect(hiddenNames()).toEqual(['B', 'B1', 'B2', 'T']);
      expect(hot.getSelected()).toEqual([[rowOf('C1'), -1, rowOf('C1'), 0]]);
    });

    it('names no parent for a row whose parent is hidden', () => {
      hot.updateSettings({ hiddenRows: { rows: [physicalNames().indexOf('B')] } });

      expect(moves().getPosition(rowOf('B1'))).toBeNull();
      expect(moves().getPosition(rowOf('A2'))).toMatchObject({ parent: '1', childPosition: 2, childCount: 3 });
    });

    it('updates the row index once for a settings update, and once more in a move for the hidden rows', () => {
      const onCacheUpdate = jest.fn();
      const changes = () => onCacheUpdate.mock.calls.splice(0)
        .map(([state]) => [state.trimmedIndexesChanged && 'trimmed', state.hiddenIndexesChanged && 'hidden']
          .filter(Boolean).join());

      hot.updateSettings({ hiddenRows: { rows: [physicalNames().indexOf('B1')] } });
      collapse('C');
      hot.addHook('afterRowSequenceCacheUpdate', onCacheUpdate);

      hot.updateSettings({ nestedRows: true });
      expect(changes()).toEqual(['trimmed']);

      // The collapsed parent expands, the hidden rows follow the move, and the parent collapses again.
      drag(['A3'], rowOf('A2'))();
      expect(changes()).toEqual(['trimmed', 'hidden', 'trimmed']);
    });

    it('keeps the cell meta through an undo of a move that changes the parent and not the index of a row', () => {
      tagRows();

      // The last child of A1 becomes the child of A right after it.
      drag(['b'], rowOf('A2'))();
      expect(tree()).toBe('A(A1(a) b A2 A3) B(B1 B2) T C(C1)');

      hot.getPlugin('undoRedo').undo();
      drag(['b'], rowOf('B2'))();
      hot.getPlugin('undoRedo').undo();

      expect(tree()).toBe('A(A1(a b) A2 A3) B(B1 B2) T C(C1)');
      expect(tagged()).toEqual(physicalNames());
    });

    it('moves a row in a batch while a row is trimmed, and keeps the cell meta on its rows', () => {
      tagRows();
      hot.updateSettings({ trimRows: [physicalNames().indexOf('A2')] });

      hot.batch(() => drag(['b'], rowOf('A3'))());

      expect(tree()).toBe('A(A1(a) A2 b A3) B(B1 B2) T C(C1)');
      expect(tagged()).toEqual(physicalNames());
    });

    it('drops a row before the row it was dropped on, whatever the number of the trimmed rows is', () => {
      const all = physicalNames();

      all.filter(name => name !== 'B2').forEach((trimmed) => {
        hot.updateSettings({ trimRows: [all.indexOf(trimmed)] });

        const shown = names().split(' ');
        const before = tree();

        shown.slice(1).filter((name, index) => name !== 'B2' && shown[index] !== 'B2').forEach((target) => {
          const origin = moves().captureOrigin([rowOf('B2')]);

          drag(['B2'], rowOf(target))();

          expect(`${trimmed}: ${names()}`).toBe(`${trimmed}: ${shown
            .filter(name => name !== 'B2').flatMap(name => (name === target ? ['B2', name] : [name])).join(' ')}`);

          moves().restore(origin, drag(['B2'], rowOf('B2') > 1 ? 1 : 3));

          expect(tree()).toBe(before);
        });
      });
    });

    it('moves several rows and puts them back when a trimmed row sits between them', () => {
      tagRows();
      hot.updateSettings({ trimRows: [physicalNames().indexOf('A2')] });

      const before = tree();
      const origin = moves().captureOrigin([rowOf('b'), rowOf('A3')]);

      expect(moves().run(drag(['b', 'A3'], rowOf('B2')))).toBe(true);
      expect(tree()).toBe('A(A1(a) A2) B(B1 b A3 B2) T C(C1)');
      expect(names()).toBe('A A1 a B B1 b A3 B2 T C C1');
      expect(tagged()).toEqual(physicalNames());

      expect(moves().restore(origin, drag(['b', 'A3'], rowOf('B')))).toBe(true);
      expect(tree()).toBe(before);
      expect(names()).toBe('A A1 a b A3 B B1 B2 T C C1');
      expect(tagged()).toEqual(physicalNames());
    });
  });

  it('puts the rows back after the plugin was set up again during the move', () => {
    const before = tree();
    const origin = moves().captureOrigin([rowOf('b')]);

    moves().run(drag(['b'], rowOf('A3')));
    hot.updateSettings({ nestedRows: true, manualRowMove: true });
    expect(moves().isAtOrigin(origin, [rowOf('b')])).toBe(false);

    expect(moves().restore(origin, drag(['b'], rowOf('A2')))).toBe(true);
    expect(tree()).toBe(before);
    expect(moves().isAtOrigin(origin, [rowOf('b')])).toBe(true);
  });

  it('makes an ordinary move back when the data was replaced during the move', () => {
    const origin = moves().captureOrigin([rowOf('A2')]);

    moves().run(drag(['A2'], rowOf('B')));
    data = JSON.parse(JSON.stringify(data));
    hot.updateSettings({ data });

    expect(tree()).toBe('A(A1(a b) A3 A2) B(B1 B2) T C(C1)');
    expect(moves().restore(origin, drag(['A2'], rowOf('A3')))).toBe(true);
    expect(tree()).toBe('A(A1(a b) A2 A3) B(B1 B2) T C(C1)');
  });

  it('keeps every row selected when the plugin is set up again while a parent is collapsed', () => {
    const onDeselect = jest.fn();

    collapse('B');
    hot.addHook('afterDeselect', onDeselect);

    names().split(' ').forEach((name) => {
      hot.selectRows(rowOf(name));
      hot.updateSettings({ nestedRows: true, manualRowMove: true });

      expect(`${name}: ${JSON.stringify(hot.getSelected())}`)
        .toBe(`${name}: ${JSON.stringify([[rowOf(name), -1, rowOf(name), 0]])}`);
    });

    expect(onDeselect).not.toHaveBeenCalled();
    expect(names()).toBe('A A1 a b A2 A3 B T C C1');
  });

  it('selects the closest parent that is shown after a drag into a parent inside a collapsed one', () => {
    collapse('A');
    drag(['B1'], rowOf('B'))();
    expect(tree()).toBe('A(A1(a b) A2 A3 B1) B(B2) T C(C1)');

    hot.getPlugin('undoRedo').undo();
    data[0].__children = [data[0].__children[0]];
    hot.updateSettings({ data });
    expect(names()).toBe('A B B1 B2 T C C1');

    drag(['B1'], rowOf('B'))();

    expect(tree()).toBe('A(A1(a b B1)) B(B2) T C(C1)');
    expect(hot.getSelected()).toEqual([[rowOf('A'), 0, rowOf('A'), 0]]);
  });

  it('keeps the cell meta of a trimmed column on its row, also through an undo and a redo', () => {
    const rowTags = (name) => {
      const row = data.flatMap(function flatten(item) {
        return [item.name, ...(item.__children ?? []).flatMap(flatten)];
      }).indexOf(name);

      return [0, 1, 2].map(column => hot._getMetaManager().getCellMetaKeyState(row, column, 'tag').value);
    };

    hot.updateSettings({ columns: [{ data: 'name' }, { data: 'x' }, { data: 'y' }] });
    [0, 1, 2].forEach(column => hot.setCellMeta(rowOf('A2'), column, 'tag', `A2-${column}`));
    hot.columnIndexMapper.createAndRegisterIndexMap('trimmedColumns', 'trimming').setValueAtIndex(1, true);

    expect(hot.countCols()).toBe(2);

    drag(['A2'], rowOf('B1'))();

    expect(tree()).toBe('A(A1(a b) A3) B(A2 B1 B2) T C(C1)');
    expect(rowTags('A2')).toEqual(['A2-0', 'A2-1', 'A2-2']);
    expect(rowTags('A3')).toEqual([undefined, undefined, undefined]);

    hot.getPlugin('undoRedo').undo();

    expect(tree()).toBe('A(A1(a b) A2 A3) B(B1 B2) T C(C1)');
    expect(rowTags('A2')).toEqual(['A2-0', 'A2-1', 'A2-2']);

    hot.getPlugin('undoRedo').redo();

    expect(tree()).toBe('A(A1(a b) A3) B(A2 B1 B2) T C(C1)');
    expect(rowTags('A2')).toEqual(['A2-0', 'A2-1', 'A2-2']);
  });

  it('collapses the parents again and counts the move when a cell meta listener throws', () => {
    hot.setCellMeta(rowOf('A3'), 0, 'tag', 'A3');
    collapse('B');
    hot.addHookOnce('afterSetCellMeta', () => {
      throw new Error('from the listener');
    });

    expect(() => moves().run(drag(['A3'], rowOf('A1')))).toThrow('from the listener');

    expect(moves().hasMoved()).toBe(true);
    expect(names()).toBe('A A3 A1 a b A2 B T C C1');
  });

  it('undoes a move together with a cell edit its `afterRowMove` listener made', () => {
    const before = tree();

    hot.addHookOnce('afterRowMove', () => {
      hot.setDataAtCell(rowOf('A2'), 0, 'edited');
    });
    drag(['A2', 'A3'], rowOf('B2'))();

    expect(tree()).toBe('A(A1(a b)) B(B1 edited A3 B2) T C(C1)');

    hot.getPlugin('undoRedo').undo();
    expect(tree()).toBe(before);

    hot.getPlugin('undoRedo').redo();
    expect(tree()).toBe('A(A1(a b)) B(B1 edited A3 B2) T C(C1)');
  });

  it('undoes a move when the plugin was set up again before the undo step was closed', () => {
    const before = tree();

    hot.addHookOnce('afterRowMove', () => {
      hot.updateSettings({ nestedRows: true, manualRowMove: true });
    });
    drag(['a'], rowOf('A2'))();

    expect(tree()).not.toBe(before);

    hot.getPlugin('undoRedo').undo();

    expect(tree()).toBe(before);
  });
});
