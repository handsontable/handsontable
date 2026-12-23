<template>
  <hot-table :data="rows" :hidden-row-count="1" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
