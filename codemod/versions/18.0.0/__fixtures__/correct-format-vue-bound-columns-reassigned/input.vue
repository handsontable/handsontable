<template>
  <hot-table :data="rows" :columns="columns" />
</template>

<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';

// A later write can swap the array before the grid reads it, so the tool does not delete the key.
const rows = [];
const columns = ref([
  { type: 'date', correctFormat: true },
]);

function reset() {
  columns.value = [];
}
</script>
