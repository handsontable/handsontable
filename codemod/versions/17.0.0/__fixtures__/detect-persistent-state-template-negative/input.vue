<template>
  <hot-table :persistent-state-key="key" :data="rows"></hot-table>
  <layout-store :persistent="true"></layout-store>
  <hot-table :persistent-state-saved="x" @persistent-state-loaded="onLoaded"></hot-table>
  <p>persistentState was removed in 17.0.</p>
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

const key = 'grid';
const rows = [[1, 2]];
</script>
