<template>
  <hot-table :settings="settings" />
</template>

<script setup>
import { HotTable } from '@handsontable/vue3';

// The template binds the settings, and nothing else writes the name: the object is the grid's.
const settings = {
  columns: [
    {
      // TODO(handsontable-codemod 18.0.0/correct-format-removed): Deleted correctFormat here. Use valueParser or valueSetter to correct entered values. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#correctformat-option
      type: 'date'
    },
  ],
};
</script>
