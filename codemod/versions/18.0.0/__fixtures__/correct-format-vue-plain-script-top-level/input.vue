<template>
  <hot-table :data="rows" :columns="columns" />
</template>

<script>
import { HotTable } from '@handsontable/vue3';

// A plain `<script>` alone exposes only what the component returns: the template binds the prop, not this name.
const columns = [
  { type: 'date', correctFormat: true },
];

export default {
  components: { HotTable },
  props: ['columns', 'rows'],
};
</script>
