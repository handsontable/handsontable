<template>
  <hot-table :data="rows" :after-column-resize="save" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
