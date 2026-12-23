<template>
  <hot-table :data="rows" :after-load-data="save" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
