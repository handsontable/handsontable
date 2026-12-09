/* file: app.component.ts */
import { Component } from '@angular/core';
import { GridSettings, HotTableModule } from '@handsontable/angular-wrapper';
import { registerAllModules } from 'handsontable/registry';
import { mainTheme, registerTheme } from 'handsontable/themes';

// Register all Handsontable's modules.
registerAllModules();

/* start:skip-in-preview */
// In your project, install `@tabler/icons-webfont` and import its stylesheet instead.
const tablerCss = document.createElement('link');

tablerCss.rel = 'stylesheet';
tablerCss.href = 'https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.31.0/dist/tabler-icons.min.css';
document.head.appendChild(tablerCss);
/* end:skip-in-preview */

// Every icon slot the grid renders, mapped to a Tabler Icons class list.
const tablerTheme = registerTheme(mainTheme);

tablerTheme.params({
  icons: {
    arrowRight: 'ti ti-chevron-right',
    arrowRightWithBar: 'ti ti-chevron-right-pipe',
    arrowLeft: 'ti ti-chevron-left',
    arrowLeftWithBar: 'ti ti-chevron-left-pipe',
    arrowDown: 'ti ti-chevron-down',
    menu: 'ti ti-menu-2',
    selectArrow: 'ti ti-caret-down-filled',
    arrowNarrowUp: 'ti ti-arrow-narrow-up',
    arrowNarrowDown: 'ti ti-arrow-narrow-down',
    check: 'ti ti-check',
    checkbox: 'ti ti-check',
    caretHiddenLeft: 'ti ti-caret-left-filled',
    caretHiddenRight: 'ti ti-caret-right-filled',
    caretHiddenUp: 'ti ti-caret-up-filled',
    caretHiddenDown: 'ti ti-caret-down-filled',
    collapseOff: 'ti ti-minus',
    collapseOn: 'ti ti-plus',
    radio: 'ti ti-point-filled',
    chipClose: 'ti ti-x',
    search: 'ti ti-search',
    plus: 'ti ti-plus',
    menuList: 'ti ti-list',
    grip: 'ti ti-grip-vertical',
    edit: 'ti ti-pencil',
    delete: 'ti ti-trash',
    swap: 'ti ti-arrows-exchange',
    more: 'ti ti-dots',
    pivotFilters: 'ti ti-filter',
    pivotColumns: 'ti ti-layout-columns',
    pivotRows: 'ti ti-layout-rows',
    pivotValues: 'ti ti-sum',
  },
});

@Component({
  selector: 'example1-tabler-icons',
  standalone: true,
  imports: [HotTableModule],
  template: ` <div>
    <hot-table [data]="data" [settings]="gridSettings"></hot-table>
  </div>`,
})
export class AppComponent {
  readonly data = [
    { product: 'Standing desk', category: 'Furniture', inStock: true, units: 24 },
    { product: 'Monitor arm', category: 'Accessories', inStock: true, units: 61 },
    { product: 'Ergonomic chair', category: 'Furniture', inStock: false, units: 0 },
    { product: 'USB-C dock', category: 'Electronics', inStock: true, units: 138 },
    { product: 'Desk lamp', category: 'Lighting', inStock: true, units: 45 },
    { product: 'Cable tray', category: 'Accessories', inStock: false, units: 0 },
  ];

  readonly gridSettings: GridSettings = {
    // The mapping applies only when the theme is passed as an object.
    theme: tablerTheme,
    columns: [
      { data: 'product' },
      { data: 'category', type: 'dropdown', source: ['Furniture', 'Accessories', 'Electronics', 'Lighting'] },
      { data: 'inStock', type: 'checkbox' },
      { data: 'units', type: 'numeric' },
    ],
    colHeaders: ['Product', 'Category', 'In stock', 'Units'],
    rowHeaders: true,
    columnSorting: true,
    dropdownMenu: true,
    filters: true,
    // The hidden Units column puts a caret on the In stock header.
    hiddenColumns: { columns: [3], indicators: true },
    height: 260,
    // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  };
}
/* end-file */

/* file: app.config.ts */
import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { registerAllModules } from 'handsontable/registry';
import { HOT_GLOBAL_CONFIG, HotGlobalConfig } from '@handsontable/angular-wrapper';

// Register Handsontable's modules.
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
