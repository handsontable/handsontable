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
/* TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox */
:deep(.autocompleteEditor) td.current {
  font-weight: 600;
}

/* TODO(handsontable-codemod 20.0.0/autocomplete-list-selector): Update this selector for the new markup of the autocomplete and dropdown lists. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-autocomplete-and-dropdown-lists-are-a-listbox */
:deep(.handsontable.listbox) .htCore td {
  color: #1a42e8;
}

:deep(.ht-editor__list) .ht-listbox__option[data-ht-active] {
  font-weight: 600;
}
</style>
