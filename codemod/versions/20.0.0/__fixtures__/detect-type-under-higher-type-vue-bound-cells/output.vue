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
  // TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
  { row: 0, col: 0, type: 'text' },
];

function cells(row, col) {
  // TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
  return { type: 'numeric' };
}

const literalSame = [{ type: 'text' }];
// TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
const literalOther = [{ type: 'numeric' }];
</script>
