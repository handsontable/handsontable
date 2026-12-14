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
 * The three lists also open from the last cell of a grid that scrolls its own holder, scrolled to its
 * end. One fixture file per theme and popup, `placement-fixtures/<theme>/<popup>.json`, holds the
 * popup's constants and preferred side (`config`) and each scenario's inputs (`reads`) and result.
 *
 * This spec compares the relation of the popup to its anchor and the gap that relation is measured
 * by, within 1px, the kind of value the code wrote on each side, and the `config`. Absolute positions
 * and sizes are recorded for the replay but never compared: a menu's width follows its text, which
 * another operating system's fonts measure differently, while a relation and its gap do not depend on
 * the popup's size.
 *
 * `HOT_PLACEMENT_UPDATE_FIXTURES=1` records the fixtures instead of comparing them. A fixture or a
 * scenario that is missing fails the run: nothing is recorded without that switch.
 */

const UPDATE_FIXTURES = process.env.HOT_PLACEMENT_UPDATE_FIXTURES === '1';
const FIXTURES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../placement-fixtures');
const GAP_TOLERANCE = 1;

/**
 * The constants a popup's placement code adds, and the side it opens on when there is room.
 *
 * `offsets` holds what the code passes in, never the gap that results. For the popups the `Positioner`
 * places, the keys are the ones `setOffset()` takes (`above`, `below`, `left`, `right`); the positioner's own
 * 1px below the cursor is not in `below`. The lists take no offset: their edges sit at the edited cell's. The
 * comment editor's keys name the constants of `Comments#refreshEditor`. A value is a number of pixels, or an
 * expression over `anchor.width`, `anchor.height`, `anchor.bottom` (the anchor's viewport rect) and
 * `popup.height`.
 *
 * `prefers.block` is `below` (under the anchor) or `top-aligned` (over it, from its top edge);
 * `prefers.inline` is `start-aligned` (the popup's inline-start edge at the anchor's) or `end` (beside the
 * anchor, toward its inline end). Inline start and end are the grid's.
 */
interface PlacementConfig {
  offsets: Record<string, number | string>;
  prefers: { block: 'below' | 'top-aligned'; inline: 'start-aligned' | 'end' };
}

const BELOW_START: PlacementConfig['prefers'] = { block: 'below', inline: 'start-aligned' };
const LIST_CONFIG: PlacementConfig = { offsets: {}, prefers: BELOW_START };
const SHEETS_BAR_CONFIG: PlacementConfig = {
  offsets: { above: 'max(-(anchor.height + 4), popup.height - anchor.bottom)', below: 3, left: 'anchor.width', right: 0 },
  prefers: BELOW_START,
};
const LIST_ORIGIN = 'Every coordinate the list writes starts at the open editor\'s `TEXTAREA_PARENT` box '
  + '(`HandsontableEditor#holderRect()`), recorded as `reads.grid.editorHolder`: below, its top is the holder\'s bottom; '
  + 'flipped up, the holder\'s top minus the list\'s height.';
const LIST_CLAMP = 'Clamped vertically only: `#writeDropdownTop` keeps the top inside the visible part of the containing '
  + 'block, and pins a list taller than that part to its top. The list never gets shorter than one row, so in the '
  + '`cramped` spot, where the room below the cell is less than a row, the clamp lifts the list until its bottom '
  + 'meets the viewport\'s and it covers the cell\'s lower part.';
const MULTISELECT_ORIGIN = 'The wrapper\'s coordinates start at the grid root\'s box (`reads.grid.root`) plus '
  + '`getEditedCellRect()` (`reads.grid.editedCellRect`): `top` is the root\'s top plus the cell\'s top and height, and '
  + 'the inline side is the root\'s inline-start edge plus the cell\'s `start`. The editor has no `TEXTAREA_PARENT`, so '
  + '`reads.grid.editorHolder` is `null`. Flipped up, the list\'s own `bottom` is the cell\'s height plus 1px.';
const POSITIONER_BELOW = 'The positioner adds 1px below the cursor of its own (`Positioner#setPositionBelowCursor`); '
  + '`config.offsets.below` does not include it.';

/**
 * The code that places each popup today, its constants and preferred side as data (`config`), and where its
 * placement differs from the other popups'. These notes describe today's behavior, defects included; the
 * fixes belong to the placement fix tasks.
 */
const IMPLEMENTATION: Record<PopupId, { code: string; config: PlacementConfig; notes: string[] }> = {
  'context-menu': {
    code: 'handsontable/src/utils/menu/menu/positioner.ts (Positioner#updatePosition), anchored at the pointer',
    config: { offsets: { above: 0, below: 0, left: 0, right: 0 }, prefers: { block: 'below', inline: 'end' } },
    notes: [
      POSITIONER_BELOW,
      'The side is picked from the menu container\'s `dir` (the grid\'s direction); the horizontal clamp reads the document\'s direction.',
      'The fit check reads `innerHeight`; the clamp reads `clientHeight`.',
      'Clamped to the viewport on both axes, with no margin.',
    ],
  },
  'context-menu-keyboard': {
    code: 'handsontable/src/plugins/contextMenu/contextMenu.ts with Positioner, opened by Shift+F10 and anchored at the selected cell',
    config: {
      offsets: { above: '-anchor.height', below: 0, left: 'anchor.width', right: 0 },
      prefers: BELOW_START,
    },
    notes: [
      POSITIONER_BELOW,
      'The cursor is the cell\'s bottom-left corner, 1px up; offsets: `left` is the cell\'s width, `above` is minus the cell\'s height.',
      'Calls `scrollToFocusedCell()` before it reads the cell: `reads.anchor` is the cell where it ended up.',
      'The fit checks and the clamps are the pointer-opened context menu\'s.',
    ],
  },
  'column-menu': {
    code: 'handsontable/src/plugins/dropdownMenu/dropdownMenu.ts with Positioner, anchored at the icon inside the header button',
    config: {
      offsets: { above: 'trigger.top - 4 - anchor.bottom', below: 3, left: 'anchor.width', right: 0 },
      prefers: BELOW_START,
    },
    notes: [
      POSITIONER_BELOW,
      'Anchored at the button\'s `.ht-icon` (`DropdownMenu#getButtonRect`), not the button\'s box; `reads.anchor` is the icon.',
      'Offsets: `left` is the icon\'s width (16px, 12px on the classic theme), `below` is 3px.',
      'Offset `above` lifts a flipped menu 4px clear of the button\'s top edge; `reads.trigger` is the button.',
      'The reposition callback that follows the open menu measures the button\'s box, not the icon.',
      'The fit checks ignore the `left` offset (`Cursor#fitsOnLeft`).',
    ],
  },
  submenu: {
    code: 'handsontable/src/utils/menu/menu/menu.ts (Menu#openSubMenu) with Positioner, anchored at the parent row',
    config: { offsets: {}, prefers: { block: 'top-aligned', inline: 'end' } },
    notes: [
      'Offsets are not applied; the submenu is moved by the parent menu\'s insets instead, recorded as '
        + '`reads.parentMenuInsets`. Below, its top is the parent row\'s top minus the top padding and top border '
        + 'of the parent\'s `ul.ht-menu__list`; above, its bottom is the row\'s bottom plus the same two. The inline '
        + 'insets were the borders of the menu grid\'s table (19.x), which had none; a list has no element there, so '
        + 'they are zero and the submenu starts and ends at the row\'s edges.',
    ],
  },
  'sheets-bar-tab-menu': {
    code: 'handsontable/src/plugins/sheetsBar/ui/menus.ts (#openMenu) with Positioner, anchored at the active tab\'s chevron',
    config: SHEETS_BAR_CONFIG,
    notes: [
      POSITIONER_BELOW,
      'Offsets: `below` 3px, `above` the anchor\'s height plus 4px, capped by the room above; `left` is the anchor\'s width.',
      'Always placed in the grid\'s root portal; a `uiContainer` is not used.',
    ],
  },
  'sheets-bar-all-sheets-menu': {
    code: 'handsontable/src/plugins/sheetsBar/ui/menus.ts (#openMenu) with Positioner, anchored at the all-sheets button',
    config: SHEETS_BAR_CONFIG,
    notes: [
      POSITIONER_BELOW,
      'Offsets: `below` 3px, `above` the anchor\'s height plus 4px, capped by the room above; `left` is the anchor\'s width.',
      'Always placed in the grid\'s root portal; a `uiContainer` is not used.',
    ],
  },
  'autocomplete-list': {
    code: 'handsontable/src/editors/autocompleteEditor/autocompleteEditor.ts (flip, #writeDropdownTop), anchored at the cell',
    config: LIST_CONFIG,
    notes: [
      'The vertical flip measures the room above and below the cell against `clientHeight` (`getVerticalRoom`). The horizontal flip measures it against the grid\'s workspace (`hot.view.getWorkspaceWidth()`), or against the viewport when the window scrolls the grid horizontally (`isHorizontallyScrollableByWindow()`), so at the viewport\'s inline edges the list does not flip and runs past the viewport.',
      'The side is picked from `hot.isRtl()`; `right` is written in RTL, `left` in LTR.',
      LIST_ORIGIN,
      LIST_CLAMP,
    ],
  },
  'dropdown-list': {
    code: 'handsontable/src/editors/autocompleteEditor/autocompleteEditor.ts (flip, #writeDropdownTop), anchored at the cell',
    config: LIST_CONFIG,
    notes: [
      'The vertical flip measures the room above and below the cell against `clientHeight` (`getVerticalRoom`). The horizontal flip measures it against the grid\'s workspace (`hot.view.getWorkspaceWidth()`), or against the viewport when the window scrolls the grid horizontally (`isHorizontallyScrollableByWindow()`), so at the viewport\'s inline edges the list does not flip and runs past the viewport.',
      'Opening the editor on a cell with a value focuses its input, wider than the cell, without `preventScroll`: when the input runs past the viewport\'s inline end, the window scrolls and the cell leaves the spot it was placed at. `reads` hold the cell where it ended up.',
      'The side is picked from `hot.isRtl()`; `right` is written in RTL, `left` in LTR.',
      LIST_ORIGIN,
      LIST_CLAMP,
    ],
  },
  'multiselect-list': {
    code: 'handsontable/src/editors/multiSelectEditor/controllers/positioning.ts and dropdownController.ts, anchored at the cell',
    config: LIST_CONFIG,
    notes: [
      'The vertical flip measures the room above and below the cell against `clientHeight` (`getVerticalRoom`). The horizontal flip measures it against the grid\'s workspace (`hot.view.getWorkspaceWidth()`), or against the viewport when the window scrolls the grid horizontally (`isHorizontallyScrollableByWindow()`), so at the viewport\'s inline edges the list does not flip and runs past the viewport.',
      'The horizontal flip copies the HandsontableEditor rule and writes `position: fixed`, `top`, and `left` or `right` on the list\'s wrapper (`written`); the vertical flip writes `position: absolute`, `top: auto`, and `bottom` on the list itself (`listWritten`).',
      MULTISELECT_ORIGIN,
      'Not clamped on either axis.',
    ],
  },
  'autocomplete-list-last-column': {
    code: 'handsontable/src/editors/autocompleteEditor/autocompleteEditor.ts (flip, #writeDropdownTop), anchored at a cell in the grid\'s last column',
    config: LIST_CONFIG,
    notes: [
      'The cell sits at the inline end of the grid\'s workspace, so the list has no room toward the inline end and flips.',
    ],
  },
  'dropdown-list-last-column': {
    code: 'handsontable/src/editors/autocompleteEditor/autocompleteEditor.ts (flip, #writeDropdownTop), anchored at a cell in the grid\'s last column',
    config: LIST_CONFIG,
    notes: [
      'Opening the editor on a cell with a value focuses its input, wider than the cell, without `preventScroll`: when the input runs past the viewport\'s inline end, the window scrolls and the cell leaves the spot it was placed at. `reads` hold the cell where it ended up.',
      'The cell sits at the inline end of the grid\'s workspace, so the list has no room toward the inline end and flips.',
    ],
  },
  'multiselect-list-last-column': {
    code: 'handsontable/src/editors/multiSelectEditor/controllers/positioning.ts and dropdownController.ts, anchored at a cell in the grid\'s last column',
    config: LIST_CONFIG,
    notes: [
      'The cell sits at the inline end of the grid\'s workspace, so the list has no room toward the inline end and flips.',
    ],
  },
  'autocomplete-list-holder-end': {
    code: 'handsontable/src/editors/autocompleteEditor/autocompleteEditor.ts (flip, #writeDropdownTop), anchored at the last cell of a grid that scrolls its own holder',
    config: LIST_CONFIG,
    notes: [
      'The grid scrolls its own holder on both axes, scrolled to its end: the cell sits at the workspace\'s inline end and block end. `reads.grid.holderScroll` is the holder\'s scroll.',
    ],
  },
  'dropdown-list-holder-end': {
    code: 'handsontable/src/editors/autocompleteEditor/autocompleteEditor.ts (flip, #writeDropdownTop), anchored at the last cell of a grid that scrolls its own holder',
    config: LIST_CONFIG,
    notes: [
      'The grid scrolls its own holder on both axes, scrolled to its end: the cell sits at the workspace\'s inline end and block end. `reads.grid.holderScroll` is the holder\'s scroll.',
    ],
  },
  'multiselect-list-holder-end': {
    code: 'handsontable/src/editors/multiSelectEditor/controllers/positioning.ts and dropdownController.ts, anchored at the last cell of a grid that scrolls its own holder',
    config: LIST_CONFIG,
    notes: [
      'The grid scrolls its own holder on both axes, scrolled to its end: the cell sits at the workspace\'s inline end and block end. `reads.grid.holderScroll` is the holder\'s scroll.',
    ],
  },
  'comment-editor': {
    code: 'handsontable/src/plugins/comments/comments.ts (Comments#refreshEditor) and viewport.ts, anchored at the cell',
    config: {
      offsets: { flippedToStartGap: 1, flippedUpBottomInset: 1, selectionBorderReach: 1, viewportMargin: 8 },
      prefers: { block: 'top-aligned', inline: 'end' },
    },
    notes: [
      'The side is picked from `hot.isRtl()`. The LTR fit reads `innerWidth` minus the vertical scrollbar; the RTL fit only checks that the editor does not start before `rootWindow.scrollX`.',
      'The fit checks read `innerHeight` minus the horizontal scrollbar. `clampPositionToViewport` keeps an 8px margin from the viewport\'s edge, applied only when it moves the box.',
      'Hidden on scroll; it does not follow its cell.',
      '`config.offsets` are the constants of the code, which computes with the textarea\'s size '
        + '(`CommentEditor#getSize()`, recorded as `reads.commentInputSize`), not the measured box: the textarea is 2px '
        + 'wider and 4px shorter. Flipped to the inline start in an LTR grid, `x = left - editorWidth - 1` puts the '
        + 'textarea 1px before the cell, so the box ends 3px before it. In an RTL grid the editor opens at '
        + '`left - editorWidth`, so the box ends 2px before the cell\'s left edge; flipped to the inline start, '
        + '`x = left + columnWidth + 1` starts it 1px past the cell\'s right edge. Flipped up, its bottom sits 1px above the '
        + 'cell\'s bottom; on its own cell its top reaches `EDITOR_TOP_OVERLAP` (1px) up to the selection border. '
        + 'The clamp keeps the textarea 8px inside the viewport, so in the `cramped` spot the box sits 8px from the '
        + 'top and inline-start edges, 10px from the inline end and 4px from the bottom.',
    ],
  },
  'filters-condition-list': {
    code: 'handsontable/src/plugins/filters/ui/select.ts (SelectUI#openOptions) with Menu and Positioner, anchored at the condition select',
    config: { offsets: { above: 0, below: 0, left: 0, right: 0 }, prefers: { block: 'top-aligned', inline: 'start-aligned' } },
    notes: [
      POSITIONER_BELOW,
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
  // `popupSize` is the popup's size before a placement shortens it: its box at the `open` spot of the same
  // theme and layout, where it fits whole. Only the `cramped` spot comes out smaller.
  reads: Observation['reads'] & { popupSize: { width: number; height: number } };
}

interface PlacementFixture {
  popup: PopupId;
  theme: string;
  implementation: string;
  config: PlacementConfig;
  notes: string[];
  // `commit` is the merge base with `develop`: the source the popups were built from, which survives a squash merge.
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
        expect(recorded!.config, 'the recorded config is the spec\'s: re-record after changing it')
          .toEqual(IMPLEMENTATION[popup].config);
      }

      for (const layout of LAYOUTS) {
        await fixture.goto(layout, POPUP_SETUP[popup].surface);

        let popupSize: { width: number; height: number } | null = null;

        for (const spot of SPOTS) {
          const observation = await fixture.openAt(popup, spot);
          const id = scenarioId(layout, spot);
          const { width, height } = observation.result.rect;

          // `open` comes first, so every other spot of the layout compares with its size.
          popupSize ??= { width, height };

          if (spot !== 'cramped') {
            expect.soft(Math.max(Math.abs(width - popupSize.width), Math.abs(height - popupSize.height)),
              `${id}: the popup keeps its size outside the cramped spot`).toBeLessThanOrEqual(GAP_TOLERANCE);
          }

          if (popup.endsWith('-holder-end')) {
            const { anchor, workspace, grid } = observation.reads;
            const inlineEnd = observation.reads.direction.grid === 'rtl'
              ? anchor.left - workspace.left : workspace.left + workspace.width - (anchor.left + anchor.width);

            expect.soft({ block: workspace.top + workspace.height - (anchor.top + anchor.height), inline: inlineEnd },
              `${id}: the cell sits at the workspace's block end and inline end (holder scroll `
              + `${JSON.stringify(grid.holderScroll)})`).toEqual({ block: 0, inline: 0 });
          }

          scenarios.push({ id, layout, spot, ...observation, reads: { ...observation.reads, popupSize } });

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
          config: IMPLEMENTATION[popup].config,
          notes: IMPLEMENTATION[popup].notes,
          recordedFrom: {
            // Throws when `origin/develop` is missing, so a stale clone cannot record a wrong source.
            commit: execFileSync('git', ['merge-base', 'HEAD', 'origin/develop'], { encoding: 'utf8' }).trim().slice(0, 10),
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
