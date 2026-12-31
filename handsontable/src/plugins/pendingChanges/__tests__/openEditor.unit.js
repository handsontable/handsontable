import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerAllCellTypes();

const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

// `commit()` saves an open editor first (AG Grid's `commitBatchEdit` keeps the editor's value), and
// `discard()` cancels it, but only when the discard goes ahead.
describe('PendingChanges and an open editor', () => {
  let container;
  let hot;
  let data;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  function createGrid(pendingChanges = true, settings = {}) {
    data = [['a', 1], ['b', 2]];
    hot = new Handsontable(container, {
      data,
      columns: [{}, { type: 'numeric' }],
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('pendingChanges');
  }

  function typeIntoEditor(row, column, value) {
    hot.selectCell(row, column);

    const editor = hot.getActiveEditor();

    editor.beginEditing();
    editor.setValue(value);

    return editor;
  }

  it('commit() saves the open editor of a text cell and commits its value in the same call', () => {
    const plugin = createGrid();
    const editor = typeIntoEditor(0, 0, 'typed');

    expect(plugin.commit()).toBe(true);
    expect(editor.isOpened()).toBe(false);
    expect(data[0][0]).toBe('typed');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('commit() saves the open editor of a validated cell, returns false, and keeps the value pending', async() => {
    const plugin = createGrid();
    const editor = typeIntoEditor(0, 1, '42');

    expect(plugin.commit()).toBe(false);
    // The save started: core keeps a validated editor open in its waiting state until the validator answers.
    expect(editor.isWaiting()).toBe(true);

    await nextTask();

    expect(editor.isOpened()).toBe(false);
    expect(plugin.getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 0, prop: 1, oldValue: 1, newValue: 42 }),
    ]);
    expect(plugin.commit()).toBe(true);
    expect(data[0][1]).toBe(42);
  });

  it('commit() leaves the editor alone while no session is open', () => {
    const plugin = createGrid({ autoStart: false });
    const editor = typeIntoEditor(0, 0, 'typed');

    expect(plugin.commit()).toBe(false);
    expect(editor.isOpened()).toBe(true);
    expect(data[0][0]).toBe('a');
  });

  it('discard() cancels the open editor without saving it', () => {
    const plugin = createGrid();

    hot.setDataAtCell(1, 0, 'x');

    const editor = typeIntoEditor(0, 0, 'typed');

    expect(plugin.discard()).toBe(true);
    expect(editor.isOpened()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(plugin.hasChanges()).toBe(false);
  });

  it('discard() keeps the open editor when it returns false', () => {
    const plugin = createGrid(true, { beforeDiscardChanges: () => false });

    hot.setDataAtCell(1, 0, 'x');

    const editor = typeIntoEditor(0, 0, 'typed');

    expect(plugin.discard()).toBe(false);
    expect(editor.isOpened()).toBe(true);
    expect(editor.getValue()).toBe('typed');
  });

  it('discard() with nothing pending returns false and keeps the open editor', () => {
    const plugin = createGrid();
    const editor = typeIntoEditor(0, 0, 'typed');

    expect(plugin.discard()).toBe(false);
    expect(editor.isOpened()).toBe(true);
  });
});
