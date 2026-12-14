import {
  capEditorListHeight,
  capEditorListHeightToRows,
  computeEditorListInline,
  computeEditorListPosition,
  computeEditorListTop,
  decideEditorListBlockSide,
  decideEditorListInlineSide,
  type EditorListPlacementInput,
} from '../editorList';
import { computeWindowScrollInlineMetrics } from '../geometry';
import { decideSides } from './decideSides';

/**
 * A 100 by 30px cell at (300, 200) in a 1000 by 600px viewport, in a grid whose root starts at the
 * viewport's left edge, with a 200 by 150px list. The holder is the cell's box moved 1px up and 1px
 * toward the left and 1px larger each way, as the editor's holder is on a real cell, so a function
 * that reads the wrong one of the two gives a different number. Each case changes what it measures.
 *
 * @param {object} [overrides] Fields to replace.
 * @returns {EditorListPlacementInput}
 */
function inputOf(overrides: Partial<EditorListPlacementInput> = {}): EditorListPlacementInput {
  return {
    cell: { top: 200, left: 300, width: 100, height: 30 },
    holder: { top: 199, left: 299, width: 101, height: 31 },
    block: { top: 0, left: 0, width: 1000, height: 600 },
    viewportHeight: 600,
    direction: 'ltr',
    list: { width: 200, height: 150 },
    inline: { cellStart: 300, cellWidth: 100, workspaceWidth: 1000 },
    ...overrides,
  };
}

describe('the side an editor list opens on', () => {
  it('opens below and toward the inline end when both fit', () => {
    expect(decideSides(inputOf())).toEqual({
      flipsVertically: false,
      spaceAbove: 200,
      spaceBelow: 370,
      flipsHorizontally: false,
      spaceInlineStart: 400,
      spaceInlineEnd: 700,
    });
  });

  it('opens above when the list does not fit below and there is more room above', () => {
    const cell = { top: 480, left: 300, width: 100, height: 30 };
    const sides = decideSides(inputOf({ cell }));

    // 90px below, 480px above.
    expect(sides.flipsVertically).toBe(true);
    expect(sides.spaceBelow).toBe(90);
    expect(sides.spaceAbove).toBe(480);
  });

  it('stays below when the room above is not larger than the room below plus the cell', () => {
    // 87px viewport, the cell at 40 to 69: 40px above, 18px below. Above has more room than below
    // (40 > 18), but not more than below plus the cell (18 + 29 = 47).
    const cell = { top: 40, left: 300, width: 100, height: 29 };
    const sides = decideSides(inputOf({ cell, viewportHeight: 87 }));

    expect(sides.spaceAbove).toBe(40);
    expect(sides.spaceBelow).toBe(18);
    expect(sides.flipsVertically).toBe(false);

    // One more pixel above than below plus the cell, and it opens above.
    const higher = { top: 48, left: 300, width: 100, height: 29 };

    expect(decideSides(inputOf({ cell: higher, viewportHeight: 95 })).flipsVertically).toBe(true);
  });

  it('stays below a list exactly as tall as the room below', () => {
    // 90px below, 480px above.
    const cell = { top: 480, left: 300, width: 100, height: 30 };

    expect(decideSides(inputOf({ cell, list: { width: 200, height: 90 } })).flipsVertically).toBe(false);
    expect(decideSides(inputOf({ cell, list: { width: 200, height: 91 } })).flipsVertically).toBe(true);
  });

  it('stays below when the room above equals the room below plus the cell', () => {
    // 94px viewport, the cell at 47 to 76: 47px above, 18px below, and 18 + 29 = 47.
    const cell = { top: 47, left: 300, width: 100, height: 29 };
    const sides = decideSides(inputOf({ cell, viewportHeight: 94 }));

    expect(sides.spaceAbove).toBe(sides.spaceBelow + cell.height);
    expect(sides.flipsVertically).toBe(false);
  });

  it('stays below a list that fits, however much room there is above', () => {
    const cell = { top: 400, left: 300, width: 100, height: 30 };

    // 170px below is enough for 150px.
    expect(decideSides(inputOf({ cell })).flipsVertically).toBe(false);
  });

  it('measures the vertical room in the visible part of a containing block that scrolls with the page', () => {
    // A transformed ancestor from -300 to 900: only 0 to 600 is on screen.
    const sides = decideSides(inputOf({ block: { top: -300, left: 0, width: 1000, height: 1200 } }));

    expect(sides.spaceAbove).toBe(200);
    expect(sides.spaceBelow).toBe(370);
  });

  it('opens toward the inline start when the list does not fit toward the inline end', () => {
    const sides = decideSides(inputOf({ inline: { cellStart: 850, cellWidth: 100, workspaceWidth: 1000 } }));

    // 950px to the cell's inline end; 1000 - 950 + 100 = 150px toward the inline end.
    expect(sides.spaceInlineStart).toBe(950);
    expect(sides.spaceInlineEnd).toBe(150);
    expect(sides.flipsHorizontally).toBe(true);
  });

  it('stays toward the inline end when the inline start has no more room', () => {
    const sides = decideSides(inputOf({ inline: { cellStart: 0, cellWidth: 100, workspaceWidth: 250 } }));

    // 100px on the inline start, 250px toward the inline end, which still fits the list.
    expect(sides.flipsHorizontally).toBe(false);

    const narrow = decideSides(inputOf({ inline: { cellStart: 0, cellWidth: 100, workspaceWidth: 150 } }));

    // The list does not fit (150px for 200px), but the inline start has less (100px).
    expect(narrow.spaceInlineEnd).toBe(150);
    expect(narrow.flipsHorizontally).toBe(false);
  });

  it('stays toward the inline end with a list exactly as wide as the room there', () => {
    // 950px on the inline start, 150px toward the inline end.
    const inline = { cellStart: 850, cellWidth: 100, workspaceWidth: 1000 };

    expect(decideEditorListInlineSide({ listWidth: 150, inline }).flips).toBe(false);
    expect(decideEditorListInlineSide({ listWidth: 151, inline }).flips).toBe(true);
  });

  it('stays toward the inline end when both sides have the same room', () => {
    // 200px on each side, for a list that fits neither.
    const even = decideEditorListInlineSide({
      listWidth: 201, inline: { cellStart: 100, cellWidth: 100, workspaceWidth: 300 },
    });

    expect(even.spaceInlineStart).toBe(even.spaceInlineEnd);
    expect(even.flips).toBe(false);

    // One pixel more on the inline start (201px against 199px), and it opens there.
    expect(decideEditorListInlineSide({
      listWidth: 201, inline: { cellStart: 101, cellWidth: 100, workspaceWidth: 300 },
    }).flips).toBe(true);
  });

  it('decides the inline side with the width the list has after its height was capped', () => {
    // A list of choices 140px wide fits the 150px toward the inline end. Trimmed, it scrolls and
    // is 17px wider by its scrollbar: 157px does not fit, and the inline start has more room.
    const inline = { cellStart: 850, cellWidth: 100, workspaceWidth: 1000 };
    const beforeCap = inputOf({ inline, list: { width: 140, height: 150 } });

    expect(decideSides(beforeCap).flipsHorizontally).toBe(false);
    expect(decideSides(beforeCap, 157).flipsHorizontally).toBe(true);
    // The position is then written with that width: 157 - 100 = 57px back from the holder's edge.
    expect(computeEditorListPosition(
      { ...beforeCap, list: { width: 157, height: 150 } }, { flipsVertically: false, flipsHorizontally: true }
    ).inlineValue).toBe(299 - 57);
  });

  it('measures the viewport when the window scrolls the columns', () => {
    // The grid root starts 3170px left of a 1280px viewport; the cell's inline end is 4300px into it.
    const windowScroll = computeWindowScrollInlineMetrics({ left: -3170, right: -1170 }, 1280, false);
    const sides = decideSides(inputOf({
      inline: { cellStart: 4200, cellWidth: 100, workspaceWidth: 5000, windowScroll },
    }));

    // 4300 - 3170 = 1130px from the viewport's left edge; 1280 - 1130 + 100 = 250px toward the end.
    expect(sides.spaceInlineStart).toBe(1130);
    expect(sides.spaceInlineEnd).toBe(250);
    expect(sides.flipsHorizontally).toBe(false);
  });

  it('never counts room left of the viewport when the window scrolls the columns', () => {
    const windowScroll = computeWindowScrollInlineMetrics({ left: -3170, right: -1170 }, 1280, false);
    const sides = decideSides(inputOf({
      inline: { cellStart: 100, cellWidth: 100, workspaceWidth: 5000, windowScroll },
    }));

    expect(sides.spaceInlineStart).toBe(0);
  });
});

describe('computeEditorListPosition', () => {
  const sides = { flipsVertically: false, flipsHorizontally: false };

  it('writes the holder\'s bottom and its left edge in an LTR grid', () => {
    // The holder ends at 230 and starts at 299.
    expect(computeEditorListPosition(inputOf(), sides)).toEqual({ top: 230, inlineProperty: 'left', inlineValue: 299 });
  });

  it('writes the holder\'s top less the list\'s height when the list opens above', () => {
    const position = computeEditorListPosition(inputOf(), { ...sides, flipsVertically: true });

    // The holder's top, 199, less 150.
    expect(position.top).toBe(49);
  });

  it('writes `right` from the containing block\'s right edge in an RTL grid', () => {
    const position = computeEditorListPosition(inputOf({ direction: 'rtl' }), sides);

    // The block ends at 1000, the holder at 400.
    expect(position).toEqual({ top: 230, inlineProperty: 'right', inlineValue: 600 });
  });

  it('moves a list that opens toward the inline start back by what it overhangs the cell by', () => {
    const flipped = { ...sides, flipsHorizontally: true };

    // 200px list on a 100px cell: 100px back, on the physical side each direction writes.
    expect(computeEditorListPosition(inputOf(), flipped).inlineValue).toBe(199);
    expect(computeEditorListPosition(inputOf({ direction: 'rtl' }), flipped).inlineValue).toBe(500);
  });

  it('writes against a containing block that is not the viewport', () => {
    const block = { top: 40, left: 25, width: 900, height: 500 };

    expect(computeEditorListPosition(inputOf({ block }), sides))
      .toEqual({ top: 190, inlineProperty: 'left', inlineValue: 274 });
    // The block ends at 925, the holder at 400.
    expect(computeEditorListPosition(inputOf({ block, direction: 'rtl' }), sides).inlineValue).toBe(525);
  });

  it('lifts a list that would leave the bottom of the visible part until its bottom meets it', () => {
    const holder = { top: 500, left: 300, width: 100, height: 30 };

    // Wanted 530, but 600 - 150 = 450 is the last top that keeps the list on screen.
    expect(computeEditorListPosition(inputOf({ holder }), sides).top).toBe(450);
  });

  it('keeps a list that opens above from leaving the top of the visible part', () => {
    const holder = { top: 100, left: 300, width: 100, height: 30 };

    expect(computeEditorListPosition(inputOf({ holder }), { ...sides, flipsVertically: true }).top).toBe(0);
  });

  it('keeps the top edge of a list taller than the visible part', () => {
    const position = computeEditorListPosition(inputOf({ list: { width: 200, height: 900 } }), sides);

    expect(position.top).toBe(0);
  });

  it('clamps to the visible part of a containing block that scrolls with the page', () => {
    // The block spans -300 to 900; the viewport shows 0 to 600 of it.
    const block = { top: -300, left: 0, width: 1000, height: 1200 };
    const holder = { top: 500, left: 300, width: 100, height: 30 };

    // The last top on screen is 450, written against the block's own top: 450 + 300.
    expect(computeEditorListPosition(inputOf({ block, holder }), sides).top).toBe(750);
  });
});

describe('capEditorListHeight', () => {
  it('keeps a list that fits', () => {
    expect(capEditorListHeight(150, 370, 29)).toBe(150);
  });

  it('caps a list at the room it has', () => {
    expect(capEditorListHeight(293, 120, 29)).toBe(120);
  });

  it('never goes below one row', () => {
    expect(capEditorListHeight(293, 18, 29)).toBe(29);
  });

  it.each([0, NaN])('falls back to 1px for a row height of %p', (rowHeight) => {
    expect(capEditorListHeight(293, 0, rowHeight)).toBe(1);
  });
});

describe('capEditorListHeightToRows', () => {
  it('has no height for a list that fits, also one that fits exactly', () => {
    // The editor writes nothing then, or restores the list its own way; never the bare height.
    expect(capEditorListHeightToRows(116, 370, 29)).toBeNull();
    expect(capEditorListHeightToRows(116, 116, 29)).toBeNull();
    expect(capEditorListHeightToRows(116, 115, 29)).toBe(87);
  });

  it('shows whole rows and stops one row short of the room', () => {
    // 120px holds 4.1 rows of 29px: ceil gives 5, less one is 4 rows.
    expect(capEditorListHeightToRows(293, 120, 29)).toBe(116);
    // 116px holds exactly 4 rows: the last one is left out.
    expect(capEditorListHeightToRows(293, 116, 29)).toBe(87);
  });

  it('never shows less than one row', () => {
    expect(capEditorListHeightToRows(293, 18, 29)).toBe(29);
    expect(capEditorListHeightToRows(293, 0, 29)).toBe(29);
  });

  it('has no height without a row height', () => {
    expect(capEditorListHeightToRows(293, 120, 0)).toBeNull();
  });
});

describe('computeWindowScrollInlineMetrics', () => {
  it('measures an LTR grid from the viewport\'s left edge and an RTL grid from its right edge', () => {
    expect(computeWindowScrollInlineMetrics({ left: -3170, right: -2490 }, 1280, false))
      .toEqual({ inlineStartOffset: -3170, viewportWidth: 1280 });
    expect(computeWindowScrollInlineMetrics({ left: 3770, right: 4450 }, 1280, true))
      .toEqual({ inlineStartOffset: -3170, viewportWidth: 1280 });
  });
});

describe('the placement of one axis at a time', () => {
  // An editor decides and writes each axis on its own, and reads only what that axis measures.
  const cell = { top: 480, left: 850, width: 100, height: 30 };
  const input = inputOf({ cell, inline: { cellStart: 850, cellWidth: 100, workspaceWidth: 1000 } });
  const { holder, block, viewportHeight, direction, list, inline } = input;
  const position = computeEditorListPosition(input, { flipsVertically: true, flipsHorizontally: true });

  it('decides each side from what that axis reads', () => {
    expect(decideEditorListBlockSide({ cell, holder, block, viewportHeight, listHeight: list.height }))
      .toEqual({ flips: true, spaceAbove: 480, spaceBelow: 90 });
    expect(decideEditorListInlineSide({ listWidth: list.width, inline }))
      .toEqual({ flips: true, spaceInlineStart: 950, spaceInlineEnd: 150 });
  });

  it('writes each axis as the whole placement does', () => {
    // A write does not read the cell: the holder is the origin.
    const noCell = { top: 0, height: 0 };

    expect(computeEditorListTop({ cell: noCell, holder, block, viewportHeight, listHeight: list.height }, true))
      .toBe(position.top);
    expect(computeEditorListInline({ holder, block, direction, listWidth: list.width, inline }, true))
      .toEqual({ property: position.inlineProperty, value: position.inlineValue });
  });

  it('needs only the cell\'s width to write the inline position', () => {
    const write = { cellStart: 0, cellWidth: 100, workspaceWidth: 0 };

    expect(computeEditorListInline({ holder, block, direction, listWidth: list.width, inline: write }, true).value)
      .toBe(position.inlineValue);
  });
});
