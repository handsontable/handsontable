<template>
  <div ref="grid"></div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import Handsontable from 'handsontable';
import 'handsontable/languages/sr-SP';

const grid = ref<HTMLElement>();

onMounted(() => {
  new Handsontable(grid.value!, { data: [[1]], language: 'sr-SP' });
});
</script>
