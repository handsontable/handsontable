<template>
  <hot-table :data="rows" :columns="columns" />
</template>

<script>
// The wrapper is registered globally, so this block never names the package.
export default {
  data() {
    return {
      rows: [[1, 2]],
      columns: [
        { width: null },
      ],
    };
  },
};
</script>
