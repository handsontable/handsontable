import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, THEMES_TAG } from '../fixtures/test';
import {
  LAYOUTS,
  POPUP_IDS,
  POPUP_SETUP,
  PopupPlacementPage,
  SPOTS,
  type Layout,
  type Observation,
  type PopupId,
  type Spot,
} from '../fixtures/pages/PopupPlacementPage';

/**
 * Where every popup is placed today, recorded as placement fixtures, and checked against them.
 *
 * Placement is implemented four times today: `Positioner` for the menus, `HandsontableEditor` for the
 * autocomplete and dropdown lists, the multi-select editor's positioning controller, and
 * `Comments#refreshEditor`. One shared placement engine is to replace them, and it is proven by
 * replaying these fixtures: given what a popup's placement read, it must put the popup where today's
 * code put it, in both directions.
 *
 * Each popup opens in four layouts (both directions, and a grid whose direction differs from the
 * page's, both ways) with its anchor at four spots of the viewport (room on every side, at the right
 * edge, at the left edge, at the bottom edge). One fixture file per theme and popup,
 * `placement-fixtures/<theme>/<popup>.json`, holds each scenario's inputs (`reads`) and result.
 *
 * This spec compares only the relation of the popup to its anchor and the gap that relation is
 * measured by, within 1px. Absolute positions and sizes are recorded for the replay but never
 * compared: a menu's width follows its text, which another operating system's fonts measure
 * differently, while a relation and its gap do not depend on the popup's size.
 *
 * `HOT_PLACEMENT_UPDATE_FIXTURES=1` records the fixtures instead of comparing them. A fixture or a
 * scenario that is missing fails the run: nothing is recorded without that switch.
 */

const UPDATE_FIXTURES = process.env.HOT_PLACEMENT_UPDATE_FIXTURES === '1';
const FIXTURES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../placement-fixtures');
const GAP_TOLERANCE = 1;

/**
 * The code that places each popup today, and where its placement differs from the other popups'. These
 * notes describe today's behavior, defects included; the fixes belong to the placement fix tasks.
 */
const IMPLEMENTATION: Record<PopupId, { code: string; notes: string[] }> = {
  'context-menu': {
    code: 'handsontable/src/utils/menu/menu/positioner.ts (Positioner#updatePosition), anchored at the pointer',
    notes: [
      'The side is picked from the menu container\'s `dir` (the grid\'s direction); the horizontal clamp reads the document\'s direction.',
      'The fit check reads `innerHeight`; the clamp reads `clientHeight`.',
      'Clamped to the viewport on both axes, with no margin.',
    ],
  },
  'column-menu': {
    code: 'handsontable/src/plugins/dropdownMenu/dropdownMenu.ts with Positioner, anchored at the header button',
    notes: [
      'Offsets: `left` is the button\'s width, `below` is 3px.',
      'The fit checks ignore the `left` offset (`Cursor#fitsOnLeft`).',
    ],
  },
  submenu: {
    code: 'handsontable/src/utils/menu/menu/menu.ts (Menu#openSubMenu) with Positioner, anchored at the parent row',
    notes: [
      'Offsets are not applied; the submenu is moved by the parent menu\'s padding and border instead.',
    ],
  },
  'sheets-bar-tab-menu': {
    code: 'handsontable/src/plugins/sheetsBar/ui/menus.ts (#openMenu) with Positioner, anchored at the active tab\'s chevron',
    notes: [
      'Offsets: `below` 3px, `above` the anchor\'s height plus 4px, capped by the room above; `left` is the anchor\'s width.',
      'Always placed in the grid\'s root portal; a `uiContainer` is not used.',
    ],
  },
  'sheets-bar-all-sheets-menu': {
    code: 'handsontable/src/plugins/sheetsBar/ui/menus.ts (#openMenu) with Positioner, anchored at the all-sheets button',
    notes: [
      'Offsets: `below` 3px, `above` the anchor\'s height plus 4px, capped by the room above; `left` is the anchor\'s width.',
      'Always placed in the grid\'s root portal; a `uiContainer` is not used.',
    ],
  },
  'autocomplete-list': {
    code: 'handsontable/src/editors/handsontableEditor/handsontableEditor.ts (flip, #writeDropdownTop), anchored at the cell',
    notes: [
      'At a viewport edge the list does not flip: it overflows the viewport, because the room it measures is the grid\'s workspace.',
      'The side is picked from `hot.isRtl()`; `right` is written in RTL, `left` in LTR.',
      'The horizontal room is the grid\'s workspace, not the viewport, unless the window scrolls the grid.',
      'Clamped vertically only; the fit checks read `clientHeight`.',
    ],
  },
  'dropdown-list': {
    code: 'handsontable/src/editors/handsontableEditor/handsontableEditor.ts (flip, #writeDropdownTop), anchored at the cell',
    notes: [
      'At a viewport edge the list does not flip: it overflows the viewport, because the room it measures is the grid\'s workspace.',
      'Opening the editor on a cell with a value focuses its input, wider than the cell, without `preventScroll`: when the input runs past the viewport\'s inline end, the window scrolls and the cell leaves the spot it was placed at. `reads` hold the cell where it ended up.',
      'The side is picked from `hot.isRtl()`; `right` is written in RTL, `left` in LTR.',
      'The horizontal room is the grid\'s workspace, not the viewport, unless the window scrolls the grid.',
      'Clamped vertically only; the fit checks read `clientHeight`.',
    ],
  },
  'multiselect-list': {
    code: 'handsontable/src/editors/multiSelectEditor/controllers/positioning.ts and dropdownController.ts, anchored at the cell',
    notes: [
      'At a viewport edge the list does not flip: it overflows the viewport, because the room it measures is the grid\'s workspace.',
      'The horizontal flip copies the HandsontableEditor rule; the vertical flip writes `bottom` on an absolutely positioned list.',
      'Not clamped on either axis.',
    ],
  },
  'autocomplete-list-last-column': {
    code: 'handsontable/src/editors/handsontableEditor/handsontableEditor.ts (flip, #writeDropdownTop), anchored at a cell in the grid\'s last column',
    notes: [
      'The cell sits at the inline end of the grid\'s workspace, so the list has no room toward the inline end and flips.',
    ],
  },
  'dropdown-list-last-column': {
    code: 'handsontable/src/editors/handsontableEditor/handsontableEditor.ts (flip, #writeDropdownTop), anchored at a cell in the grid\'s last column',
    notes: [
      'Opening the editor on a cell with a value focuses its input, wider than the cell, without `preventScroll`: when the input runs past the viewport\'s inline end, the window scrolls and the cell leaves the spot it was placed at. `reads` hold the cell where it ended up.',
      'The cell sits at the inline end of the grid\'s workspace, so the list has no room toward the inline end and flips.',
    ],
  },
  'multiselect-list-last-column': {
    code: 'handsontable/src/editors/multiSelectEditor/controllers/positioning.ts and dropdownController.ts, anchored at a cell in the grid\'s last column',
    notes: [
      'The cell sits at the inline end of the grid\'s workspace, so the list has no room toward the inline end and flips.',
    ],
  },
  'comment-editor': {
    code: 'handsontable/src/plugins/comments/comments.ts (Comments#refreshEditor) and viewport.ts, anchored at the cell',
    notes: [
      'The side is picked from `hot.isRtl()`; the clamp assumes the vertical scrollbar is on the right.',
      'The fit checks read `innerWidth` and `innerHeight` minus the scrollbars; clamped with an 8px margin.',
      'Hidden on scroll; it does not follow its cell.',
    ],
  },
};

interface Scenario extends Observation {
  id: string;
  layout: Layout;
  spot: Spot;
}

interface PlacementFixture {
  popup: PopupId;
  theme: string;
  implementation: string;
  notes: string[];
  recordedFrom: { commit: string; handsontable: string };
  scenarios: Scenario[];
}

/**
 * How the code positioned the popup: its `position` and the inline-style sides it wrote, without their
 * values, which follow the fonts' metrics like the popup's size.
 *
 * @param {Observation} observation The observation.
 * @returns {string[]} The position, then the sides written.
 */
function writtenShape(observation: Observation): string[] {
  const { written } = observation.result;

  return [written.position, ...(['top', 'left', 'right', 'bottom'] as const).filter(side => written[side] !== '')];
}

/**
 * The scenario's id: its layout and spot.
 *
 * @param {Layout} layout The layout.
 * @param {Spot} spot The spot.
 * @returns {string} The id.
 */
function scenarioId(layout: Layout, spot: Spot): string {
  return `doc-${layout.doc}_grid-${layout.grid}_${spot}`;
}

test.describe('popup placement matches the recorded fixtures', { tag: THEMES_TAG }, () => {
  for (const popup of POPUP_IDS) {
    test(`${popup} opens where the fixture recorded it`, async({ page, theme, bundle }) => {
      // Four layouts of four spots each: one page load per layout, and each spot opens the popup afresh.
      test.setTimeout(120_000);

      const fixture = new PopupPlacementPage(page, theme, bundle);
      const file = path.join(FIXTURES_DIR, theme, `${popup}.json`);
      const recorded: PlacementFixture | null = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
      const scenarios: Scenario[] = [];

      // Both bundles share one file per theme and popup, so a recording on both at once would write each file
      // twice, from two workers.
      if (UPDATE_FIXTURES && test.info().project.name.endsWith('-min')) {
        throw new Error('Record the placement fixtures on the umd projects only: '
          + '--project=e2e-main --project=e2e-horizon --project=e2e-classic');
      }

      if (!UPDATE_FIXTURES && recorded === null) {
        throw new Error(`No placement fixture at ${path.relative(process.cwd(), file)}: record it with `
          + 'HOT_PLACEMENT_UPDATE_FIXTURES=1 and review it before committing');
      }

      for (const layout of LAYOUTS) {
        await fixture.goto(layout, POPUP_SETUP[popup].surface);

        for (const spot of SPOTS) {
          const observation = await fixture.openAt(popup, spot);
          const id = scenarioId(layout, spot);

          scenarios.push({ id, layout, spot, ...observation });

          if (recorded !== null && !UPDATE_FIXTURES) {
            const expected = recorded.scenarios.find(scenario => scenario.id === id);
            const actual = observation.result.relation;

            expect.soft(expected, `scenario ${id} is recorded`).toBeDefined();

            if (expected) {
              const want = expected.result.relation;

              expect.soft({ block: actual.block, inline: actual.inline }, `${id}: the side`)
                .toEqual({ block: want.block, inline: want.inline });
              expect.soft(writtenShape(observation), `${id}: the position and the sides the code wrote`)
                .toEqual(writtenShape(expected));
              expect.soft(Math.abs(actual.blockGap - want.blockGap), `${id}: the block gap ${actual.blockGap}, `
                + `recorded ${want.blockGap}`).toBeLessThanOrEqual(GAP_TOLERANCE);
              expect.soft(Math.abs(actual.inlineGap - want.inlineGap), `${id}: the inline gap ${actual.inlineGap}, `
                + `recorded ${want.inlineGap}`).toBeLessThanOrEqual(GAP_TOLERANCE);
            }
          }

          await fixture.close(popup);
        }
      }

      if (UPDATE_FIXTURES) {
        const handsontable = await page.evaluate(() => window.Handsontable.version);
        const content: PlacementFixture = {
          popup,
          theme,
          implementation: IMPLEMENTATION[popup].code,
          notes: IMPLEMENTATION[popup].notes,
          recordedFrom: {
            commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(),
            handsontable,
          },
          scenarios,
        };

        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`);
      } else {
        expect(scenarios.length, 'every recorded scenario ran').toBe(recorded!.scenarios.length);
      }
    });
  }
});
