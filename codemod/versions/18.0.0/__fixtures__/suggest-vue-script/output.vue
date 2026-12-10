<template>
  <hot-table :settings="settings" />
</template>

<script>
import Handsontable from 'handsontable';

export default {
  data() {
    return {
      settings: {
        // TODO(handsontable-codemod 18.0.0/moment-date-format): Replace the string dateFormat with an Intl.DateTimeFormat object. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#migrate-date-and-time-cells-to-iso-8601-format
        columns: [{ type: 'date', dateFormat: 'D.M.YYYY' }],
      },
    };
  },
};
</script>
