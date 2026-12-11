<template>
  <div class="positions">
    <hot-table :settings="settings" />
  </div>
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

const settings = { columns: [{ type: 'dropdown', source: ['EUR', 'USD', 'GBP'] }] };
</script>

<style scoped>
:deep(.autocompleteEditor) td.current {
  font-weight: 600;
}

:deep(.handsontable.listbox) .htCore td {
  color: #1a42e8;
}

:deep(.ht-editor__list) .ht-listbox__option[data-ht-active] {
  font-weight: 600;
}
</style>
