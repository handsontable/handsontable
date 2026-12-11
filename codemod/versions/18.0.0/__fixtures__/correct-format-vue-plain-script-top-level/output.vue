<template>
  <hot-table :data="rows" :columns="columns" />
</template>

<script>
import { HotTable } from '@handsontable/vue3';

// A plain `<script>` alone exposes only what the component returns: the template binds the prop, not this name.
const columns = [
  // TODO(handsontable-codemod 18.0.0/correct-format-removed): Use valueParser or valueSetter to correct entered values. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#correctformat-option
  { type: 'date', correctFormat: true },
];

export default {
  components: { HotTable },
  props: ['columns', 'rows'],
};
</script>
