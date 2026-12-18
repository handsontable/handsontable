import { test, expect, THEMES_TAG } from '../fixtures/test';
import { RowHeaderBorderOwnershipPage } from '../fixtures/pages/RowHeaderBorderOwnershipPage';

/**
 * Issue #6673. With row headers on, the first data column rendered 1px narrower than every other
 * column. `td:first-of-type` was given an inline-start border on top of the inline-end border every
 * cell carries, and `box-sizing: border-box` took both out of the same `col` width - so
 * `colWidths: 75` produced a 73px content box in column 0 against 74px everywhere else. The
 * selector matched the first `td` whether or not a row header `th` preceded it.
 *
 * The row header answered by dropping its own inline-end border at scroll offset 0 so the seam did
 * not double, and the engine then widened the row header by 1px the moment the grid scrolled
 * (`correctHeaderWidth`), with matching compensations in the scroll targets, the hider width and
 * the column calculators. So the table changed width by being scrolled.
 *
 * The gridline between the row header and column 0 now belongs to the row header at every scroll
 * position, and no cell standing behind a row header draws an inline-start border. Every column then
 * has the same content width, and the row header's width no longer depends on the scroll position.
 *
 * All of this is geometry, so none of it can be checked in jsdom, where every size reads as zero.
 * The legacy `colWidth()` helper cannot see it either: it reads `offsetWidth`, which includes the
 * borders and therefore returns the declared width for every column, bug or no bug.
 */
test.describe('Row header border ownership', { tag: THEMES_TAG }, () => {
  let grid: RowHeaderBorderOwnershipPage;

  test.beforeEach(async ({ page, theme, bundle }) => {
    grid = new RowHeaderBorderOwnershipPage(page, theme, bundle);
    await grid.goto();
  });

  test('gives every column the same content width when row headers are enabled', async () => {
    const declared = await grid.declaredColumnWidth();
    const widths = await grid.bodyCellContentWidths('row-headers', 4);

    // The reported symptom: this used to read [73, 74, 74, 74].
    expect(widths).toEqual([declared - 1, declared - 1, declared - 1, declared - 1]);
  });

  test('lets the row header own the gridline between itself and the first column', async () => {
    // Exactly one border draws the seam. A missing seam and a doubled one are both failures, which
    // is why both sides are asserted rather than just the cell's.
    expect(await grid.borders(grid.rowHeaderCell('row-headers'))).toEqual({ start: 1, end: 1 });
    expect(await grid.borders(grid.firstBodyCell('row-headers'))).toEqual({ start: 0, end: 1 });
  });

  test('lets the corner header own the same gridline in the header row', async () => {
    expect(await grid.borders(grid.cornerHeaderCell('row-headers'))).toEqual({ start: 1, end: 1 });
    expect(await grid.borders(grid.firstColumnHeaderCell('row-headers'))).toEqual({ start: 0, end: 1 });
  });

  test('keeps the row header width and the scroll range unchanged by a horizontal scroll', async () => {
    const before = await grid.horizontalMetrics('row-headers');

    await grid.scrollHorizontallyTo('rowHeaders', 'row-headers', 12);

    // The row header used to grow by 1px here, taking the whole table's width with it.
    expect(await grid.horizontalMetrics('row-headers')).toEqual(before);
  });

  test('keeps every column the same content width after a horizontal scroll', async () => {
    const declared = await grid.declaredColumnWidth();

    await grid.scrollHorizontallyTo('rowHeaders', 'row-headers', 12);

    const widths = await grid.bodyCellContentWidths('row-headers', 4);

    expect(widths).toEqual([declared - 1, declared - 1, declared - 1, declared - 1]);
    expect(await grid.borders(grid.rowHeaderCell('row-headers'))).toEqual({ start: 1, end: 1 });
    expect(await grid.borders(grid.firstBodyCell('row-headers'))).toEqual({ start: 0, end: 1 });
  });

  test('applies the same ownership inside the frozen column clone', async () => {
    const declared = await grid.declaredColumnWidth();
    const frozenCell = grid.firstBodyCell('frozen', '.ht_clone_inline_start');

    expect(await grid.borders(grid.rowHeaderCell('frozen'))).toEqual({ start: 1, end: 1 });
    expect(await grid.borders(frozenCell)).toEqual({ start: 0, end: 1 });
    expect(await frozenCell.evaluate(cell => cell.clientWidth)).toBe(declared - 1);

    // The clone keeps rendering column 0 while the master scrolls past it, so the seam has to hold
    // in a state the master never shows. `manualColumnFreeze` used to override it here by hand.
    await grid.scrollHorizontallyTo('frozen', 'frozen', 12);

    expect(await grid.borders(grid.rowHeaderCell('frozen'))).toEqual({ start: 1, end: 1 });
    expect(await grid.borders(frozenCell)).toEqual({ start: 0, end: 1 });
  });

  test('mirrors the ownership onto the physical right in RTL', async () => {
    const declared = await grid.declaredColumnWidth();

    // The rules are written with logical properties, so RTL needs no mirror rule: the row header's
    // inline end resolves to its physical left, which is where the seam is in RTL.
    expect(await grid.physicalBorders(grid.rowHeaderCell('rtl'))).toEqual({ left: 1, right: 1 });
    expect(await grid.physicalBorders(grid.firstBodyCell('rtl'))).toEqual({ left: 1, right: 0 });

    const widths = await grid.bodyCellContentWidths('rtl', 4);

    expect(widths).toEqual([declared - 1, declared - 1, declared - 1, declared - 1]);
  });

  test('reaches the same verdict on every nested header level', async () => {
    const levels = await grid.headerLevelCount('nested');

    expect(levels).toBeGreaterThan(1);

    for (let level = 0; level < levels; level++) {
      expect(await grid.borders(grid.cornerHeaderCell('nested', level)))
        .toEqual({ start: 1, end: 1 });
      expect(await grid.borders(grid.firstColumnHeaderCell('nested', level)))
        .toEqual({ start: 0, end: 1 });
    }

    const declared = await grid.declaredColumnWidth();

    expect(await grid.bodyCellContentWidths('nested', 4))
      .toEqual([declared - 1, declared - 1, declared - 1, declared - 1]);
  });

  test('draws the seam in the cell-border color in every overlay shape', async () => {
    // Ownership has to cover the seam's COLOR, not only which element draws it. The row header is
    // `:last-child` in the overlay that renders nothing but the row-header column, and the
    // outer-frame rule keyed on that would have given the seam the grid's frame color there while
    // the same grid with `fixedColumnsStart` kept the cell-border color - two different lines for
    // one gridline, and a line `horizon` never used to draw at all.
    const reference = await grid.inlineEndBorderColor(grid.firstBodyCell('row-headers'));

    expect(await grid.inlineEndBorderColor(grid.rowHeaderCell('row-headers'))).toBe(reference);
    expect(await grid.inlineEndBorderColor(grid.rowHeaderCell('frozen'))).toBe(reference);
    expect(await grid.inlineEndBorderColor(grid.cornerHeaderCell('row-headers'))).toBe(reference);
    expect(await grid.inlineEndBorderColor(grid.cornerHeaderCell('frozen'))).toBe(reference);

    // ...and it must not change by being scrolled, which is what the old design did.
    await grid.scrollHorizontallyTo('rowHeaders', 'row-headers', 12);

    expect(await grid.inlineEndBorderColor(grid.rowHeaderCell('row-headers'))).toBe(reference);
  });

  test('leaves the row header drawing the grid frame when there are no data columns', async () => {
    // The carve-out of the rule above, and the reason it needs `.emptyColumns` rather than the
    // `th`'s position among its siblings: with no column 0 to separate from, the row header's
    // inline-end border IS the grid's inline-end frame. Both of its sides are frame then, which is
    // what the first assertion says without naming a palette. The seam comparison is the complement
    // of the test above, and only `horizon` can fail it - it is the one theme whose cell-border
    // token differs from its frame token.
    const rowHeader = grid.rowHeaderCell('empty');

    expect(await grid.masterHasClass('empty', 'emptyColumns')).toBe(true);
    expect(await grid.borders(rowHeader)).toEqual({ start: 1, end: 1 });
    expect(await grid.inlineEndBorderColor(rowHeader)).toBe(await grid.inlineStartBorderColor(rowHeader));

    if (grid.theme === 'horizon') {
      expect(await grid.inlineEndBorderColor(rowHeader))
        .not.toBe(await grid.inlineEndBorderColor(grid.rowHeaderCell('row-headers')));
    }
  });

  test('stamps `emptyColumns` on the top clones, which stand before the master, and on nothing else', async () => {
    // The clones of the top band stand before `.ht_master` in the DOM, where no sibling selector that
    // starts at the master reaches them, so `TopOverlay#adjustHeaderBordersPosition` walks back from the
    // master and stamps each of them. The corner draws the head row's copy of the seam.
    expect(await grid.topClonesWithClass('empty', 'emptyColumns')).toEqual([
      { clone: 'ht_clone_top_inline_start_corner', hasClass: true, inRail: false },
      { clone: 'ht_clone_top', hasClass: true, inRail: false },
    ]);
    // The control: a grid with columns has the class on none of them.
    expect((await grid.topClonesWithClass('row-headers', 'emptyColumns')).map(item => item.hasClass))
      .toEqual([false, false]);

    const corner = grid.cornerHeaderCell('empty');

    expect(await grid.inlineEndBorderColor(corner)).toBe(await grid.inlineStartBorderColor(corner));

    // The walk ends at the first element that is not a top clone: an application's own is never stamped.
    expect(await grid.classOfElementPutBeforeTables('empty')).toBe('app-own');
    expect((await grid.topClonesWithClass('empty', 'emptyColumns')).map(item => item.hasClass))
      .toEqual([true, true]);
  });

  test('stamps `emptyColumns` on a top clone that stands in a rail (a grid the window scrolls)', async () => {
    const testId = await grid.buildWindowScrolledEmptyGrid();

    // A pinned clone is the only child of its rail, and the rail stands where the clone stood.
    await expect.poll(() => grid.topClonesWithClass(testId, 'emptyColumns')).toEqual([
      { clone: 'ht_clone_top_inline_start_corner', hasClass: true, inRail: true },
      { clone: 'ht_clone_top', hasClass: true, inRail: true },
    ]);
    expect(await grid.masterHasClass(testId, 'emptyColumns')).toBe(true);
  });

  test('lets the LAST row header own the seam when the grid has several', async () => {
    // `afterGetRowHeaderRenderers` is a documented hook and `autoRowHeaderSize` measures each row
    // header it appends, so more than one row header column is a supported shape. The seam to
    // column 0 is then the last one's inline-end - and that is the `th` which goes `:last-child` in
    // the row-header-only overlay, so keying the seam color on `:first-child` alone left it taking
    // the grid's outer-frame color in that shape while the frozen shape kept the cell-border color.
    const reference = await grid.inlineEndBorderColor(grid.firstBodyCell('row-headers'));

    expect(await grid.rowHeaderCount('multi-row-headers')).toBe(2);
    expect(await grid.rowHeaderCount('multi-frozen')).toBe(2);

    for (const testId of ['multi-row-headers', 'multi-frozen']) {
      expect(await grid.inlineEndBorderColor(grid.lastRowHeaderCell(testId))).toBe(reference);
      expect(await grid.inlineEndBorderColor(grid.rowHeaderCell(testId))).toBe(reference);
      expect(await grid.borders(grid.firstBodyCell(testId))).toEqual({ start: 0, end: 1 });
    }

    const declared = await grid.declaredColumnWidth();

    expect(await grid.bodyCellContentWidths('multi-row-headers', 4))
      .toEqual([declared - 1, declared - 1, declared - 1, declared - 1]);
  });

  test('marks the last corner cell of every head row, and no body cell', async () => {
    // The structural half, and the only half `main` and `classic` can see: both map
    // `--ht-cell-horizontal-border-color` to `--ht-border-color`, so the color assertion below is
    // true there whichever cell the rule picks. This one is not - it pins WHICH cell carries the
    // marker, on every leg.
    //
    // Position, not `:last-child`. In the corner clone of the frozen shape the last child of the
    // head row is the frozen COLUMN header, so the marker has to sit at index `rowHeadersCount - 1`
    // rather than at the end of the row.
    const bodyRow = '.ht_clone_inline_start table.htCore > tbody > tr:first-child';
    const cornerRow = '.ht_clone_top_inline_start_corner table.htCore > thead > tr:last-child';
    const topRow = '.ht_clone_top table.htCore > thead > tr:last-child';

    // One row header: the marker is on the only corner cell, which is what `:first-child` used to
    // select - so this shape's rendered output is unchanged by the re-key.
    for (const row of [cornerRow, topRow]) {
      expect(await grid.markedCellIndex('row-headers', row)).toBe(0);
    }

    // Two row headers: the marker moves to the second corner cell, in both head-row overlays.
    for (const testId of ['multi-row-headers', 'multi-frozen']) {
      for (const row of [cornerRow, topRow]) {
        expect(await grid.markedCellIndex(testId, row)).toBe(1);
      }
    }

    // Exactly one per row, or the seam rule would color more than one gridline.
    expect(await grid.markedHeaderCellCount('multi-row-headers')).toBe(1);
    expect(await grid.markedHeaderCellCount('multi-row-headers', '.ht_clone_top')).toBe(1);

    // HEAD rows only. A body row needs no marker - every `th` there is a row header, so the seam
    // rule matches them all and the inner ones fall through to the same color anyway. Marking them
    // would put a class no stylesheet reads on every row header of every rendered row, which is
    // what the exact-markup specs in `hiddenRows` and `nestedHeaders` caught when it was tried.
    for (const testId of ['row-headers', 'multi-row-headers', 'multi-frozen']) {
      expect(await grid.markedCellIndex(testId, bodyRow)).toBe(-1);
    }

    // No row headers, no marker.
    expect(await grid.markedCellIndex('control', topRow)).toBe(-1);
  });

  test('gives the head-row seam the same color as the body seam with several row headers', async () => {
    // The defect this marker exists for, and it is only observable on `horizon`, where the
    // cell-border token is transparent and the frame token is not. CSS cannot pick the last corner
    // cell out of a head row - a corner is a `th` like the column headers beside it - so the rule
    // was keyed on `:first-child`, which selects the WRONG corner once there are two: the real seam
    // then fell through to the `th:last-child` frame rule and drew the grid's outer-frame color in
    // the corner clone while the body drew the cell-border color.
    //
    // Read relatively, against a body cell of the single-header grid, which is this file's idiom -
    // naming a palette literal would only ever hold on one theme.
    const reference = await grid.inlineEndBorderColor(grid.firstBodyCell('row-headers'));

    for (const testId of ['multi-row-headers', 'multi-frozen']) {
      expect(await grid.rowHeaderCount(testId)).toBe(2);
      // The head row and the body row must agree, which is the whole point.
      expect(await grid.inlineEndBorderColor(grid.lastCornerHeaderCell(testId))).toBe(reference);
      expect(await grid.inlineEndBorderColor(grid.lastRowHeaderCell(testId))).toBe(reference);
    }

    // The single-header shape keeps the color it already had - the re-key must not disturb it.
    expect(await grid.inlineEndBorderColor(grid.cornerHeaderCell('row-headers'))).toBe(reference);
    expect(await grid.inlineEndBorderColor(grid.cornerHeaderCell('frozen'))).toBe(reference);
  });

  test('draws the active accent on the seam between the corner and an active column 0 header', async () => {
    // The class is asserted, not only the color: `classic` maps the accent and the cell-border
    // color to the same value, so a color check cannot fail there.
    const prev = /(^|\s)ht__active_highlight-prev(\s|$)/;

    for (const [name, testId] of [
      ['rowHeaders', 'row-headers'],
      ['multiRowHeaders', 'multi-row-headers'],
    ]) {
      const lastCorner = grid.lastCornerHeaderCell(testId);

      await grid.selectColumn(name, 0);

      await expect(lastCorner).toHaveClass(prev);
      expect(await grid.inlineEndBorderColor(lastCorner)).toBe(
        await grid.inlineEndBorderColor(
          grid.grid(testId).locator('.ht_clone_top thead th.ht__active_highlight').first()
        )
      );

      // Moving the selection off column 0 takes the accent away again.
      await grid.selectColumn(name, 1);

      await expect(lastCorner).not.toHaveClass(prev);
    }

    // With two row headers only the last corner cell borders column 0.
    await grid.selectColumn('multiRowHeaders', 0);

    await expect(grid.cornerHeaderCell('multi-row-headers')).not.toHaveClass(prev);

    // A frozen grid renders column 0's header in the corner table, which owns the seam there.
    await grid.selectColumn('frozen', 0);

    await expect(grid.lastCornerHeaderCell('frozen')).toHaveClass(prev);
  });

  test('keeps the corner seam accent to column 0 at the viewport start, a selection starting there, and the active levels', async () => {
    const prev = /(^|\s)ht__active_highlight-prev(\s|$)/;
    const lastCorner = grid.lastCornerHeaderCell('row-headers');

    // A range that ends on column 0 still starts there.
    await grid.selectColumn('rowHeaders', 2, 0);

    await expect(lastCorner).toHaveClass(prev);

    // Column 0 off the viewport start: the header next to the corner is another column's.
    // Selecting it scrolls it into view, so scroll away after the selection.
    await grid.selectColumn('rowHeaders', 0);
    await expect(lastCorner).toHaveClass(prev);
    await grid.scrollHorizontallyTo('rowHeaders', 'row-headers', 1);

    await expect(lastCorner).not.toHaveClass(prev);

    // Nested headers: only the level the selection activates draws the accent.
    await grid.selectColumn('nested', 0);

    await expect(grid.lastCornerHeaderCell('nested', 1)).toHaveClass(prev);
    await expect(grid.lastCornerHeaderCell('nested', 0)).not.toHaveClass(prev);
  });

  test('keeps the active accent on the seam an active row header owns', async () => {
    // The seam color rule must not outrank the active-header accent: the seam is the active row
    // header's OWN inline-end. The expected value is read from the accent the column axis already
    // uses - the visible corner's `ht__active_highlight-prev` edge with column 0 selected - rather than
    // from a literal, since every theme picks its own. `classic` maps the accent and the cell-border
    // color to the same value, so only the `main` and `horizon` legs can actually fail this.
    await grid.selectColumn('rowHeaders', 0);

    const accent = await grid.inlineEndBorderColor(grid.lastCornerHeaderCell('row-headers'));

    for (const [name, testId] of [
      ['rowHeaders', 'row-headers'],
      ['frozen', 'frozen'],
      ['multiRowHeaders', 'multi-row-headers'],
      ['multiFrozen', 'multi-frozen'],
    ]) {
      // Row 0: `lastRowHeaderCell()` reads the first rendered body row, so that is the row whose
      // header the selection has to mark active.
      await grid.selectRow(name, 0);

      expect(await grid.inlineEndBorderColor(grid.lastRowHeaderCell(testId))).toBe(accent);

      // Only the inline END is asserted: with two row headers the last one is not `:first-child`,
      // so it correctly draws no inline-start border - that one belongs to the first row header,
      // which carries the grid's outer frame.
      expect((await grid.borders(grid.lastRowHeaderCell(testId))).end).toBe(1);
    }

    // The grid used to manage this only when scrolled: the border was 0 at horizontal offset 0 and
    // 1px once the grid moved, so the accent appeared and disappeared with the scroll position.
    await grid.scrollHorizontallyTo('rowHeaders', 'row-headers', 12);
    await grid.selectRow('rowHeaders', 0);

    expect(await grid.inlineEndBorderColor(grid.lastRowHeaderCell('row-headers'))).toBe(accent);
  });

  test('keeps the selection edge on column 0 clear of the row header', async () => {
    await grid.selectCell('rowHeaders', 1, 0);

    // The row header owns the gridline in front of column 0, so the shared pixel belongs to the
    // inline-start overlay - which paints at z-index 120 against the border layer's 10. An edge
    // centred on it renders behind the row header, so it sits just inside the cell instead.
    expect(await grid.selectionInlineStartEdgeOffset('row-headers', 1, 0)).toBe(0);
    expect(await grid.selectionEdgeHiddenBehindRowHeader('row-headers')).toBe(false);

    // A column with another CELL beside it keeps straddling the shared gridline: nothing paints
    // above the border layer there, and this is what makes the column-0 offset a real distinction
    // rather than a blanket rule.
    await grid.selectCell('rowHeaders', 1, 3);

    expect(await grid.selectionInlineStartEdgeOffset('row-headers', 1, 3)).toBe(-1);
    expect(await grid.selectionEdgeHiddenBehindRowHeader('row-headers')).toBe(false);
  });

  test('keeps the selection edge on column 0 clear of the row header in RTL', async () => {
    await grid.selectCell('rtl', 1, 0);

    expect(await grid.selectionInlineStartEdgeOffset('rtl', 1, 0)).toBe(0);
    expect(await grid.selectionEdgeHiddenBehindRowHeader('rtl')).toBe(false);
  });

  test('keeps the selection edge inside column 0 in the frozen column clone', async () => {
    await grid.selectCell('frozen', 1, 0);

    // The clone draws its own copy of every edge, and column 0 is inside it, so the master's edge
    // being under the clone is by design here. What must hold is that both copies land on the
    // cell's own boundary rather than on the row header's pixel.
    expect(await grid.selectionInlineStartEdgeOffset('frozen', 1, 0)).toBe(0);
    expect(await grid.selectionInlineStartEdgeOffset('frozen', 1, 0, '.ht_clone_inline_start'))
      .toBe(0);
  });

  test('still publishes the legacy inner-border classes once the grid is scrolled', async () => {
    // The classes drive no geometry any more, but they are part of the public DOM and third-party
    // styling keys off them, so they are kept. `innerBorderLeft` is the pre-logical-properties
    // name and is still emitted alongside.
    expect(await grid.masterHasClass('row-headers', 'innerBorderInlineStart')).toBe(false);

    await grid.scrollHorizontallyTo('rowHeaders', 'row-headers', 12);

    expect(await grid.masterHasClass('row-headers', 'innerBorderInlineStart')).toBe(true);
    expect(await grid.masterHasClass('row-headers', 'innerBorderLeft')).toBe(true);
  });

  test('leaves the first column drawing the grid frame when there is no row header', async () => {
    const declared = await grid.declaredColumnWidth();
    const widths = await grid.bodyCellContentWidths('control', 4);

    // The deliberate limit of the fix, and the reason this case is pinned: with nothing in front of
    // it, column 0 is the first cell of its row and still carries the grid's own inline-start frame
    // inside its declared width. It stays 1px narrower than the rest, exactly as before.
    expect(await grid.borders(grid.firstBodyCell('control'))).toEqual({ start: 1, end: 1 });
    expect(widths).toEqual([declared - 2, declared - 1, declared - 1, declared - 1]);
  });
});
