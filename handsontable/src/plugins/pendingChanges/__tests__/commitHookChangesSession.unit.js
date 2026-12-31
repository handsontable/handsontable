import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { registerCellType, NumericCellType } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(NumericCellType);
registerPlugin(PendingChanges);

describe('PendingChanges commit when a beforeCommitChanges listener acts on the session', () => {
  let container;
  let hot;
  let warnSpy;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    hot?.destroy();
    hot = undefined;
    container.remove();
    warnSpy.mockRestore();
  });

  function createGrid(data, settings = {}) {
    hot = new Handsontable(container, {
      data,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot.getPlugin('pendingChanges');
  }

  it('refuses a discard() made in the hook, and commits', () => {
    const data = [['a', 'b']];
    const committed = [];
    let discarded;
    const plugin = createGrid(data, {
      beforeCommitChanges() {
        discarded = plugin.discard();
      },
      afterCommitChanges(changeSet) {
        committed.push(changeSet.cells.map(({ newValue }) => newValue));
      },
    });

    hot.setDataAtCell(0, 0, 'X');

    expect(plugin.commit()).toBe(true);
    expect(discarded).toBe(false);
    expect(data[0][0]).toBe('X');
    expect(committed).toEqual([['X']]);
    expect(plugin.hasChanges()).toBe(false);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('beforeCommitChanges'));
  });

  it('refuses a nested commit() made in the hook, so the events fire once', () => {
    const data = [['a', 'b']];
    const calls = [];
    let nested;
    const plugin = createGrid(data, {
      beforeCommitChanges() {
        calls.push('beforeCommitChanges');
        nested = plugin.commit();
      },
      afterChange(changes, source) {
        if (source === 'pendingChanges.commit') {
          calls.push('afterChange');
        }
      },
      afterCommitChanges() {
        calls.push('afterCommitChanges');
      },
    });

    hot.setDataAtCell(0, 0, 'X');

    expect(plugin.commit()).toBe(true);
    expect(nested).toBe(false);
    expect(calls).toEqual(['beforeCommitChanges', 'afterChange', 'afterCommitChanges']);
    expect(data[0][0]).toBe('X');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('beforeCommitChanges'));
  });

  it('resolves a nested commitAsync() made in the hook to false', async() => {
    const data = [['a', 'b']];
    let nested;
    const afterCommitChanges = jest.fn();
    const plugin = createGrid(data, {
      beforeCommitChanges() {
        nested = plugin.commitAsync();
      },
      afterCommitChanges,
    });

    hot.setDataAtCell(0, 0, 'X');

    expect(plugin.commit()).toBe(true);
    await expect(nested).resolves.toBe(false);
    expect(afterCommitChanges).toHaveBeenCalledTimes(1);
  });

  it('commits a cell written in the hook and reports it in afterChange and afterCommitChanges', () => {
    const data = [['a', 'b']];
    const changes = [];
    let committedSet;
    const plugin = createGrid(data, {
      beforeCommitChanges() {
        hot.setDataAtCell(0, 1, 'HOOK');
      },
      afterChange(tuples, source) {
        if (source === 'pendingChanges.commit') {
          changes.push(...tuples);
        }
      },
      afterCommitChanges(changeSet) {
        committedSet = changeSet;
      },
    });

    hot.setDataAtCell(0, 0, 'X');

    expect(plugin.commit()).toBe(true);
    expect(data).toEqual([['X', 'HOOK']]);
    expect(changes).toEqual([[0, 0, 'a', 'X'], [0, 1, 'b', 'HOOK']]);
    expect(committedSet.cells.map(({ newValue }) => newValue)).toEqual(['X', 'HOOK']);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('hands afterCommitChanges the same object the hook got when the hook changed nothing', () => {
    let before;
    let after;
    const plugin = createGrid([['a', 'b']], {
      beforeCommitChanges(changeSet) {
        before = changeSet;
      },
      afterCommitChanges(changeSet) {
        after = changeSet;
      },
    });

    hot.setDataAtCell(0, 0, 'X');
    plugin.commit();

    expect(after).toBe(before);
  });

  it('refuses the commit when the hook wrote an invalid value', async() => {
    const data = [[1, 'b']];
    const afterCommitChanges = jest.fn();
    const plugin = createGrid(data, {
      columns: [{ type: 'numeric' }, {}],
      beforeCommitChanges() {
        hot.setSourceDataAtCell(0, 0, 'not a number');
      },
      afterCommitChanges,
    });

    hot.setDataAtCell(0, 1, 'X');

    expect(plugin.commit()).toBe(false);
    expect(data).toEqual([[1, 'b']]);
    expect(afterCommitChanges).not.toHaveBeenCalled();
    expect(plugin.hasChanges()).toBe(true);

    // The value the hook wrote is validated like any other, and blocks the next commit too.
    await plugin.commitAsync();

    expect(data).toEqual([[1, 'b']]);
    expect(plugin.getChanges().cells.some(({ valid }) => !valid)).toBe(true);
  });

  it('returns false with no event when the hook reverted every change', () => {
    const data = [['a', 'b']];
    const afterCommitChanges = jest.fn();
    const afterChange = jest.fn();
    const plugin = createGrid(data, {
      beforeCommitChanges(changeSet) {
        plugin.discardCells(changeSet.cells);
      },
      afterCommitChanges,
    });

    hot.setDataAtCell(0, 0, 'X');
    hot.addHook('afterChange', afterChange);

    expect(plugin.commit()).toBe(false);
    expect(data).toEqual([['a', 'b']]);
    expect(afterChange).not.toHaveBeenCalled();
    expect(afterCommitChanges).not.toHaveBeenCalled();
    expect(plugin.hasChanges()).toBe(false);
  });

  it('commits again after a hook that threw', () => {
    const data = [['a', 'b']];
    let throws = true;
    const plugin = createGrid(data, {
      beforeCommitChanges() {
        if (throws) {
          throw new Error('listener failed');
        }
      },
    });

    hot.setDataAtCell(0, 0, 'X');

    expect(() => plugin.commit()).toThrow('listener failed');
    expect(data[0][0]).toBe('a');

    throws = false;

    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe('X');
  });
});
