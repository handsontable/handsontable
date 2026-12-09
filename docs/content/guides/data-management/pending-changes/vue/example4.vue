<script setup lang="ts">
import { ref, useTemplateRef, watch } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';
import type { GridSettings } from 'handsontable/settings';

registerAllModules();

const hotRef = useTemplateRef<InstanceType<typeof HotTable>>('hotRef');
const removed = ref<'strike' | 'hide'>('strike');
const getPlugin = () => hotRef.value?.hotInstance?.getPlugin('pendingChanges');

const hotSettings: GridSettings = {
  data: [
    ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142],
    ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67],
    ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12],
    ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310],
    ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0],
  ],
  colHeaders: ['SKU', 'Product', 'Supplier', 'In stock'],
  rowHeaders: true,
  // right-click a cell to insert or remove rows and columns
  contextMenu: true,
  pendingChanges: { removed: 'strike' },
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};

// switch between striking removed rows and columns through and hiding them
watch(removed, (value) => {
  hotRef.value?.hotInstance?.updateSettings({ pendingChanges: { removed: value } });
});
</script>

<template>
  <div class="example-controls-container">
    <div class="controls">
      <label for="example4-removed">Removed rows and columns</label>
      <select id="example4-removed" v-model="removed">
        <option value="strike">Strike through</option>
        <option value="hide">Hide</option>
      </select>
      <button class="button button--primary button--blue" @click="getPlugin()?.commit()">Save</button>
      <button class="button button--primary button--blue" @click="getPlugin()?.discard()">Discard</button>
    </div>
  </div>
  <div id="example4">
    <HotTable ref="hotRef" :settings="hotSettings" />
  </div>
</template>
