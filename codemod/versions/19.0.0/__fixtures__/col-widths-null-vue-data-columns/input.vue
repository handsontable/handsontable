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
        { width: null },
        { width: 80 },
      ],
    };
  },
};
</script>
