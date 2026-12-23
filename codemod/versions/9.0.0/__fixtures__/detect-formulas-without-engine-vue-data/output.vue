<template>
  <hot-table :settings="hotSettings" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default {
  components: { HotTable },
  data() {
    // TODO(handsontable-codemod 9.0.0/formulas-without-engine): Pass a HyperFormula engine to the formulas option. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#plugin-initialization
    return { hotSettings: { data: [], formulas: true } };
  },
};
</script>
