import Handsontable from 'handsontable';
import type { AppliedCellChange, CellChange, ChangeSource } from 'handsontable';

// A note that once typed the listener with CellChange[].
const hot = new Handsontable(document.querySelector('#grid')!, { data: [[1]] });

hot.addHook('afterChange', (changes: AppliedCellChange[] | null, source: ChangeSource) => {
  changes?.forEach(change => save(hot.getPhysicalRowOfChange(change)));
});

hot.addHook('beforeChangeRender', (changes: AppliedCellChange[]) => {
  render(changes);
});

// beforeChange still passes CellChange[], and a helper or an untyped listener names no listener parameter.
hot.addHook('beforeChange', (changes: CellChange[]) => {
  check(changes);
});

function describeChange(change: CellChange) {
  return change.join();
}

hot.addHook('afterChange', () => describeChange(['CellChange', 0, 1, 2] as unknown as CellChange));
