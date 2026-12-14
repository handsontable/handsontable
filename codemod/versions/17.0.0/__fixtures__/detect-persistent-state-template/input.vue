<template>
  <hot-table :persistent-state="true" :data="rows" license-key="non-commercial-and-evaluation"></hot-table>
  <hot-table persistentState :data="rows"></hot-table>
  <hot-table :persistent-state-save="onSave" @persistent-state-load="onLoad"></hot-table>
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

const rows = [[1, 2]];
</script>
