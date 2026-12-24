import { useRef, useState } from 'react';
import { HotTable } from '@handsontable/react-wrapper';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

// Outside the component: a new data array on every render would discard the pending changes.
const data = [
  ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142, 18.5],
  ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67, 24.99],
  ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12, 289],
  ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310, 9.75],
  ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0, 42],
];
const columns = [
  { readOnly: true },
  {},
  {},
  { type: 'numeric' },
  { type: 'numeric', numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2 } },
];

const ExampleComponent = () => {
  const hotRef = useRef(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [total, setTotal] = useState(0);
  const [output, setOutput] = useState('Edit a cell, then save or discard your changes.');
  const getPlugin = () => hotRef.current?.hotInstance?.getPlugin('pendingChanges');

  return (
    <>
      <div className="example-controls-container">
        <div className="controls">
          <button
            className="button button--primary button--blue"
            disabled={!hasChanges}
            onClick={() => getPlugin()?.commitAsync()}
          >
            Save
          </button>
          <button
            className="button button--primary button--blue"
            disabled={!hasChanges}
            onClick={() => getPlugin()?.discard()}
          >
            Discard
          </button>
          <span>{total === 1 ? '1 unsaved change' : `${total} unsaved changes`}</span>
        </div>
        <output className="console">{output}</output>
      </div>
      <HotTable
        // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
        ref={hotRef}
        data={data}
        colHeaders={['SKU', 'Product', 'Supplier', 'In stock', 'Unit price']}
        columns={columns}
        pendingChanges={true}
        height="auto"
        autoWrapRow={true}
        autoWrapCol={true}
        // Fires once per edit, undo, save, or discard that changes what is pending.
        afterUpdateChanges={(summary) => {
          setHasChanges(summary.hasChanges);
          setTotal(summary.total);
        }}
        afterCommitChanges={(changes) => setOutput(`Saved ${changes.cells.length} changed cell(s).`)}
        afterDiscardChanges={() => setOutput('Changes discarded.')}
      />
    </>
  );
};

export default ExampleComponent;
