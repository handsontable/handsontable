<template>
  <hot-table :data="rows" :before-row-move="save" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
