import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import {
  RowHoldPage, movedBoxes, type HoldSnapshot, type ScriptScroll, type TreeRow,
} from '../fixtures/pages/RowHoldPage';

/**
 * The row hold: a vertical scroll that no input explains keeps the rows it scrolls away.
 *
 * A screen reader that walks a virtualized grid row by row scrolls it without a key, a wheel or a
 * pointer the page can see, and so does a script that writes `scrollTop` or calls `scrollIntoView()`.
 * The grid answers such a scroll with a hold: a row that leaves the rendered rows keeps its row element,
 * its role and its `aria-rowindex`, and loses only its cells, so the reader's place in the table is not
 * taken away under it. These tests scroll as a script does and pin what stays: the same elements, in
 * order, without cells, with the viewport laid out exactly as it is without a hold.
 */

/**
 * How many rows beyond the rendered rows a hold keeps filled on each side.
 */
const HELD_MARGIN = 4;

/**
 * The held rows of a snapshot, and the rows with cells that follow them in one unbroken run of indexes.
 *
 * @param {HoldSnapshot} snapshot The grid as read.
 * @returns {{ held: TreeRow[], filled: TreeRow[] }}
 */
function heldRun(snapshot: HoldSnapshot): { held: TreeRow[]; filled: TreeRow[] } {
  const held = snapshot.treeRows.filter(row => row.held);
  const byIndex = new Map(snapshot.treeRows.filter(row => !row.held).map(row => [row.index, row]));
  const filled: TreeRow[] = [];

  for (let index = (held.at(-1)?.index ?? 0) + 1; byIndex.has(index); index++) {
    filled.push(byIndex.get(index) as TreeRow);
  }

  return { held, filled };
}

/**
 * What a user and a reader get from a snapshot's viewport: the offset, the scroll height, every cell
 * and row header that reaches into the viewport with its box, and the cells under three points of it.
 *
 * @param {HoldSnapshot} snapshot The grid as read.
 * @returns {object}
 */
function viewportOf(snapshot: HoldSnapshot): object {
  return {
    scrollTop: snapshot.scrollTop,
    scrollHeight: snapshot.scrollHeight,
    cells: snapshot.cells,
    rowHeaders: snapshot.rowHeaders,
    hits: snapshot.hits,
  };
}

const SCRIPT_SCROLLS: { how: ScriptScroll; title: string }[] = [
  { how: 'scrollTop', title: 'a write to scrollTop' },
  { how: 'cell', title: 'scrollIntoView() on a cell' },
  { how: 'rowHeader', title: 'scrollIntoView() on a row header' },
];

test.describe('Row hold: a scroll no input explains', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: RowHoldPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new RowHoldPage(page, theme, bundle);
    await grid.goto('row-headers');
  });

  for (const { how, title } of SCRIPT_SCROLLS) {
    test(`${title} keeps the rows that leave as the same elements, in order, without cells`, async() => {
      await grid.scrollByScript(how, 8);

      await expect.poll(() => grid.holdActive(), { message: 'the script scroll to start a hold' }).toBe(true);

      const snapshot = await grid.snapshot();
      const { held, filled } = heldRun(snapshot);

      expect(held.length, 'rows left the rendered rows and were held').toBeGreaterThan(HELD_MARGIN);
      expect(held.map(row => row.index), 'the held rows follow each other in index order, from the first row')
        .toEqual(held.map((_, position) => held[0].index + position));
      expect(held.map(row => row.cells), 'a held row has no cells').toEqual(held.map(() => 0));
      expect(held.map(row => row.headers), 'a held row keeps its row header').toEqual(held.map(() => 1));
      expect(held.map(row => row.mark), 'a held row is the element that drew that row before the scroll')
        .toEqual(held.map(row => row.index));
      expect(snapshot.masterHeldMarks, 'the master table keeps the same row elements too, in the same order')
        .toEqual(held.map(row => row.index));
      expect(snapshot.masterHeldCells, 'the master table\'s held rows have no cells').toBe(0);
      expect(filled.length, 'the rows after the held ones are drawn with their cells').toBeGreaterThan(0);
      expect(filled.every(row => row.cells > 0)).toBe(true);
      expect(filled.filter(row => row.mark !== null).length, 'rows drawn before the last step are still drawn')
        .toBeGreaterThan(0);
      expect(filled.filter(row => row.mark !== null).map(row => row.mark),
        'no row element was reused for another row during the hold: each one seen before draws the row it drew')
        .toEqual(filled.filter(row => row.mark !== null).map(row => row.index));
      expect(new Set(snapshot.treeRows.map(row => row.index)).size, 'no row index is exposed by two rows')
        .toBe(snapshot.treeRows.length);
    });

    test(`${title} leaves the viewport laid out as it is without a hold`, async() => {
      await grid.scrollByScript(how, 8);

      await expect.poll(() => grid.holdActive()).toBe(true);

      const held = await grid.snapshot();

      await grid.wheelToTop();
      await grid.wheelTo(held.scrollTop);

      await expect.poll(() => grid.holdActive(), { message: 'the wheel to end the hold' }).toBe(false);

      const plain = await grid.snapshot();

      expect(Object.keys(plain.cells).length, 'the plain grid draws cells in the viewport').toBeGreaterThan(0);
      expect(movedBoxes(plain.cells, held.cells), 'every cell of the viewport sits where it does without a hold')
        .toEqual([]);
      expect(viewportOf(held), 'the viewport is the one a grid without a hold has at that offset')
        .toEqual(viewportOf(plain));
      expect(held.filledRows[0], `the hold keeps ${HELD_MARGIN} rows filled before the rows the draw computed`)
        .toBe(held.computedRows[0] - HELD_MARGIN);
      expect(held.filledRows.at(-1), 'the hold adds no row element after the rows the draw computed')
        .toBe(held.computedRows[1]);
    });
  }

  test('walking back fills the same row elements again', async() => {
    const start = await grid.snapshot();

    await grid.scrollByScript('scrollTop', 8);
    await expect.poll(() => grid.holdActive()).toBe(true);
    await grid.scrollBackByScript();

    await expect.poll(async() => {
      const snapshot = await grid.snapshot();
      const rows = new Map(snapshot.treeRows.map(row => [row.index, row]));

      return start.treeRows.filter(row => row.cells > 0).map((row) => {
        const now = rows.get(row.index);

        return [row.index, now?.held, now?.cells, now?.mark];
      });
    }, { message: 'every row the grid first drew to be filled again, in the element that drew it first' })
      .toEqual(start.treeRows.filter(row => row.cells > 0).map(row => [row.index, false, row.cells, row.index]));

    const back = await grid.snapshot();

    expect(movedBoxes(start.cells, back.cells), 'the cells are back where they were').toEqual([]);
    expect(movedBoxes(start.rowHeaders, back.rowHeaders), 'the row headers are back where they were').toEqual([]);
    expect(back.scrollHeight).toBe(start.scrollHeight);
    await expect(grid.cell(0, 1)).toHaveText('r0c1');
    await expect(grid.cell(3, 4)).toHaveText('r3c4');
  });

  test('a wheel ends the hold: no held row is left, and the viewport is a plain grid\'s', async() => {
    await grid.scrollByScript('scrollTop', 8);
    await expect.poll(() => grid.holdActive()).toBe(true);

    const { scrollTop } = await grid.snapshot();

    await grid.wheel(120);
    await expect.poll(() => grid.holdActive(), { message: 'the wheel to end the hold' }).toBe(false);

    const released = await grid.snapshot();

    await grid.wheelToTop();
    await grid.wheelTo(scrollTop + 120);

    const plain = await grid.snapshot();

    expect(released.treeRows.filter(row => row.held), 'no held row is left').toEqual([]);
    expect(released.masterHeldMarks).toEqual([]);
    expect(released.huskRuns, 'no box of held rows is left').toBe(0);
    expect(released.treeRows.every(row => row.cells > 0), 'every row left has its cells').toBe(true);
    expect(released.treeRows.length, 'the rows left are the rendered rows and the margin a hold kept filled')
      .toBeLessThanOrEqual(plain.treeRows.length + HELD_MARGIN);
    expect(viewportOf(released), 'the viewport is the one a grid that never held has at that offset')
      .toEqual(viewportOf(plain));
  });
});
