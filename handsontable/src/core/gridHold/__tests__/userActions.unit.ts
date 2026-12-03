import { HyperFormula } from 'hyperformula';
import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { CommandExecutor } from '../../../utils/menu/commandExecutor';
import { HEAVY_WORK_ROW_COUNT } from '../index';

describe('user actions and the on-hold state', () => {
  let container: HTMLElement;
  let hot: Handsontable;

  /**
   * Builds a grid in the test container.
   *
   * @param {object} settings The settings on top of the defaults of this suite.
   * @returns {Handsontable}
   */
  function createGrid(settings: Handsontable.GridSettings = {}): Handsontable {
    hot = new Handsontable(container, {
      data: [[1, 'a'], [2, 'b'], [3, 'c']],
      rowHeaders: true,
      colHeaders: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot;
  }

  /**
   * Builds the data of a grid with enough rows for a user action to count as heavy.
   *
   * @returns {Array[]}
   */
  function createHeavyData(): unknown[][] {
    return Array.from({ length: HEAVY_WORK_ROW_COUNT }, (_, row) => [row, `text ${row}`]);
  }

  /**
   * Resolves when the grid ends its next hold.
   *
   * @returns {Promise<void>}
   */
  function nextRelease(): Promise<void> {
    return new Promise(resolve => hot.addHookOnce('afterRelease', () => resolve()));
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (hot && !hot.isDestroyed) {
      hot.destroy();
    }

    container.remove();
  });

  describe('CommandExecutor#runsOnHold()', () => {
    it('should tell a command flagged to run on hold from the other commands', () => {
      const executor = new CommandExecutor({ rootElement: {} } as unknown as Handsontable);

      executor.registerCommand('heavy', { key: 'heavy', runOnHold: true, callback() {} });
      executor.registerCommand('light', { key: 'light', callback() {} });

      expect(executor.runsOnHold('heavy')).toBe(true);
      expect(executor.runsOnHold('light')).toBe(false);
    });
  });

  describe('ContextMenu', () => {
    it('should close its menu when a hold begins', () => {
      createGrid({ contextMenu: true });

      const plugin = hot.getPlugin('contextMenu');

      hot.selectCell(0, 0);
      plugin.open({ top: 0, left: 0 });

      expect(plugin.menu.isOpened()).toBe(true);

      const release = hot.hold();

      expect(plugin.menu.isOpened()).toBe(false);

      release();
    });

    it('should run a row insert the user picks on hold, and the same command from the API at once', async() => {
      createGrid({ data: createHeavyData(), contextMenu: true });

      const plugin = hot.getPlugin('contextMenu');

      hot.selectCell(1, 0);
      plugin.executeCommand('row_above');

      expect(hot.countRows()).toBe(HEAVY_WORK_ROW_COUNT + 1);
      expect(hot.isOnHold()).toBe(false);

      const released = nextRelease();

      plugin.menu.runLocalHooks('executeCommand', 'row_above');

      expect(hot.isOnHold()).toBe(true);
      expect(hot.countRows()).toBe(HEAVY_WORK_ROW_COUNT + 1);

      await released;

      expect(hot.countRows()).toBe(HEAVY_WORK_ROW_COUNT + 2);
    });

    it('should run a command that is not flagged at once when the user picks it', () => {
      createGrid({ data: createHeavyData(), contextMenu: true });

      const plugin = hot.getPlugin('contextMenu');

      hot.selectCell(1, 0);
      plugin.open({ top: 0, left: 0 });
      plugin.menu.runLocalHooks('executeCommand', 'make_read_only');

      expect(hot.isOnHold()).toBe(false);
      expect(hot.getCellMeta(1, 0).readOnly).toBe(true);
    });
  });

  describe('DropdownMenu', () => {
    it('should close its menu when a hold begins', () => {
      createGrid({ dropdownMenu: true });

      const plugin = hot.getPlugin('dropdownMenu');

      hot.selectColumns(0);
      plugin.open({ top: 0, left: 0 });

      expect(plugin.menu.isOpened()).toBe(true);

      const release = hot.hold();

      expect(plugin.menu.isOpened()).toBe(false);

      release();
    });

    it('should run a column insert the user picks on hold', async() => {
      createGrid({ data: createHeavyData(), dropdownMenu: true });

      const plugin = hot.getPlugin('dropdownMenu');
      const released = nextRelease();

      hot.selectColumns(0);
      plugin.menu.runLocalHooks('executeCommand', 'col_left');

      expect(hot.isOnHold()).toBe(true);
      expect(hot.countCols()).toBe(2);

      await released;

      expect(hot.countCols()).toBe(3);
    });
  });

  describe('the data API', () => {
    it('should paste, fill, undo and redo at once on a grid with many rows', () => {
      createGrid({ data: createHeavyData(), undo: true, fillHandle: true });

      const onBeforeHold = jest.fn();

      hot.addHook('beforeHold', onBeforeHold);
      hot.selectCell(0, 1);
      hot.getPlugin('copyPaste').paste('pasted');

      expect(hot.getDataAtCell(0, 1)).toBe('pasted');

      hot.getPlugin('undoRedo').undo();

      expect(hot.getDataAtCell(0, 1)).toBe('text 0');

      hot.getPlugin('undoRedo').redo();

      expect(hot.getDataAtCell(0, 1)).toBe('pasted');
      expect(onBeforeHold).not.toHaveBeenCalled();
    });
  });

  describe('Formulas#_isEditHeavy()', () => {
    it('should report a cell as heavy from 10,000 direct readers', () => {
      createGrid({
        data: [[1, '=A1+1'], [2, '=A1+2']],
        formulas: { engine: HyperFormula },
      });

      const plugin = hot.getPlugin('formulas');
      const dependents = jest.spyOn(plugin.engine!, 'getCellDependents');

      expect(plugin._isEditHeavy(0, 0)).toBe(false);
      expect(dependents).toHaveBeenLastCalledWith({ sheet: plugin.sheetId, row: 0, col: 0 });

      dependents.mockReturnValue(new Array(9999).fill({ sheet: 0, row: 0, col: 1 }));

      expect(plugin._isEditHeavy(0, 0)).toBe(false);

      dependents.mockReturnValue(new Array(10000).fill({ sheet: 0, row: 0, col: 1 }));

      expect(plugin._isEditHeavy(0, 0)).toBe(true);
      expect(plugin._isEditHeavy(-1, 0)).toBe(false);
    });

    it('should report no cell as heavy when the engine cannot answer', () => {
      createGrid({
        data: [[1, '=A1+1']],
        formulas: { engine: HyperFormula },
      });

      const plugin = hot.getPlugin('formulas');

      jest.spyOn(plugin.engine!, 'getCellDependents').mockImplementation(() => {
        throw new Error('no such sheet');
      });

      expect(plugin._isEditHeavy(0, 0)).toBe(false);
    });
  });

  describe('an editor save that runs on hold', () => {
    /**
     * Builds a grid whose every edit the Formulas plugin reports as heavy, opens the editor on the first
     * cell and types a value.
     *
     * @param {object} settings The settings on top of the defaults of this suite.
     * @param {string} typed The text typed into the editor.
     * @returns {object} The open editor.
     */
    function openHeavyEdit(settings: Handsontable.GridSettings, typed: string) {
      createGrid({
        data: [[1, '=A1+1'], [2, '=A1+2']],
        formulas: { engine: HyperFormula },
        ...settings,
      });
      jest.spyOn(hot.getPlugin('formulas'), '_isEditHeavy').mockReturnValue(true);
      hot.selectCell(0, 0);

      const editor = hot.getActiveEditor()!;

      editor.beginEditing();
      editor.setValue(typed);

      return editor;
    }

    it('should close the editor when the hold begins, and save the value once', async() => {
      const editor = openHeavyEdit({}, '5');
      const afterChange = jest.fn();
      const closed = jest.fn();
      const released = nextRelease();

      hot.addHook('afterChange', afterChange);
      editor.finishEditing(false, false, closed);

      expect(hot.isOnHold()).toBe(true);
      expect(editor.isOpened()).toBe(false);
      expect(editor.isWaiting()).toBe(true);
      expect(hot.getDataAtCell(0, 0)).toBe(1);
      expect(afterChange).not.toHaveBeenCalled();
      expect(closed).not.toHaveBeenCalled();
      expect(hot.rootElement.contains(document.activeElement)).toBe(true);
      expect(document.activeElement).not.toBe(editor.TEXTAREA);

      await released;

      expect(hot.getSourceDataAtCell(0, 0)).toBe('5');
      expect(afterChange.mock.calls.filter(([, source]) => source === 'edit')).toHaveLength(1);
      expect(closed).toHaveBeenCalledTimes(1);
      expect(closed).toHaveBeenCalledWith(true);
      expect(editor.isOpened()).toBe(false);
      expect(editor.isWaiting()).toBe(false);
    });

    it('should open the editor again with the typed text when the validator rejects the value', async() => {
      const editor = openHeavyEdit({
        allowInvalid: false,
        validator(value: unknown, callback: (valid: boolean) => void) {
          callback(value !== 'bad');
        },
      }, 'bad');
      const closed = jest.fn();
      const released = nextRelease();

      editor.finishEditing(false, false, closed);

      expect(editor.isOpened()).toBe(false);

      await released;

      expect(hot.getSourceDataAtCell(0, 0)).toBe(1);
      expect(editor.isOpened()).toBe(true);
      expect(editor.isWaiting()).toBe(false);
      expect(editor.getValue()).toBe('bad');
      expect(closed).toHaveBeenCalledWith(false);
    });

    it('should save at once, with the close callback run, while the grid is on hold already', () => {
      const editor = openHeavyEdit({}, '5');
      const release = hot.hold();
      const closed = jest.fn();

      editor.finishEditing(false, false, closed);

      expect(hot.getSourceDataAtCell(0, 0)).toBe('5');
      expect(closed).toHaveBeenCalledWith(true);
      expect(editor.isWaiting()).toBe(false);

      release();
    });
  });

  describe('Comments', () => {
    it('should make the comment editor read-only for the time of a hold', () => {
      createGrid({ comments: true });

      const plugin = hot.getPlugin('comments');

      hot.selectCell(0, 0);
      plugin.showAtCell(0, 0);

      const input = plugin.getEditorInputElement() as HTMLTextAreaElement;

      expect(input.readOnly).toBe(false);

      const release = hot.hold();

      expect(input.readOnly).toBe(true);

      release();

      expect(input.readOnly).toBe(false);
    });
  });
});
