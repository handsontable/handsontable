<template>
  <hot-table :data="rows" :observe-changes="true" />
  <hot-table :data="rows" @after-changes-observed="save" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
