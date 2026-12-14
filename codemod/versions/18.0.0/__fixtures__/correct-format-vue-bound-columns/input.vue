<template>
  <hot-table :data="rows" :columns="columns" />
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

// The template binds the array, and nothing else writes the name: the columns are certain.
const rows = [];
const columns = [
  { type: 'date', correctFormat: true },
];
</script>
