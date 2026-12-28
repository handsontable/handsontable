<template>
  <hot-table :data="rows" :hidden-row="translate" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
