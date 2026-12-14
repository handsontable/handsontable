<script setup>
import Handsontable from 'handsontable/base';
import { registerPlugin, Loading } from 'handsontable/plugins';

registerPlugin(Loading);
</script>

<template>
  <Dialog title="Loading" />
</template>
