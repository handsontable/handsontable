<template>
  <hot-table :data="rows" language="sr-Latn-RS">
    <hot-column language="sr-SP" />
  </hot-table>
  <HotTable :data="rows" :language="lang === 'sr-SP' ? 'sr-SP' : 'en-US'" />
</template>

<script setup lang="ts">
import { HotTable, HotColumn } from '@handsontable/vue3';

const rows = [[1, 2]];
const lang = 'pl-PL';
</script>
