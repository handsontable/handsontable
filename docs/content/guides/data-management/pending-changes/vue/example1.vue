<script setup lang="ts">
import { ref, useTemplateRef } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';
import type { GridSettings } from 'handsontable/settings';

registerAllModules();

const hotRef = useTemplateRef<InstanceType<typeof HotTable>>('hotRef');
const hasChanges = ref(false);
const total = ref(0);
const output = ref('Edit a cell, then save or discard your changes.');
const getPlugin = () => hotRef.value?.hotInstance?.getPlugin('pendingChanges');

// A plain object, not a ref: only the status beside the grid changes.
const hotSettings: GridSettings = {
  data: [
    ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142, 18.5],
    ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67, 24.99],
    ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12, 289],
    ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310, 9.75],
    ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0, 42],
  ],
  colHeaders: ['SKU', 'Product', 'Supplier', 'In stock', 'Unit price'],
  columns: [
    { readOnly: true },
    {},
    {},
    { type: 'numeric' },
    { type: 'numeric', numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2 } },
  ],
  pendingChanges: true,
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  // Fires once per edit, undo, save, or discard that changes what is pending.
  afterUpdateChanges: (summary) => {
    hasChanges.value = summary.hasChanges;
    total.value = summary.total;
  },
  afterCommitChanges: (changes) => {
    output.value = `Saved ${changes.cells.length} changed cell(s).`;
  },
  afterDiscardChanges: () => {
    output.value = 'Changes discarded.';
  },
};
</script>

<template>
  <div class="example-controls-container">
    <div class="controls">
      <button class="button button--primary button--blue" :disabled="!hasChanges" @click="getPlugin()?.commitAsync()">
        Save
      </button>
      <button class="button button--primary button--blue" :disabled="!hasChanges" @click="getPlugin()?.discard()">
        Discard
      </button>
      <span>{{ total === 1 ? '1 unsaved change' : `${total} unsaved changes` }}</span>
    </div>
    <output class="console">{{ output }}</output>
  </div>
  <div id="example1">
    <HotTable ref="hotRef" :settings="hotSettings" />
  </div>
</template>
