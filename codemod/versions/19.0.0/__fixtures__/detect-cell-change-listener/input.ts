import Handsontable from 'handsontable';
import type { CellChange, ChangeSource } from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid')!, { data: [[1]] });

hot.addHook('afterChange', (changes: CellChange[] | null, source: ChangeSource) => {
  changes?.forEach(([row]) => save(hot.toPhysicalRow(row)));
});

Handsontable.hooks.add('beforeChangeRender', (changes: CellChange[]) => {
  render(changes);
}, hot);

hot.addHook('afterSelection', () => {});

new Handsontable(document.querySelector('#other')!, {
  data: [[1]],
  afterChange(changes: CellChange[] | null) {
    log(changes);
  },
  beforeChangeRender: (
    changes: CellChange[],
  ) => render(changes),
});
