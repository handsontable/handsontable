import { Component } from '@angular/core';
import { HotTableModule } from '@handsontable/angular-wrapper';

@Component({
  selector: 'app-grid',
  standalone: true,
  imports: [HotTableModule],
  template: `
    <hot-table [data]="rows" type="text" [columns]="columns"></hot-table>
    <hot-table [data]="rows" [settings]="settings" [columns]="unread"></hot-table>
    <hot-table [data]="rows" [settings]="textSettings" [columns]="sameType"></hot-table>
  `,
})
export class GridComponent {
  rows = [];
  settings = { type: 'numeric' };
  textSettings = { type: 'text' };
  columns = [
    // TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
    { data: 'quantity', type: 'numeric' },
    { data: 'symbol', type: 'text' },
  ];
  unread = [
    // TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
    { data: 'symbol', type: 'text' },
  ];
  sameType = [
    { data: 'symbol', type: 'text' },
  ];
}
