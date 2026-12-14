<script setup>
import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';
import { HotTable } from '@handsontable/vue3';

registerPlugin(Loading);
</script>

<template>
  <hot-table :data="[]" loading />
</template>
