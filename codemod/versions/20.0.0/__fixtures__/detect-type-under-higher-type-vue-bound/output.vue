<template>
  <hot-table :data="rows" type="text" :columns="columns" />
  <hot-table :data="rows" :type="'numeric'" :columns="same" />
  <hot-table :data="rows" :columns="free" />
</template>

<script>
import { HotTable } from '@handsontable/vue3';

// The tag that binds the columns is the level above them.
export default {
  components: { HotTable },
  data() {
    return {
      rows: [],
      columns: [
        // TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
        { data: 'quantity', type: 'numeric' },
        { data: 'symbol', type: 'text' },
      ],
      same: [{ type: 'numeric' }],
      free: [{ type: 'numeric' }],
    };
  },
};
</script>
