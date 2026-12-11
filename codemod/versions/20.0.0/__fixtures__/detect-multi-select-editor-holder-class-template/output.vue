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
/* TODO(handsontable-codemod 20.0.0/multi-select-editor-holder-class): Update this selector for the new markup of the multi-select editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox */
:deep(.handsontableEditor.ht-multi-select-editor) {
  max-height: 240px;
}

:deep(.ht-multi-select-editor) {
  max-height: 240px;
}
</style>
