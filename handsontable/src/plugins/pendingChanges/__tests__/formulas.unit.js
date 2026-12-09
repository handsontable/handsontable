import { createFormulasGrid, expectEngineToMatchGrid } from './formulasGrid';
import { waitUntil } from '../../../../test/helpers/common';

// With the Formulas plugin, the engine holds what the grid shows: formulas are calculated from the pending
// values while a session is open, and from the committed ones once it is discarded.
describe('PendingChanges with Formulas', () => {
  let grid;

  afterEach(() => {
    grid?.destroy();
    grid = null;
  });

  describe('a pending edit', () => {
    it('recalculates the dependents at once and leaves the data source alone', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expect(grid.hot.getDataAtCell(1, 2)).toBe(15);
      expect(grid.data[0]).toEqual([1, 2, '=A1+B1']);
      expectEngineToMatchGrid(grid);
    });

    it('lists the edited cell only, never a dependent', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.pending.getChanges().cells).toEqual([
        { physicalRow: 0, prop: 0, oldValue: 1, newValue: 5, valid: true },
      ]);
      expect(grid.pending.isCellChanged(0, 2)).toBe(false);
      expect(grid.pending.isCellChanged(1, 2)).toBe(false);
    });

    it('commits without writing the engine, and reports the edited cell only', () => {
      grid = createFormulasGrid();

      const afterChange = jest.fn();

      grid.hot.addHook('afterChange', afterChange);
      grid.hot.setDataAtCell(0, 0, 5);

      const setCellContents = jest.spyOn(grid.engine, 'setCellContents');
      const setSheetContent = jest.spyOn(grid.engine, 'setSheetContent');

      expect(grid.pending.commit()).toBe(true);

      expect(setCellContents).not.toHaveBeenCalled();
      expect(setSheetContent).not.toHaveBeenCalled();
      expect(afterChange).toHaveBeenCalledTimes(1);
      expect(afterChange).toHaveBeenCalledWith([[0, 0, 1, 5]], 'pendingChanges.commit');
      expect(grid.data[0]).toEqual([5, 2, '=A1+B1']);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
      expectEngineToMatchGrid(grid);
    });
  });

  describe('a formula as a pending value', () => {
    it('keeps the text pending and shows the result when typed into a plain cell', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 1, '=A1*20');

      expect(grid.hot.getDataAtCell(0, 1)).toBe(20);
      expect(grid.hot.getSourceDataAtCell(0, 1)).toBe('=A1*20');
      expect(grid.hot.getDataAtCell(0, 2)).toBe(21);
      expect(grid.data[0][1]).toBe(2);
      expect(grid.pending.getChanges().cells).toEqual([
        { physicalRow: 0, prop: 1, oldValue: 2, newValue: '=A1*20', valid: true },
      ]);
    });

    it('keeps an edited formula pending and commits its text', () => {
      grid = createFormulasGrid();

      grid.hot.setDataAtCell(0, 2, '=A1*10');

      expect(grid.hot.getDataAtCell(0, 2)).toBe(10);
      expect(grid.data[0][2]).toBe('=A1+B1');

      grid.pending.commit();

      expect(grid.data[0][2]).toBe('=A1*10');
      expectEngineToMatchGrid(grid);
    });
  });

  describe('discard()', () => {
    it('puts the engine back on the committed values', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.setDataAtCell(2, 1, 999);

      expect(grid.pending.discard()).toBe(true);

      expect(grid.hot.getData()).toEqual([[1, 2, 3], [10, 20, 11], [100, 200, 200]]);
      expect(grid.engineSheet()).toEqual([[1, 2, '=A1+B1'], [10, 20, '=SUM(A1:A2)'], [100, 200, '=A3*2']]);
      expectEngineToMatchGrid(grid);
    });

    it('takes a typed formula out of the engine and puts an edited one back', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 1, '=A1*20');
      grid.hot.setDataAtCell(0, 2, '=A1*10');

      grid.pending.discard();

      expect(grid.engineSheet()[0]).toEqual([1, 2, '=A1+B1']);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
    });

    it('leaves the engine alone when beforeDiscardChanges vetoes', () => {
      grid = createFormulasGrid({ beforeDiscardChanges: () => false });
      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.pending.discard()).toBe(false);

      expect(grid.engineValue(0, 0)).toBe(5);
      expect(grid.hot.getDataAtCell(0, 2)).toBe(7);
    });

    it('keeps a later commit of another cell from writing a discarded value', () => {
      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.pending.discard();
      grid.hot.setDataAtCell(1, 1, 21);
      grid.pending.commit();

      expect(grid.hot.getDataAtCell(0, 2)).toBe(3);
      expectEngineToMatchGrid(grid);
    });

    it('shows the listeners of afterDiscardChanges the values calculated from the committed ones', () => {
      const seen = [];

      grid = createFormulasGrid({
        afterDiscardChanges() {
          seen.push(this.getDataAtCell(0, 2), this.getDataAtCell(1, 2));
        },
      });
      grid.hot.setDataAtCell(0, 0, 5);
      grid.pending.discard();

      expect(seen).toEqual([3, 11]);
    });

    it('recalculates after the session is closed, so a listener of the recalculation reads one state', () => {
      const seen = [];

      grid = createFormulasGrid();
      grid.hot.setDataAtCell(0, 0, 5);
      grid.hot.addHook('afterFormulasValuesUpdate', () => {
        seen.push([grid.hot.getDataAtCell(0, 0), grid.hot.getDataAtCell(0, 2), grid.pending.hasChanges()]);
      });
      grid.pending.discard();

      expect(seen).toEqual([[1, 3, false]]);
    });

    it('validates a formula cell again by the value calculated from the committed ones', async() => {
      const validator = jest.fn((value, callback) => callback(value < 5));

      grid = createFormulasGrid({ columns: [{}, {}, { validator }] });
      grid.hot.setDataAtCell(0, 0, 5);
      await waitUntil(() => grid.hot.getCellMeta(0, 2).valid === false);
      validator.mockClear();

      grid.pending.discard();
      await waitUntil(() => grid.hot.getCellMeta(0, 2).valid === true);

      // C1 went from 7 back to 3.
      expect(validator.mock.calls.map(([value]) => value)).toContain(3);
    });

    it('works without the Formulas plugin', () => {
      grid = createFormulasGrid({ formulas: false });
      grid.hot.setDataAtCell(0, 0, 5);

      expect(grid.pending.discard()).toBe(true);
      expect(grid.hot.getDataAtCell(0, 0)).toBe(1);
    });
  });
});
