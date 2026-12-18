import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges editing', () => {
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
      data: [['a', 'b'], ['c', 'd']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    }));
  }

  it('shows the pending value and keeps the source data unchanged', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const hot = createGrid({ data });

    hot.setDataAtCell(0, 1, 'B!');

    expect(hot.getDataAtCell(0, 1)).toBe('B!');
    expect(data[0][1]).toBe('b');

    hot.destroy();
  });

  it('holds afterChange back and fires afterStartChanges once, on the first real edit', () => {
    const afterChange = jest.fn();
    const afterStartChanges = jest.fn();
    const hot = createGrid({ afterChange, afterStartChanges });

    afterChange.mockClear();

    expect(afterStartChanges).not.toHaveBeenCalled();

    hot.setDataAtCell(0, 0, 'x');
    hot.setDataAtCell(1, 1, 'y');

    expect(afterChange).not.toHaveBeenCalled();
    expect(afterStartChanges).toHaveBeenCalledTimes(1);

    hot.destroy();
  });

  it('fires afterStartChanges once when the first pending value of a session comes from setSourceDataAtCell()', () => {
    const afterStartChanges = jest.fn();
    const hot = createGrid({ afterStartChanges });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setSourceDataAtCell(0, 0, 'x');

    expect(plugin.hasChanges()).toBe(true);
    expect(afterStartChanges).toHaveBeenCalledTimes(1);

    hot.setDataAtCell(1, 1, 'y');
    hot.setSourceDataAtCell(1, 0, 'z');

    expect(afterStartChanges).toHaveBeenCalledTimes(1);

    hot.destroy();
  });

  it('fires afterStartChanges once the whole change set of the first edit is pending', () => {
    const seen = [];
    const hot = createGrid({
      afterStartChanges() {
        seen.push(this.getPlugin('pendingChanges').getChanges().cells.length);
      },
    });

    hot.setDataAtCell([[0, 0, 'x'], [0, 1, 'y'], [1, 0, 'z']]);

    expect(seen).toEqual([3]);

    hot.destroy();
  });

  it('fires afterStartChanges for a setSourceDataAtCell() call once its every write is pending', () => {
    const seen = [];
    const hot = createGrid({
      afterStartChanges() {
        seen.push(this.getPlugin('pendingChanges').getChanges().cells.length);
      },
    });

    hot.setSourceDataAtCell([[0, 0, 'x'], [1, 1, 'y']]);

    expect(seen).toEqual([2]);

    hot.destroy();
  });

  it('does not fire afterStartChanges for setSourceDataAtCell() that writes the value the cell holds', () => {
    const afterStartChanges = jest.fn();
    const hot = createGrid({ afterStartChanges });

    hot.setSourceDataAtCell(0, 0, 'a');

    expect(afterStartChanges).not.toHaveBeenCalled();

    hot.destroy();
  });

  it('does not fire afterStartChanges for an edit that writes the value the cell holds', () => {
    const afterStartChanges = jest.fn();
    const hot = createGrid({ afterStartChanges });

    hot.setDataAtCell(0, 0, 'a');

    expect(afterStartChanges).not.toHaveBeenCalled();

    hot.destroy();
  });

  it('still runs beforeChange per edit, and an edit it cancels stays out of the pending layer', () => {
    const data = [['a', 'b'], ['c', 'd']];
    const beforeChange = jest.fn((changes) => {
      changes[0] = null;
    });
    const afterStartChanges = jest.fn();
    const hot = createGrid({ data, beforeChange, afterStartChanges });

    hot.setDataAtCell(0, 0, 'x');

    expect(beforeChange).toHaveBeenCalledTimes(1);
    expect(hot.getDataAtCell(0, 0)).toBe('a');
    expect(data[0][0]).toBe('a');
    expect(afterStartChanges).not.toHaveBeenCalled();

    hot.destroy();
  });

  it('keeps a pending value on its record when the rows are reordered', () => {
    const hot = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    hot.rowIndexMapper.setIndexesSequence([1, 0]);
    hot.render();

    expect(hot.getDataAtCell(1, 0)).toBe('x');
    expect(hot.getDataAtCell(0, 0)).toBe('c');

    hot.destroy();
  });

  it('writes straight to the source while autoStart is false and no session is open, and fires afterChange', () => {
    const data = [['a']];
    const afterChange = jest.fn();
    const afterStartChanges = jest.fn();
    const hot = createGrid({ data, afterChange, afterStartChanges, pendingChanges: { autoStart: false } });

    afterChange.mockClear();
    hot.setDataAtCell(0, 0, 'x');

    expect(data[0][0]).toBe('x');
    expect(afterChange).toHaveBeenCalledTimes(1);
    expect(afterChange).toHaveBeenCalledWith([[0, 0, 'a', 'x']], 'edit');
    expect(afterStartChanges).not.toHaveBeenCalled();

    hot.destroy();
  });

  it('holds the edits of object data by property', () => {
    const data = [{ id: 1, name: 'Ann' }];
    const afterChange = jest.fn();
    const hot = createGrid({ data, columns: [{ data: 'id' }, { data: 'name' }], afterChange });

    afterChange.mockClear();
    hot.setDataAtCell(0, 1, 'Annie');

    expect(hot.getDataAtCell(0, 1)).toBe('Annie');
    expect(hot.getDataAtRowProp(0, 'name')).toBe('Annie');
    expect(data[0].name).toBe('Ann');
    expect(afterChange).not.toHaveBeenCalled();

    hot.destroy();
  });
});
