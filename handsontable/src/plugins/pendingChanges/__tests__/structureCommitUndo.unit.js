import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, TrimRows, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(TrimRows);
registerPlugin(UndoRedo);

// Undoing a commit that removed and inserted rows and columns puts the data back as it was before the
// session, with nothing pending. A mark the commit could not carry out stays where it is through that undo.
describe('PendingChanges undo of a commit with inserted and removed rows and columns', () => {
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

  function createGrid(settings = {}) {
    hot = new Handsontable(container, {
      data: [['a'], ['b'], ['c']],
      pendingChanges: true,
      undo: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot;
  }

  const flagsOf = axis => (axis === 'row' ? hot.rowIndexMapper : hot.columnIndexMapper)
    .variousMapsCollection.get('pendingChanges.structure').getValues();
  const actionTypes = () => hot.getPlugin('undoRedo').doneActions.map(({ actionType }) => actionType);

  it('undoes a commit with an inserted and a removed row back to the data before the session', () => {
    const data = [['a'], ['b'], ['c']];
    const sources = [];

    createGrid({
      data,
      afterCreateRow: (index, amount, source) => sources.push(`create:${source}`),
      afterRemoveRow: (index, amount, rows, source) => sources.push(`remove:${source}`),
    });

    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('insert_row_above', 1, 1);
    hot.setDataAtCell(1, 0, 'n');
    hot.alter('remove_row', 0, 1);
    plugin.commit();

    expect(data).toEqual([['n'], ['b'], ['c']]);
    expect(actionTypes()).toEqual(['commitChanges']);

    sources.length = 0;
    undoRedo.undo();

    expect(data).toEqual([['a'], ['b'], ['c']]);
    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.getChanges()).toEqual(expect.objectContaining({ insertedRows: [], removedRows: [] }));
    expect(sources.sort()).toEqual(['create:UndoRedo.undo', 'remove:UndoRedo.undo']);

    undoRedo.redo();

    expect(data).toEqual([['n'], ['b'], ['c']]);
    expect(plugin.hasChanges()).toBe(false);
  });

  // The merged step starts before the session's first pending change, so the flags it puts back are clear.
  it('puts clear flag maps back when a commit that removed rows is undone, not the marks of the session', () => {
    createGrid();

    const plugin = hot.getPlugin('pendingChanges');

    hot.alter('remove_row', 1, 1);
    hot.alter('insert_row_above', 0, 1);

    expect(flagsOf('row')).toEqual([1, 0, 2, 0]);

    plugin.commit();
    hot.getPlugin('undoRedo').undo();

    expect(hot.getSourceDataArray()).toEqual([['a'], ['b'], ['c']]);
    expect(flagsOf('row')).toEqual([0, 0, 0]);
    expect(plugin._countForcedCellMetas()).toBe(0);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
  });

  it('shows a row the commit removed in hide mode again when the commit is undone', () => {
    createGrid({ pendingChanges: { removed: 'hide' } });

    hot.alter('remove_row', 1, 1);

    expect(hot.rowIndexMapper.isHidden(1)).toBe(true);

    hot.getPlugin('pendingChanges').commit();
    hot.getPlugin('undoRedo').undo();

    expect(hot.countRows()).toBe(3);
    expect(hot.rowIndexMapper.isHidden(1)).toBe(false);
    expect(hot.getCellMeta(1, 0).readOnly).toBe(false);
  });

  it('undoes a commit of an inserted and a removed column', () => {
    const data = [['a', 'b'], ['c', 'd']];

    createGrid({ data });

    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.alter('insert_col_end', 1, 1);
    hot.setDataAtCell(0, 2, 'n');
    hot.alter('remove_col', 0, 1);
    plugin.commit();

    expect(data).toEqual([['b', 'n'], ['d', null]]);
    expect(actionTypes()).toEqual(['commitChanges']);

    undoRedo.undo();

    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    expect(plugin.hasChanges()).toBe(false);
    expect(flagsOf('column')).toEqual([0, 0]);

    undoRedo.redo();

    expect(data).toEqual([['b', 'n'], ['d', null]]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('describes the step of a mark and of an insert as pending', () => {
    createGrid();

    hot.alter('remove_row', 1, 1);
    hot.alter('insert_row_above', 0, 1);
    hot.alter('remove_col', 0, 1);

    const [mark, insert, columnMark] = hot.getPlugin('undoRedo').doneActions;

    expect(mark).toEqual(expect.objectContaining({ actionType: 'remove_row', pending: true, markedIndexes: [1] }));
    expect(insert).toEqual(expect.objectContaining({ actionType: 'insert_row', pending: true }));
    expect(columnMark).toEqual(expect.objectContaining({
      actionType: 'remove_col', pending: true, markedIndexes: [0],
    }));
  });

  it('does not describe a real removal or insert as pending', () => {
    createGrid({ pendingChanges: { autoStart: false } });

    hot.alter('remove_row', 1, 1);
    hot.alter('insert_row_above', 0, 1);

    const [removal, insert] = hot.getPlugin('undoRedo').doneActions;

    expect(removal.pending).toBeUndefined();
    expect(removal.markedIndexes).toBeUndefined();
    expect(insert.pending).toBeUndefined();
  });

  it('merges the steps of marks and inserts into the commit step', () => {
    createGrid();

    hot.setCellMeta(0, 0, 'className', 'before');
    hot.alter('remove_row', 1, 1);
    hot.alter('insert_row_above', 0, 1);
    hot.getPlugin('pendingChanges').commit();

    expect(actionTypes()).toEqual(['set_cell_meta', 'commitChanges']);
  });

  describe('a mark the commit carried over', () => {
    /**
     * Creates a grid whose commit cannot remove the row that holds `kept`: the application vetoes it.
     *
     * @param {string} kept The value of the row.
     * @returns {object} The plugin.
     */
    function createVetoingGrid(kept) {
      createGrid({
        data: [['a'], ['b'], ['c'], ['d']],
        beforeRemoveRow(index, amount, physicalRows, source) {
          return source === 'pendingChanges.commit' &&
            physicalRows.some(row => this.getSourceDataAtCell(row, 0) === kept) ? false : undefined;
        },
      });

      return hot.getPlugin('pendingChanges');
    }

    const markedValues = plugin => plugin.getChanges().removedRows.map(row => hot.getSourceDataAtCell(row, 0));

    it('stays marked on its record when the commit is undone and redone', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const plugin = createVetoingGrid('c');
      const undoRedo = hot.getPlugin('undoRedo');

      hot.alter('remove_row', 0, 1);
      hot.alter('remove_row', 2, 1);
      hot.setDataAtCell(1, 0, 'B');
      plugin.commit();

      expect(hot.getSourceDataArray()).toEqual([['B'], ['c'], ['d']]);
      expect(markedValues(plugin)).toEqual(['c']);
      expect(actionTypes()).toEqual(['commitChanges']);

      undoRedo.undo();

      // The data is back; the row the commit could not remove is still marked, one row lower again.
      expect(hot.getSourceDataArray()).toEqual([['a'], ['b'], ['c'], ['d']]);
      expect(markedValues(plugin)).toEqual(['c']);
      expect(plugin.getChanges().cells).toEqual([]);
      expect(plugin.isActive()).toBe(true);
      expect(hot.getCellMeta(2, 0).readOnly).toBe(true);
      expect(hot.getCellMeta(0, 0).readOnly).toBe(false);

      undoRedo.redo();

      expect(hot.getSourceDataArray()).toEqual([['B'], ['c'], ['d']]);
      expect(markedValues(plugin)).toEqual(['c']);

      warn.mockRestore();
    });

    it('is not brought back by a redo of the commit after a discard took it off', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const plugin = createVetoingGrid('c');
      const undoRedo = hot.getPlugin('undoRedo');

      hot.alter('remove_row', 2, 1);
      hot.setDataAtCell(0, 0, 'A');
      plugin.commit();
      undoRedo.undo();

      expect(markedValues(plugin)).toEqual(['c']);
      expect(plugin.discard()).toBe(true);
      expect(markedValues(plugin)).toEqual([]);

      undoRedo.redo();

      expect(hot.getSourceDataArray()).toEqual([['A'], ['b'], ['c'], ['d']]);
      expect(markedValues(plugin)).toEqual([]);
      expect(plugin.hasChanges()).toBe(false);

      warn.mockRestore();
    });

    it('stays marked when a step older than the commit, which inserted a row, is undone', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const plugin = createVetoingGrid('c');
      const undoRedo = hot.getPlugin('undoRedo');

      // A row inserted and committed before the session that marks `c`.
      hot.alter('insert_row_above', 0, 1);
      plugin.commit();
      hot.alter('remove_row', 3, 1);
      hot.setDataAtCell(1, 0, 'A');
      plugin.commit();

      expect(markedValues(plugin)).toEqual(['c']);

      undoRedo.undo();
      undoRedo.undo();

      expect(hot.getSourceDataArray()).toEqual([['a'], ['b'], ['c'], ['d']]);
      expect(markedValues(plugin)).toEqual(['c']);

      warn.mockRestore();
    });

    it('goes with its row when the next commit removes it, and comes back unmarked when that commit is undone', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      let vetoes = true;

      createGrid({
        data: [['a'], ['b'], ['c']],
        beforeRemoveRow: (index, amount, physicalRows, source) => (
          source === 'pendingChanges.commit' && vetoes ? false : undefined),
      });

      const plugin = hot.getPlugin('pendingChanges');
      const undoRedo = hot.getPlugin('undoRedo');

      hot.alter('remove_row', 1, 1);
      hot.setDataAtCell(0, 0, 'A');
      plugin.commit();
      vetoes = false;
      hot.setDataAtCell(2, 0, 'C');
      plugin.commit();

      expect(hot.getSourceDataArray()).toEqual([['A'], ['C']]);
      expect(actionTypes()).toEqual(['commitChanges', 'commitChanges']);

      undoRedo.undo();

      // Nothing is pending after a commit is undone: the row is back, with no mark.
      expect(hot.getSourceDataArray()).toEqual([['A'], ['b'], ['c']]);
      expect(plugin.hasChanges()).toBe(false);

      warn.mockRestore();
    });

    it('stays marked when a trim kept the commit from removing its row, with autoStart off', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

      createGrid({ trimRows: true, pendingChanges: { autoStart: false } });

      const plugin = hot.getPlugin('pendingChanges');
      const undoRedo = hot.getPlugin('undoRedo');

      plugin.start();
      hot.alter('remove_row', 1, 1);
      // A trimmed row has no visual index, so the commit cannot remove it.
      hot.getPlugin('trimRows').trimRow(1);
      hot.setDataAtCell(0, 0, 'A');

      expect(plugin.commit()).toBe(true);
      expect(hot.getSourceDataArray()).toEqual([['A'], ['b'], ['c']]);
      expect(plugin.getChanges().removedRows).toEqual([1]);
      // The carried mark keeps the session open.
      expect(plugin.isActive()).toBe(true);

      undoRedo.undo();

      expect(hot.getSourceDataArray()).toEqual([['a'], ['b'], ['c']]);
      expect(plugin.getChanges().removedRows).toEqual([1]);
      expect(plugin.isActive()).toBe(true);
      // The trim was made in the session, so its step went into the commit's and is undone with it.
      expect(hot.countRows()).toBe(3);

      undoRedo.redo();

      expect(plugin.getChanges().removedRows).toEqual([1]);
      expect(hot.countRows()).toBe(2);

      warn.mockRestore();
    });

    it('keeps its hidden row hidden in hide mode when the commit is undone', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

      createGrid({
        data: [['a'], ['b'], ['c']],
        pendingChanges: { removed: 'hide' },
        beforeRemoveRow: (index, amount, physicalRows, source) => (
          source === 'pendingChanges.commit' ? false : undefined),
      });

      const plugin = hot.getPlugin('pendingChanges');

      hot.alter('remove_row', 1, 1);
      hot.setDataAtCell(0, 0, 'A');
      plugin.commit();
      hot.getPlugin('undoRedo').undo();

      expect(hot.getSourceDataArray()).toEqual([['a'], ['b'], ['c']]);
      expect(plugin.getChanges().removedRows).toEqual([1]);
      expect(hot.rowIndexMapper.isHidden(1)).toBe(true);

      warn.mockRestore();
    });

    it('keeps a marked column the commit could not remove through the undo of the commit', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

      createGrid({
        data: [['a', 'b', 'c'], ['d', 'e', 'f']],
        beforeRemoveCol(index, amount, physicalColumns, source) {
          return source === 'pendingChanges.commit' &&
            physicalColumns.some(column => this.getSourceDataAtCell(0, column) === 'c') ? false : undefined;
        },
      });

      const plugin = hot.getPlugin('pendingChanges');

      hot.alter('remove_col', 0, 1);
      hot.alter('remove_col', 2, 1);
      plugin.commit();

      expect(hot.getSourceDataArray()).toEqual([['b', 'c'], ['e', 'f']]);
      expect(plugin.getChanges().removedColumns).toEqual([1]);

      hot.getPlugin('undoRedo').undo();

      expect(hot.getSourceDataArray()).toEqual([['a', 'b', 'c'], ['d', 'e', 'f']]);
      expect(plugin.getChanges().removedColumns).toEqual([2]);

      warn.mockRestore();
    });
  });

  it('records no commit step for a commit whose removals were all vetoed', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const afterCommitChanges = jest.fn();

    createGrid({
      afterCommitChanges,
      beforeRemoveRow: (index, amount, physicalRows, source) => (
        source === 'pendingChanges.commit' ? false : undefined),
    });

    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.setCellMeta(0, 0, 'className', 'before');
    hot.alter('remove_row', 1, 1);

    expect(plugin.commit()).toBe(false);
    expect(afterCommitChanges).toHaveBeenCalledTimes(1);
    // No step for a commit that changed nothing. The mark is carried over, so its own step is gone too:
    // a carried mark is in no step.
    expect(actionTypes()).toEqual(['set_cell_meta']);
    expect(plugin.getChanges().removedRows).toEqual([1]);

    undoRedo.undo();

    expect(hot.getCellMeta(0, 0).className).toBeUndefined();
    expect(plugin.getChanges().removedRows).toEqual([1]);

    warn.mockRestore();
  });

  it('drops the undo history when a discard cannot remove a row the session inserted', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    createGrid({
      pendingChanges: { autoStart: false },
      beforeRemoveRow: (index, amount, physicalRows, source) => (
        source === 'pendingChanges.discard' ? false : undefined),
    });

    const plugin = hot.getPlugin('pendingChanges');
    const undoRedo = hot.getPlugin('undoRedo');

    hot.setDataAtCell(2, 0, 'k');
    plugin.start();
    hot.alter('insert_row_above', 0, 1);
    plugin.discard();

    expect(hot.countRows()).toBe(4);
    expect(plugin.getChanges().insertedRows).toEqual([0]);
    // The older step was recorded on three rows.
    expect(undoRedo.isUndoAvailable()).toBe(false);

    warn.mockRestore();
  });
});
