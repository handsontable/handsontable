<template>
  <hot-table :settings="settings" />
</template>

<script setup lang="ts">
import { HotTable } from '@handsontable/vue3';

const settings = { columns: [{ type: 'multiselect', source: ['EUR', 'USD', 'GBP'] }] };
</script>

<style>
/* TODO(handsontable-codemod 20.0.0/multi-select-search-field-id): Select the multi-select editor's search field by its ht-multi-select-editor-search-input class... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-multi-select-editors-search-field-has-an-id-per-grid */
#ht-multi-select-editor-search-input {
  font-family: monospace;
}
</style>
