<template>
  <hot-table :data="rows" :columns="columns" />
  <hot-table :data="rows" v-bind:columns="reactiveColumns" />
</template>

<script setup>
import { ref } from 'vue';
import { HotTable } from '@handsontable/vue3';

const rows = [[1, 2]];
const columns = [
  { width: null },
  { width: 80 },
];
const reactiveColumns = ref([
  { width: null },
]);
</script>
