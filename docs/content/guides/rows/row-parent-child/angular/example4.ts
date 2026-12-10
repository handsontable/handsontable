/* file: app.component.ts */
import { Component } from '@angular/core';
import { GridSettings, HotTableModule } from '@handsontable/angular-wrapper';

interface PlanRow {
  task: string;
  owner?: string | null;
  dueDate?: string | null;
  status?: string | null;
  __children?: PlanRow[];
}

// Outline numbers ("1", "1.2", "1.2.1") in the order the rows appear in the tree.
const outlineNumbers = (rows: PlanRow[], prefix = ''): string[] =>
  rows.flatMap((row, index) => {
    const label = `${prefix}${index + 1}`;

    return [label, ...outlineNumbers(row.__children ?? [], `${label}.`)];
  });

@Component({
  selector: 'app-example4',
  template: `
    <hot-table [settings]="hotSettings" [data]="hotData"></hot-table>
  `,
  standalone: true,
  imports: [HotTableModule],
})
export class AppComponent {
  readonly hotData: PlanRow[] = [
    { task: 'Plan the release', owner: null, dueDate: null, status: null, __children: [
      { task: 'Scope', owner: null, dueDate: null, status: null, __children: [
        { task: 'Collect feature requests', owner: 'Ana García', dueDate: '2027-01-15', status: 'Done' },
        { task: 'Prioritize the backlog', owner: 'James Okafor', dueDate: '2027-01-22', status: 'Done' },
      ] },
      { task: 'Design', owner: null, dueDate: null, status: null, __children: [
        { task: 'Draft the API changes', owner: 'Li Wei', dueDate: '2027-02-05', status: 'In progress' },
        { task: 'Review the API changes', owner: 'Ana García', dueDate: '2027-02-12', status: 'Not started' },
      ] },
    ] },
    { task: 'Build', owner: null, dueDate: null, status: null, __children: [
      { task: 'Implement the API', owner: 'Li Wei', dueDate: '2027-03-05', status: 'Not started' },
      { task: 'Update API docs', owner: 'James Okafor', dueDate: '2027-03-12', status: 'Blocked' },
    ] },
  ];

  readonly hotSettings: GridSettings = {
    colHeaders: ['Task', 'Owner', 'Due date', 'Status'],
    columns: [{ data: 'task' }, { data: 'owner' }, { data: 'dueDate' }, { data: 'status' }],
    // Custom labels, kept with their rows when you collapse a parent.
    rowHeaders: outlineNumbers(this.hotData),
    bindRowsWithHeaders: true,
    // Wide enough for the label, the indentation, and the collapse button.
    rowHeaderWidth: 110,
    nestedRows: true,
    contextMenu: true,
    navigableHeaders: true,
    autoWrapRow: true,
    autoWrapCol: true,
    height: 'auto',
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
