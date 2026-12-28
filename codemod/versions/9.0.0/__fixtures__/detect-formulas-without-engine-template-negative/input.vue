<template>
  <hot-table :data="rows" :formulas="{ engine }" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
