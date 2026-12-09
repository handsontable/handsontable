/* file: app.component.ts */
import { Component } from '@angular/core';
import { GridSettings, HotTableModule } from '@handsontable/angular-wrapper';

@Component({
  selector: 'example2-pivot-table',
  standalone: true,
  imports: [HotTableModule],
  template: `
    <hot-table
      [data]="orders"
      [settings]="hotSettings">
    </hot-table>
  `,
})
export class AppComponent {

  readonly orders = [
    { region: 'Europe', country: 'Germany', category: 'Bikes', orderDate: '2024-02-12', units: 6, revenue: 5340 },
    { region: 'Europe', country: 'Germany', category: 'Parts', orderDate: '2024-05-03', units: 40, revenue: 1580 },
    { region: 'Europe', country: 'France', category: 'Bikes', orderDate: '2024-08-21', units: 4, revenue: 3720 },
    { region: 'Europe', country: 'France', category: 'Accessories', orderDate: '2025-01-15', units: 32, revenue: 810 },
    { region: 'Europe', country: 'Poland', category: 'Parts', orderDate: '2025-03-09', units: 55, revenue: 2145 },
    { region: 'Europe', country: 'Poland', category: 'Bikes', orderDate: '2025-06-27', units: 3, revenue: 2610 },
    { region: 'Asia', country: 'Japan', category: 'Bikes', orderDate: '2024-03-30', units: 5, revenue: 4650 },
    { region: 'Asia', country: 'Japan', category: 'Accessories', orderDate: '2024-11-08', units: 28, revenue: 690 },
    { region: 'Asia', country: 'India', category: 'Parts', orderDate: '2025-02-19', units: 70, revenue: 2730 },
    { region: 'Asia', country: 'India', category: 'Bikes', orderDate: '2025-07-14', units: 7, revenue: 6090 },
    { region: 'Americas', country: 'USA', category: 'Bikes', orderDate: '2024-04-17', units: 9, revenue: 8010 },
    { region: 'Americas', country: 'USA', category: 'Parts', orderDate: '2024-09-05', units: 48, revenue: 1920 },
    { region: 'Americas', country: 'Canada', category: 'Accessories', orderDate: '2025-04-22', units: 36, revenue: 925 },
    { region: 'Americas', country: 'Canada', category: 'Bikes', orderDate: '2025-08-11', units: 4, revenue: 3560 },
  ];

  readonly hotSettings: GridSettings = {
    columns: [
      { data: 'region', title: 'Region' },
      { data: 'country', title: 'Country' },
      { data: 'category', title: 'Category' },
      {
        data: 'orderDate',
        title: 'Order date',
        type: 'intl-date',
        dateFormat: { year: 'numeric', month: '2-digit', day: '2-digit' },
      },
      { data: 'units', title: 'Units', type: 'numeric' },
      { data: 'revenue', title: 'Revenue', type: 'numeric' },
    ],
    pivot: {
      // show the zone bar above the grid, and turn the wizard off
      fieldsUi: 'toolbar',
      wizard: false,
      // group the order dates by years and quarters
      dateGroups: { orderDate: ['years', 'quarters'] },
      rows: ['orderDate#years', 'orderDate'],
      columns: ['region'],
      values: [
        { field: 'revenue', aggregation: 'sum' },
        { field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfRowTotal' } },
      ],
      enabled: true,
    },
    filters: true,
    dropdownMenu: true,
    colHeaders: true,
    rowHeaders: true,
    height: 440,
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
