import { useEffect, useRef, useState } from 'react';
import { HotTable } from '@handsontable/react-wrapper';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const headers = ['SKU', 'Product', 'Supplier', 'In stock', 'Unit price'];
const data = [
  ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142, 18.5],
  ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67, 24.99],
  ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12, 289],
  ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310, 9.75],
  ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0, 42],
];
const columns = [{ readOnly: true }, {}, {}, { type: 'numeric' }, { type: 'numeric' }];

const ExampleComponent = () => {
  const hotRef = useRef(null);
  const [output, setOutput] = useState('Edit a cell, then click Show changes.');

  useEffect(() => {
    // pre-fill two pending changes, so there is something to read
    hotRef.current?.hotInstance?.setDataAtCell([
      [1, 2, 'Summit Trading'],
      [2, 1, 'Mesh office chair'],
    ]);
  }, []);

  const showChanges = () => {
    const hot = hotRef.current?.hotInstance;
    const cells = hot?.getPlugin('pendingChanges').getChanges().cells ?? [];

    // `physicalRow` is a physical index: `getSourceDataAtCell()` takes physical indexes too
    setOutput(
      cells.length === 0
        ? 'Nothing is pending.'
        : cells
            .map(
              ({ physicalRow, prop, oldValue, newValue }) =>
                `${hot?.getSourceDataAtCell(physicalRow, 0)}, ${headers[prop]}: ${oldValue} -> ${newValue}`,
            )
            .join('; '),
    );
  };

  return (
    <>
      <div className="example-controls-container">
        <div className="controls">
          <button className="button button--primary button--blue" onClick={showChanges}>
            Show changes
          </button>
        </div>
        <output className="console">{output}</output>
      </div>
      <HotTable
        // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
        ref={hotRef}
        data={data}
        colHeaders={headers}
        columns={columns}
        // show the saved value, crossed out, before the new one
        pendingChanges={{ showPrevious: true }}
        height="auto"
        autoWrapRow={true}
        autoWrapCol={true}
      />
    </>
  );
};

export default ExampleComponent;
