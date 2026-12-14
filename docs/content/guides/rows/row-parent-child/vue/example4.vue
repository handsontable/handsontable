<script setup lang="ts">
import { HotTable } from '@handsontable/vue3';
import { registerAllModules } from 'handsontable/registry';
import type { GridSettings } from 'handsontable/settings';

registerAllModules();

interface PlanRow {
  task: string;
  owner?: string | null;
  dueDate?: string | null;
  status?: string | null;
  __children?: PlanRow[];
}

const data: PlanRow[] = [
  { task: 'Plan the release', owner: null, dueDate: null, status: null, __children: [
    { task: 'Scope', owner: null, dueDate: null, status: null, __children: [
      { task: 'Collect feature requests', owner: 'Ana García', dueDate: '2027-01-15', status: 'Done' },
      { task: 'Prioritize the backlog', owner: 'James Okafor', dueDate: '2027-01-22', status: 'Done' },
    ] },
    { task: 'Design', owner: null, dueDate: null, status: null, __children: [
      { task: 'Draft the API changes', owner: 'Li Wei', dueDate: '2027-02-05', status: 'In progress' },
      { task: 'Review the API changes', owner: 'Ana García', dueDate: '2027-02-12', status: 'Not started' },
    ] },
  ] },
  { task: 'Build', owner: null, dueDate: null, status: null, __children: [
    { task: 'Implement the API', owner: 'Li Wei', dueDate: '2027-03-05', status: 'Not started' },
    { task: 'Update API docs', owner: 'James Okafor', dueDate: '2027-03-12', status: 'Blocked' },
  ] },
];

// Outline numbers ("1", "1.2", "1.2.1") in the order the rows appear in the tree.
const outlineNumbers = (rows: PlanRow[], prefix = ''): string[] =>
  rows.flatMap((row, index) => {
    const label = `${prefix}${index + 1}`;

    return [label, ...outlineNumbers(row.__children ?? [], `${label}.`)];
  });

// A plain object: nothing here changes, so the grid needs no reactive updates.
const hotSettings: GridSettings = {
  data,
  colHeaders: ['Task', 'Owner', 'Due date', 'Status'],
  columns: [{ data: 'task' }, { data: 'owner' }, { data: 'dueDate' }, { data: 'status' }],
  // Custom labels, kept with their rows when you collapse a parent.
  rowHeaders: outlineNumbers(data),
  bindRowsWithHeaders: true,
  // Wide enough for the label, the indentation, and the collapse button.
  rowHeaderWidth: 110,
  nestedRows: true,
  contextMenu: true,
  navigableHeaders: true,
  autoWrapRow: true,
  autoWrapCol: true,
  height: 'auto',
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
};
</script>

<template>
  <div id="example4">
    <HotTable :settings="hotSettings" />
  </div>
</template>
