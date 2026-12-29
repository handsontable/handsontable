/* file: app.component.ts */
import { ChangeDetectorRef, Component, ViewChild, inject } from '@angular/core';
import Handsontable from 'handsontable/base';
import { GridSettings, HotTableComponent, HotTableModule } from '@handsontable/angular-wrapper';

type Product = { sku: string; name: string; price: number; quantity: number };

// replaces a `valueGetter` that reads other fields of the row
const getTotal = (row: unknown) => {
  const product = row as Product | null;

  return product ? product.price * product.quantity : null;
};

@Component({
  selector: 'app-example1',
  template: `
    <hot-table [settings]="hotSettings" [data]="hotData"></hot-table>
    <output class="console">{{ output }}</output>
  `,
  standalone: true,
  imports: [HotTableModule],
})
export class AppComponent {
  private readonly cdr = inject(ChangeDetectorRef);

  @ViewChild(HotTableComponent, { static: false })
  readonly hotTable!: HotTableComponent;

  output = 'Edit a product, a price, or a quantity.';

  readonly hotData: Product[] = [
    { sku: 'SKU-4821', name: 'Stainless Steel Water Bottle', price: 24.5, quantity: 142 },
    { sku: 'SKU-0093', name: 'Wireless Mouse', price: 31, quantity: 67 },
    { sku: 'SKU-1170', name: 'Ergonomic Office Chair', price: 289, quantity: 12 },
    { sku: 'SKU-2208', name: 'USB-C Charging Cable', price: 9.9, quantity: 320 },
    { sku: 'SKU-3341', name: 'Aluminum Water Filter', price: 45, quantity: 38 },
    { sku: 'SKU-4412', name: 'Canvas Tote Bag', price: 18, quantity: 95 },
  ];

  readonly hotSettings: GridSettings = {
    columns: [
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
    ],
    rowId: 'sku', // replaces `getRowId`
    readOnly: true, // AG Grid default: a cell is read-only unless its column is editable
    multiColumnSorting: true, // on by default in AG Grid
    manualColumnResize: true, // on by default in AG Grid
    manualColumnMove: true, // on by default in AG Grid
    fixedColumnsStart: 1, // replaces `pinned: 'left'`
    allowInsertRow: false, // a paste past the last row adds no rows
    allowInvalid: false, // rejects text in a number column
    height: 'auto',
    afterChange: (changes: Handsontable.AppliedCellChange[] | null) => {
      const hot = this.hotTable.hotInstance!;

      // replaces `onCellValueChanged`: one call can hold many changes
      changes?.forEach((change) => {
        const [, prop, oldValue, newValue] = change;

        if (oldValue !== newValue) {
          const id = hot.getRowIdAtPhysicalRow(hot.getPhysicalRowOfChange(change)!);

          this.output = `Saved ${id}: ${prop} = ${newValue}`;
        }
      });
      this.cdr.markForCheck();
    },
  };
}
/* end-file */

/* file: app.config.ts */
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { registerAllModules } from 'handsontable/registry';
import { HOT_GLOBAL_CONFIG, HotGlobalConfig } from '@handsontable/angular-wrapper';

// register Handsontable's modules
registerAllModules();

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    {
      provide: HOT_GLOBAL_CONFIG,
      useValue: {
        // license: 'your-license-key', // get a key at https://handsontable.com/pricing/
      } as HotGlobalConfig,
    },
  ],
};
/* end-file */
