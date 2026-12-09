import React from 'react';
import { act } from '@testing-library/react';
import { registerAllModules } from 'handsontable/registry';
import { HotTable } from '../src/hotTable';
import { HotTableRef } from '../src/types';
import { mountComponent, sleep } from './_helpers';
import { TEST_LICENSE_KEY } from './licenseKey';

registerAllModules();

/**
 * Builds the inventory rows. Every call returns a new array, as a component that builds its data during
 * render does.
 *
 * @returns {Array<Array<string|number>>}
 */
function createInventory() {
  return [['Desk lamp', 12], ['Monitor stand', 4]];
}

/**
 * Mounts a parent component that re-renders on demand. The grid gets a new `pendingChanges` object on every
 * render, as a component that writes the option inline does, and, with `newDataOnRender`, a new data array too.
 *
 * @param {object} options The options.
 * @param {boolean} [options.newDataOnRender] Whether the parent builds a new data array on every render.
 * @param {object} [options.hooks] The hook props.
 * @returns {object}
 */
function mountGrid({
  newDataOnRender = false,
  hooks = {},
}: { newDataOnRender?: boolean, hooks?: Record<string, jest.Mock> } = {}) {
  const hotTableRef = React.createRef<HotTableRef>();
  const stableData = createInventory();
  const api = { rerender: () => {} };
  const Parent = () => {
    const [renderCount, setRenderCount] = React.useState(0);

    api.rerender = () => setRenderCount(renderCount + 1);

    return (
      <HotTable
        ref={hotTableRef}
        licenseKey={TEST_LICENSE_KEY}
        data={newDataOnRender ? createInventory() : stableData}
        colHeaders={['Product', 'In stock']}
        pendingChanges={{ showPrevious: true }}
        height={200}
        autoRowSize={false}
        autoColumnSize={false}
        {...hooks}
      />
    );
  };

  mountComponent(<Parent />);

  const hot = hotTableRef.current!.hotInstance!;

  return { api, hot, plugin: hot.getPlugin('pendingChanges'), stableData };
}

describe('`pendingChanges` prop', () => {
  it('should keep the pending changes when the parent re-renders with the same data array', async() => {
    const { api, hot, plugin, stableData } = mountGrid();

    hot.setDataAtCell(0, 0, 'Reading lamp');

    await act(async() => {
      api.rerender();
      await sleep(50);
    });

    expect(plugin.getChanges().cells).toEqual([
      expect.objectContaining({ physicalRow: 0, oldValue: 'Desk lamp', newValue: 'Reading lamp' }),
    ]);
    expect(hot.getDataAtCell(0, 0)).toBe('Reading lamp');
    // The data source is written on commit only.
    expect(stableData[0][0]).toBe('Desk lamp');
    expect(plugin.getCommittedDataAtCell(0, 0)).toBe('Desk lamp');
  });

  it('should drop the pending changes when the parent re-renders with a new data array', async() => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { api, hot, plugin } = mountGrid({ newDataOnRender: true });

    hot.setDataAtCell(0, 0, 'Reading lamp');

    expect(plugin.hasChanges()).toBe(true);

    await act(async() => {
      api.rerender();
      await sleep(50);
    });

    // A new array is other data: the session ends, as `updateData()` with another array does in core.
    expect(plugin.hasChanges()).toBe(false);
    expect(hot.getDataAtCell(0, 0)).toBe('Desk lamp');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('PendingChanges'));

    warn.mockRestore();
  });

  it('should call the hook props, and `afterChange` only on commit', async() => {
    const hooks = {
      afterChange: jest.fn(),
      afterStartChanges: jest.fn(),
      beforeCommitChanges: jest.fn(),
      afterCommitChanges: jest.fn(),
      beforeDiscardChanges: jest.fn(),
      afterDiscardChanges: jest.fn(),
    };
    const { api, hot, plugin } = mountGrid({ hooks });
    const changeCalls = () => hooks.afterChange.mock.calls
      .filter(([changes]) => changes !== null)
      .map(([changes, source]) => [changes, source]);

    hooks.afterChange.mockClear();
    hot.setDataAtCell(0, 0, 'Reading lamp');

    expect(hooks.afterStartChanges).toHaveBeenCalledTimes(1);
    expect(hooks.afterChange).not.toHaveBeenCalled();

    // A re-render between the edit and the commit changes nothing.
    await act(async() => {
      api.rerender();
      await sleep(50);
    });

    expect(plugin.commit()).toBe(true);
    expect(hooks.beforeCommitChanges).toHaveBeenCalledTimes(1);
    expect(hooks.afterCommitChanges).toHaveBeenCalledTimes(1);
    // The wrapper forwards `data` on every render, and core reports that load as `afterChange(null,
    // 'updateData')`. Only the commit reports cell changes.
    expect(changeCalls()).toEqual([
      [[[0, 0, 'Desk lamp', 'Reading lamp']], 'pendingChanges.commit'],
    ]);

    hot.setDataAtCell(1, 0, 'Laptop stand');

    expect(plugin.discard()).toBe(true);
    expect(hooks.beforeDiscardChanges).toHaveBeenCalledTimes(1);
    expect(hooks.afterDiscardChanges).toHaveBeenCalledTimes(1);
    expect(changeCalls()).toHaveLength(1);
    expect(hot.getDataAtCell(1, 0)).toBe('Monitor stand');
  });
});
