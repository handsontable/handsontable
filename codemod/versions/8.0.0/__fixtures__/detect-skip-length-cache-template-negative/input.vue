<template>
  <hot-table :data="rows" :skip-length-cache-count="1" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
