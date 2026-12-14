<template>
  <hot-table :settings="settings" />
</template>

<style scoped>
.ht-theme-main {
  /* TODO(handsontable-codemod 18.0.0/css-wrapper-border-width): Draw the outer border with a box-shadow on the root wrapper, because 18.0 removed this variable. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#update-theme-wrapper-border-variables */
  --ht-wrapper-border-width: 1px;
}
</style>
