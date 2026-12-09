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
    { data: 'quantity', type: 'numeric' },
    { data: 'symbol', type: 'text' },
  ];
  unread = [
    { data: 'symbol', type: 'text' },
  ];
  sameType = [
    { data: 'symbol', type: 'text' },
  ];
}
