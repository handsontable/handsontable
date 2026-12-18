import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, Filters } from 'handsontable/plugins';
import { registerCellType, CheckboxCellType } from 'handsontable/cellTypes';
import { DropdownMenu } from 'handsontable/plugins/dropdownMenu';
import { HiddenRows } from 'handsontable/plugins/hiddenRows';
import { AutoColumnSize } from 'handsontable/plugins/autoColumnSize';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(CheckboxCellType);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(HiddenRows);
registerPlugin(PendingChanges);
registerPlugin(Filters);

describe('PendingChanges commit when a listener throws after the flush starts', () => {
  const grids = [];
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
    const grid = new Handsontable(container, {
      data: [['a'], ['b'], ['c']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    grids.push(grid);

    return grid;
  }

  function throwOnce(source) {
    let thrown = false;

    return (...args) => {
      if (!thrown && (source === undefined || args.includes(source))) {
        thrown = true;
        throw new Error('listener failed');
      }
    };
  }

  function expectCommitClosed(hot, data, calls) {
    const plugin = hot.getPlugin('pendingChanges');

    expect(data[0][0]).toBe('A');
    expect(plugin.getChanges().cells).toEqual([]);
    expect(calls).toContain('afterChange');
    expect(calls).toContain('afterCommitChanges');

    plugin.discard();

    expect(data[0][0]).toBe('A');
    expect(hot.getDataAtCell(0, 0)).toBe('A');

    // The next session commits as usual.
    hot.setDataAtCell(0, 0, 'Z');

    expect(data[0][0]).toBe('A');
    expect(plugin.commit()).toBe(true);
    expect(data[0][0]).toBe('Z');
  }

  it.each([
    ['beforeRemoveRow', 'pendingChanges.commit'],
    ['afterRemoveRow', 'pendingChanges.commit'],
  ])('finishes the commit and rethrows when %s throws', (hookName, source) => {
    const data = [['a'], ['b'], ['c']];
    const calls = [];
    const hot = createGrid({
      data,
      [hookName]: throwOnce(source),
      afterChange: (changes, changeSource) => {
        if (changeSource === 'pendingChanges.commit') {
          calls.push('afterChange');
        }
      },
      afterCommitChanges: () => calls.push('afterCommitChanges'),
    });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'A');
    hot.alter('remove_row', 2, 1);

    expect(() => plugin.commit()).toThrow('listener failed');
    expectCommitClosed(hot, data, calls);
  });

  it('finishes the commit and rethrows when a column accessor throws during the flush', () => {
    const data = [{ v: 'a' }, { v: 'b' }, { v: 'c' }];
    const calls = [];
    let armed = false;
    const hot = createGrid({
      data,
      columns: [{
        data(row, value) {
          if (value === undefined) {
            return row.v;
          }

          if (armed && row === data[1]) {
            armed = false;
            throw new Error('listener failed');
          }

          row.v = value;
        },
      }],
      afterChange: (changes, changeSource) => {
        if (changeSource === 'pendingChanges.commit') {
          calls.push('afterChange');
        }
      },
      afterCommitChanges: () => calls.push('afterCommitChanges'),
    });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'A');
    hot.setDataAtCell(1, 0, 'B');
    armed = true;

    expect(() => plugin.commit()).toThrow('listener failed');
    // The other cell is flushed, the one whose write failed keeps its committed value.
    expect(data[0].v).toBe('A');
    expect(data[1].v).toBe('b');
    expect(plugin.getChanges().cells).toEqual([]);
    expect(calls).toEqual(['afterChange', 'afterCommitChanges']);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('finishes the commit and rethrows when a listener of the re-filter throws', () => {
    const data = [['a'], ['b'], ['c']];
    const calls = [];
    const hot = createGrid({
      data,
      filters: true,
      afterChange: (changes, changeSource) => {
        if (changeSource === 'pendingChanges.commit') {
          calls.push('afterChange');
        }
      },
      afterCommitChanges: () => calls.push('afterCommitChanges'),
    });
    const plugin = hot.getPlugin('pendingChanges');
    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'neq', ['zzz']);
    filters.filter();
    hot.addHook('afterFilter', throwOnce());
    hot.setDataAtCell(0, 0, 'A');

    expect(() => plugin.commit()).toThrow('listener failed');
    expectCommitClosed(hot, data, calls);
    expect(plugin.hasChanges()).toBe(false);
  });
});
