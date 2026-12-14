<template>
  <div :columns="columns"></div>
  <hot-table v-bind="settings" />
  <hot-table :columns="state.columns" />
  <hot-table columns="columns" />
</template>

<script>
import { HotTable } from '@handsontable/vue3';

// No wrapper element binds a name of the script to its columns.
export default {
  components: { HotTable },
  data() {
    return {
      columns: [{ width: null }],
      settings: { colHeaders: true },
      state: { columns: [{ width: null }] },
    };
  },
};
</script>
