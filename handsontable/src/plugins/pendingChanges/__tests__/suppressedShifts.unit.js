import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(UndoRedo);

// Rows and columns are also removed and inserted with recording suppressed outside a restore UndoRedo makes:
// a settings update that lowers `minSpareRows`, an `updateData()` with the same array made shorter. The index
// mapper shifts the flag maps then as it always does, so the flags stay on their records.
describe('PendingChanges flags through an unrecorded removal or insert that is no restore', () => {
  let container;
  let hot;
  let warn;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
    warn.mockRestore();
  });

  function createGrid(settings = {}) {
    hot = new Handsontable(container, {
      data: [['a'], ['b'], ['c']],
      pendingChanges: true,
      undo: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('pendingChanges');
  }

  it('keeps a mark on its row when a settings update gives the spare rows back', () => {
    const plugin = createGrid({ minSpareRows: 2 });

    hot.alter('remove_row', 0, 1);
    hot.setDataAtCell(1, 0, 'B');

    expect(hot.countRows()).toBe(5);

    hot.updateSettings({ minSpareRows: 0 });

    expect(hot.countRows()).toBe(3);
    expect(plugin.hasChanges()).toBe(true);
    expect(plugin.getChanges().removedRows).toEqual([0]);
    expect(plugin.getChanges().cells.map(({ physicalRow, newValue }) => [physicalRow, newValue])).toEqual([[1, 'B']]);
    expect(hot.getCellMeta(0, 0).readOnly).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps a mark on its row when a settings update adds spare rows', () => {
    const plugin = createGrid();

    hot.alter('remove_row', 1, 1);
    hot.updateSettings({ minSpareRows: 2 });

    expect(hot.countRows()).toBe(5);
    expect(plugin.getChanges().removedRows).toEqual([1]);
    expect(plugin.getChanges().insertedRows).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps a mark on its row when updateData() brings the same array with rows spliced off its end', () => {
    const data = [['a'], ['b'], ['c'], ['d']];
    const plugin = createGrid({ data });

    hot.alter('remove_row', 0, 1);
    data.splice(2, 2);
    hot.updateData(data);

    expect(hot.countRows()).toBe(2);
    expect(plugin.hasChanges()).toBe(true);
    expect(plugin.getChanges().removedRows).toEqual([0]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps the count of marked rows right when the removed spare rows include no marked one', () => {
    const plugin = createGrid({ minSpareRows: 1 });

    hot.alter('remove_row', 0, 1);
    hot.alter('remove_row', 2, 1);
    hot.updateSettings({ minSpareRows: 0 });

    expect(plugin.getChanges().removedRows).toEqual([0, 2]);

    // The marks still drive the commit.
    expect(plugin.commit()).toBe(true);
    expect(hot.getSourceDataArray()).toEqual([['b']]);
    expect(plugin.hasChanges()).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  // Inside a restore the flag maps are written back after the replay shifted them, so the counts taken
  // through the shift describe a state that is gone.
  it('counts the flags again after a restore that shifted them and wrote them back', () => {
    const plugin = createGrid();
    const undoRedo = hot.getPlugin('undoRedo');

    // One step that inserts a row and marks another.
    hot.batch(() => {
      hot.alter('insert_row_above', 0, 1);
      hot.alter('remove_row', 2, 1);
    });

    expect(plugin.getChanges()).toEqual(expect.objectContaining({ insertedRows: [0], removedRows: [2] }));

    undoRedo.undo();

    expect(hot.countRows()).toBe(3);
    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.getChanges()).toEqual(expect.objectContaining({ insertedRows: [], removedRows: [] }));

    undoRedo.redo();

    expect(plugin.getChanges()).toEqual(expect.objectContaining({ insertedRows: [0], removedRows: [2] }));
  });
});
