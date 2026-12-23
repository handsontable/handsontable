<template>
  <hot-table :data="rows" :before-autofill="save" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
