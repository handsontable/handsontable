import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges, NestedRows } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerPlugin(NestedRows);

// NestedRows inserts, removes and moves rows by rewriting its tree, without the index mapper hooks the pending
// values and flags follow, and it ignores a `beforeRemoveRow` veto. So the two never run together.
describe('PendingChanges with NestedRows', () => {
  const grids = [];
  const track = (grid) => {
    grids.push(grid);

    return grid;
  };
  let container;
  let warn;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    grids.forEach(grid => !grid.isDestroyed && grid.destroy());
    grids.length = 0;
    warn.mockRestore();
    container.remove();
  });

  function createGrid(settings = {}) {
    return track(new Handsontable(container, {
      data: [{ name: 'p', __children: [{ name: 'c1' }, { name: 'c2' }] }, { name: 'q' }],
      columns: [{ data: 'name' }],
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    }));
  }

  it('does not enable at init while nestedRows is on, and warns', () => {
    const data = [{ name: 'p', __children: [{ name: 'c1' }] }, { name: 'q' }];
    const hot = createGrid({ data, pendingChanges: true, nestedRows: true });
    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.enabled).toBe(false);
    expect(hot.getPlugin('nestedRows').enabled).toBe(true);
    expect(warn.mock.calls.some(args => /pendingChanges/i.test(args.join(' ')) && /nestedRows/.test(args.join(' '))))
      .toBe(true);

    // Edits and removals go straight to the data.
    hot.setDataAtCell(2, 0, 'Q');
    hot.alter('remove_row', 0, 1);

    expect(data).toEqual([{ name: 'Q' }]);
    expect(plugin.hasChanges()).toBe(false);
  });

  it('is disabled when nestedRows is turned on later, dropping its pending changes', () => {
    const hot = createGrid({ pendingChanges: true });
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(1, 0, 'Q');

    expect(plugin.enabled).toBe(true);

    hot.updateSettings({ nestedRows: true });

    expect(plugin.enabled).toBe(false);
    expect(plugin.hasChanges()).toBe(false);
    expect(hot._getValueOverlay()).toBe(null);
  });

  it('stays disabled when it is turned on while nestedRows is on', () => {
    const hot = createGrid({ nestedRows: true });

    hot.updateSettings({ pendingChanges: true });

    expect(hot.getPlugin('pendingChanges').enabled).toBe(false);
    expect(hot._getValueOverlay()).toBe(null);
  });

  it('enables again once nestedRows is turned off', () => {
    const hot = createGrid({ pendingChanges: true });

    hot.updateSettings({ nestedRows: true });
    hot.updateSettings({ nestedRows: false, pendingChanges: true });

    expect(hot.getPlugin('pendingChanges').enabled).toBe(true);
  });
});
