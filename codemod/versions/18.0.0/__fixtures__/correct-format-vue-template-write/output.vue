<template>
  <hot-table :data="rows" :columns="columns" />
  <button type="button" @click="columns = []">Reset</button>
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

// The template assigns the name, so it may hold another array than this one.
const rows = [];
let columns = [
  // TODO(handsontable-codemod 18.0.0/correct-format-removed): Use valueParser or valueSetter to correct entered values. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#correctformat-option
  { type: 'date', correctFormat: true },
];
</script>
