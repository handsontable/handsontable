import { Component } from '@angular/core';

@Component({
  selector: 'app-grid',
  template: `
    <hot-table [settings]="settings" [rowHeaders]="true">
      <hot-column *ngFor="let column of columns" data="{{ column }}"></hot-column>
    </hot-table>
  `,
})
export class GridComponent {}
