<template>
  <hot-table :data="rows" :gantt-chart="true" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
