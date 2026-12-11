<script setup lang="ts">
import { ref, useTemplateRef } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';
import type { GridSettings } from 'handsontable/settings';

registerAllModules();

const hotRef = useTemplateRef<InstanceType<typeof HotTable>>('hotRef');
const output = ref('Type 0 into a unit price, then click Save.');

const hotSettings: GridSettings = {
  data: [
    ['SKU-4821', 'Stainless steel water bottle', 142, 18.5],
    ['SKU-0093', 'Wireless mouse', 67, 24.99],
    ['SKU-1170', 'Ergonomic office chair', 12, 289],
    ['SKU-2208', 'USB-C charging cable', 310, 9.75],
  ],
  colHeaders: ['SKU', 'Product', 'In stock', 'Unit price'],
  columns: [
    { readOnly: true },
    {},
    { type: 'numeric' },
    {
      type: 'numeric',
      // a unit price must be a number greater than 0
      validator: (value: unknown, callback: (valid: boolean) => void) => {
        callback(typeof value === 'number' && value > 0);
      },
    },
  ],
  // `blockCommitOnInvalid` is `true` by default: an invalid pending cell blocks the commit
  pendingChanges: true,
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};

async function save() {
  const pendingChanges = hotRef.value?.hotInstance?.getPlugin('pendingChanges');

  if (!pendingChanges) {
    return;
  }

  // `commitAsync()` waits for the validators, then commits
  if (await pendingChanges.commitAsync()) {
    output.value = 'Saved.';
  } else if (pendingChanges.getChanges().cells.some(cell => !cell.valid)) {
    output.value = 'Fix the invalid cells first.';
  } else {
    output.value = 'Nothing to save.';
  }
}
</script>

<template>
  <div class="example-controls-container">
    <div class="controls">
      <button class="button button--primary button--blue" @click="save">Save</button>
    </div>
    <output class="console">{{ output }}</output>
  </div>
  <div id="example3">
    <HotTable ref="hotRef" :settings="hotSettings" />
  </div>
</template>
