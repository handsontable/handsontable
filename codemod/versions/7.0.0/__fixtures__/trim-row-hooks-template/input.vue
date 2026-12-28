<template>
  <hot-table :after-trim-row="onTrim" />
  <hot-table @after-untrim-row="onUntrim" />
</template>
