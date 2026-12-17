import { NgModule } from '@angular/core';
// TODO(handsontable-codemod 16.0.0/legacy-wrapper-imports): Replace this import with @handsontable/angular-wrapper, which needs Angular 16 or later. See https://handsontable.com/docs/javascript-data-grid/migration-from-15.3-to-16.0#switched-to-the-new-angular-wrapper-for-angular-16
import { HotTableModule } from '@handsontable/angular';

@NgModule({ imports: [HotTableModule] })
export class GridModule {}
