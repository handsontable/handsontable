<template>
  <hot-table :renderer-template="template" :data="rows" />
</template>

<script>
import { HotTable } from '@handsontable/vue3';

export default { components: { HotTable } };
</script>
