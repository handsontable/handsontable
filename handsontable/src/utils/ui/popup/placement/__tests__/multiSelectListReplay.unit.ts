import { readFileSync } from 'fs';
import path from 'path';
import {
  computeEditorListInline,
  decideEditorListInlineSide,
  opensAboveCell,
  type EditorListInlineRead,
} from '../editorList';
import { computeWindowScrollInlineMetrics, getVerticalRoom } from '../geometry';
import {
  computeCellAnchoredListTop,
  computeFlippedListBottom,
  getCellAnchorRect,
  type EditedCellRect,
} from '../multiSelectList';
import type { PlacementDirection, PlacementRect } from '../types';

/**
 * Replays the placement fixtures of the multi-select list (`tests/placement-fixtures/<theme>/<popup>.json`,
 * recorded from the editor before it placed through the engine). Each scenario holds what the placement
 * read, the `top` and the `left` or `right` written on the list's wrapper, and the `bottom` written on the
 * list when it opens above its cell; the engine must decide the same sides and write exactly the same values
 * in every layout, at every spot, and on every theme.
 *
 * The vertical side is decided with the list's rendered height (`reads.popupSize`), which is what the editor
 * passes (the entries' height plus the container's padding and borders) before it caps the list. The cap is
 * not replayed: the fixture does not record the entry height it reads. `multiSelectList.unit.ts` covers it.
 * The horizontal side and the inline position read the list's `offsetWidth`, the recorded box's width rounded.
 */

const FIXTURES = path.resolve(__dirname, '../../../../../../../tests/placement-fixtures');
const THEMES = ['main', 'horizon', 'classic'];
const SURFACES = ['multiselect-list', 'multiselect-list-holder-end', 'multiselect-list-last-column'];
// The recorded values are whole pixels or the list's own fractional width, computed the same way.
const TOLERANCE = 0;

interface Scenario {
  id: string;
  reads: {
    viewport: { clientWidth: number; clientHeight: number };
    direction: { grid: PlacementDirection };
    anchor: PlacementRect;
    grid: {
      root: PlacementRect;
      workspaceWidth: number;
      scrollableByWindow: { horizontal: boolean };
      editedCellRect: EditedCellRect;
    };
    containingBlock: { rect: PlacementRect };
    popupSize: { width: number; height: number };
  };
  result: {
    rect: PlacementRect;
    written: { top: string; left: string; right: string };
    listWritten: { bottom: string };
  };
}

/**
 * Reads one fixture file.
 *
 * @param {string} theme The theme.
 * @param {string} popup The popup.
 * @returns {Scenario[]}
 */
function readScenarios(theme: string, popup: string): Scenario[] {
  return JSON.parse(readFileSync(path.join(FIXTURES, theme, `${popup}.json`), 'utf8')).scenarios;
}

/**
 * Works out what the editor writes for one scenario, the way `MultiSelectEditor#refreshDimensions()` and
 * `DropdownController#updateDimensions()` call the engine.
 *
 * @param {object} reads The scenario's reads.
 * @param {number} listWidth The list's width after the cap.
 * @returns {object} The wrapper's `top`, its inline property and value, and the list's `bottom`.
 */
function place(reads: Scenario['reads'], listWidth: number) {
  const { grid } = reads;
  const direction = reads.direction.grid;
  const block = reads.containingBlock.rect;
  // `getEditedCell().getBoundingClientRect()`: the vertical room is measured from the cell's own box.
  const { spaceAbove, spaceBelow } = getVerticalRoom(
    { top: reads.anchor.top, bottom: reads.anchor.top + reads.anchor.height }, block, reads.viewport.clientHeight
  );
  const flipsUp = opensAboveCell(reads.popupSize.height, spaceAbove, spaceBelow, reads.anchor.height);
  const anchor = getCellAnchorRect(grid.root, grid.editedCellRect, direction);
  const inlineRead: EditorListInlineRead = {
    holder: anchor,
    block,
    direction,
    listWidth,
    inline: {
      cellStart: grid.editedCellRect.start,
      cellWidth: grid.editedCellRect.width,
      workspaceWidth: grid.workspaceWidth,
      windowScroll: grid.scrollableByWindow.horizontal ? computeWindowScrollInlineMetrics(
        { left: grid.root.left, right: grid.root.left + grid.root.width }, reads.viewport.clientWidth,
        direction === 'rtl'
      ) : null,
    },
  };
  const inline = computeEditorListInline(inlineRead, decideEditorListInlineSide(inlineRead).flips);

  return {
    top: computeCellAnchoredListTop(anchor, block),
    inline,
    bottom: flipsUp ? computeFlippedListBottom(reads.anchor.height) : null,
  };
}

describe('the multi-select list placement replays the recorded placements', () => {
  SURFACES.forEach((popup) => {
    THEMES.forEach((theme) => {
      it(`${popup} on ${theme}`, () => {
        const mismatches: string[] = [];
        const scenarios = readScenarios(theme, popup);

        scenarios.forEach(({ id, reads, result }) => {
          // `DropdownController#getOuterWidth()` reads `offsetWidth`, which rounds the rendered width.
          const { top, inline, bottom } = place(reads, Math.round(result.rect.width));
          const recordedProperty = result.written.right === '' ? 'left' : 'right';
          const recordedInline = Number.parseFloat(result.written[recordedProperty]);
          const recordedTop = Number.parseFloat(result.written.top);
          const recordedBottom = result.listWritten.bottom === '' ? null : Number.parseFloat(result.listWritten.bottom);

          if (inline.property !== recordedProperty
            || Math.abs(inline.value - recordedInline) > TOLERANCE
            || Math.abs(top - recordedTop) > TOLERANCE
            || bottom !== recordedBottom) {
            mismatches.push(`${id}: computed top ${top}, ${inline.property} ${inline.value}, bottom ${bottom}; ` +
              `recorded top ${recordedTop}, ${recordedProperty} ${recordedInline}, bottom ${recordedBottom}`);
          }
        });

        expect(scenarios.length).toBe(20);
        expect(mismatches).toEqual([]);
      });
    });
  });
});
