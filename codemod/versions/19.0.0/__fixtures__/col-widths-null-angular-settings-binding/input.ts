import { Component } from '@angular/core';
import { HotTableModule } from '@handsontable/angular-wrapper';

@Component({
  selector: 'app-grid',
  standalone: true,
  imports: [HotTableModule],
  template: `<hot-table [settings]="settings"></hot-table>`,
})
export class GridComponent {
  settings = {
    columns: [
      { data: 'symbol', width: null },
    ],
  };
}
