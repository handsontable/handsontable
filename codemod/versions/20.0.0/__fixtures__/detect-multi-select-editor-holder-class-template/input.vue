<template>
  <div class="positions">
    <hot-table :settings="settings" />
  </div>
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

const settings = { columns: [{ type: 'multiselect', source: ['EUR', 'USD', 'GBP'] }] };
</script>

<style scoped>
:deep(.handsontableEditor.ht-multi-select-editor) {
  max-height: 240px;
}

:deep(.ht-multi-select-editor) {
  max-height: 240px;
}
</style>
