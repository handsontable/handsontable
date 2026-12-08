import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { registerAllCellTypes } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerAllCellTypes();

const BYPASS = 'pendingChanges.bypass';

// Marek's decision (2026-12-08): a bypass write to a cell that holds a pending value writes the data source,
// and the written value becomes the cell's committed value. The grid keeps showing the user's value.
describe('PendingChanges bypass write to a pending cell', () => {
  let container;
  let hot;
  let data;
  let afterChange;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  function createGrid({ data: customData, ...settings } = {}) {
    data = customData ?? [['a', 'b'], ['c', 'd']];
    afterChange = jest.fn();
    hot = new Handsontable(container, {
      data, afterChange, pendingChanges: true, licenseKey: TEST_LICENSE_KEY, ...settings,
    });
    afterChange.mockClear();

    return hot.getPlugin('pendingChanges');
  }

  it('leaves a cell with no pending value a plain pass-through write', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'server', BYPASS);

    expect(data[0][0]).toBe('server');
    expect(plugin.hasChanges()).toBe(false);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'server']], BYPASS);
  });

  it.each([
    ['setDataAtCell', (grid, value) => grid.setDataAtCell(0, 0, value, BYPASS)],
    ['setSourceDataAtCell', (grid, value) => grid.setSourceDataAtCell(0, 0, value, BYPASS)],
  ])('%s: writes the source, keeps showing the pending value and reports the new committed value', (
    name, write,
  ) => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'user');
    write(hot, 'server');

    expect(data[0][0]).toBe('server');
    expect(hot.getDataAtCell(0, 0)).toBe('user');
    expect(plugin.getCommittedDataAtCell(0, 0)).toBe('server');
    expect(plugin.getChanges().cells).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 'server', newValue: 'user', valid: true },
    ]);
  });

  it('discard() returns to the server value', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'user');
    hot.setDataAtCell(0, 0, 'server', BYPASS);

    expect(plugin.discard()).toBe(true);
    expect(hot.getDataAtCell(0, 0)).toBe('server');
    expect(data[0][0]).toBe('server');
  });

  it('commit() writes the user value and reports it from the server value', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'user');
    hot.setDataAtCell(0, 0, 'server', BYPASS);
    afterChange.mockClear();

    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe('user');
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'server', 'user']], 'pendingChanges.commit');
  });

  it('drops the pending entry when the server value equals it', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'user');
    hot.setDataAtCell(0, 0, 'user', BYPASS);

    expect(data[0][0]).toBe('user');
    expect(plugin.hasChanges()).toBe(false);
    expect(plugin.isCellChanged(0, 0)).toBe(false);
  });

  it('fires afterChange for the bypass write at once, with the displayed value as the old value', () => {
    createGrid();

    hot.setDataAtCell(0, 0, 'user');
    hot.setDataAtCell(0, 0, 'server', BYPASS);

    // `setDataAtCell()` reads the old value through the pending layer (documented in AGENTS.md).
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'user', 'server']], BYPASS);
  });

  it('reports a setSourceDataAtCell() bypass write through afterSetSourceDataAtCell, as without the plugin', () => {
    const afterSetSourceDataAtCell = jest.fn();

    createGrid({ afterSetSourceDataAtCell });
    hot.setDataAtCell(0, 0, 'user');
    hot.setSourceDataAtCell(0, 0, 'server', BYPASS);

    // `setSourceDataAtCell()` never fires `afterChange`, with or without a session.
    expect(afterChange).not.toHaveBeenCalled();
    expect(afterSetSourceDataAtCell).toHaveBeenCalledWith([[0, 0, 'user', 'server']], BYPASS);
  });

  it('leaves the committed value of a pending cell alone for the other pass-through sources', () => {
    const plugin = createGrid();

    hot.setDataAtCell(0, 0, 'user');
    hot.setDataAtCell(0, 0, 'summary', 'ColumnSummary.set');

    expect(data[0][0]).toBe('summary');
    expect(plugin.getChanges().cells).toEqual([
      { physicalRow: 0, prop: 0, oldValue: 'a', newValue: 'user', valid: true },
    ]);
  });

  it('keeps the other pending cells of the session', () => {
    const plugin = createGrid();

    hot.setDataAtCell([[0, 0, 'user'], [1, 1, 'other']]);
    hot.setDataAtCell(0, 0, 'server', BYPASS);

    expect(plugin.getChanges().cells.map(({ newValue }) => newValue)).toEqual(['user', 'other']);
  });

  it('repaints the crossed-out committed value under renderMode: onChange', () => {
    createGrid({ renderMode: 'onChange', pendingChanges: { showPrevious: true } });

    hot.setDataAtCell(0, 0, 'user');

    expect(hot.getCell(0, 0).querySelector('del.htPendingPrevious').textContent).toBe('a');

    hot.setSourceDataAtCell(0, 0, 'server', BYPASS);
    hot.render();

    expect(hot.getCell(0, 0).querySelector('del.htPendingPrevious').textContent).toBe('server');
    expect(hot.getCell(0, 0).classList.contains('htPendingCell')).toBe(true);
  });

  it('takes the decoration off an entry the equal value dropped, under renderMode: onChange', () => {
    createGrid({ renderMode: 'onChange' });

    hot.setDataAtCell(0, 0, 'user');
    hot.setSourceDataAtCell(0, 0, 'user', BYPASS);
    hot.render();

    expect(hot.getCell(0, 0).classList.contains('htPendingCell')).toBe(false);
  });

  describe('validity', () => {
    const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

    function createValidatedGrid(settings = {}) {
      return createGrid({
        data: [[1, 'b']],
        columns: [{ validator: (value, callback) => callback(typeof value === 'number') }, {}],
        ...settings,
      });
    }

    it('keeps an invalid pending value invalid through a valid server value', async() => {
      const plugin = createValidatedGrid();

      hot.setDataAtCell(0, 0, 'user');
      await nextTask();
      hot.setDataAtCell(0, 0, 7, BYPASS);
      await nextTask();

      expect(plugin.getChanges().cells).toEqual([
        { physicalRow: 0, prop: 0, oldValue: 7, newValue: 'user', valid: false },
      ]);
      expect(plugin.commit()).toBe(false);
    });

    it('keeps a valid pending value valid through an invalid server value', async() => {
      const plugin = createValidatedGrid();

      hot.setDataAtCell(0, 0, 5);
      await nextTask();
      hot.setDataAtCell(0, 0, 'bad server value', BYPASS);
      await nextTask();

      expect(plugin.getChanges().cells[0].valid).toBe(true);
      expect(plugin.commit()).toBe(true);
    });

    it('counts the revalidation as a validation in flight until it answers', async() => {
      const plugin = createValidatedGrid();

      hot.setDataAtCell(0, 0, 5);
      await nextTask();
      hot.setSourceDataAtCell(0, 0, 9, BYPASS);

      expect(plugin.hasPendingValidations()).toBe(true);

      await nextTask();

      expect(plugin.hasPendingValidations()).toBe(false);
    });

    it('lets a commitAsync() wait for the revalidation', async() => {
      const plugin = createValidatedGrid();

      hot.setDataAtCell(0, 0, 'user');
      await nextTask();
      hot.setSourceDataAtCell(0, 0, 9, BYPASS);

      // The source write ran no validator, and the meta still says the pending value is invalid; the
      // promise must answer from the revalidation, which agrees.
      await expect(plugin.commitAsync()).resolves.toBe(false);
    });

    it('stops counting a revalidation a loadData() dropped', async() => {
      const plugin = createValidatedGrid();

      hot.setDataAtCell(0, 0, 5);
      await nextTask();
      hot.setSourceDataAtCell(0, 0, 9, BYPASS);
      hot.loadData([[1, 'b']]);

      expect(plugin.hasPendingValidations()).toBe(false);
    });

    it('lets a commitAsync() go on when the cell it revalidates stopped being pending', async() => {
      const plugin = createValidatedGrid();

      hot.setDataAtCell([[0, 0, 5], [0, 1, 'x']]);
      await nextTask();
      // The first server write queues a revalidation; the second equals the pending value and drops the
      // entry before the revalidation runs, so it ends without calling the validator.
      hot.setSourceDataAtCell(0, 0, 9, BYPASS);
      hot.setSourceDataAtCell(0, 0, 5, BYPASS);

      const result = plugin.commitAsync();
      const settled = jest.fn();

      result.then(settled);
      await nextTask();

      expect(settled).toHaveBeenCalledWith(true);
      expect(data[0]).toEqual([5, 'x']);
    });

    it('validates nothing when the server value drops the entry', async() => {
      const validator = jest.fn((value, callback) => callback(true));
      const plugin = createGrid({ data: [[1]], columns: [{ validator }] });

      hot.setDataAtCell(0, 0, 5);
      await nextTask();
      validator.mockClear();
      hot.setSourceDataAtCell(0, 0, 5, BYPASS);
      await nextTask();

      expect(validator).not.toHaveBeenCalled();
      expect(plugin.hasChanges()).toBe(false);
    });

    it('keeps the pending value valid when the validator refuses the server value under allowInvalid: false', async() => {
      const plugin = createValidatedGrid({ allowInvalid: false });

      hot.setDataAtCell(0, 0, 5);
      await nextTask();
      hot.setDataAtCell(0, 0, 'bad server value', BYPASS);
      await nextTask();

      expect(data[0][0]).toBe(1);
      expect(plugin.getChanges().cells[0].valid).toBe(true);
    });
  });
});
