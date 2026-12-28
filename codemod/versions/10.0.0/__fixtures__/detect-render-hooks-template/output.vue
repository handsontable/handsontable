<template>
  <hot-table :data="rows" :before-render="save" />
</template>

<script>
import { HotTable } from '@handsontable/vue';

export default { components: { HotTable } };
</script>
