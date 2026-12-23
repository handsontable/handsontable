<template>
  <hot-table :data="rows" :formulas="true" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
