<template>
  <hot-table :data="rows" :afterSelection="show" />
  <hot-table :data="rows" @after-selection-end="show" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
