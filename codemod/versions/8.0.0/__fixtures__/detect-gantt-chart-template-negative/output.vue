<template>
  <hot-table :data="rows" class="gantt-chart" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
