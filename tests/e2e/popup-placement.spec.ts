import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  type Written,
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
 * page's, both ways) with its anchor at five spots of the viewport (room on every side, at the right
 * edge, at the left edge, at the bottom edge, and in a viewport too small for the popup on any side).
 * One fixture file per theme and popup,
 * `placement-fixtures/<theme>/<popup>.json`, holds each scenario's inputs (`reads`) and result.
 *
 * This spec compares the relation of the popup to its anchor and the gap that relation is measured
 * by, within 1px, and the kind of value the code wrote on each side. Absolute positions and sizes are
 * recorded for the replay but never compared: a menu's width follows its text, which another operating system's fonts measure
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
  'context-menu-keyboard': {
    code: 'handsontable/src/plugins/contextMenu/contextMenu.ts with Positioner, opened by Shift+F10 and anchored at the selected cell',
    notes: [
      'The cursor is the cell\'s bottom-left corner, 1px up; offsets: `left` is the cell\'s width, `above` is minus the cell\'s height.',
      'Calls `scrollToFocusedCell()` before it reads the cell: `reads.anchor` is the cell where it ended up.',
      'The fit checks and the clamps are the pointer-opened context menu\'s.',
    ],
  },
  'column-menu': {
    code: 'handsontable/src/plugins/dropdownMenu/dropdownMenu.ts with Positioner, anchored at the icon inside the header button',
    notes: [
      'Anchored at the button\'s `.ht-icon` (`DropdownMenu#getButtonRect`), not the button\'s box; `reads.anchor` is the icon.',
      'Offsets: `left` is the icon\'s width (16px, 12px on the classic theme), `below` is 3px.',
      'The reposition callback that follows the open menu measures the button\'s box, not the icon.',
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
      'The vertical flip measures the room above and below the cell against `clientHeight` (`getVerticalRoom`). The horizontal flip measures it against the grid\'s workspace (`hot.view.getWorkspaceWidth()`), or against the viewport when the window scrolls the grid horizontally (`isHorizontallyScrollableByWindow()`), so at the viewport\'s inline edges the list does not flip and runs past the viewport.',
      'The side is picked from `hot.isRtl()`; `right` is written in RTL, `left` in LTR.',
      'Clamped vertically only.',
    ],
  },
  'dropdown-list': {
    code: 'handsontable/src/editors/handsontableEditor/handsontableEditor.ts (flip, #writeDropdownTop), anchored at the cell',
    notes: [
      'The vertical flip measures the room above and below the cell against `clientHeight` (`getVerticalRoom`). The horizontal flip measures it against the grid\'s workspace (`hot.view.getWorkspaceWidth()`), or against the viewport when the window scrolls the grid horizontally (`isHorizontallyScrollableByWindow()`), so at the viewport\'s inline edges the list does not flip and runs past the viewport.',
      'Opening the editor on a cell with a value focuses its input, wider than the cell, without `preventScroll`: when the input runs past the viewport\'s inline end, the window scrolls and the cell leaves the spot it was placed at. `reads` hold the cell where it ended up.',
      'The side is picked from `hot.isRtl()`; `right` is written in RTL, `left` in LTR.',
      'Clamped vertically only.',
    ],
  },
  'multiselect-list': {
    code: 'handsontable/src/editors/multiSelectEditor/controllers/positioning.ts and dropdownController.ts, anchored at the cell',
    notes: [
      'The vertical flip measures the room above and below the cell against `clientHeight` (`getVerticalRoom`). The horizontal flip measures it against the grid\'s workspace (`hot.view.getWorkspaceWidth()`), or against the viewport when the window scrolls the grid horizontally (`isHorizontallyScrollableByWindow()`), so at the viewport\'s inline edges the list does not flip and runs past the viewport.',
      'The horizontal flip copies the HandsontableEditor rule and writes `position: fixed`, `top`, and `left` or `right` on the list\'s wrapper (`written`); the vertical flip writes `position: absolute`, `top: auto`, and `bottom` on the list itself (`listWritten`).',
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
      'The side is picked from `hot.isRtl()`. The LTR fit reads `innerWidth` minus the vertical scrollbar; the RTL fit only checks that the editor does not start before `rootWindow.scrollX`.',
      'The fit checks read `innerHeight` minus the horizontal scrollbar. `clampPositionToViewport` keeps an 8px margin from the viewport\'s edge, applied only when it moves the box.',
      'Hidden on scroll; it does not follow its cell.',
    ],
  },
  'filters-condition-list': {
    code: 'handsontable/src/plugins/filters/ui/select.ts (SelectUI#openOptions) with Menu and Positioner, anchored at the condition select',
    notes: [
      'The cursor is the select\'s box moved 1px up, and 5px to the left in an LTR grid or 31px to the left in an RTL grid.',
      'Built with `keepInViewport: false` and `scrollInViewport: true`: it never flips, and it is moved up into the viewport and capped to it.',
      'Opened through `openOptions()`, which a click on the select calls.',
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
 * The kind of value written on one side: `empty`, `auto`, or `length`. A length's value follows the fonts'
 * metrics like the popup's size, so only its kind is compared.
 *
 * @param {string} value The inline style's value.
 * @returns {string} Its kind.
 */
function valueKind(value: string): string {
  if (value === '') {
    return 'empty';
  }

  return value === 'auto' ? 'auto' : 'length';
}

/**
 * How the code positioned the popup: the `position` and the kind of value on each side, of the element the
 * placement writes on and, for the multi-select list, of the list inside it.
 *
 * @param {Observation} observation The observation.
 * @returns {string[]} The position, then each side as `<side>:<kind>`.
 */
function writtenShape(observation: Observation): string[] {
  const shape = (written: Written) => [written.position,
    ...(['top', 'left', 'right', 'bottom'] as const).map(side => `${side}:${valueKind(written[side])}`)];
  const { written, listWritten } = observation.result;

  return listWritten ? [...shape(written), 'list', ...shape(listWritten)] : shape(written);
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
  test('the theme\'s fixtures are exactly one per popup', async({ theme }) => {
    // A recording run writes the files as its tests finish, so the listing is checked on the next run.
    if (UPDATE_FIXTURES) {
      return;
    }

    const files = existsSync(path.join(FIXTURES_DIR, theme)) ? readdirSync(path.join(FIXTURES_DIR, theme)) : [];

    expect(files.sort(), `placement-fixtures/${theme}`).toEqual(POPUP_IDS.map(popup => `${popup}.json`).sort());
  });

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

      if (!UPDATE_FIXTURES) {
        expect({ popup: recorded!.popup, theme: recorded!.theme }, 'the file names its own popup and theme')
          .toEqual({ popup, theme });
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
