import { HotTableRegisterer } from '@handsontable/angular';

export class GridComponent {
  // TODO(handsontable-codemod 16.0.0/angular-table-registerer): Read the grid from the component when you move to @handsontable/angular-wrapper: take... See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#update-table-instance-references
  private hotRegisterer = new HotTableRegisterer();

  load(rows: unknown[][]) {
    this.hotRegisterer.getInstance('grid').loadData(rows);
  }
}
