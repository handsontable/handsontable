/* file: app.component.ts */
import { ChangeDetectorRef, Component, ViewChild, inject } from '@angular/core';
import { GridSettings, HotTableComponent, HotTableModule } from '@handsontable/angular-wrapper';
import type { PendingChangeSet, PendingChangesSummary } from 'handsontable/plugins/pendingChanges';

@Component({
  standalone: true,
  imports: [HotTableModule],
  selector: 'example1-pending-changes',
  template: `
    <div class="example-controls-container">
      <div class="controls">
        <button class="button button--primary button--blue" [disabled]="!hasChanges" (click)="save()">Save</button>
        <button class="button button--primary button--blue" [disabled]="!hasChanges" (click)="discard()">Discard</button>
        <span>{{ total === 1 ? '1 unsaved change' : total + ' unsaved changes' }}</span>
      </div>
      <output class="console">{{ output }}</output>
    </div>
    <hot-table [data]="data" [settings]="gridSettings"></hot-table>
  `,
})
export class AppComponent {
  @ViewChild(HotTableComponent, { static: false }) readonly hotTable!: HotTableComponent;

  private readonly cdr = inject(ChangeDetectorRef);

  hasChanges = false;
  total = 0;
  output = 'Edit a cell, then save or discard your changes.';

  readonly data = [
    ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142, 18.5],
    ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67, 24.99],
    ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12, 289],
    ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310, 9.75],
    ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0, 42],
  ];

  readonly gridSettings: GridSettings = {
    colHeaders: ['SKU', 'Product', 'Supplier', 'In stock', 'Unit price'],
    columns: [
      { readOnly: true },
      {},
      {},
      { type: 'numeric' },
      { type: 'numeric', numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2 } },
    ],
    pendingChanges: true,
    height: 'auto',
    autoWrapRow: true,
    autoWrapCol: true,
    // Grid hooks run outside an Angular event, so mark the component dirty after each write.
    // Fires once per edit, undo, save, or discard that changes what is pending.
    afterUpdateChanges: (summary: PendingChangesSummary) => {
      this.hasChanges = summary.hasChanges;
      this.total = summary.total;
      this.cdr.markForCheck();
    },
    afterCommitChanges: (changes: PendingChangeSet) => {
      this.output = `Saved ${changes.cells.length} changed cell(s).`;
      this.cdr.markForCheck();
    },
    afterDiscardChanges: () => {
      this.output = 'Changes discarded.';
      this.cdr.markForCheck();
    },
  };

  save(): void {
    this.getPlugin()?.commitAsync();
  }

  discard(): void {
    this.getPlugin()?.discard();
  }

  private getPlugin() {
    return this.hotTable?.hotInstance?.getPlugin('pendingChanges');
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
