import Handsontable from 'handsontable/base';
import { registerPlugin, HiddenRows, ManualRowMove, NestedRows, TrimRows, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(NestedRows);
registerPlugin(ManualRowMove);
registerPlugin(TrimRows);
registerPlugin(HiddenRows);
registerPlugin(UndoRedo);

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
    expect(origin.isReached([rowOf('A2'), rowOf('A3')])).toBe(false);

    hot.addHook('afterRowMove', afterRowMove);
    expect(origin.restore(drag(['A2', 'A3'], 4))).toBe(true);

    expect(tree()).toBe('A(A1(a b) A2 A3) B(B1 B2) T C(C1)');
    expect(data[2]).toEqual({ name: 'T' });
    expect(marks()).toEqual(['A2=A2', 'A3=A3', 'T=T']);
    expect(heights()).toEqual(initialHeights);
    expect(origin.isReached([rowOf('A2'), rowOf('A3')])).toBe(true);
    expect(afterRowMove).toHaveBeenCalledTimes(1);
  });

  it('moves the rows back by their index when a row was added since, and loses no row', () => {
    const origin = moves().captureOrigin([rowOf('A2')]);

    moves().run(drag(['A2'], rowOf('B1')));
    hot.alter('insert_row_below', hot.countRows() - 1);
    hot.setDataAtCell(hot.countRows() - 1, 0, 'new');
    origin.restore(drag(['A2'], rowOf('A3')));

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
      hot.updateSettings({ trimRows: [physicalNames().indexOf('A2')] });
      tagRows();

      const before = names();

      drag(['A3'], rowOf('A1'))();
      hot.getPlugin('undoRedo').undo();

      expect(tree()).toBe('A(A1(a b) A2 A3) B(B1 B2) T C(C1)');
      expect(names()).toBe(before);

      hot.getPlugin('undoRedo').redo();

      expect(tree()).toBe('A(A3 A1(a b) A2) B(B1 B2) T C(C1)');
      expect(names()).toBe('A A3 A1 a b B B1 B2 T C C1');
    });

    it('refuses a step into a parent that is trimmed', () => {
      hot.updateSettings({ trimRows: ['C', 'C1'].map(name => physicalNames().indexOf(name)) });

      expect(moves().canDrop(hot.countRows())).toBe(false);
      expect(moves().canDrop(rowOf('T'))).toBe(true);

      hot.updateSettings({ trimRows: [physicalNames().indexOf('T')] });

      expect(moves().canDrop(rowOf('C'))).toBe(false);
      expect(moves().canDrop(rowOf('C1'))).toBe(true);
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

      expect(origin.restore(drag(['b', 'A3'], rowOf('B')))).toBe(true);
      expect(tree()).toBe(before);
      expect(names()).toBe('A A1 a b A3 B B1 B2 T C C1');
      expect(tagged()).toEqual(physicalNames());
    });
  });
});
