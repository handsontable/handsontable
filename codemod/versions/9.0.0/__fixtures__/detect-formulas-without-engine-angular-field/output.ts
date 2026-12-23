import { Component } from '@angular/core';
import Handsontable from 'handsontable';

@Component({ selector: 'app-grid', template: '<hot-table [settings]="settings"></hot-table>' })
export class GridComponent {
  // TODO(handsontable-codemod 9.0.0/formulas-without-engine): Pass a HyperFormula engine to the formulas option. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#plugin-initialization
  settings = { data: [], formulas: true };
  // TODO(handsontable-codemod 9.0.0/formulas-without-engine): Pass a HyperFormula engine to the formulas option. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#plugin-initialization
  other: Handsontable.GridSettings = { formulas: true };
}
