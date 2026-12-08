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
/* TODO(handsontable-codemod 20.0.0/list-editor-textarea-selector): Select the editor field by its handsontableInput class, not by the textarea tag. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-list-editors-edit-in-a-single-line-input */
:deep(.handsontable) textarea.handsontableInput {
  font-weight: 600;
}

:deep(.handsontable) .handsontableInput {
  color: #1a42e8;
}
</style>
