import Handsontable from 'handsontable/base';
import {
  registerPlugin, AutoColumnSize, DropdownMenu, Filters, HiddenRows, ManualRowMove, NestedRows, TrimRows,
} from 'handsontable/plugins';
import { registerCellType, CheckboxCellType } from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerCellType(CheckboxCellType);
registerPlugin(AutoColumnSize);
registerPlugin(DropdownMenu);
registerPlugin(Filters);
registerPlugin(HiddenRows);
registerPlugin(ManualRowMove);
registerPlugin(NestedRows);
registerPlugin(TrimRows);

/**
 * A drop between two rows on screen can have trimmed or hidden rows in between, which belong to a parent nobody sees.
 */
describe('NestedRows drop place next to rows that are not shown', () => {
  let container;
  let hot;
  let data;
  let onBeforeRowMove;
  let onAfterRowMove;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  const parent = (name, ...children) => ({ name, __children: children.map(child => ({ name: child })) });
  const createGrid = (rows, settings = {}) => {
    data = rows;
    hot = new Handsontable(container, {
      data,
      columns: [{ data: 'name' }],
      rowHeaders: true,
      nestedRows: true,
      manualRowMove: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
    onBeforeRowMove = jest.fn();
    onAfterRowMove = jest.fn();
    hot.addHook('beforeRowMove', (...args) => onBeforeRowMove(...args));
    hot.addHook('afterRowMove', (...args) => onAfterRowMove(...args));
  };
  const filterBy = (text) => {
    const filters = hot.getPlugin('filters');

    filters.addCondition(0, 'contains', [text]);
    filters.filter();
  };
  const tree = (rows = data) => rows
    .map(({ name, __children: children }) => (children?.length ? `${name}(${tree(children)})` : name)).join(' ');
  const rowOf = name => hot.getDataAtCol(0).indexOf(name);
  const names = () => hot.getDataAtCol(0).join(' ');
  const drag = (moved, dropIndex) => hot.getPlugin('manualRowMove').dragRows(moved.map(rowOf), dropIndex);
  const moves = () => hot.getPlugin('nestedRows').getTreeMoves();
  const step = (moved, dropIndex) => moves().run(() => drag(moved, dropIndex));
  const selectedNames = () => hot.getSelected()
    .map(([from, , to]) => hot.getDataAtCol(0).slice(Math.max(from, 0), to + 1).join(' '));

  it.each([['a drag', drag], ['a step', step]])('puts the row of %s behind the visible row above', (_, move) => {
    createGrid([parent('Eng', 'x1', 'x2'), parent('Sales', 'y1'), parent('Ops', 'xz')], { filters: true });
    filterBy('x');
    expect(names()).toBe('Eng x1 x2 Ops xz');

    move(['x1'], rowOf('Ops'));

    expect(tree()).toBe('Eng(x2 x1) Sales(y1) Ops(xz)');
  });

  it('puts a row dragged up behind the visible row above', () => {
    createGrid([parent('Eng', 'x1', 'x2'), parent('Sales', 'y1'), parent('Ops', 'xz')], { filters: true });
    filterBy('x');

    drag(['xz'], rowOf('Ops'));

    expect(tree()).toBe('Eng(x1 x2 xz) Sales(y1) Ops');
  });

  it.each([['a drag', drag], ['a step', step]])('refuses %s to a place with no visible row above', (_, move) => {
    createGrid([parent('H', 'h1'), parent('xA', 'x1', 'x2')], { filters: true });
    filterBy('x');
    expect(names()).toBe('xA x1 x2');

    move(['x2'], 0);

    expect(tree()).toBe('H(h1) xA(x1 x2)');
    expect(onAfterRowMove).not.toHaveBeenCalled();
    expect(moves().canDrop(0)).toBe(false);
  });

  it('reports and selects the place a drag past hidden rows really takes', () => {
    createGrid([parent('A', 'a1', 'a2'), parent('H', 'h1'), parent('B', 'b1')], { hiddenRows: { rows: [3, 4] } });

    drag(['a1'], rowOf('B'));

    expect(tree()).toBe('A(a2 a1) H(h1) B(b1)');
    expect(onBeforeRowMove.mock.calls).toEqual([[[1], 2, 3, true]]);
    expect(onAfterRowMove.mock.calls).toEqual([[[1], 2, 3, true, true]]);
    expect(selectedNames()).toEqual(['a1']);
  });

  it.each([['a drag', drag], ['a step', step]])('keeps %s among the children of a trimmed parent', (_, move) => {
    createGrid([parent('A', 'a1', 'a2', 'a3'), parent('B', 'b1')], { trimRows: [0] });

    move(['a3'], 0);

    expect(tree()).toBe('A(a3 a1 a2) B(b1)');
    expect(names()).toBe('a3 a1 a2 B b1');
  });

  it('drops into a collapsed parent, and selects that parent', () => {
    createGrid([parent('A', 'a1', 'a2'), parent('B', 'b1'), parent('C', 'c1')]);
    hot.getPlugin('nestedRows').collapseParent(rowOf('B'));

    drag(['a1'], rowOf('C'));

    expect(tree()).toBe('A(a2) B(b1 a1) C(c1)');
    expect(selectedNames()).toEqual(['B']);
  });

  it('drops into the collapsed parent above when a filter leaves out the parent in between', () => {
    createGrid([parent('Ax', 'x1', 'x2'), parent('Bx', 'x3'), parent('Gone', 'g1'), parent('Cx', 'x4')],
      { filters: true });
    filterBy('x');
    hot.getPlugin('nestedRows').collapseParent(rowOf('Bx'));
    expect(names()).toBe('Ax x1 x2 Bx Cx x4');

    drag(['x1'], rowOf('Cx'));

    expect(tree()).toBe('Ax(x2) Bx(x3 x1) Gone(g1) Cx(x4)');
    expect(selectedNames()).toEqual(['Bx']);
  });

  describe('behind a collapsed parent that ends with a parent left out', () => {
    const rows = () => [
      parent('A', 'x1', 'x2'),
      { name: 'B', __children: [{ name: 'x3' }, parent('Out', 'o1')] },
      parent('C', 'x4'),
    ];

    it.each([
      ['a filter', { filters: true }, () => filterBy('x')],
      ['TrimRows', { trimRows: [5, 6] }, () => {}],
      ['HiddenRows', { hiddenRows: { rows: [5, 6] } }, () => {}, 'A x1 x2 B x3 Out o1 C x4'],
    ])('drops into the collapsed parent itself with %s', (_, settings, leaveOut, shown = 'A x1 x2 B x3 C x4') => {
      createGrid(rows(), settings);
      leaveOut();
      expect(names()).toBe(shown);
      hot.getPlugin('nestedRows').collapseParent(rowOf('B'));

      drag(['x1'], rowOf('C'));

      expect(tree()).toBe('A(x2) B(x3 Out(o1) x1) C(x4)');
      expect(selectedNames()).toEqual(['B']);
    });

    it('drops into the collapsed parent also when the parent left out is its only child', () => {
      createGrid([parent('A', 'a1', 'a2'), { name: 'B', __children: [parent('Out', 'o1')] }, parent('C', 'c1')],
        { trimRows: [4, 5] });
      hot.getPlugin('nestedRows').collapseParent(rowOf('B'));

      drag(['a1'], rowOf('C'));

      expect(tree()).toBe('A(a2) B(Out(o1) a1) C(c1)');
    });
  });

  it('puts the rows back at their recorded place, also behind hidden rows', () => {
    createGrid([parent('A', 'a1', 'a2'), parent('H', 'h1', 'h2')], { hiddenRows: { rows: [3, 4] } });

    const origin = moves().captureOrigin([rowOf('h2')]);
    const before = tree();

    step(['h2'], rowOf('a1'));
    expect(tree()).toBe('A(h2 a1 a2) H(h1)');
    onBeforeRowMove.mockClear();

    expect(moves().restore(origin, () => drag(['h2'], 6))).toBe(true);
    expect(tree()).toBe(before);
    expect(onBeforeRowMove.mock.calls).toEqual([[[1], 5, 6, true]]);
  });
});
