import { readFileSync } from 'fs';
import path from 'path';
import {
  computeEditorListPosition,
  type EditorListPlacementInput,
} from '../editorList';
import { computeWindowScrollInlineMetrics } from '../geometry';
import { decideSides } from './decideSides';
import type { PlacementDirection, PlacementRect } from '../types';

/**
 * Replays the placement fixtures of the editor lists (`tests/placement-fixtures/<theme>/<popup>.json`,
 * recorded from today's `HandsontableEditor`) through the engine. Each scenario holds what the
 * placement read and the `top`, and the `left` or `right`, it wrote; the engine must decide the same
 * sides and write exactly the same values in every layout, at every spot, and on every theme.
 *
 * The editor decides the sides with the height the list has when it opens (`reads.popupSize`), then
 * caps the height to the room of the chosen side and writes the position with the height the list
 * has after that, read again from the list. The fixture does not record what the cap reads (the row
 * height), and the rendered box is taller than the height the cap writes (its borders), so the
 * replay takes that height from the recorded box (`result.rect`). The cap itself is therefore not
 * replayed; `editorList.unit.ts` covers it. Only the `cramped` spot caps the list.
 */

const FIXTURES = path.resolve(__dirname, '../../../../../../../tests/placement-fixtures');
const THEMES = ['main', 'horizon', 'classic'];
const SURFACES = [
  'autocomplete-list', 'autocomplete-list-holder-end', 'autocomplete-list-last-column',
  'dropdown-list', 'dropdown-list-holder-end', 'dropdown-list-last-column',
];
// The recorded values are whole pixels and so are the computed ones: any difference is a defect.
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
      editedCellRect: { start: number; width: number };
      editorHolder: PlacementRect;
    };
    containingBlock: { rect: PlacementRect };
    popupSize: { width: number; height: number };
  };
  result: {
    rect: PlacementRect;
    written: { top: string; left: string; right: string };
  };
}

/**
 * Turns what a scenario read into the engine's input, the way `HandsontableEditor` reads it.
 *
 * @param {object} reads The scenario's reads.
 * @returns {EditorListPlacementInput}
 */
function toInput(reads: Scenario['reads']): EditorListPlacementInput {
  const { grid } = reads;
  const isRtl = reads.direction.grid === 'rtl';

  return {
    // `getEditedCell().getBoundingClientRect()`.
    cell: reads.anchor,
    // `TEXTAREA_PARENT.getBoundingClientRect()`.
    holder: grid.editorHolder,
    block: reads.containingBlock.rect,
    viewportHeight: reads.viewport.clientHeight,
    direction: reads.direction.grid,
    list: reads.popupSize,
    inline: {
      cellStart: grid.editedCellRect.start,
      cellWidth: grid.editedCellRect.width,
      workspaceWidth: grid.workspaceWidth,
      windowScroll: grid.scrollableByWindow.horizontal ? computeWindowScrollInlineMetrics(
        { left: grid.root.left, right: grid.root.left + grid.root.width }, reads.viewport.clientWidth, isRtl
      ) : null,
    },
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

describe('the editor list placement replays the recorded placements', () => {
  SURFACES.forEach((popup) => {
    THEMES.forEach((theme) => {
      it(`${popup} on ${theme}`, () => {
        const mismatches: string[] = [];
        const scenarios = readScenarios(theme, popup);

        scenarios.forEach(({ id, reads, result }) => {
          const input = toInput(reads);
          // The vertical side is decided before the cap, the horizontal one with the width after it.
          const sides = decideSides(input, result.rect.width);
          const position = computeEditorListPosition({ ...input, list: result.rect }, sides);
          const recordedProperty = result.written.right === '' ? 'left' : 'right';
          const recordedInline = Number.parseFloat(result.written[recordedProperty]);
          const recordedTop = Number.parseFloat(result.written.top);

          if (position.inlineProperty !== recordedProperty
            || Math.abs(position.inlineValue - recordedInline) > TOLERANCE
            || Math.abs(position.top - recordedTop) > TOLERANCE) {
            mismatches.push(`${id}: computed top ${position.top}, ${position.inlineProperty} ` +
              `${position.inlineValue}; recorded top ${recordedTop}, ${recordedProperty} ${recordedInline}`);
          }
        });

        expect(scenarios.length).toBe(20);
        expect(mismatches).toEqual([]);
      });
    });
  });
});
