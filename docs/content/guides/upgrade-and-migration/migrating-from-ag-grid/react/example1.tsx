import { useRef, useState } from 'react';
import { HotTable, HotTableRef } from '@handsontable/react-wrapper';
import { registerAllModules } from 'handsontable/registry';

// register Handsontable's modules
registerAllModules();

type Product = { sku: string; name: string; price: number; quantity: number };

// replaces a `valueGetter` that reads other fields of the row
const getTotal = (row: unknown) => {
  const product = row as Product | null;

  return product ? product.price * product.quantity : null;
};

const products: Product[] = [
  { sku: 'SKU-4821', name: 'Stainless Steel Water Bottle', price: 24.5, quantity: 142 },
  { sku: 'SKU-0093', name: 'Wireless Mouse', price: 31, quantity: 67 },
  { sku: 'SKU-1170', name: 'Ergonomic Office Chair', price: 289, quantity: 12 },
  { sku: 'SKU-2208', name: 'USB-C Charging Cable', price: 9.9, quantity: 320 },
  { sku: 'SKU-3341', name: 'Aluminum Water Filter', price: 45, quantity: 38 },
  { sku: 'SKU-4412', name: 'Canvas Tote Bag', price: 18, quantity: 95 },
];

// keep the columns outside the component, so their identity is stable
const columns = [
  { data: 'sku', title: 'SKU' },
  { data: 'name', title: 'Product', readOnly: false },
  {
    data: 'price',
    title: 'Price',
    readOnly: false,
    type: 'numeric',
    locale: 'en-US',
    numericFormat: { style: 'currency', currency: 'USD' },
  },
  { data: 'quantity', title: 'Quantity', readOnly: false, type: 'numeric' },
  {
    data: getTotal,
    title: 'Total',
    type: 'numeric',
    locale: 'en-US',
    numericFormat: { style: 'currency', currency: 'USD' },
  },
];

const ExampleComponent = () => {
  const hotRef = useRef<HotTableRef>(null);
  const [output, setOutput] = useState('Edit a product, a price, or a quantity.');

  return (
    <>
      <HotTable
        // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
        ref={hotRef}
        data={products}
        columns={columns}
        rowId="sku" // replaces `getRowId`
        readOnly={true} // AG Grid default: a cell is read-only unless its column is editable
        multiColumnSorting={true} // on by default in AG Grid
        manualColumnResize={true} // on by default in AG Grid
        manualColumnMove={true} // on by default in AG Grid
        fixedColumnsStart={1} // replaces `pinned: 'left'`
        allowInsertRow={false} // a paste past the last row adds no rows
        allowInvalid={false} // rejects text in a number column
        height="auto"
        afterChange={(changes) => {
          const hot = hotRef.current?.hotInstance;

          // replaces `onCellValueChanged`: one call can hold many changes
          changes?.forEach((change) => {
            const [, prop, oldValue, newValue] = change;

            if (hot && oldValue !== newValue) {
              const id = hot.getRowIdAtPhysicalRow(hot.getPhysicalRowOfChange(change)!);

              setOutput(`Saved ${id}: ${prop} = ${newValue}`);
            }
          });
        }}
      />
      <output className="console">{output}</output>
    </>
  );
};

export default ExampleComponent;
