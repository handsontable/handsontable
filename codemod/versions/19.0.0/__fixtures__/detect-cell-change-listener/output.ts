import Handsontable from 'handsontable';
import type { CellChange, ChangeSource } from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid')!, { data: [[1]] });

// TODO(handsontable-codemod 19.0.0/cell-change-listener): Check that this listener handles a change whose row is null. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#a-change-that-waits-for-its-validator-stays-on-its-record
hot.addHook('afterChange', (changes: CellChange[] | null, source: ChangeSource) => {
  changes?.forEach(([row]) => save(hot.toPhysicalRow(row)));
});

// TODO(handsontable-codemod 19.0.0/cell-change-listener): Check that this listener handles a change whose row is null. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#a-change-that-waits-for-its-validator-stays-on-its-record
Handsontable.hooks.add('beforeChangeRender', (changes: CellChange[]) => {
  render(changes);
}, hot);

hot.addHook('afterSelection', () => {});

new Handsontable(document.querySelector('#other')!, {
  data: [[1]],
  // TODO(handsontable-codemod 19.0.0/cell-change-listener): Check that this listener handles a change whose row is null. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#a-change-that-waits-for-its-validator-stays-on-its-record
  afterChange(changes: CellChange[] | null) {
    log(changes);
  },
  // TODO(handsontable-codemod 19.0.0/cell-change-listener): Check that this listener handles a change whose row is null. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#a-change-that-waits-for-its-validator-stays-on-its-record
  beforeChangeRender: (
    changes: CellChange[],
  ) => render(changes),
});
