import { Component, inject } from '@angular/core';
import { HotTableRegisterer } from '@handsontable/angular';

@Component({ selector: 'app-grid', template: '' })
export class GridComponent {
  private own = inject(HotTableRegisterer);
  private typed: HotTableRegisterer = new HotTableRegisterer();

  constructor(private registerer: HotTableRegisterer) {}
}

export const load = (registerer: HotTableRegisterer) => registerer.getInstance('grid').render();
