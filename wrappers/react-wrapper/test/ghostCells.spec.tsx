import React, { useContext, useEffect, useState } from 'react';
import { act } from '@testing-library/react';
import { registerAllModules } from 'handsontable/registry';
import { HotTable } from '../src/hotTable';
import { HotRendererProps, HotTableRef } from '../src/types';
import { createSpreadsheetData, mockElementDimensions, mountComponentWithRef, sleep } from './_helpers';
import { TEST_LICENSE_KEY } from './licenseKey';

registerAllModules();

// What a component rendered into the measured cells did, by the cell it was in.
let measured: { mounted: string[], unmounted: string[] };

// Tells whether an element is in the table the grid measures its cells in.
const isInGhostTable = (element: Element | null) => !!element?.closest('[ghost-table]');

const LabelContext = React.createContext('');

function Badge({ row, col, value }: HotRendererProps) {
  const label = useContext(LabelContext);
  const element = React.useRef<HTMLElement>(null);

  useEffect(() => {
    const isMeasured = isInGhostTable(element.current);

    if (isMeasured) {
      measured.mounted.push(`${row}-${col}`);
    }

    return () => {
      if (isMeasured) {
        measured.unmounted.push(`${row}-${col}`);
      }
    };
  }, []);

  return <b ref={element} id={`id-${row}-${col}`}>{label}{value}</b>;
}

// Mounts a grid and waits for its measurements.
async function mountGrid(props: Record<string, unknown> = {}, strictMode = false) {
  const ref = mountComponentWithRef<HotTableRef>((
    <HotTable licenseKey={TEST_LICENSE_KEY}
      data={createSpreadsheetData(3, 2)}
      width={300}
      height={300}
      autoColumnSize={true}
      renderer={Badge}
      init={function() {
        mockElementDimensions(this.rootElement, 300, 300);
      }}
      {...props}/>
  ), strictMode);

  await act(() => sleep());

  return ref.hotInstance!;
}

describe('Component renderers in the cells the auto-size plugins measure', () => {
  beforeEach(() => {
    measured = { mounted: [], unmounted: [] };
    // jsdom has no layout, and the grid measures nothing while it is hidden.
    jest.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function(this: HTMLElement) {
      return this.parentElement;
    });
    jest.spyOn(console, 'error');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should render each measured component once, and unmount it', async() => {
    await mountGrid();

    expect(measured.mounted.length).toBeGreaterThan(0);
    expect(new Set(measured.mounted).size).toBe(measured.mounted.length);
    expect(measured.unmounted.sort()).toEqual(measured.mounted.sort());
    expect(console.error).not.toHaveBeenCalled();
  });

  it('should put all the measured cells in one form, and remove it after', async() => {
    const createElement = jest.spyOn(document, 'createElement');

    await mountGrid({ data: createSpreadsheetData(30, 2) });

    const mountedCells = measured.mounted.length;
    const createdForms = createElement.mock.calls.filter(([name]) => name === 'form').length;

    expect(mountedCells).toBeGreaterThan(2);
    expect(createdForms).toBe(1);
    expect(document.querySelectorAll('form').length).toBe(0);
  });

  it('should render nothing in the measured cells while both plugins are off', async() => {
    await mountGrid({ autoColumnSize: false, autoRowSize: false });

    expect(measured.mounted).toEqual([]);
  });

  it('should mount nothing again for a render that changes nothing', async() => {
    const hot = await mountGrid();

    measured.mounted = [];
    await act(async() => {
      hot.render();
      await sleep();
    });

    expect(measured.mounted).toEqual([]);
  });

  it('should render only the component whose value changed', async() => {
    const hot = await mountGrid();

    measured.mounted = [];
    await act(async() => {
      hot.setDataAtCell(1, 0, 'changed');
      await sleep();
    });

    expect(measured.mounted).toEqual(['1-0']);
  });

  it('should mount nothing again for an equal object, and mount again for an object changed in place', async() => {
    const ObjectBadge = (props: HotRendererProps) => <Badge {...props} value={props.value?.text}/>;
    const data = [[{ text: 'a' }], [{ text: 'b' }]];
    const hot = await mountGrid({ data, renderer: ObjectBadge });

    measured.mounted = [];
    await act(async() => {
      hot.updateData([[{ text: 'a' }], [{ text: 'b' }]]);
      await sleep();
    });

    expect(measured.mounted).toEqual([]);

    await act(async() => {
      (hot.getSourceDataAtCell(1, 0) as { text: string }).text = 'changed';
      hot.getPlugin('autoColumnSize').recalculateAllColumnsWidth();
      await sleep();
    });

    expect(measured.mounted).toContain('1-0');
  });

  it('should not leave a second element with the id of a cell on screen', async() => {
    const hot = await mountGrid();

    let duplicates: Element[] = [];
    const measure = hot.getPlugin('autoColumnSize').ghostTable.getWidths;

    // The copies are in the document only while the grid reads the sizes.
    jest.spyOn(hot.getPlugin('autoColumnSize').ghostTable, 'getWidths').mockImplementation(function(callback) {
      duplicates = Array.from(document.querySelectorAll('[ghost-table] [id^="id-"]'));
      measure.call(this, callback);
    });
    act(() => hot.render());

    expect(duplicates).toEqual([]);
  });

  it('should render nothing when the grid is removed before the measurement', async() => {
    let remove = () => {};

    const App = React.forwardRef<HotTableRef>((props, ref) => {
      const [isShown, setIsShown] = useState(true);

      remove = () => setIsShown(false);

      return isShown ? <HotTable ref={ref} licenseKey={TEST_LICENSE_KEY} data={createSpreadsheetData(3, 2)}
        width={300} height={300} renderer={Badge}/> : null;
    });
    const { hotInstance } = mountComponentWithRef<HotTableRef>(<App/>, false);

    await act(() => sleep());
    measured.mounted = [];

    await act(async() => {
      hotInstance!.setDataAtCell(0, 0, 'changed');
      remove();
    });
    await act(() => sleep());

    expect(hotInstance).toBeDefined();
    expect(console.error).not.toHaveBeenCalled();
  });

  it('should slow down for content that changes after each measurement', async() => {
    let mounts = 0;
    const CountContext = React.createContext({ count: 0, onMount() {} });

    function Counter() {
      const { count, onMount } = useContext(CountContext);

      useEffect(() => {
        mounts += 1;
        onMount();
      }, []);

      return <b>{count}</b>;
    }

    const App = React.forwardRef<HotTableRef>((props, ref) => {
      const [count, setCount] = useState(0);

      return (
        <CountContext.Provider value={{ count, onMount: () => setCount(previous => previous + 1) }}>
          <HotTable ref={ref} licenseKey={TEST_LICENSE_KEY} data={createSpreadsheetData(3, 1)}
            width={300} height={300} renderer={Counter}/>
        </CountContext.Provider>
      );
    });

    mountComponentWithRef<HotTableRef>(<App/>, false);
    await act(() => sleep(300));

    const mountsAfterMeasuring = mounts;

    await act(() => sleep(300));

    expect(mountsAfterMeasuring).toBeGreaterThan(3);
    expect(mounts).toBe(mountsAfterMeasuring);
  });
});
