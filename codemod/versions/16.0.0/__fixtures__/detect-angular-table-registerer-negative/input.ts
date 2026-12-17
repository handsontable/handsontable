import { HotTableComponent } from '@handsontable/angular-wrapper';

// private hotRegisterer = new HotTableRegisterer();
export class GridComponent {
  registerer = new MyHotTableRegisterer();
  hotTable!: HotTableComponent;
}
