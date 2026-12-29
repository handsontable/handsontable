<script setup lang="ts">
import { ref, h, render, defineComponent } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';
import type { GridSettings } from 'handsontable/settings';
import type { BaseRenderer } from 'handsontable/renderers';

registerAllModules();

// A small Vue component used as a cell renderer.
const CellDisplay = defineComponent({
  props: {
    row: { type: Number, required: true },
    col: { type: Number, required: true },
    value: { type: String, default: '' },
  },
  render() {
    return h('span', [
      h('i', { style: 'color:light-dark(#6b6b6b, #a9a9a9)' }, `Row: ${this.row}, column: ${this.col},`),
      ' value: ',
      h('strong', this.value),
    ]);
  },
});

type TdWithHost = HTMLTableCellElement & { _host?: HTMLElement };

const componentRenderer: BaseRenderer = (instance, td, row, col, _prop, value) => {
  const cell = td as TdWithHost;

  // The grid reuses cell elements, so keep the component in its own container.
  cell._host ??= document.createElement('div');

  if (!cell.contains(cell._host)) {
    cell.replaceChildren(cell._host);
  }

  render(h(CellDisplay, { row, col, value: String(value) }), cell._host);

  return td;
};

const hotSettings = ref<GridSettings>({
  data: [
    ['Mercedes A 160', 'Q1 2024', '7 200'],
    ['Citroen C4 Coupe', 'Q2 2024', '8 330'],
    ['Audi A4 Avant', 'Q3 2024', '33 900'],
    ['Opel Astra', 'Q4 2024', '5 000'],
    ['BMW 320i Coupe', 'Q1 2025', '30 500'],
  ],
  colHeaders: ['Model', 'Quarter', 'Price (EUR)'],
  columns: [
    { renderer: componentRenderer },
    { renderer: componentRenderer },
    { renderer: componentRenderer },
  ],
  colWidths: 250,
  autoRowSize: false,
  autoColumnSize: false,
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
</script>

<template>
  <div id="example1">
    <HotTable :settings="hotSettings" />
  </div>
</template>
