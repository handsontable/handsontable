import { Component } from '@angular/core';
import Handsontable from 'handsontable';

@Component({ selector: 'app-grid', template: '<hot-table [settings]="settings"></hot-table>' })
export class GridComponent {
  settings = { data: [], formulas: true };
  other: Handsontable.GridSettings = { formulas: true };
}
