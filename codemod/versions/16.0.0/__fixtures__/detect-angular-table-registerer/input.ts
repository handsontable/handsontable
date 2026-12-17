import { HotTableRegisterer } from '@handsontable/angular';

export class GridComponent {
  private hotRegisterer = new HotTableRegisterer();

  load(rows: unknown[][]) {
    this.hotRegisterer.getInstance('grid').loadData(rows);
  }
}
