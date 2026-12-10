import Handsontable from 'handsontable';
import type { AppliedCellChange, ChangeSource } from 'handsontable';

// A note that once typed the listener with CellChange[].
const hot = new Handsontable(document.querySelector('#grid')!, { data: [[1]] });

hot.addHook('afterChange', (changes: AppliedCellChange[] | null, source: ChangeSource) => {
  changes?.forEach(change => save(hot.getPhysicalRowOfChange(change)));
});

hot.addHook('beforeChangeRender', (changes: AppliedCellChange[]) => {
  render(changes);
});
