<template>
  <hot-table :data="rows" :width="null">
    <hot-column :width="null" />
    <hot-column :width="120" />
  </hot-table>
</template>

<script setup>
import { HotTable, HotColumn } from '@handsontable/vue3';

const rows = [[1, 2]];
</script>
