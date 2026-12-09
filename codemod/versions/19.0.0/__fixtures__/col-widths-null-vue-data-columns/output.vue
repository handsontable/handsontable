<template>
  <hot-table :data="rows" :columns="columns" />
</template>

<script>
import { HotTable } from '@handsontable/vue3';

// The columns of the options API: the template binds them.
export default {
  components: { HotTable },
  data() {
    return {
      rows: [[1, 2]],
      columns: [
        // TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
        { width: null },
        { width: 80 },
      ],
    };
  },
};
</script>
