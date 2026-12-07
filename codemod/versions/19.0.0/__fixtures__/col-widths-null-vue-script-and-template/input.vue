<template>
  <hot-table :data="rows" :col-widths="null" license-key="my-own-key"></hot-table>
</template>

<script>
import Handsontable from 'handsontable';

export default {
  mounted() {
    new Handsontable(this.$el, { data: [[1]], colWidths: null });
  },
};
</script>
