import Handsontable from 'handsontable/base';
import { registerPlugin, NestedRows, UndoRedo } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(NestedRows);
registerPlugin(UndoRedo);

/**
 * A detach moves a row with its descendants to another place in the tree. The collapsed parents have to stay the same
 * records, wherever their rows end up.
 */
describe('NestedRows collapsed parents after a detach', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: [
        { name: 'R', __children: [{ name: 'P', __children: [{ name: 'p1' }, { name: 'p2' }] }, { name: 'r2' }] },
        { name: 'S', __children: [{ name: 's1' }, { name: 's2' }] },
        { name: 'T', __children: [{ name: 't1' }, { name: 't2' }] },
        { name: 'U', __children: [{ name: 'u1' }] },
      ],
      columns: [{ data: 'name' }],
      rowHeaders: true,
      nestedRows: true,
      undo: true,
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  const names = () => hot.getDataAtCol(0).join(' ');
  const rowOf = name => hot.getDataAtCol(0).indexOf(name);

  it.each([
    ['the collapsed parent itself', ['P'], 'P', 'R P r2 S s1 s2 T t1 t2 U u1', 'R r2 S s1 s2 T t1 t2 U u1 P'],
    ['a collapsed parent, with one below it', ['P', 'T'], 'P', 'R P r2 S s1 s2 T U u1', 'R r2 S s1 s2 T U u1 P'],
    ['an expanded parent above a collapsed one', ['S'], 'P', 'R P p1 p2 r2 S T t1 t2 U u1',
      'R r2 S T t1 t2 U u1 P p1 p2'],
    ['a leaf above a collapsed parent', ['T'], 'r2', 'R P p1 p2 r2 S s1 s2 T U u1', 'R P p1 p2 S s1 s2 T U u1 r2'],
  ])('stay collapsed after a detach of %s, an undo and a redo', (_, collapsed, detached, before, after) => {
    collapsed.forEach(name => hot.getPlugin('nestedRows').collapseParent(rowOf(name)));
    expect(names()).toBe(before);

    hot.getPlugin('nestedRows').dataManager.detachFromParent([rowOf(detached), 0, rowOf(detached), 0]);
    expect(names()).toBe(after);

    hot.getPlugin('undoRedo').undo();
    expect(names()).toBe(before);

    hot.getPlugin('undoRedo').redo();
    expect(names()).toBe(after);
  });
});
