<template>
  <hot-table :columns="columns" :cell="cellMeta" />
  <hot-table type="text" :cells="cells" />
  <hot-table :settings="{ type: 'text' }" :columns="literalSame" />
  <hot-table :settings="{ type: 'text' }" :columns="literalOther" />
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

const columns = [{ type: 'numeric' }];
const cellMeta = [
  { row: 0, col: 0, type: 'text' },
];

function cells(row, col) {
  return { type: 'numeric' };
}

const literalSame = [{ type: 'text' }];
const literalOther = [{ type: 'numeric' }];
</script>
