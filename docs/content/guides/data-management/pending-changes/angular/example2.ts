/* file: app.component.ts */
import { AfterViewInit, Component, ViewChild } from '@angular/core';
import { GridSettings, HotTableComponent, HotTableModule } from '@handsontable/angular-wrapper';

@Component({
  standalone: true,
  imports: [HotTableModule],
  selector: 'example2-pending-changes',
  template: `
    <div class="example-controls-container">
      <div class="controls">
        <button class="button button--primary button--blue" (click)="showChanges()">Show changes</button>
      </div>
      <output class="console">{{ output }}</output>
    </div>
    <hot-table [data]="data" [settings]="gridSettings"></hot-table>
  `,
})
export class AppComponent implements AfterViewInit {
  @ViewChild(HotTableComponent, { static: false }) readonly hotTable!: HotTableComponent;

  output = 'Edit a cell, then click Show changes.';

  readonly headers = ['SKU', 'Product', 'Supplier', 'In stock', 'Unit price'];
  readonly data = [
    ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142, 18.5],
    ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67, 24.99],
    ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12, 289],
    ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310, 9.75],
    ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0, 42],
  ];

  readonly gridSettings: GridSettings = {
    colHeaders: this.headers,
    columns: [{ readOnly: true }, {}, {}, { type: 'numeric' }, { type: 'numeric' }],
    // show the saved value, crossed out, before the new one
    pendingChanges: { showPrevious: true },
    height: 'auto',
    autoWrapRow: true,
    autoWrapCol: true,
  };

  ngAfterViewInit(): void {
    // pre-fill two pending changes, so there is something to read
    this.hotTable.hotInstance?.setDataAtCell([[1, 2, 'Summit Trading'], [2, 1, 'Mesh office chair']]);
  }

  // a click handler: Angular updates the view after it
  showChanges(): void {
    const hot = this.hotTable.hotInstance;
    const cells = hot?.getPlugin('pendingChanges').getChanges().cells ?? [];

    // `physicalRow` is a physical index: `getSourceDataAtCell()` takes physical indexes too
    this.output = cells.length === 0 ? 'Nothing is pending.' : cells
      .map(({ physicalRow, prop, oldValue, newValue }) => (
        `${hot?.getSourceDataAtCell(physicalRow, 0)}, ${this.headers[prop as number]}: ${oldValue} -> ${newValue}`
      ))
      .join('; ');
  }
}
/* end-file */

/* file: app.config.ts */
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { registerAllModules } from 'handsontable/registry';
import { HOT_GLOBAL_CONFIG, HotGlobalConfig } from '@handsontable/angular-wrapper';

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
