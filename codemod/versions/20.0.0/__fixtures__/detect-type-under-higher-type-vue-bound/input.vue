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
        { data: 'quantity', type: 'numeric' },
        { data: 'symbol', type: 'text' },
      ],
      same: [{ type: 'numeric' }],
      free: [{ type: 'numeric' }],
    };
  },
};
</script>
