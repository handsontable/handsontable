/* file: app.component.ts */
import { ChangeDetectorRef, Component, ViewChild, inject } from '@angular/core';
import { GridSettings, HotTableComponent, HotTableModule } from '@handsontable/angular-wrapper';

@Component({
  standalone: true,
  imports: [HotTableModule],
  selector: 'example3-pending-changes',
  template: `
    <div class="example-controls-container">
      <div class="controls">
        <button class="button button--primary button--blue" (click)="save()">Save</button>
      </div>
      <output class="console">{{ output }}</output>
    </div>
    <hot-table [data]="data" [settings]="gridSettings"></hot-table>
  `,
})
export class AppComponent {
  @ViewChild(HotTableComponent, { static: false }) readonly hotTable!: HotTableComponent;

  private readonly cdr = inject(ChangeDetectorRef);

  output = 'Type 0 into a unit price, then click Save.';

  readonly data = [
    ['SKU-4821', 'Stainless steel water bottle', 142, 18.5],
    ['SKU-0093', 'Wireless mouse', 67, 24.99],
    ['SKU-1170', 'Ergonomic office chair', 12, 289],
    ['SKU-2208', 'USB-C charging cable', 310, 9.75],
  ];

  readonly gridSettings: GridSettings = {
    colHeaders: ['SKU', 'Product', 'In stock', 'Unit price'],
    columns: [
      { readOnly: true },
      {},
      { type: 'numeric' },
      {
        type: 'numeric',
        // a unit price must be a number greater than 0
        validator: (value: unknown, callback: (valid: boolean) => void) => {
          callback(typeof value === 'number' && value > 0);
        },
      },
    ],
    // `blockCommitOnInvalid` is `true` by default: an invalid pending cell blocks the commit
    pendingChanges: true,
    height: 'auto',
    autoWrapRow: true,
    autoWrapCol: true,
  };

  async save(): Promise<void> {
    const pendingChanges = this.hotTable.hotInstance?.getPlugin('pendingChanges');

    if (!pendingChanges) {
      return;
    }

    // `commitAsync()` waits for the validators, then commits
    if (await pendingChanges.commitAsync()) {
      this.output = 'Saved.';
    } else if (pendingChanges.getChanges().cells.some(cell => !cell.valid)) {
      this.output = 'Fix the invalid cells first.';
    } else {
      this.output = 'Nothing to save.';
    }

    // a write after an `await`: mark the component dirty
    this.cdr.markForCheck();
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
