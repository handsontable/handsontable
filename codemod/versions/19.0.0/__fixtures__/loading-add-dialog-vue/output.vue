<script setup>
import Handsontable from 'handsontable/base';
import { registerPlugin, Loading, Dialog } from 'handsontable/plugins';
import { HotTable } from '@handsontable/vue3';

registerPlugin(Dialog);
registerPlugin(Loading);
</script>

<template>
  <hot-table :data="[]" loading />
</template>
