<script setup lang="ts">
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';
import type { GridSettings } from 'handsontable/settings';
import type { DropdownMenuSection } from 'handsontable/plugins/dropdownMenu';

// register Handsontable's modules
registerAllModules();

const renameColumn: DropdownMenuSection = {
  key: 'renameColumn',
  title: 'Rename column',
  render(element, { hot, column, close }) {
    // Build the controls in the menu's own document.
    const doc = element.ownerDocument;
    const label = doc.createElement('label');
    const input = doc.createElement('input');
    const apply = doc.createElement('button');

    input.value = String(hot.getColHeader(column));
    label.append('Header', input);
    apply.type = 'button';
    apply.textContent = 'Apply';
    apply.addEventListener('click', () => {
      const headers = hot.getColHeader() as string[];

      headers[column] = input.value.trim() || headers[column];
      hot.updateSettings({ colHeaders: headers });
      close();
    });
    element.append(label, apply);
  },
};

// A plain object: the grid owns its headers after the first render.
const hotSettings: GridSettings = {
  data: [
    ['Acme Corp', 'Q1 2025', '$4.2M', 'North America'],
    ['Vertex Industries', 'Q1 2025', '$18.7M', 'Europe'],
    ['Harbor Goods', 'Q2 2025', '$7.9M', 'Asia Pacific'],
    ['Alpine Supply Co.', 'Q2 2025', '$12.3M', 'Europe'],
    ['Northwind Traders', 'Q3 2025', '$9.6M', 'North America'],
  ],
  colHeaders: ['Company', 'Quarter', 'Revenue', 'Region'],
  autoWrapRow: true,
  autoWrapCol: true,
  height: 'auto',
  dropdownMenu: { items: ['make_read_only', '---------', 'alignment'], sections: [renameColumn] },
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};
</script>

<template>
  <div id="example3">
    <HotTable :settings="hotSettings" />
  </div>
</template>
