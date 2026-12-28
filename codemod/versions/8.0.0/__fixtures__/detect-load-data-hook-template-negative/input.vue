<template>
  <hot-table :data="rows" :after-change="save" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
