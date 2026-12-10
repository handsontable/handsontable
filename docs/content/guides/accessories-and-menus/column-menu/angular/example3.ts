/* file: app.component.ts */
import { Component } from '@angular/core';
import { GridSettings, HotTableModule } from '@handsontable/angular-wrapper';
import type { DropdownMenuSection } from 'handsontable/plugins/dropdownMenu';

const renameColumn: DropdownMenuSection = {
  key: 'renameColumn',
  title: 'Rename column',
  render(element, { hot, column, close }) {
    // Build the controls in the menu's own document.
    const doc = element.ownerDocument;
    const label = doc.createElement('label');
    const input = doc.createElement('input');
    const apply = doc.createElement('button');

    input.value = String(hot.getColHeader(column));
    label.append('Header', input);
    apply.type = 'button';
    apply.textContent = 'Apply';
    apply.addEventListener('click', () => {
      const headers = hot.getColHeader() as string[];

      headers[column] = input.value.trim() || headers[column];
      hot.updateSettings({ colHeaders: headers });
      close();
    });
    element.append(label, apply);
  },
};

@Component({
  selector: 'app-example3',
  template: `
    <hot-table
      [settings]="hotSettings!" [data]="hotData">
    </hot-table>
  `,
  standalone: true,
  imports: [HotTableModule],
})
export class AppComponent {

  readonly hotData = [
    ['Acme Corp', 'Q1 2025', '$4.2M', 'North America'],
    ['Vertex Industries', 'Q1 2025', '$18.7M', 'Europe'],
    ['Harbor Goods', 'Q2 2025', '$7.9M', 'Asia Pacific'],
    ['Alpine Supply Co.', 'Q2 2025', '$12.3M', 'Europe'],
    ['Northwind Traders', 'Q3 2025', '$9.6M', 'North America'],
  ];

  readonly hotSettings: GridSettings = {
    colHeaders: ['Company', 'Quarter', 'Revenue', 'Region'],
    height: 'auto',
    dropdownMenu: {
      items: ['make_read_only', '---------', 'alignment'],
      sections: [renameColumn],
    },
    autoWrapRow: true,
    autoWrapCol: true,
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
