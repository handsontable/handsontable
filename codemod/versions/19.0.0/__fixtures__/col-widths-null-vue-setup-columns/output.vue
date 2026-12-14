<template>
  <hot-table :data="rows" :columns="columns" />
  <hot-table :data="rows" v-bind:columns="reactiveColumns" />
</template>

<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';

const rows = [[1, 2]];
const columns = [
  // TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
  { width: null },
  { width: 80 },
];
const reactiveColumns = ref([
  // TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
  { width: null },
]);
</script>
