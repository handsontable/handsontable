/* file: app.component.ts */
import { Component, ViewChild } from '@angular/core';
import { GridSettings, HotTableComponent, HotTableModule } from '@handsontable/angular-wrapper';

@Component({
  standalone: true,
  imports: [HotTableModule],
  selector: 'example4-pending-changes',
  template: `
    <div class="example-controls-container">
      <div class="controls">
        <label for="example4-removed">Removed rows and columns</label>
        <select id="example4-removed" (change)="setRemoved($event)">
          <option value="strike" selected>Strike through</option>
          <option value="hide">Hide</option>
        </select>
        <button class="button button--primary button--blue" (click)="save()">Save</button>
        <button class="button button--primary button--blue" (click)="discard()">Discard</button>
      </div>
    </div>
    <hot-table [data]="data" [settings]="gridSettings"></hot-table>
  `,
})
export class AppComponent {
  @ViewChild(HotTableComponent, { static: false }) readonly hotTable!: HotTableComponent;

  readonly data = [
    ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142],
    ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67],
    ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12],
    ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310],
    ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0],
  ];

  readonly gridSettings: GridSettings = {
    colHeaders: ['SKU', 'Product', 'Supplier', 'In stock'],
    rowHeaders: true,
    // right-click a cell to insert or remove rows and columns
    contextMenu: true,
    pendingChanges: { removed: 'strike' },
    height: 'auto',
    autoWrapRow: true,
    autoWrapCol: true,
  };

  // switch between striking removed rows and columns through and hiding them
  setRemoved(event: Event): void {
    const removed = (event.target as HTMLSelectElement).value as 'strike' | 'hide';

    this.hotTable.hotInstance?.updateSettings({ pendingChanges: { removed } });
  }

  save(): void {
    this.hotTable.hotInstance?.getPlugin('pendingChanges').commit();
  }

  discard(): void {
    this.hotTable.hotInstance?.getPlugin('pendingChanges').discard();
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
