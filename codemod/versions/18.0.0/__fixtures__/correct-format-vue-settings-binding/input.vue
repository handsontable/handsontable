<template>
  <hot-table :settings="settings" />
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

// The template binds the settings, and nothing else writes the name: the object is the grid's.
const settings = {
  columns: [
    { type: 'date', correctFormat: true },
  ],
};
</script>
