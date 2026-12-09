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
  // TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
  columns: Handsontable.ColumnSettings[] = [{ type: 'numeric' }];

  ngAfterViewInit() {
    this.hot.hotInstance.updateSettings({ type: 'text' });
  }
}
