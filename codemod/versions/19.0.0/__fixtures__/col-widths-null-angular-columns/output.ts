import { Component, OnInit } from '@angular/core';
import { HotTableModule } from '@handsontable/angular-wrapper';

@Component({
  selector: 'app-grid',
  standalone: true,
  imports: [HotTableModule],
  template: `
    <hot-table [data]="rows" [columns]="columns"></hot-table>
    <hot-table [data]="rows" [columns]="later"></hot-table>
  `,
})
export class GridComponent implements OnInit {
  rows = [[1, 2]];
  columns = [
    // TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
    { width: null },
    { width: 80 },
  ];
  later;

  ngOnInit() {
    this.later = [
      // TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
      { width: null },
    ];
  }
}

// Another component of the file binds no columns, so its field is not a column array.
@Component({
  selector: 'app-other',
  standalone: true,
  imports: [HotTableModule],
  template: `<hot-table [data]="rows"></hot-table>`,
})
export class OtherComponent {
  rows = [[1]];
  columns = [
    { width: null },
  ];
}
