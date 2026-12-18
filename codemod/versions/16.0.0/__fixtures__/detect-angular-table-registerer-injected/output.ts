import { Component, inject } from '@angular/core';
import { HotTableRegisterer } from '@handsontable/angular';

@Component({ selector: 'app-grid', template: '' })
export class GridComponent {
  // TODO(handsontable-codemod 16.0.0/angular-table-registerer): Read the grid from the component when you move to @handsontable/angular-wrapper: take... See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#update-table-instance-references
  private own = inject(HotTableRegisterer);
  // TODO(handsontable-codemod 16.0.0/angular-table-registerer): Read the grid from the component when you move to @handsontable/angular-wrapper: take... See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#update-table-instance-references
  private typed: HotTableRegisterer = new HotTableRegisterer();

  // TODO(handsontable-codemod 16.0.0/angular-table-registerer): Read the grid from the component when you move to @handsontable/angular-wrapper: take... See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#update-table-instance-references
  constructor(private registerer: HotTableRegisterer) {}
}

// TODO(handsontable-codemod 16.0.0/angular-table-registerer): Read the grid from the component when you move to @handsontable/angular-wrapper: take... See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#update-table-instance-references
export const load = (registerer: HotTableRegisterer) => registerer.getInstance('grid').render();
