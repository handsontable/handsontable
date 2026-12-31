<script setup lang="ts">
import { onMounted, ref, useTemplateRef } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';
import { HyperFormula } from 'hyperformula';
import type { GridSettings } from 'handsontable/settings';

registerAllModules();

const hotRef = useTemplateRef<InstanceType<typeof HotTable>>('hotRef');
const output = ref('Change a quantity or a unit price.');
const currency = { style: 'currency', currency: 'USD', minimumFractionDigits: 2 };
const pendingChanges = () => hotRef.value?.hotInstance?.getPlugin('pendingChanges');

const hotSettings: GridSettings = {
  data: [
    ['Bolts', 50, 2, '=B1*C1', null],
    ['Nuts', 120, 1.5, '=B2*C2', null],
    ['Washers', 80, 0.25, '=B3*C3', null],
    ['Total', null, null, '=SUM(D1:D3)', null],
  ],
  formulas: { engine: HyperFormula },
  colHeaders: ['Item', 'Qty', 'Unit price', 'Order value', 'Status'],
  columns: [
    {},
    { type: 'numeric' },
    { type: 'numeric', numericFormat: currency },
    { type: 'numeric', numericFormat: currency, readOnly: true },
    {
      readOnly: true,
      // the status follows the quantity of its row
      dependsOn: [1],
      valueGetter(value, row, column, cellMeta) {
        const qty = cellMeta.instance.getDataAtCell(row, 1);

        return typeof qty === 'number' ? (qty > 100 ? 'Bulk' : 'Standard') : null;
      },
    },
  ],
  // show what a pending change does to the cells that follow from it
  pendingChanges: { showImpact: true },
  afterUpdateChanges() {
    const affected = pendingChanges()?.getChanges().affected ?? [];

    output.value = affected.length === 0 ? 'Nothing is affected.' : affected
      .map(({ physicalRow, prop, oldValue, newValue }) => `row ${physicalRow + 1}, column ${prop}: ${oldValue} -> ${newValue}`)
      .join('; ');
  },
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};

onMounted(() => {
  // pre-fill one pending change, so its impact shows
  hotRef.value?.hotInstance?.setDataAtCell(0, 1, 150);
});
</script>

<template>
  <div class="example-controls-container">
    <div class="controls">
      <button class="button button--primary button--blue" @click="pendingChanges()?.commit()">Save</button>
      <button class="button button--primary" @click="pendingChanges()?.discard()">Discard</button>
    </div>
    <output class="console">{{ output }}</output>
  </div>
  <div id="example5">
    <HotTable ref="hotRef" :settings="hotSettings" />
  </div>
</template>
