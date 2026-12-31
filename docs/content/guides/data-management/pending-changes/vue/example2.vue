<script setup lang="ts">
import { onMounted, ref, useTemplateRef } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';
import type { GridSettings } from 'handsontable/settings';

registerAllModules();

const hotRef = useTemplateRef<InstanceType<typeof HotTable>>('hotRef');
const output = ref('Edit a cell, then click Show changes.');
const headers = ['SKU', 'Product', 'Supplier', 'In stock', 'Unit price'];

const hotSettings: GridSettings = {
  data: [
    ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142, 18.5],
    ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67, 24.99],
    ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12, 289],
    ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310, 9.75],
    ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0, 42],
  ],
  colHeaders: headers,
  columns: [{ readOnly: true }, {}, {}, { type: 'numeric' }, { type: 'numeric' }],
  // show the saved value, crossed out, before the new one
  pendingChanges: { showPrevious: true },
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};

onMounted(() => {
  // pre-fill two pending changes, so there is something to read
  hotRef.value?.hotInstance?.setDataAtCell([[1, 2, 'Summit Trading'], [2, 1, 'Mesh office chair']]);
});

function showChanges() {
  const hot = hotRef.value?.hotInstance;
  const cells = hot?.getPlugin('pendingChanges').getChanges().cells ?? [];

  // `physicalRow` is a physical index: `getSourceDataAtCell()` takes physical indexes too
  output.value = cells.length === 0 ? 'Nothing is pending.' : cells
    .map(({ physicalRow, prop, oldValue, newValue }) => (
      `${hot?.getSourceDataAtCell(physicalRow, 0)}, ${headers[prop as number]}: ${oldValue} -> ${newValue}`
    ))
    .join('; ');
}
</script>

<template>
  <div class="example-controls-container">
    <div class="controls">
      <button class="button button--primary button--blue" @click="showChanges">Show changes</button>
    </div>
    <output class="console">{{ output }}</output>
  </div>
  <div id="example2">
    <HotTable ref="hotRef" :settings="hotSettings" />
  </div>
</template>
