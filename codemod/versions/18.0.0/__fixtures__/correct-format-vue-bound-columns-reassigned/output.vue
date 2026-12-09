<template>
  <hot-table :data="rows" :columns="columns" />
</template>

<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';

// A later write can swap the array before the grid reads it, so the tool does not delete the key.
const rows = [];
const columns = ref([
  // TODO(handsontable-codemod 18.0.0/correct-format-removed): Use valueParser or valueSetter to correct entered values. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#correctformat-option
  { type: 'date', correctFormat: true },
]);

function reset() {
  columns.value = [];
}
</script>
