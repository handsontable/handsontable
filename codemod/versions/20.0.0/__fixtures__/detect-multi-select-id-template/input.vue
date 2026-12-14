<template>
  <hot-table :settings="settings" />
</template>

<script setup lang="ts">
import { HotTable } from '@handsontable/vue3';

const settings = { columns: [{ type: 'multiselect', source: ['EUR', 'USD', 'GBP'] }] };
</script>

<style>
#ht-multi-select-editor-search-input {
  font-family: monospace;
}
</style>
