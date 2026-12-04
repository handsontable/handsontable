import { test, expect, THEMES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { RowHoldPage, movedBoxes, type RowHoldVariant, type ScriptScroll } from '../fixtures/pages/RowHoldPage';

/**
 * The row hold in every layout that changes which table draws a row: with and without row headers,
 * frozen columns, frozen rows, right to left, inside a shadow root, nested headers, hidden rows, a
 * merged cell and rows of their own heights. Each layout gets the same three checks: a script scroll
 * starts a hold that keeps the rows that left as the same elements, the viewport is laid out as a wheel
 * to the same offset lays it out, and a wheel ends the hold and leaves no held row.
 */

const LAYOUTS: { variant: RowHoldVariant; steps: number }[] = [
  { variant: 'no-row-headers', steps: 8 },
  { variant: 'row-headers', steps: 8 },
  { variant: 'fixed-columns-start', steps: 8 },
  { variant: 'fixed-columns-start-no-row-headers', steps: 8 },
  { variant: 'fixed-rows', steps: 8 },
  { variant: 'rtl', steps: 8 },
  { variant: 'shadow', steps: 8 },
  { variant: 'nested-headers', steps: 8 },
  { variant: 'hidden-rows', steps: 8 },
  { variant: 'merged', steps: 20 },
  { variant: 'variable-heights', steps: 8 },
];

const SCRIPT_SCROLLS: ScriptScroll[] = ['scrollTop', 'cell'];

test.describe('Row hold: every layout', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: RowHoldPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new RowHoldPage(page, theme, bundle);
  });

  for (const { variant, steps } of LAYOUTS) {
    for (const how of SCRIPT_SCROLLS) {
      test(`${variant}: a script scroll (${how}) holds the rows, keeps the viewport, and a wheel lets go`, async() => {
        await grid.goto(variant);
        await grid.scrollByScript(how, steps);
        await expect.poll(() => grid.holdActive(), { message: 'the script scroll to start a hold' }).toBe(true);

        const held = await grid.snapshot();
        const heldRows = held.treeRows.filter(row => row.held);

        expect(heldRows.length, 'rows left the rendered rows and were held').toBeGreaterThan(0);
        expect(heldRows.map(row => row.index), 'the held rows follow each other in index order')
          .toEqual(heldRows.map((_, position) => heldRows[0].index + position));
        expect(heldRows.map(row => row.cells), 'a held row has no cells').toEqual(heldRows.map(() => 0));
        expect(heldRows.map(row => row.mark), 'a held row is the element that drew that row before')
          .toEqual(heldRows.map(row => row.index));
        expect(held.masterHeldMarks.filter(mark => heldRows.some(row => row.index === mark)),
          'the master table keeps the row element of every held row too, in the same order')
          .toEqual(heldRows.map(row => row.index));
        expect(held.masterHeldCells, 'the master table\'s held rows have no cells').toBe(0);
        expect(held.treeRows.filter(row => row.index === (heldRows.at(-1) as { index: number }).index + 1)
          .map(row => row.cells > 0), 'the row after the last held one is drawn once, with its cells')
          .toEqual([true]);
        expect(new Set(held.treeRows.map(row => row.index)).size, 'no row index is exposed by two rows')
          .toBe(held.treeRows.length);

        await grid.wheelToTop();
        await grid.wheelTo(held.scrollTop);
        await expect.poll(() => grid.holdActive(), { message: 'the wheel to end the hold' }).toBe(false);

        const plain = await grid.snapshot();

        expect(Object.keys(plain.cells).length, 'the plain grid draws cells in the viewport').toBeGreaterThan(0);
        expect(movedBoxes(plain.cells, held.cells), 'every cell of the viewport sits where it does without a hold')
          .toEqual([]);
        expect(movedBoxes(plain.rowHeaders, held.rowHeaders), 'every row header sits where it does without a hold')
          .toEqual([]);
        expect(held.hits, 'the same cells are under the pointer').toEqual(plain.hits);
        expect(held.scrollHeight, 'the scroll height does not change').toBe(plain.scrollHeight);
        expect(plain.treeRows.filter(row => row.held), 'the wheel left no held row').toEqual([]);
        expect(plain.masterHeldMarks).toEqual([]);
        expect(plain.huskRuns, 'the wheel left no box of held rows').toBe(0);
      });
    }
  }

  test('window: a grid the window scrolls holds no rows, and draws what a wheel draws', async() => {
    await grid.goto('window');
    await grid.scrollByScript('scrollTop', 8);

    const scripted = await grid.snapshot();

    expect(scripted.windowY, 'the script scrolled the window').toBeGreaterThan(0);
    expect(scripted.hold, 'no hold on an axis the window scrolls').toBe(false);
    expect(scripted.treeRows.filter(row => row.held)).toEqual([]);
    expect(scripted.huskRuns).toBe(0);

    await grid.wheelToTop();
    await grid.wheelTo(scripted.windowY);

    const plain = await grid.snapshot();

    expect(Object.keys(plain.cells).length).toBeGreaterThan(0);
    expect(movedBoxes(plain.cells, scripted.cells)).toEqual([]);
    expect(movedBoxes(plain.rowHeaders, scripted.rowHeaders)).toEqual([]);
    expect(scripted.scrollHeight).toBe(plain.scrollHeight);
  });
});
