<template>
  <hot-table :settings="settings" />
</template>

<script>
import Handsontable from 'handsontable';

export default {
  data() {
    return {
      settings: {
        columns: [{ type: 'date', dateFormat: 'D.M.YYYY' }],
      },
    };
  },
};
</script>
