<template>
  <hot-table :data="rows" :columns="columns" />
  <button type="button" @click="columns = []">Reset</button>
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

// The template assigns the name, so it may hold another array than this one.
const rows = [];
let columns = [
  { type: 'date', correctFormat: true },
];
</script>
