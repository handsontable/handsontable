/* file: app.component.ts */
import { AfterViewInit, ChangeDetectorRef, Component, ViewChild, inject } from '@angular/core';
import { GridSettings, HotTableComponent, HotTableModule } from '@handsontable/angular-wrapper';
import { HyperFormula } from 'hyperformula';

const currency = { style: 'currency', currency: 'USD', minimumFractionDigits: 2 };

@Component({
  standalone: true,
  imports: [HotTableModule],
  selector: 'example5-pending-changes',
  template: `
    <div class="example-controls-container">
      <div class="controls">
        <button class="button button--primary button--blue" (click)="pendingChanges()?.commit()">Save</button>
        <button class="button button--primary" (click)="pendingChanges()?.discard()">Discard</button>
      </div>
      <output class="console">{{ output }}</output>
    </div>
    <hot-table [data]="data" [settings]="gridSettings"></hot-table>
  `,
})
export class AppComponent implements AfterViewInit {
  @ViewChild(HotTableComponent, { static: false }) readonly hotTable!: HotTableComponent;

  private readonly changeDetector = inject(ChangeDetectorRef);

  output = 'Change a quantity or a unit price.';

  readonly data = [
    ['Bolts', 50, 2, '=B1*C1', null],
    ['Nuts', 120, 1.5, '=B2*C2', null],
    ['Washers', 80, 0.25, '=B3*C3', null],
    ['Total', null, null, '=SUM(D1:D3)', null],
  ];

  readonly gridSettings: GridSettings = {
    formulas: { engine: HyperFormula },
    colHeaders: ['Item', 'Qty', 'Unit price', 'Order value', 'Status'],
    columns: [
      {},
      { type: 'numeric' },
      { type: 'numeric', numericFormat: currency },
      { type: 'numeric', numericFormat: currency, readOnly: true },
      {
        readOnly: true,
        // the status follows the quantity of its row
        dependsOn: [1],
        valueGetter: (value, row, column, cellMeta) => {
          const qty = cellMeta.instance.getDataAtCell(row, 1);

          return typeof qty === 'number' ? (qty > 100 ? 'Bulk' : 'Standard') : null;
        },
      },
    ],
    // show what a pending change does to the cells that follow from it
    pendingChanges: { showImpact: true },
    afterUpdateChanges: () => {
      const affected = this.pendingChanges()?.getChanges().affected ?? [];

      this.output = affected.length === 0 ? 'Nothing is affected.' : affected
        .map(({ physicalRow, prop, oldValue, newValue }) => `row ${physicalRow + 1}, column ${prop}: ${oldValue} -> ${newValue}`)
        .join('; ');
      // a Handsontable hook: mark the view for the next check
      this.changeDetector.markForCheck();
    },
    height: 'auto',
    autoWrapRow: true,
    autoWrapCol: true,
  };

  pendingChanges() {
    return this.hotTable?.hotInstance?.getPlugin('pendingChanges');
  }

  ngAfterViewInit(): void {
    // pre-fill one pending change, so its impact shows
    this.hotTable.hotInstance?.setDataAtCell(0, 1, 150);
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
