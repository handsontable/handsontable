import { useRef, useState } from 'react';
import { HotTable, HotTableRef } from '@handsontable/react-wrapper';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const data = [
  ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142],
  ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67],
  ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12],
  ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310],
  ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0],
];

const ExampleComponent = () => {
  const hotRef = useRef<HotTableRef>(null);
  const [removed, setRemoved] = useState<'strike' | 'hide'>('strike');
  const getPlugin = () => hotRef.current?.hotInstance?.getPlugin('pendingChanges');

  return (
    <>
      <div className="example-controls-container">
        <div className="controls">
          <label htmlFor="example4-removed">Removed rows and columns</label>
          {/* switch between striking removed rows and columns through and hiding them */}
          <select id="example4-removed" value={removed}
            onChange={event => setRemoved(event.target.value as 'strike' | 'hide')}>
            <option value="strike">Strike through</option>
            <option value="hide">Hide</option>
          </select>
          <button className="button button--primary button--blue" onClick={() => getPlugin()?.commit()}>Save</button>
          <button className="button button--primary button--blue" onClick={() => getPlugin()?.discard()}>Discard</button>
        </div>
      </div>
      <HotTable
        // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
        ref={hotRef}
        data={data}
        colHeaders={['SKU', 'Product', 'Supplier', 'In stock']}
        rowHeaders={true}
        // right-click a cell to insert or remove rows and columns
        contextMenu={true}
        pendingChanges={{ removed }}
        height="auto"
        autoWrapRow={true}
        autoWrapCol={true}
      />
    </>
  );
};

export default ExampleComponent;
