import { createFormulasGrid, expectEngineToMatchGrid } from './formulasGrid';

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
});
