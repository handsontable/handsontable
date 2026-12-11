<template>
  <hot-table type="date" :columns="columns" />
  <div ref="preview"></div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import Handsontable from 'handsontable';
import { HotTable } from '@handsontable/vue3';

// The bound column has the type of its tag. The grid made below is another grid, so its type is not above the column.
const columns = [{ type: 'date' }];
const preview = ref(null);

onMounted(() => {
  new Handsontable(preview.value, { type: 'text', data: [] });
});
</script>
