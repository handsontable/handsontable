import { nextTick, ref } from 'vue';
import { mount, config } from '@vue/test-utils';
import { registerAllModules } from 'handsontable/registry';
import HotTable from '../src/HotTable.vue';
import { TEST_LICENSE_KEY } from './licenseKey';

config.renderStubDefaultSlot = true;

registerAllModules();

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
});

/**
 * Builds the inventory rows. Every call returns a new array.
 *
 * @returns {Array<Array<string|number>>}
 */
function createInventory() {
  return [['Desk lamp', 12], ['Monitor stand', 4]];
}

describe('`pendingChanges` option', () => {
  it('should keep the pending changes when the `settings` prop changes and `data` stays the same array', async() => {
    const afterCommitChanges = jest.fn();
    const data = createInventory();
    const createSettings = (showPrevious: boolean) => ({
      data,
      pendingChanges: { showPrevious },
      afterCommitChanges,
    });
    const testWrapper = mount(HotTable, {
      props: { licenseKey: TEST_LICENSE_KEY, settings: createSettings(false) },
      attachTo: document.getElementById('app'),
    });
    const { hotInstance } = testWrapper.getComponent(HotTable).vm;
    const plugin = hotInstance.getPlugin('pendingChanges');

    hotInstance.setDataAtCell(0, 0, 'Reading lamp');
    await testWrapper.setProps({ settings: createSettings(true) });
    await nextTick();

    expect(plugin.getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 0, oldValue: 'Desk lamp', newValue: 'Reading lamp' }),
    ]);
    expect(data[0][0]).toBe('Desk lamp');
    expect(hotInstance.getCell(0, 0)?.querySelector('.htPendingPrevious')?.textContent).toBe('Desk lamp');

    expect(plugin.commit()).toBe(true);
    expect(afterCommitChanges).toHaveBeenCalledTimes(1);
    expect(data[0][0]).toBe('Reading lamp');

    testWrapper.unmount();
  });

  it('should keep the pending changes when a `pendingChanges` prop change re-renders the grid', async() => {
    const data = ref(createInventory());
    const showPrevious = ref(false);
    const App = {
      components: { HotTable },
      template: `
        <HotTable :licenseKey="licenseKey" :data="data" :pendingChanges="{ showPrevious }"></HotTable>
      `,
      setup: () => ({ data, showPrevious, licenseKey: TEST_LICENSE_KEY }),
    };
    const testWrapper = mount(App, { attachTo: document.getElementById('app') });
    const { hotInstance } = testWrapper.getComponent(HotTable).vm;
    const plugin = hotInstance.getPlugin('pendingChanges');

    const updateSettings = jest.spyOn(hotInstance, 'updateSettings');

    hotInstance.setDataAtCell(0, 0, 'Reading lamp');
    // A new `pendingChanges` object, built by the inline template literal, with the same `data` ref.
    showPrevious.value = true;
    await nextTick();

    // The wrapper sent the settings again, and the plugin kept the session.
    expect(updateSettings).toHaveBeenCalled();
    expect(plugin.getChanges().cells).toHaveLength(1);
    expect(hotInstance.getDataAtCell(0, 0)).toBe('Reading lamp');
    expect(hotInstance.getCell(0, 0)?.querySelector('.htPendingPrevious')?.textContent).toBe('Desk lamp');

    testWrapper.unmount();
  });

  it('should drop the pending changes when a new `data` array is assigned', async() => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const data = ref(createInventory());
    const App = {
      components: { HotTable },
      template: '<HotTable :licenseKey="licenseKey" :data="data" :pendingChanges="true"></HotTable>',
      setup: () => ({ data, licenseKey: TEST_LICENSE_KEY }),
    };
    const testWrapper = mount(App, { attachTo: document.getElementById('app') });
    const { hotInstance } = testWrapper.getComponent(HotTable).vm;
    const plugin = hotInstance.getPlugin('pendingChanges');

    hotInstance.setDataAtCell(0, 0, 'Reading lamp');
    data.value = createInventory();
    await nextTick();

    // A new array is other data: the session ends, as `updateData()` with another array does in core.
    expect(plugin.hasChanges()).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('PendingChanges'));

    warn.mockRestore();
    testWrapper.unmount();
  });

  it('should take `pendingChanges` and its hooks as props of their own', () => {
    const afterStartChanges = jest.fn();
    const afterChange = jest.fn();
    const afterDiscardChanges = jest.fn();
    const testWrapper = mount(HotTable, {
      props: {
        licenseKey: TEST_LICENSE_KEY,
        data: [['Desk lamp']],
        pendingChanges: true,
        afterStartChanges,
        afterChange,
        afterDiscardChanges,
      },
      attachTo: document.getElementById('app'),
    });
    const { hotInstance } = testWrapper.getComponent(HotTable).vm;
    const plugin = hotInstance.getPlugin('pendingChanges');

    afterChange.mockClear();
    hotInstance.setDataAtCell(0, 0, 'Reading lamp');

    expect(plugin.hasChanges()).toBe(true);
    expect(afterStartChanges).toHaveBeenCalledTimes(1);
    expect(afterChange).not.toHaveBeenCalled();

    expect(plugin.discard()).toBe(true);
    expect(afterDiscardChanges).toHaveBeenCalledTimes(1);
    expect(afterChange).not.toHaveBeenCalled();
    expect(hotInstance.getDataAtCell(0, 0)).toBe('Desk lamp');

    testWrapper.unmount();
  });
});
