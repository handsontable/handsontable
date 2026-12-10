<template>
  <hot-table :data="rows" :columns="columns" />
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

// The template binds the array, and nothing else writes the name: the columns are certain.
const rows = [];
const columns = [
  {
    // TODO(handsontable-codemod 18.0.0/correct-format-removed): Deleted correctFormat here. Use valueParser or valueSetter to correct entered values. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#correctformat-option
    type: 'date'
  },
];
</script>
