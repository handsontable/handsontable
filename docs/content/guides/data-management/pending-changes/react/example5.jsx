import { useEffect, useRef, useState } from 'react';
import { HotTable } from '@handsontable/react-wrapper';
import { registerAllModules } from 'handsontable/registry';
import { HyperFormula } from 'hyperformula';

registerAllModules();

const currency = { style: 'currency', currency: 'USD', minimumFractionDigits: 2 };
const data = [
  ['Bolts', 50, 2, '=B1*C1', null],
  ['Nuts', 120, 1.5, '=B2*C2', null],
  ['Washers', 80, 0.25, '=B3*C3', null],
  ['Total', null, null, '=SUM(D1:D3)', null],
];
const columns = [
  {},
  { type: 'numeric' },
  { type: 'numeric', numericFormat: currency },
  { type: 'numeric', numericFormat: currency, readOnly: true },
  {
    readOnly: true,
    // the status follows the quantity of its row
    dependsOn: [1],
    valueGetter(value, row, column, cellMeta) {
      const qty = cellMeta.instance.getDataAtCell(row, 1);

      return typeof qty === 'number' ? (qty > 100 ? 'Bulk' : 'Standard') : null;
    },
  },
];

const ExampleComponent = () => {
  const hotRef = useRef(null);
  const [output, setOutput] = useState('Change a quantity or a unit price.');
  const pendingChanges = () => hotRef.current?.hotInstance?.getPlugin('pendingChanges');

  useEffect(() => {
    // pre-fill one pending change, so its impact shows
    hotRef.current?.hotInstance?.setDataAtCell(0, 1, 150);
  }, []);

  const showAffected = () => {
    const affected = pendingChanges()?.getChanges().affected ?? [];

    setOutput(
      affected.length === 0
        ? 'Nothing is affected.'
        : affected
            .map(
              ({ physicalRow, prop, oldValue, newValue }) =>
                `row ${physicalRow + 1}, column ${prop}: ${oldValue} -> ${newValue}`,
            )
            .join('; '),
    );
  };

  return (
    <>
      <div className="example-controls-container">
        <div className="controls">
          <button className="button button--primary button--blue" onClick={() => pendingChanges()?.commit()}>
            Save
          </button>
          <button className="button button--primary" onClick={() => pendingChanges()?.discard()}>
            Discard
          </button>
        </div>
        <output className="console">{output}</output>
      </div>
      <HotTable
        // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
        ref={hotRef}
        data={data}
        formulas={{ engine: HyperFormula }}
        colHeaders={['Item', 'Qty', 'Unit price', 'Order value', 'Status']}
        columns={columns}
        // show what a pending change does to the cells that follow from it
        pendingChanges={{ showImpact: true }}
        afterUpdateChanges={showAffected}
        height="auto"
        autoWrapRow={true}
        autoWrapCol={true}
      />
    </>
  );
};

export default ExampleComponent;
