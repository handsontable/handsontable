<template>
  <hot-table :data="rows" :modify-row-count="1" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
