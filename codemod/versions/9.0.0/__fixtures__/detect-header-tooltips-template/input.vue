<template>
  <hot-table :data="rows" :header-tooltips="true" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
