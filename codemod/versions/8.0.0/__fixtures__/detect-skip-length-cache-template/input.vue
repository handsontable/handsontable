<template>
  <hot-table :data="rows" :skip-length-cache="translate" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
