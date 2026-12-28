<template>
  <hot-table :settings="hotSettings" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default {
  components: { HotTable },
  data() {
    return { hotSettings: { data: [], formulas: true } };
  },
};
</script>
