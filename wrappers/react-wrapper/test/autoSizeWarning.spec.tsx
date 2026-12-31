import React from 'react';
import { registerAllModules } from 'handsontable/registry';
import { HotTable } from '../src/hotTable';
import { HotColumn } from '../src/hotColumn';
import {
  createSpreadsheetData,
  mockElementDimensions,
  mountComponent,
  RendererComponent
} from './_helpers';
import { TEST_LICENSE_KEY } from './licenseKey';

registerAllModules();

describe('Component-based renderers with `autoRowSize` or `autoColumnSize`', () => {
  const defaults = {
    licenseKey: TEST_LICENSE_KEY,
    data: createSpreadsheetData(3, 3),
    width: 300,
    height: 300,
    init() {
      mockElementDimensions(this.rootElement, 300, 300);
    },
  };

  beforeEach(() => {
    console.warn = jest.fn();
  });

  it('should not warn about a global component-based renderer', () => {
    mountComponent(<HotTable {...defaults} autoRowSize={true} autoColumnSize={true} renderer={RendererComponent}/>);

    expect(console.warn).not.toHaveBeenCalled();
  });

  it('should not warn about a component-based renderer of a column', () => {
    mountComponent((
      <HotTable {...defaults} autoRowSize={true} autoColumnSize={true}>
        <HotColumn/>
        <HotColumn renderer={RendererComponent}/>
        <HotColumn/>
      </HotTable>
    ));

    expect(console.warn).not.toHaveBeenCalled();
  });
});
