<template>
  <hot-table :data="rows" :after-deselect="hide" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
