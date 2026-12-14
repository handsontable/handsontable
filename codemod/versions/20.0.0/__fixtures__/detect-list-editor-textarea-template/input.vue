<template>
  <div class="positions">
    <hot-table :settings="settings" />
  </div>
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

const settings = { columns: [{ type: 'autocomplete', source: ['EUR', 'USD', 'GBP'] }] };
</script>

<style scoped>
:deep(.handsontable) textarea.handsontableInput {
  font-weight: 600;
}

:deep(.handsontable) .handsontableInput {
  color: #1a42e8;
}
</style>
