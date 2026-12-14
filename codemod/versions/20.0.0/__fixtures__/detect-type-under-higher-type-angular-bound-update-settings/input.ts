import { Component, ViewChild } from '@angular/core';
import { HotTableComponent, HotTableModule } from '@handsontable/angular-wrapper';
import Handsontable from 'handsontable/base';

@Component({
  selector: 'app-grid',
  standalone: true,
  imports: [HotTableModule],
  template: `<hot-table [columns]="columns"></hot-table>`,
})
export class GridComponent {
  @ViewChild(HotTableComponent) hot!: HotTableComponent;

  // The template binds the array, and the script sets the grid type through updateSettings().
  columns: Handsontable.ColumnSettings[] = [{ type: 'numeric' }];

  ngAfterViewInit() {
    this.hot.hotInstance.updateSettings({ type: 'text' });
  }
}
