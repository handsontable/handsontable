import { readFileSync } from 'fs';
import path from 'path';
import { computeMenuPosition, type MenuPlacementInput } from '../compute';
import type { PlacementDirection, PlacementRect } from '../types';

/**
 * Replays the placement fixtures of the menus (`tests/placement-fixtures/<theme>/<popup>.json`,
 * recorded from today's `Positioner`) through `computeMenuPosition()`. Each scenario holds what the
 * placement read and the `top` and `left` it wrote; the engine must write exactly the same in every
 * layout, at every spot, and on every theme.
 */

const FIXTURES = path.resolve(__dirname, '../../../../../../../tests/placement-fixtures');
const THEMES = ['main', 'horizon', 'classic'];
// The recorded values are whole pixels and so are the computed ones: any difference is a defect.
const TOLERANCE = 0;

interface Scenario {
  id: string;
  reads: {
    viewport: MenuPlacementInput['viewport'];
    scroll: MenuPlacementInput['scroll'];
    direction: { document: PlacementDirection; grid: PlacementDirection; container: PlacementDirection };
    anchor: PlacementRect;
    parentMenuInsets: MenuPlacementInput['parentInsets'];
    trigger?: PlacementRect;
    popupSize: { width: number; height: number };
  };
  result: { written: { top: string; left: string } };
}

/**
 * Surfaces whose recorded `reads` do not describe the moment the side was picked, so only the
 * vertical position is replayed. The keyboard context menu calls `scrollToFocusedCell()` and is
 * placed before the window scroll that call queues runs (it runs on the next `afterScroll`), while
 * the fixture reads the anchor after it. The page position it wrote does not depend on the scroll,
 * the inline side does. Replaying it needs the scroll offset at placement time in the fixture.
 */
const VERTICAL_ONLY = new Set(['context-menu-keyboard']);

type InputBuilder = (reads: Scenario['reads']) => Pick<MenuPlacementInput, 'mode' | 'cursor' | 'offsets'> &
  Partial<Pick<MenuPlacementInput, 'parentInsets'>>;

const NO_OFFSETS = { above: 0, below: 0, left: 0, right: 0 };

/**
 * How each menu surface turns what it measured into the positioner's cursor and offsets, as its
 * owner does today. The comments name the code each line mirrors.
 */
const SURFACES: Record<string, InputBuilder> = {
  // `ContextMenu` from a pointer: the fixture records the pointer in viewport coordinates.
  'context-menu': ({ anchor }) => ({
    mode: 'fit',
    cursor: { top: anchor.top, left: anchor.left },
    offsets: NO_OFFSETS,
  }),
  // `ContextMenu`'s Shift+F10 shortcut: the cell's bottom-left corner, 1px up.
  'context-menu-keyboard': ({ anchor }) => ({
    mode: 'fit',
    cursor: { top: anchor.top - 1 + anchor.height, left: anchor.left },
    offsets: { above: -anchor.height, below: 0, left: anchor.width, right: 0 },
  }),
  // `DropdownMenu`: the bottom-left corner of the button's icon, lifted 4px clear of the button when it flips.
  'column-menu': ({ anchor, trigger }) => {
    if (!trigger) {
      throw new Error('A column menu scenario records no `reads.trigger`');
    }

    const bottom = anchor.top + anchor.height;

    return {
      mode: 'fit',
      cursor: { top: bottom, left: anchor.left },
      offsets: { above: trigger.top - 4 - bottom, below: 3, left: anchor.width, right: 0 },
    };
  },
  // `Menu#openSubMenu`: the parent row's box, moved by the parent menu's insets.
  submenu: ({ anchor, parentMenuInsets }) => ({
    mode: 'fit',
    cursor: { top: anchor.top, left: anchor.left, width: anchor.width, height: anchor.height },
    offsets: NO_OFFSETS,
    parentInsets: parentMenuInsets,
  }),
  // `SheetsBar` menus (`ui/menus.ts#openMenu`): the anchor's bottom-left corner.
  'sheets-bar-tab-menu': ({ anchor, popupSize }) => sheetsBarInput(anchor, popupSize.height),
  'sheets-bar-all-sheets-menu': ({ anchor, popupSize }) => sheetsBarInput(anchor, popupSize.height),
  // `SelectUI#openOptions`: the select's box 1px up, 5px (LTR) or 31px (RTL) to the left.
  'filters-condition-list': ({ anchor, direction }) => ({
    mode: 'below',
    cursor: {
      top: anchor.top - 1,
      left: direction.grid === 'rtl' ? anchor.left - 31 : anchor.left - 5,
      width: anchor.width,
      height: anchor.height,
    },
    offsets: NO_OFFSETS,
  }),
};

/**
 * The sheets bar menus' cursor and offsets.
 *
 * @param {PlacementRect} anchor The anchor's box.
 * @param {number} popupHeight The menu's height.
 * @returns {object}
 */
function sheetsBarInput(anchor: PlacementRect, popupHeight: number) {
  const bottom = anchor.top + anchor.height;

  return {
    mode: 'fit' as const,
    cursor: { top: bottom, left: anchor.left },
    offsets: { above: Math.max(-(anchor.height + 4), popupHeight - bottom), below: 3, left: anchor.width, right: 0 },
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

describe('computeMenuPosition replays the recorded menu placements', () => {
  Object.entries(SURFACES).forEach(([popup, build]) => {
    THEMES.forEach((theme) => {
      it(`${popup} on ${theme}`, () => {
        const mismatches: string[] = [];
        const scenarios = readScenarios(theme, popup);

        scenarios.forEach(({ id, reads, result }) => {
          const position = computeMenuPosition({
            ...build(reads),
            popup: reads.popupSize,
            viewport: reads.viewport,
            scroll: reads.scroll,
            containerDirection: reads.direction.container,
            documentDirection: reads.direction.document,
          });
          const top = Number.parseFloat(result.written.top);
          const left = Number.parseFloat(result.written.left);

          const leftDiffers = !VERTICAL_ONLY.has(popup) && Math.abs(position.left - left) > TOLERANCE;

          if (Math.abs(position.top - top) > TOLERANCE || leftDiffers) {
            mismatches.push(`${id}: computed (${position.top}, ${position.left}), recorded (${top}, ${left})`);
          }
        });

        expect(scenarios.length).toBe(20);
        expect(mismatches).toEqual([]);
      });
    });
  });
});
