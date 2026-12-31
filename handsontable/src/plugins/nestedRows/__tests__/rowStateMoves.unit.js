import Handsontable from 'handsontable/base';
import {
  registerPlugin, BindRowsWithHeaders, EditableHeaders, HiddenRows, ManualRowMove, ManualRowResize, NestedRows,
  RowSelection, TrimRows, UndoRedo,
} from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

[
  BindRowsWithHeaders, EditableHeaders, HiddenRows, ManualRowMove, ManualRowResize, NestedRows, RowSelection, TrimRows,
  UndoRedo,
].forEach(plugin => registerPlugin(plugin));

/**
 * A row move and a detach rewrite the tree under fixed physical indexes. Everything the grid keeps per row has to
 * follow the record, not stay at the index.
 */
describe('NestedRows row state after a move or a detach', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    data = [
      { name: 'A', __children: [{ name: 'A1', __children: [{ name: 'a' }] }, { name: 'A2' }, { name: 'A3' }] },
      { name: 'B', __children: [{ name: 'B1' }, { name: 'B2' }] },
    ];
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  const createGrid = (settings = {}) => {
    hot = new Handsontable(container, {
      data,
      columns: [{ data: 'name' }],
      rowHeaders: true,
      nestedRows: true,
      manualRowMove: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  };
  const plugin = name => hot.getPlugin(name);
  const physicalNames = (rows = data) => rows
    .flatMap(({ name, __children: children }) => [name, ...physicalNames(children ?? [])]);
  const names = () => hot.getDataAtCol(0).join(' ');
  const rowOf = name => hot.getDataAtCol(0).indexOf(name);
  const drag = (moved, dropIndex) => plugin('manualRowMove').dragRows(moved.map(rowOf), dropIndex);
  const detach = (first, last = first) => plugin('nestedRows').dataManager
    .detachFromParent([rowOf(first), 0, rowOf(last), 0]);
  const undo = () => plugin('undoRedo').undo();
  const redo = () => plugin('undoRedo').redo();
  // The value of every record, in the order of the original tree.
  const perRecord = (read) => {
    const all = physicalNames();

    return Object.fromEntries(all.slice().sort().map(name => [name, read(all.indexOf(name))]));
  };
  const mapValues = name => perRecord((row) => {
    const { variousMapsCollection, trimmingMapsCollection, hidingMapsCollection } = hot.rowIndexMapper;
    const map = [variousMapsCollection, trimmingMapsCollection, hidingMapsCollection]
      .map(collection => collection.get(name)).find(Boolean);

    return map.getValueAtIndex(row);
  });
  const labels = () => Object.fromEntries(hot.getDataAtCol(0).map((name, row) => [name, hot.getRowHeader(row)]));

  // The parts of the grid that keep a value per row: the settings, the write, and the read by record.
  const states = [
    ['a manual height', { manualRowResize: true }, () => {
      plugin('manualRowResize').setManualSize(rowOf('A2'), 77);
    }, () => mapValues('ManualRowResize')],
    ['a row check', { rowSelection: true }, () => {
      plugin('rowSelection').selectRows([rowOf('A2')]);
    }, () => perRecord(row => plugin('rowSelection').getSelectedPhysicalRows().includes(row))],
    ['a header label', { editableHeaders: { rowHeaders: true } }, () => {
      plugin('editableHeaders').setHeader('row', rowOf('A2'), 'mine');
    }, () => labels().A2],
    ['a strict bound header', { bindRowsWithHeaders: 'strict' }, null, () => labels()],
    ['a loose bound header', { bindRowsWithHeaders: true }, null, () => labels()],
    ['a generated row id', { rowId: true }, null, () => Object.fromEntries(
      hot.getDataAtCol(0).map((name, row) => [name, hot.getRowId(row)])
    )],
    ['a trimmed flag', { trimRows: true }, () => {
      plugin('trimRows').trimRow(physicalNames().indexOf('A3'));
    }, () => mapValues('trimRows')],
    ['a hidden flag', { hiddenRows: true }, () => {
      plugin('hiddenRows').hideRow(rowOf('A3'));
      hot.render();
    }, () => mapValues('HiddenRows')],
  ];

  describe.each(states)('%s', (_, settings, write, read) => {
    it.each([
      ['a move', () => drag(['A2'], rowOf('B2')), 'A(A1 A3) B(B1 A2 B2)'],
      ['a detach', () => detach('A2'), 'A(A1 A3) B(B1 B2) A2'],
    ])('stays on its record after %s, an undo and a redo', (__, act) => {
      createGrid(settings);

      if (write !== null) {
        const initial = read();

        write();
        expect(read()).not.toEqual(initial);
      }

      const order = physicalNames();
      const before = read();

      act();
      expect(physicalNames()).not.toEqual(order);
      expect(read()).toEqual(before);

      undo();
      expect(physicalNames()).toEqual(order);
      expect(read()).toEqual(before);

      redo();
      expect(physicalNames()).not.toEqual(order);
      expect(read()).toEqual(before);
    });
  });

  const allOn = { manualRowResize: true, rowId: true, bindRowsWithHeaders: 'strict' };
  const readAll = () => [
    labels(),
    mapValues('ManualRowResize'),
    hot.getDataAtCol(0).map((name, row) => `${name}:${hot.getRowId(row)}`).sort(),
  ];

  it.each([
    ['a drag of rows picked in another order', () => drag(['B2', 'A3', 'a'], rowOf('A2'))],
    ['a detach of several rows', () => detach('A2', 'A3')],
    ['a detach of a parent with its child', () => detach('A1')],
  ])('stays on every record after %s', (_, act) => {
    createGrid(allOn);
    physicalNames().forEach((name, row) => plugin('manualRowResize').setManualSize(row, 50 + row));

    const before = readAll();
    const order = names();

    act();

    expect(names()).not.toBe(order);
    expect(readAll()).toEqual(before);
  });

  it('stays on every record after a detach from a collapsed grid', () => {
    createGrid(allOn);
    physicalNames().forEach((name, row) => plugin('manualRowResize').setManualSize(row, 50 + row));

    const heights = mapValues('ManualRowResize');

    plugin('nestedRows').collapseParent(rowOf('A1'));
    plugin('nestedRows').collapseParent(rowOf('B'));
    detach('A1');

    expect(physicalNames().join(' ')).toBe('A A2 A3 B B1 B2 A1 a');
    expect(mapValues('ManualRowResize')).toEqual(heights);
  });

  it('numbers loose bound headers without gaps and duplicates after a move, a removal and an insert', () => {
    createGrid({ bindRowsWithHeaders: true });
    expect(labels()).toEqual({ A: 1, A1: 2, a: 3, A2: 4, A3: 5, B: 6, B1: 7, B2: 8 });

    drag(['A2'], rowOf('B2'));
    expect(labels()).toEqual({ A: 1, A1: 2, a: 3, A2: 4, A3: 5, B: 6, B1: 7, B2: 8 });

    hot.alter('remove_row', rowOf('A3'));
    expect(labels()).toEqual({ A: 1, A1: 2, a: 3, A2: 4, B: 5, B1: 6, B2: 7 });

    plugin('nestedRows').dataManager.addChild(plugin('nestedRows').dataManager.getDataObject(rowOf('B')));
    expect(Object.values(labels()).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('keeps a check made after the move on its record through an undo and a redo', () => {
    createGrid({ rowSelection: true });

    const checked = () => plugin('rowSelection').getSelectedPhysicalRows().map(row => physicalNames()[row]);

    drag(['A2'], rowOf('B2'));
    plugin('rowSelection').selectRows([rowOf('A2')]);

    undo();
    expect(checked()).toEqual(['A2']);

    redo();
    expect(checked()).toEqual(['A2']);
  });

  it.each([
    ['below a parent with children', 'below', 'A1', 3],
    ['above the row after a parent with children', 'above', 'A2', 3],
    ['below the last child', 'below', 'A3', 5],
  ])('stays on every record after an insert %s, and through an undo and a redo', (_, where, name, newRow) => {
    createGrid(allOn);
    physicalNames().forEach((__, row) => plugin('manualRowResize').setManualSize(row, 50 + row));

    const onAfterCreateRow = jest.fn();
    const heights = mapValues('ManualRowResize');
    const ids = physicalNames().map((__, row) => hot.getRowId(row));

    hot.addHook('afterCreateRow', index => onAfterCreateRow(index));
    plugin('nestedRows').dataManager.addSibling(rowOf(name), where);

    expect(hot.getDataAtCell(newRow, 0)).toBe(null);
    expect(onAfterCreateRow.mock.calls).toEqual([[newRow]]);
    expect(mapValues('ManualRowResize')).toEqual(expect.objectContaining(heights));
    expect(ids.map(id => physicalNames()[hot.getPhysicalRowById(id)]))
      .toEqual(['A', 'A1', 'a', 'A2', 'A3', 'B', 'B1', 'B2']);

    undo();
    expect(mapValues('ManualRowResize')).toEqual(heights);

    redo();
    expect(hot.getDataAtCell(newRow, 0)).toBe(null);
    expect(mapValues('ManualRowResize')).toEqual(expect.objectContaining(heights));
  });

  it('leaves a linked row index map of an application as it is', () => {
    createGrid();

    const map = hot.rowIndexMapper.createAndRegisterIndexMap('app', 'linkedPhysicalIndexToValue');

    map.setValueAtIndex(5, 'second');
    map.setValueAtIndex(1, 'first');

    const entries = map.getEntries();

    drag(['A2'], rowOf('B2'));
    detach('A1');

    expect(map.getEntries()).toEqual(entries);
  });

  it('keeps what a listener writes for a row that stays, while another row is detached', () => {
    createGrid({ manualRowResize: true });
    plugin('manualRowResize').setManualSize(rowOf('A2'), 77);
    hot.addHook('afterRemoveRow', () => plugin('manualRowResize').setManualSize(0, 60));

    detach('A2');

    expect(mapValues('ManualRowResize')).toEqual(expect.objectContaining({ A: 60, A2: 77, A3: null, B: null }));
  });

  it('moves the values an application keeps in its own row index map', () => {
    createGrid();

    const map = hot.rowIndexMapper.createAndRegisterIndexMap('app', 'physicalIndexToValue', null);

    map.setValueAtIndex(rowOf('A2'), 'x');
    drag(['A2'], rowOf('B2'));

    expect(perRecord(row => map.getValueAtIndex(row)).A2).toBe('x');
  });
});
