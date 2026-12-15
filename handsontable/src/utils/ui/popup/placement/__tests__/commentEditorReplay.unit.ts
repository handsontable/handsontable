import { readFileSync } from 'fs';
import path from 'path';
import { computeCellPopupPosition } from '../cellPopup';
import type { PlacementDirection, PlacementRect } from '../types';

/**
 * Replays the placement fixtures of the Comments editor (`tests/placement-fixtures/<theme>/comment-editor.json`,
 * recorded from `Comments#placeEditor()`). The editor is placed as the error popup is, through
 * `computeCellPopupPosition()`: each scenario holds what the placement read and the page-absolute `top` and `left`
 * it wrote, and the engine must write exactly the same in every layout, at every spot, and on every theme.
 *
 * What the replay takes for what the fixture does not record:
 * - The anchor is the comment's own cell, a plain one, with no other popup of the cell to stack under.
 * - The page has no scrollbars that take space (Playwright's Chromium hides them) and no gutter, so page x = 0
 *   sits at viewport x `-scrollX`.
 *
 * And one thing it records too late: `reads.commentInputSize` is read after the editor was capped to the limit,
 * while the code places it with the size it had before. Only the `cramped` spot caps it, so there the replay takes
 * the size the same layout recorded at the `open` spot: the same comment, at its default size.
 */

const FIXTURES = path.resolve(__dirname, '../../../../../../../tests/placement-fixtures');
const THEMES = ['main', 'horizon', 'classic'];
// The recorded values are whole pixels and so are the computed ones: any difference is a defect.
const TOLERANCE = 0;

interface Scenario {
  id: string;
  layout: { doc: string; grid: string };
  spot: string;
  reads: {
    viewport: { clientWidth: number; clientHeight: number };
    scroll: { x: number; y: number };
    direction: { grid: PlacementDirection };
    anchor: PlacementRect;
    grid: { root: PlacementRect };
    commentInputSize: { width: number; height: number };
  };
  result: { written: { top: string; left: string } };
}

/**
 * Works out what the comment editor's placement writes for one scenario (`#measureEditor()` in `comments.ts`, placed by
 * `#placeStack()` in `cellPopupController.ts`).
 *
 * @param {object} reads The scenario's reads.
 * @param {object} editor The editor's size before it is capped.
 * @returns {{ x: number, y: number }} The editor's page-absolute `left` and `top`.
 */
function place(reads: Scenario['reads'], editor: { width: number, height: number }): { x: number, y: number } {
  const { anchor, viewport, scroll, grid: { root } } = reads;
  const position = computeCellPopupPosition({
    cell: anchor,
    popup: editor,
    viewport: { width: viewport.clientWidth, height: viewport.clientHeight },
    bounds: { left: root.left, top: root.top, right: root.left + root.width, bottom: root.top + root.height },
    direction: reads.direction.grid,
  });

  return { x: position.left + scroll.x, y: position.top + scroll.y };
}

describe('the comment editor placement replays the recorded placements', () => {
  THEMES.forEach((theme) => {
    it(`comment-editor on ${theme}`, () => {
      const mismatches: string[] = [];
      const { scenarios } = JSON.parse(
        readFileSync(path.join(FIXTURES, theme, 'comment-editor.json'), 'utf8')
      ) as { scenarios: Scenario[] };

      const openSizes = new Map(scenarios
        .filter(({ spot }) => spot === 'open')
        .map(({ layout, reads }) => [`${layout.doc}/${layout.grid}`, reads.commentInputSize]));

      scenarios.forEach(({ id, layout, spot, reads, result }) => {
        const editor = spot === 'cramped' ? openSizes.get(`${layout.doc}/${layout.grid}`)! : reads.commentInputSize;
        const { x, y } = place(reads, editor);
        const recordedLeft = Number.parseFloat(result.written.left);
        const recordedTop = Number.parseFloat(result.written.top);

        if (Math.abs(x - recordedLeft) > TOLERANCE || Math.abs(y - recordedTop) > TOLERANCE) {
          mismatches.push(`${id}: computed left ${x}, top ${y}; recorded left ${recordedLeft}, top ${recordedTop}`);
        }
      });

      expect(scenarios.length).toBe(20);
      expect(mismatches).toEqual([]);
    });
  });
});
