<template>
  <hot-table :data="rows" type="numeric">
    <hot-column data="symbol" type="text" />
    <hot-column data="quantity" />
  </hot-table>
</template>

<script setup>
import { HotTable, HotColumn } from '@handsontable/vue3';

const rows = [];
</script>
