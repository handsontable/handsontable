<template>
  <hot-table :data="rows" :columns="columns" />
</template>

<script lang="ts">
// A block that names no package of the grid and that the parser cannot read is left alone.
export default {
  data() {
    return { rows: [], columns: [{ data: 0, width: null }] }
  },
} as const satisfies
</script>
