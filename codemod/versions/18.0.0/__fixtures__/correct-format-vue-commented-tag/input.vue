<template>
  <!-- <hot-table :data="rows" :columns="columns" /> -->
  <p>The grid is off.</p>
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

const rows = [];
const columns = [
  { type: 'date', correctFormat: true },
];
</script>
