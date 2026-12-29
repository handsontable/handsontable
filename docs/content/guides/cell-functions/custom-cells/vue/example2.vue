<script setup lang="ts">
import { ref, h, render } from 'vue';
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';
import type Handsontable from 'handsontable/base';
import type { GridSettings } from 'handsontable/settings';

registerAllModules();

type ImageCellProps = { src: string; alt: string };

const ImageCell = (props: ImageCellProps) =>
  h('img', {
    src: props.src,
    alt: props.alt,
    onMousedown: (event: MouseEvent) => event.preventDefault(),
  });

type TdWithHost = HTMLTableCellElement & { _host?: HTMLElement };

function imageComponentRenderer(
  instance: Handsontable,
  td: HTMLTableCellElement,
  row: number,
  _col: number,
  _prop: string | number,
  value: unknown
): HTMLTableCellElement {
  const vnode = h(ImageCell, { src: String(value ?? ''), alt: String(instance.getDataAtCell(row, 0) ?? '') });

  const cell = td as TdWithHost;

  // The grid reuses cell elements, so keep the component in its own container.
  cell._host ??= document.createElement('div');

  if (!cell.contains(cell._host)) {
    cell.replaceChildren(cell._host);
  }

  render(vnode, cell._host);

  return td;
}

const hotSettings = ref<GridSettings>({
  data: [
    ['Professional JavaScript for Web Developers',
      '/docs/img/examples/professional-javascript-developers-nicholas-zakas.jpg'],
    ['JavaScript: The Good Parts',
      '/docs/img/examples/javascript-the-good-parts.jpg'],
  ],
  columns: [
    {},
    {
      renderer: imageComponentRenderer,
    },
  ],
  colHeaders: true,
  minRowHeights: 55,
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
});
</script>

<template>
  <div id="example2">
    <HotTable :settings="hotSettings" />
  </div>
</template>
