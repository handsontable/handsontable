<template>
  <hot-table :data="rows" :after-change="save" class="observe-changes" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
