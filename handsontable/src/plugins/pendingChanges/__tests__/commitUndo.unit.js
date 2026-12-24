import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges, UndoRedo, ColumnSorting, Filters,
} from 'handsontable/plugins';
import { registerCellType, CheckboxCellType } from 'handsontable/cellTypes';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { HiddenColumns } from 'handsontable/plugins/hiddenColumns';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { waitUntil } from '../../../../test/helpers/common';

registerCellType(CheckboxCellType);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);
registerPlugin(HiddenColumns);
registerPlugin(PendingChanges);
registerPlugin(UndoRedo);
registerPlugin(ColumnSorting);
registerPlugin(Filters);

// A commit leaves ONE undo step. Undoing it un-commits: the data source goes back to what it held before the
// session's first pending change, and nothing is pending. Redoing it commits again.
describe('PendingChanges commit as one undo step', () => {
  let container;
  let hot;
  let data;
  let afterChange;
  let afterCommitChanges;
  let undoRedo;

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
    data = settings.data ?? [['a', 'b'], ['c', 'd']];
    afterChange = jest.fn(settings.afterChange);
    afterCommitChanges = jest.fn(settings.afterCommitChanges);
    hot = new Handsontable(container, {
      pendingChanges: true,
      undo: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
      data,
      afterChange,
      afterCommitChanges,
    });
    undoRedo = hot.getPlugin('undoRedo');
    afterChange.mockClear();

    return hot.getPlugin('pendingChanges');
  }

  const actionTypes = () => undoRedo.doneActions.map(({ actionType }) => actionType);

  it('leaves one step for a session of edits', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');

    expect(plugin.commit()).toBe(true);
    expect(undoRedo.doneActions).toHaveLength(1);
    expect(undoRedo.doneActions[0]).toEqual(expect.objectContaining({
      actionType: 'commitChanges', source: 'pendingChanges.commit',
    }));
    expect(undoRedo.doneActions[0].changeSet.cells.map(({ newValue }) => newValue)).toEqual(['x', 'y']);
  });

  // The undo restored the values as pending changes and left the committed ones in the source.
  it('un-commits on undo: the data source is back and nothing is pending', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    plugin.commit();
    afterChange.mockClear();
    afterCommitChanges.mockClear();
    undoRedo.undo();

    expect(data[0]).toEqual(['a', 'b']);
    expect(hot.getData()[0]).toEqual(['a', 'b']);
    expect(plugin.hasChanges()).toBe(false);
    expect(afterChange).toHaveBeenCalledTimes(1);
    expect(afterChange.mock.calls[0][1]).toBe('UndoRedo.undo');
    expect(afterChange.mock.calls[0][0]).toEqual(expect.arrayContaining([[0, 0, 'x', 'a'], [0, 1, 'y', 'b']]));
    expect(afterCommitChanges).not.toHaveBeenCalled();
    expect(undoRedo.isUndoAvailable()).toBe(false);
  });

  it('commits again on redo, with nothing pending and no commit hook', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    undoRedo.undo();
    afterChange.mockClear();
    undoRedo.redo();

    expect(data[0][0]).toBe('x');
    expect(plugin.hasChanges()).toBe(false);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'x']], 'UndoRedo.redo');
    expect(afterCommitChanges).toHaveBeenCalledTimes(1);
  });

  it('goes back to the value before the session for a cell edited twice', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 0, 'y');
    plugin.commit();
    undoRedo.undo();

    expect(data[0][0]).toBe('a');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('leaves out an edit undone before the commit', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');
    undoRedo.undo();
    plugin.commit();

    expect(data[0]).toEqual(['x', 'b']);
    expect(undoRedo.isRedoAvailable()).toBe(false);

    undoRedo.undo();

    expect(data[0]).toEqual(['a', 'b']);

    undoRedo.redo();

    expect(data[0]).toEqual(['x', 'b']);
  });

  // A write an afterChange listener makes on commit (the ColumnSummary refresh) was a step of its own, and
  // its undo made a pending cell.
  it('takes a listener write of the commit into the commit step', () => {
    const plugin = createGrid({
      afterChange(changes, source) {
        if (source === 'pendingChanges.commit') {
          this.setDataAtCell(1, 1, 9, 'ColumnSummary.set');
        }
      },
    });

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();

    expect(data).toEqual([['x', 'b'], ['c', 9]]);
    expect(actionTypes()).toEqual(['commitChanges']);

    undoRedo.undo();

    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    expect(plugin.hasChanges()).toBe(false);
  });

  // A numeric ColumnSummary total is validated, so its write lands after `commit()` returned.
  it('takes a listener write that waits for its validator into the commit step', async() => {
    let answer;
    const plugin = createGrid({
      columns: [{}, {
        validator(value, callback) {
          answer = callback;
        },
      }],
      afterChange(changes, source) {
        if (source === 'pendingChanges.commit') {
          this.setDataAtCell(1, 1, 9, 'ColumnSummary.set');
        }
      },
    });

    hot.setDataAtCell(0, 0, 'x');

    expect(plugin.commit()).toBe(true);
    // The commit changed the data and waits for the total: undoing now would undo half of it.
    expect(undoRedo.isUndoAvailable()).toBe(false);

    await waitUntil(() => answer !== undefined);
    answer(true);
    await waitUntil(() => undoRedo.isUndoAvailable());

    expect(actionTypes()).toEqual(['commitChanges']);
    expect(data).toEqual([['x', 'b'], ['c', 9]]);

    undoRedo.undo();

    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('takes back a pending write a commit listener made, with the commit', () => {
    const plugin = createGrid({
      afterCommitChanges() {
        this.setDataAtCell(1, 0, 'next');
      },
    });

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();

    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['next']);
    expect(undoRedo.doneActions).toHaveLength(1);

    undoRedo.undo();

    expect(plugin.hasChanges()).toBe(false);
    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('starts the next session with a pending write a commit listener made', () => {
    const plugin = createGrid({
      afterCommitChanges() {
        if (this.getDataAtCell(1, 0) === 'c') {
          this.setDataAtCell(1, 0, 'next');
        }
      },
    });

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    hot.setDataAtCell(1, 1, 'more');
    plugin.commit();

    // The first commit's step is not swallowed by the second.
    expect(actionTypes()).toEqual(['commitChanges', 'commitChanges']);
    expect(data).toEqual([['x', 'b'], ['next', 'more']]);

    undoRedo.undo();

    expect(data).toEqual([['x', 'b'], ['c', 'd']]);
  });

  it('keeps a step recorded before the first pending change out of the commit step', () => {
    const plugin = createGrid();

    hot.setCellMeta(0, 0, 'className', 'before');
    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();

    expect(undoRedo.doneActions).toHaveLength(2);

    undoRedo.undo();

    expect(hot.getCellMeta(0, 0).className).toBe('before');
  });

  // Known limit: an action made after the first pending change is part of the commit step.
  it('takes a non-pending action made during the session into the commit step', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.setCellMeta(0, 1, 'className', 'during');
    plugin.commit();

    expect(undoRedo.doneActions).toHaveLength(1);

    undoRedo.undo();

    expect(hot.getCellMeta(0, 1).className).toBeUndefined();
  });

  it('leaves the per-edit steps when beforeCommitChanges refuses the commit', () => {
    const plugin = createGrid({ beforeCommitChanges: () => false });

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(0, 1, 'y');

    expect(plugin.commit()).toBe(false);
    expect(actionTypes()).toEqual(['change', 'change']);

    undoRedo.undo();

    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['x']);
  });

  it('un-commits with autoStart: false and leaves the session closed', () => {
    const plugin = createGrid({ pendingChanges: { autoStart: false } });

    plugin.start();
    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();
    undoRedo.undo();

    expect(data[0][0]).toBe('a');
    expect(plugin.isActive()).toBe(false);
    expect(plugin.hasChanges()).toBe(false);

    undoRedo.redo();

    expect(data[0][0]).toBe('x');
    expect(plugin.isActive()).toBe(false);
  });

  it('fires afterChange and afterCommitChanges after the grid rendered, inside the commit', () => {
    const seen = [];
    const plugin = createGrid({
      afterChange(changes, source) {
        if (source === 'pendingChanges.commit') {
          seen.push(['afterChange', this.isRenderSuspended(), this._getOperationScope().current()?.name]);
        }
      },
      afterCommitChanges() {
        seen.push(['afterCommitChanges', this.isRenderSuspended(), this._getOperationScope().current()?.name]);
      },
    });

    hot.setDataAtCell(0, 0, 'x');
    plugin.commit();

    expect(seen).toEqual([
      ['afterChange', false, 'commitChanges'],
      ['afterCommitChanges', false, 'commitChanges'],
    ]);
  });

  it('commits inside a batch() as part of the batch step, which un-commits', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.batch(() => {
      plugin.commit();
      hot.setCellMeta(1, 1, 'className', 'batched');
    });

    expect(actionTypes()).toEqual(['batch']);

    undoRedo.undo();

    expect(data[0][0]).toBe('a');
    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getCellMeta(1, 1).className).toBeUndefined();
  });

  // The edit made in the batch is journaled in the batch's own transaction, before the commit asks for the
  // merge. It belongs to the session the commit ends, so the commit step must not bring it back as pending.
  it('leaves nothing pending when a commit made in a batch() after an edit of the same batch is undone', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'p1');
    hot.batch(() => {
      hot.setDataAtCell(0, 0, 'p2');
      plugin.commit();
    });

    expect(data[0][0]).toBe('p2');
    expect(actionTypes()).toEqual(['batch']);

    undoRedo.undo();

    expect(data[0][0]).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(plugin.hasChanges()).toBe(false);

    undoRedo.redo();

    expect(data[0][0]).toBe('p2');
    expect(hot.getDataAtCell(0, 0)).toBe('p2');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('keeps a pending edit made in the batch() after the commit in the batch step', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'p1');
    hot.batch(() => {
      hot.setDataAtCell(0, 1, 'q');
      plugin.commit();
      hot.setDataAtCell(1, 0, 'next');
    });

    expect(data).toEqual([['p1', 'q'], ['c', 'd']]);
    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['next']);

    undoRedo.undo();

    expect(data).toEqual([['a', 'b'], ['c', 'd']]);
    expect(plugin.hasChanges()).toBe(false);

    undoRedo.redo();

    expect(data).toEqual([['p1', 'q'], ['c', 'd']]);
    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['next']);
  });

  it('commits with the undo option off', () => {
    const plugin = createGrid({ undo: false });

    hot.setDataAtCell(0, 0, 'x');

    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe('x');
    expect(undoRedo.doneActions).toHaveLength(0);
  });

  it('merges nothing into a commit made after undo was turned off and on', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.updateSettings({ undo: false });
    hot.updateSettings({ undo: true });
    hot.setDataAtCell(0, 1, 'y');
    plugin.commit();

    expect(actionTypes()).toEqual(['commitChanges']);

    undoRedo.undo();

    expect(data[0]).toEqual(['a', 'b']);
  });

  it('keeps an edit made with no session open out of the next commit step', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    undoRedo.undo();
    // Nothing is pending, so turning `autoStart` off closes the session.
    hot.updateSettings({ pendingChanges: { autoStart: false } });

    expect(plugin.isActive()).toBe(false);

    // The undone edit stays on the redo stack. Its session is closed, so redoing it changes nothing.
    undoRedo.redo();

    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('a');

    undoRedo.undo();
    hot.setDataAtCell(0, 1, 'direct');
    plugin.start();
    hot.setDataAtCell(1, 0, 'p');
    plugin.commit();

    // The edit made with no session open is a step of its own, in no session's group.
    expect(actionTypes()).toEqual(['change', 'commitChanges']);

    undoRedo.undo();

    expect(data).toEqual([['a', 'direct'], ['c', 'd']]);
  });

  it('undoes the re-sort of a commit with the commit', () => {
    const plugin = createGrid({
      data: [['a', 1], ['b', 2], ['c', 3]],
      columnSorting: { initialConfig: { column: 1, sortOrder: 'asc' } },
    });

    hot.setDataAtCell(0, 1, 9);

    // The pending edit keeps its row until the commit.
    expect(hot.getDataAtCol(0)).toEqual(['a', 'b', 'c']);

    plugin.commit();

    expect(hot.getDataAtCol(0)).toEqual(['b', 'c', 'a']);
    expect(undoRedo.doneActions).toHaveLength(1);

    undoRedo.undo();

    expect(hot.getDataAtCol(0)).toEqual(['a', 'b', 'c']);
    expect(hot.getDataAtCol(1)).toEqual([1, 2, 3]);
    expect(plugin.hasChanges()).toBe(false);

    undoRedo.redo();

    expect(hot.getDataAtCol(0)).toEqual(['b', 'c', 'a']);
    expect(hot.getDataAtCol(1)).toEqual([2, 3, 9]);
  });

  it('undoes the re-filter of a commit with the commit', () => {
    const plugin = createGrid({ data: [['a', 1], ['b', 2], ['c', 3]], filters: true });
    const filters = hot.getPlugin('filters');

    filters.addCondition(1, 'lt', [3]);
    filters.filter();

    expect(hot.getDataAtCol(0)).toEqual(['a', 'b']);

    const stepsBefore = undoRedo.doneActions.length;

    hot.setDataAtCell(0, 1, 9);
    plugin.commit();

    expect(hot.getDataAtCol(0)).toEqual(['b']);
    expect(undoRedo.doneActions).toHaveLength(stepsBefore + 1);

    undoRedo.undo();

    expect(hot.getDataAtCol(0)).toEqual(['a', 'b']);
    expect(hot.getDataAtCol(1)).toEqual([1, 2]);
    expect(plugin.hasChanges()).toBe(false);
  });
});
