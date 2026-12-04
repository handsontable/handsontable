import { readFileSync } from 'fs';
import path from 'path';
import { computeCommentEditorPosition, computeSelectionBorderReach } from '../commentEditor';
import { clampPositionToViewport, shrinkSizeToViewport } from '../rules/overflow';
import type { PlacementDirection, PlacementRect } from '../types';

/**
 * Replays the placement fixtures of the Comments editor (`tests/placement-fixtures/<theme>/comment-editor.json`,
 * recorded from `Comments#refreshEditor()` before it placed through the engine). Each scenario holds what the
 * placement read and the page-absolute `top` and `left` it wrote; the engine, with the shrink and the clamp of
 * `rules/overflow.ts`, must write exactly the same in every layout, at every spot, and on every theme.
 *
 * Three things the fixture does not record, and what the replay takes for them:
 * - The anchor is the comment's own cell, a plain one: its column width is the cell's width, it spans one
 *   column, and no block height applies (the merged and hidden anchors are in `commentEditor.unit.ts`).
 * - The page has no scrollbars that take space (Playwright's Chromium hides them).
 * - The fixture opens the editor with no cell selected, so the selection border reaches nothing (overhang 0).
 *
 * And one thing it records too late: `reads.commentInputSize` is read after the editor was shrunk into the
 * viewport, while the code places it with the size it had before. Only the `cramped` spot shrinks it, so
 * there the replay takes the size the same layout recorded at the `open` spot: the same comment, at its
 * default size.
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
    viewport: { innerWidth: number; innerHeight: number };
    scroll: { x: number; y: number };
    direction: { grid: PlacementDirection };
    anchor: PlacementRect;
    commentInputSize: { width: number; height: number };
  };
  result: { written: { top: string; left: string } };
}

/**
 * Works out what `Comments#refreshEditor()` writes for one scenario.
 *
 * @param {object} reads The scenario's reads.
 * @param {object} editor The editor's size before it is shrunk.
 * @returns {{ x: number, y: number }} The editor's page-absolute `left` and `top`.
 */
function place(reads: Scenario['reads'], editor: { width: number, height: number }): { x: number, y: number } {
  const { anchor, viewport, scroll } = reads;
  const position = computeCommentEditorPosition({
    cell: anchor,
    anchorWidth: anchor.width,
    anchorRowOffset: 0,
    spansColumns: false,
    blockHeight: undefined,
    editor,
    viewport,
    scrollbars: { vertical: 0, horizontal: 0 },
    scroll,
    direction: reads.direction.grid,
  });
  const shrunk = shrinkSizeToViewport(editor, viewport);
  const clamped = clampPositionToViewport(
    { x: position.x, y: position.y, width: shrunk.width, height: shrunk.height },
    { ...viewport, scrollX: scroll.x, scrollY: scroll.y }
  );
  const sitsOnCell = !position.flipsUp && clamped.y === position.y;
  const reach = sitsOnCell ? computeSelectionBorderReach(0, position.y, scroll.y) : 0;

  return { x: clamped.x, y: clamped.y - reach };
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
