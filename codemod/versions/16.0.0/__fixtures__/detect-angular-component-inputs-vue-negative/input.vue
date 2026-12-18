<template>
  <hot-table :data="rows" :col-headers="['[id]=x']" class="grid">
    <hot-column v-for="column in columns" :key="column" :data="column" title="Name" />
  </hot-table>
</template>

<script>
import { HotTable, HotColumn } from '@handsontable/vue3';

export default { components: { HotTable, HotColumn } };
</script>
