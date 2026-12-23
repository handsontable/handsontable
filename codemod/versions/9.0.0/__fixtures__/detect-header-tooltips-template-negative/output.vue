<template>
  <hot-table :data="rows" class="header-tooltips" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
