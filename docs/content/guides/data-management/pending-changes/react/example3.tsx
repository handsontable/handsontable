import { useRef, useState } from 'react';
import { HotTable, HotTableRef } from '@handsontable/react-wrapper';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

// a unit price must be a number greater than 0
const positivePrice = (value: unknown, callback: (valid: boolean) => void) => {
  callback(typeof value === 'number' && value > 0);
};

const data = [
  ['SKU-4821', 'Stainless steel water bottle', 142, 18.5],
  ['SKU-0093', 'Wireless mouse', 67, 24.99],
  ['SKU-1170', 'Ergonomic office chair', 12, 289],
  ['SKU-2208', 'USB-C charging cable', 310, 9.75],
];
const columns = [{ readOnly: true }, {}, { type: 'numeric' }, { type: 'numeric', validator: positivePrice }];

const ExampleComponent = () => {
  const hotRef = useRef<HotTableRef>(null);
  const [output, setOutput] = useState('Type 0 into a unit price, then click Save.');

  const save = async() => {
    const pendingChanges = hotRef.current?.hotInstance?.getPlugin('pendingChanges');

    if (!pendingChanges) {
      return;
    }

    // `commitAsync()` waits for the validators, then commits
    if (await pendingChanges.commitAsync()) {
      setOutput('Saved.');
    } else if (pendingChanges.getChanges().cells.some(cell => !cell.valid)) {
      setOutput('Fix the invalid cells first.');
    } else {
      setOutput('Nothing to save.');
    }
  };

  return (
    <>
      <div className="example-controls-container">
        <div className="controls">
          <button className="button button--primary button--blue" onClick={save}>Save</button>
        </div>
        <output className="console">{output}</output>
      </div>
      <HotTable
        // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
        ref={hotRef}
        data={data}
        colHeaders={['SKU', 'Product', 'In stock', 'Unit price']}
        columns={columns}
        // `blockCommitOnInvalid` is `true` by default: an invalid pending cell blocks the commit
        pendingChanges={true}
        height="auto"
        autoWrapRow={true}
        autoWrapCol={true}
      />
    </>
  );
};

export default ExampleComponent;
