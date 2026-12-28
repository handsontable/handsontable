<template>
  <hot-table :data="rows" :formulas="{ variables: { RATE: 3 } }" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
