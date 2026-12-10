<template>
  <!-- <hot-table :data="rows" :columns="columns" /> -->
  <p>The grid is off.</p>
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

const rows = [];
const columns = [
  // TODO(handsontable-codemod 18.0.0/correct-format-removed): Use valueParser or valueSetter to correct entered values. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#correctformat-option
  { type: 'date', correctFormat: true },
];
</script>
