import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);

describe('PendingChanges read-only cells of marked rows and columns', () => {
  const grids = [];
  const track = (grid) => {
    grids.push(grid);

    return grid;
  };
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    grids.forEach(grid => !grid.isDestroyed && grid.destroy());
    grids.length = 0;
    container.remove();
  });

  function createGrid(settings = {}) {
    return track(new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd'], ['e', 'f']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    }));
  }

  function hasOwnReadOnly(hot, row, column) {
    return Object.prototype.hasOwnProperty.call(hot.getCellMeta(row, column), 'readOnly');
  }

  it('a marked row is read-only through meta, and gets its own readOnly back when unmarked', () => {
    const hot = createGrid({ cell: [{ row: 1, col: 1, readOnly: false }] });
    const plugin = hot.getPlugin('pendingChanges');

    // The cells are painted, so their meta is stored before the mark.
    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);

    hot.alter('remove_row', 1, 1);

    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(1, 1).readOnly).toBe(true);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
    expect(hot.getCellMeta(2, 0).readOnly).toBe(false);

    plugin.discard();

    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
    expect(hasOwnReadOnly(hot, 1, 0)).toBe(false);
    expect(hot.getCellMeta(1, 1).readOnly).toBe(false);
    expect(hasOwnReadOnly(hot, 1, 1)).toBe(true);
  });

  it('a cell read only through transient meta is read-only while marked and not after', () => {
    const hot = createGrid();

    hot.alter('remove_row', 1, 1);

    expect(hot.getCellMetaTransient(1, 0).readOnly).toBe(true);
    expect(hot.getCellMetaTransient(0, 0).readOnly).toBe(false);

    hot.getPlugin('pendingChanges').discard();

    expect(hot.getCellMetaTransient(1, 0).readOnly).toBe(false);
  });

  it('follows the record, not the visual row, while the rows are in another order', () => {
    const hot = createGrid();

    hot.rowIndexMapper.setIndexesSequence([2, 1, 0]);
    hot.alter('remove_row', 0, 1);

    expect(hot.getCellMeta(0, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(2, 0).readOnly).toBe(false);

    hot.rowIndexMapper.setIndexesSequence([0, 1, 2]);
    hot.render();

    expect(hot.getCellMeta(2, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
  });

  it('keeps a readOnly the application set on a marked cell', () => {
    const hot = createGrid();

    hot.setCellMeta(1, 0, 'readOnly', true);
    hot.alter('remove_row', 1, 1);
    hot.getPlugin('pendingChanges').discard();

    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(1, 1).readOnly).toBe(false);
  });

  it('keeps a column-level readOnly on a cell that was marked', () => {
    const hot = createGrid({ columns: [{ readOnly: true }, {}] });

    hot.alter('remove_row', 1, 1);
    hot.getPlugin('pendingChanges').discard();

    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
    expect(hasOwnReadOnly(hot, 1, 0)).toBe(false);
    expect(hot.getCellMeta(1, 1).readOnly).toBe(false);
  });

  it('an edit of a marked cell is refused, an edit of another row goes through', () => {
    const hot = createGrid();

    hot.alter('remove_row', 1, 1);
    hot.selectCell(1, 0);

    // A read-only cell gets no editor at all.
    expect(hot.getActiveEditor()).toBe(undefined);

    hot.selectCell(0, 0);
    hot.getActiveEditor().beginEditing();

    expect(hot.getActiveEditor().isOpened()).toBe(true);
  });

  it('a paste over a marked row leaves it as it was', () => {
    const hot = createGrid();

    hot.alter('remove_row', 1, 1);
    hot.populateFromArray(0, 0, [['x'], ['y'], ['z']], undefined, undefined, 'CopyPaste.paste');

    expect(hot.getDataAtCell(0, 0)).toBe('x');
    expect(hot.getDataAtCell(1, 0)).toBe('c');
    expect(hot.getDataAtCell(2, 0)).toBe('z');
  });

  it('a write made after the mark and before the next render is refused', () => {
    const hot = createGrid();

    // The cell meta is stored and its extension memoized until the next full render.
    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);

    hot.suspendRender();
    hot.alter('remove_row', 1, 1);

    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);

    hot.populateFromArray(1, 0, [['y']], undefined, undefined, 'CopyPaste.paste');
    hot.resumeRender();

    expect(hot.getDataAtCell(1, 0)).toBe('c');
  });

  it('a row inserted and then marked is read-only, and editable after a discard', () => {
    const hot = createGrid({ renderMode: 'onChange' });

    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_row', 0, 1);

    expect(hot.getCell(0, 0).getAttribute('aria-readonly')).toBe('true');

    hot.getPlugin('pendingChanges').discard();

    expect(hot.getCell(0, 0).getAttribute('aria-readonly')).not.toBe('true');
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
  });

  it('a settings update while a row is marked does not make its forced readOnly the cell\'s own', () => {
    const data = [['a', 'b'], ['c', 'd'], ['e', 'f']];
    const hot = createGrid({ data, columns: [{ readOnly: true }, {}] });
    const plugin = hot.getPlugin('pendingChanges');

    // The application opens one cell of a read-only column, and locks one of an editable column.
    hot.setCellMeta(1, 0, 'readOnly', false);
    hot.setCellMeta(0, 1, 'readOnly', true);
    hot.alter('remove_row', 1, 1);

    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);

    // What a framework wrapper sends on a render: the same data, and the columns again. It clears the cell
    // meta and replays what the user set on the cells.
    hot.updateSettings({ data, columns: [{ readOnly: true }, {}] });

    expect(plugin.getChanges().removedRows).toEqual([1]);
    // Still marked, so still read-only.
    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(1, 1).readOnly).toBe(true);

    plugin.discard();

    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
    expect(hot.getCellMeta(1, 1).readOnly).toBe(false);
    expect(hot.getCellMeta(0, 1).readOnly).toBe(true);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(true);
  });

  it('a readOnly from the cell option survives a settings update made while its row is marked', () => {
    const data = [['a', 'b'], ['c', 'd'], ['e', 'f']];
    const hot = createGrid({ data, cell: [{ row: 1, col: 0, readOnly: false }], readOnly: true, columns: [{}, {}] });

    hot.alter('remove_row', 1, 1);
    hot.updateSettings({ data, columns: [{}, {}] });

    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);

    hot.getPlugin('pendingChanges').discard();

    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
    expect(hot.getCellMeta(1, 1).readOnly).toBe(true);
  });

  it('tracks no cell meta once nothing is marked', () => {
    const hot = createGrid({ undo: true });
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin._countForcedCellMetas()).toBe(0);

    hot.alter('remove_col', 0, 1);

    // The painted cells of the marked column.
    expect(plugin._countForcedCellMetas()).toBeGreaterThan(0);

    // A transient read stores nothing and is not tracked.
    const tracked = plugin._countForcedCellMetas();

    hot.getCellMetaTransient(0, 0);

    expect(plugin._countForcedCellMetas()).toBe(tracked);

    hot.getPlugin('undoRedo').undo();

    expect(plugin._countForcedCellMetas()).toBe(0);

    // One of two marks undone: the cells of the unmarked row leave the list when they are painted again.
    hot.alter('remove_row', 0, 1);

    const oneRow = plugin._countForcedCellMetas();

    hot.alter('remove_row', 1, 1);

    expect(plugin._countForcedCellMetas()).toBe(oneRow * 2);

    hot.getPlugin('undoRedo').undo();

    expect(plugin._countForcedCellMetas()).toBe(oneRow);

    hot.getPlugin('undoRedo').undo();
    hot.alter('remove_row', 0, 1);
    plugin.discard();

    expect(plugin._countForcedCellMetas()).toBe(0);

    hot.alter('remove_row', 0, 1);
    hot.loadData([['a', 'b']]);

    expect(plugin._countForcedCellMetas()).toBe(0);
  });

  it('a column mark makes its cells read-only, in every row', () => {
    const hot = createGrid();

    hot.alter('remove_col', 1, 1);

    expect(hot.getCellMeta(0, 1).readOnly).toBe(true);
    expect(hot.getCellMeta(2, 1).readOnly).toBe(true);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);

    hot.getPlugin('pendingChanges').discard();

    expect(hot.getCellMeta(0, 1).readOnly).toBe(false);
    expect(hasOwnReadOnly(hot, 0, 1)).toBe(false);
  });

  it('a cell of an inserted row stays editable', () => {
    const hot = createGrid();

    hot.alter('insert_row_above', 0, 1);

    expect(hot.getCellMeta(0, 0).readOnly).toBe(false);
  });

  it('a marked row hidden by removed: hide is read-only too, and editable after a discard', () => {
    const hot = createGrid({ pendingChanges: { removed: 'hide' } });

    hot.alter('remove_row', 1, 1);

    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);

    hot.getPlugin('pendingChanges').discard();

    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
  });

  it('commit() gives the cells their readOnly back', () => {
    const hot = createGrid();

    hot.alter('remove_row', 1, 1);
    hot.getPlugin('pendingChanges').commit();

    for (let row = 0; row < hot.countRows(); row++) {
      expect(hot.getCellMeta(row, 0).readOnly).toBe(false);
      expect(hasOwnReadOnly(hot, row, 0)).toBe(false);
    }
  });

  it('disabling the plugin gives the cells their readOnly back', () => {
    const hot = createGrid();

    hot.setCellMeta(1, 1, 'readOnly', true);
    hot.alter('remove_row', 1, 1);

    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);

    hot.updateSettings({ pendingChanges: false });

    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
    expect(hasOwnReadOnly(hot, 1, 0)).toBe(false);
    expect(hot.getCellMeta(1, 1).readOnly).toBe(true);
  });

  it('a load gives the cells their readOnly back', () => {
    const hot = createGrid();

    hot.alter('remove_row', 1, 1);
    hot.loadData([['a', 'b'], ['c', 'd'], ['e', 'f']]);

    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
  });

  it('a row unmarked while another stays marked gets its readOnly back at once', () => {
    const hot = createGrid({ undo: true });

    hot.alter('remove_row', 0, 1);
    hot.alter('remove_row', 1, 1);
    hot.getPlugin('undoRedo').undo();

    expect(hot.getCellMeta(0, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
    expect(hasOwnReadOnly(hot, 1, 0)).toBe(false);
  });

  it('undo of a mark makes the row editable again, redo read-only', () => {
    const hot = createGrid({ undo: true });
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('remove_row', 1, 1);
    undoRedo.undo();

    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
    expect(hasOwnReadOnly(hot, 1, 0)).toBe(false);

    undoRedo.redo();

    expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
  });

  it('the mark stays on its record, read-only, when a row is inserted above it past the session', () => {
    const hot = createGrid();

    hot.alter('remove_row', 1, 1);
    hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    expect(hot.getCellMeta(2, 0).readOnly).toBe(true);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
    expect(hasOwnReadOnly(hot, 1, 0)).toBe(false);
  });

  it('paints the marked cells again in renderMode: onChange', () => {
    const hot = createGrid({ renderMode: 'onChange' });

    hot.alter('remove_row', 1, 1);

    expect(hot.getCell(1, 0).getAttribute('aria-readonly')).toBe('true');
    expect(hot.getCell(0, 0).getAttribute('aria-readonly')).not.toBe('true');

    hot.getPlugin('pendingChanges').discard();

    expect(hot.getCell(1, 0).getAttribute('aria-readonly')).not.toBe('true');
  });

  it('paints the cells again after an undo and a redo of a mark in renderMode: onChange', () => {
    const hot = createGrid({ renderMode: 'onChange', undo: true });
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('remove_row', 1, 1);
    undoRedo.undo();

    expect(hot.getCell(1, 0).getAttribute('aria-readonly')).not.toBe('true');

    undoRedo.redo();

    expect(hot.getCell(1, 0).getAttribute('aria-readonly')).toBe('true');
  });

  it('paints the marked row where it moved to when a row is inserted above it', () => {
    const hot = createGrid({ renderMode: 'onChange' });

    hot.alter('remove_row', 0, 1);

    expect(hot.getCell(0, 0).getAttribute('aria-readonly')).toBe('true');

    hot.alter('insert_row_above', 0, 1, 'pendingChanges.bypass');

    expect(hot.getCell(1, 0).getAttribute('aria-readonly')).toBe('true');
    expect(hot.getCell(0, 0).getAttribute('aria-readonly')).not.toBe('true');
  });

  it('renders once for a mark, an insert, an undo of a mark and a discard', () => {
    const afterRender = jest.fn();
    const hot = createGrid({ undo: true, afterRender });
    const rendersOf = (action) => {
      afterRender.mockClear();
      action();

      return afterRender.mock.calls.length;
    };

    expect(rendersOf(() => hot.alter('remove_row', 1, 1))).toBe(1);
    expect(rendersOf(() => hot.alter('insert_row_above', 0, 1))).toBe(1);
    expect(rendersOf(() => hot.getPlugin('undoRedo').undo())).toBe(1);
    expect(rendersOf(() => hot.getPlugin('undoRedo').undo())).toBe(1);
    hot.alter('remove_row', 1, 1);
    expect(rendersOf(() => hot.getPlugin('pendingChanges').discard())).toBe(1);
  });
});
