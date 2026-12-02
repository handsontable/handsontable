import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle, type Bundle } from '../bundle';
import { MENU_SELECTOR } from './MenuViewportClampPage';

/**
 * The popups whose placement is recorded, one per placement path of today's code.
 */
export const POPUP_IDS = [
  'context-menu',
  'column-menu',
  'submenu',
  'sheets-bar-tab-menu',
  'sheets-bar-all-sheets-menu',
  'autocomplete-list',
  'dropdown-list',
  'multiselect-list',
  'autocomplete-list-last-column',
  'dropdown-list-last-column',
  'multiselect-list-last-column',
  'comment-editor',
] as const;

export type PopupId = typeof POPUP_IDS[number];

/**
 * The document's direction and the grid's. `inherit` makes the grid follow the document.
 */
export interface Layout {
  doc: 'ltr' | 'rtl';
  grid: 'ltr' | 'rtl' | 'inherit';
}

/**
 * The four layouts every popup is placed in: both directions, and a grid whose direction differs
 * from the page's, both ways.
 */
export const LAYOUTS: Layout[] = [
  { doc: 'ltr', grid: 'inherit' },
  { doc: 'rtl', grid: 'inherit' },
  { doc: 'ltr', grid: 'rtl' },
  { doc: 'rtl', grid: 'ltr' },
];

/**
 * Where in the viewport an anchor is put before its popup opens, by scrolling the window:
 * - `open`: the anchor's start corner at (640, 200), with room for the popup on every side,
 * - `right`: the anchor's right edge 20px from the viewport's right edge,
 * - `left`: the anchor's left edge 20px from the viewport's left edge,
 * - `bottom`: the anchor's bottom edge 20px from the viewport's bottom edge.
 *
 * The fixture's menus are four items long and its lists ten rows long. Measured on every theme, each spot
 * clears or misses the room a popup needs by 42px or more (the classic theme's last-column lists), and the
 * `open` spot leaves more room below than above, so a popup that needs nearly all of it still opens below.
 */
export const SPOTS = ['open', 'right', 'left', 'bottom'] as const;

export type Spot = typeof SPOTS[number];

/**
 * A rectangle in viewport coordinates, rounded to hundredths of a pixel.
 */
export interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * Where a popup sits relative to its anchor, on each axis. The block relation is one of `below`,
 * `above`, `top-aligned`, `bottom-aligned`, `viewport-top`, `viewport-bottom` or `overlap`; the inline
 * relation is one of `right-of`, `left-of`, `left-aligned`, `right-aligned`, `viewport-left`,
 * `viewport-right` or `overlap`. A gap is the distance in pixels the relation is measured by: from the
 * anchor's edge to the popup's facing edge for `below`, `above`, `right-of` and `left-of`, between the
 * two aligned edges for an alignment, and from the viewport's edge for a viewport relation.
 */
export interface Relation {
  block: string;
  blockGap: number;
  inline: string;
  inlineGap: number;
}

/**
 * What one placement of a popup read and where the popup landed. `reads` holds every input today's
 * placement code reads: the viewport's inner and client sizes, the window's scroll, the three
 * directions, the anchor, the grid's workspace, and the containing block of a `position: fixed` popup.
 * `result` holds the popup's box, what its inline style wrote, and its relation to the anchor.
 */
export interface Observation {
  reads: {
    viewport: { innerWidth: number; innerHeight: number; clientWidth: number; clientHeight: number };
    scroll: { x: number; y: number };
    direction: { document: string; grid: string; container: string };
    anchor: Rect;
    workspace: Rect;
    // The box `written` is measured from: the viewport's client box for a fixed popup; for an absolutely
    // positioned one, the padding box of its nearest positioned ancestor, or the initial containing block
    // (`initial`: the viewport's size at the document's origin) when no ancestor is positioned.
    containingBlock: { element: string; position: string; rect: Rect };
  };
  result: {
    rect: Rect;
    written: { position: string; top: string; left: string; right: string; bottom: string };
    relation: Relation;
  };
}

/**
 * How a spec reaches a popup's anchor: a cell (its box, or the point at its center), or an element.
 */
type AnchorRef = { cell: [number, number]; point?: boolean } | { selector: string; index?: number; closest?: string };

/**
 * How a spec finds the popup's own element: a selector (the first visible match), or the active
 * editor's list container.
 */
type PopupRef = { selector: string } | { activeEditorList: true };

/**
 * The grid a popup needs: `cells` for the menus, the lists and the comment editor, `sheets` for the sheets
 * bar, and `<editor>-end` for the `cells` grid with that list editor in its last column too.
 */
export type Surface = 'cells' | 'sheets' | 'autocomplete-end' | 'dropdown-end' | 'multiselect-end';

interface PopupSetup {
  surface: Surface;
  // The anchor a spot is placed for, and the anchor the relation is measured against (a submenu is placed
  // with its context menu's pointer and measured against its parent row).
  placeAnchor: AnchorRef;
  measureAnchor: AnchorRef;
  popup: PopupRef;
}

const SHEETS_CHEVRON = '.ht-sheets-bar__tab--active .ht-sheets-bar__tab-chevron';
const SHEETS_ALL = '.ht-sheets-bar__all';
const ANCHOR_ROW = 6;
const LAST_COLUMN = 8;
// The header buttons of the top overlay, in column order in both directions; the column menu opens from column 6's.
const COLUMN_MENU_BUTTON = '[data-testid="grid"] .ht_clone_top .changeType';

export const POPUP_SETUP: Record<PopupId, PopupSetup> = {
  'context-menu': {
    surface: 'cells',
    placeAnchor: { cell: [ANCHOR_ROW, 6], point: true },
    measureAnchor: { cell: [ANCHOR_ROW, 6], point: true },
    popup: { selector: MENU_SELECTOR.context },
  },
  'column-menu': {
    surface: 'cells',
    // Placed by its whole header cell: a press on the button of a header the viewport cuts selects the column,
    // and the selection scrolls the window to show it, which moves the anchor and closes the menu.
    placeAnchor: { selector: COLUMN_MENU_BUTTON, index: 6, closest: 'th' },
    measureAnchor: { selector: COLUMN_MENU_BUTTON, index: 6 },
    popup: { selector: MENU_SELECTOR.dropdown },
  },
  submenu: {
    surface: 'cells',
    placeAnchor: { cell: [ANCHOR_ROW, 6], point: true },
    measureAnchor: { selector: `${MENU_SELECTOR.context} td[role="menuitem"][aria-label="Alignment"]` },
    popup: { selector: MENU_SELECTOR.submenu },
  },
  'sheets-bar-tab-menu': {
    surface: 'sheets',
    placeAnchor: { selector: SHEETS_CHEVRON },
    measureAnchor: { selector: SHEETS_CHEVRON },
    popup: { selector: '.htSheetsBarMenu' },
  },
  'sheets-bar-all-sheets-menu': {
    surface: 'sheets',
    placeAnchor: { selector: SHEETS_ALL },
    measureAnchor: { selector: SHEETS_ALL },
    popup: { selector: '.htSheetsBarMenu' },
  },
  'autocomplete-list': {
    surface: 'cells',
    placeAnchor: { cell: [ANCHOR_ROW, 2] },
    measureAnchor: { cell: [ANCHOR_ROW, 2] },
    popup: { activeEditorList: true },
  },
  'dropdown-list': {
    surface: 'cells',
    placeAnchor: { cell: [ANCHOR_ROW, 3] },
    measureAnchor: { cell: [ANCHOR_ROW, 3] },
    popup: { activeEditorList: true },
  },
  'multiselect-list': {
    surface: 'cells',
    placeAnchor: { cell: [ANCHOR_ROW, 4] },
    measureAnchor: { cell: [ANCHOR_ROW, 4] },
    popup: { selector: '.ht-multi-select-editor' },
  },
  'autocomplete-list-last-column': {
    surface: 'autocomplete-end',
    placeAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    measureAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    popup: { activeEditorList: true },
  },
  'dropdown-list-last-column': {
    surface: 'dropdown-end',
    placeAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    measureAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    popup: { activeEditorList: true },
  },
  'multiselect-list-last-column': {
    surface: 'multiselect-end',
    placeAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    measureAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    popup: { selector: '.ht-multi-select-editor' },
  },
  'comment-editor': {
    surface: 'cells',
    placeAnchor: { cell: [ANCHOR_ROW, 5] },
    measureAnchor: { cell: [ANCHOR_ROW, 5] },
    popup: { selector: '.htComments' },
  },
};

// How far apart two edges may be and still count as touching (adjacency), and as lined up (alignment):
// a menu's offsets and its container's padding and border move an edge by a few pixels.
// A submenu sits a parent menu's padding and border (9px on the main theme, 12px on horizon) off its parent row,
// so alignment allows 20px. On the classic
// theme the column menu hangs from the button's 12px icon, so it covers the button's bottom 2.5px and still
// counts as below it, with a negative gap.
const TOUCH = 8;
const ALIGN = 20;

/**
 * Classifies where a popup sits relative to its anchor. Each relation is measured by an edge next to the
 * anchor or the viewport, never by the popup's size, so a relation and its gap stay the same where text
 * measures wider or narrower (another operating system's fonts).
 *
 * @param {Rect} anchor The anchor's box.
 * @param {Rect} popup The popup's box.
 * @param {number} viewportWidth The viewport's client width.
 * @param {number} viewportHeight The viewport's client height.
 * @returns {Relation} The relation on each axis and its gap.
 */
export function classifyRelation(anchor: Rect, popup: Rect, viewportWidth: number, viewportHeight: number): Relation {
  const round = (value: number) => Math.round(value * 100) / 100;
  const anchorBottom = anchor.top + anchor.height;
  const anchorRight = anchor.left + anchor.width;
  const popupBottom = popup.top + popup.height;
  const popupRight = popup.left + popup.width;
  let block: [string, number] = ['overlap', popup.top - anchor.top];
  let inline: [string, number] = ['overlap', popup.left - anchor.left];

  if (popup.top >= anchorBottom - TOUCH) {
    block = ['below', popup.top - anchorBottom];
  } else if (popupBottom <= anchor.top + TOUCH) {
    block = ['above', anchor.top - popupBottom];
  } else if (Math.min(Math.abs(popup.top - anchor.top), Math.abs(popupBottom - anchorBottom)) <= ALIGN) {
    // When both edges line up (a popup as tall as its anchor), the closer pair names the relation.
    block = Math.abs(popup.top - anchor.top) <= Math.abs(popupBottom - anchorBottom) ?
      ['top-aligned', popup.top - anchor.top] : ['bottom-aligned', popupBottom - anchorBottom];
  } else if (Math.abs(popup.top) <= TOUCH) {
    block = ['viewport-top', popup.top];
  } else if (Math.abs(viewportHeight - popupBottom) <= TOUCH) {
    block = ['viewport-bottom', viewportHeight - popupBottom];
  }

  if (popup.left >= anchorRight - TOUCH) {
    inline = ['right-of', popup.left - anchorRight];
  } else if (popupRight <= anchor.left + TOUCH) {
    inline = ['left-of', anchor.left - popupRight];
  } else if (Math.min(Math.abs(popup.left - anchor.left), Math.abs(popupRight - anchorRight)) <= ALIGN) {
    inline = Math.abs(popup.left - anchor.left) <= Math.abs(popupRight - anchorRight) ?
      ['left-aligned', popup.left - anchor.left] : ['right-aligned', popupRight - anchorRight];
  } else if (Math.abs(popup.left) <= TOUCH) {
    inline = ['viewport-left', popup.left];
  } else if (Math.abs(viewportWidth - popupRight) <= TOUCH) {
    inline = ['viewport-right', viewportWidth - popupRight];
  }

  return { block: block[0], blockGap: round(block[1]), inline: inline[0], inlineGap: round(inline[1]) };
}

/**
 * Page Object for the popup-placement fixture: a grid far inside a page larger than the viewport, so
 * the window can scroll any anchor to any spot of the viewport. It opens each popup the way a user does,
 * and reads what today's placement code reads together with where the popup landed, in one evaluation.
 */
export class PopupPlacementPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;

  /**
   * Builds the page object for one theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
  }

  /**
   * Opens the fixture in a layout, with the grid the popup's surface needs, and waits for the grid.
   *
   * @param {Layout} layout The document's direction and the grid's.
   * @param {Surface} surface The grid the popup needs.
   */
  async goto(layout: Layout, surface: Surface): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/popup-placement.html?theme=${this.theme}&bundle=${this.bundle}`
      + `&doc=${layout.doc}&grid=${layout.grid}&surface=${surface}`);
    // The bundle first, or a slow leg fails pointing at a missing cell instead of the real cause.
    await awaitBundle(this.page);

    const initError = await this.grid.getAttribute('data-init-error');

    if (initError) {
      throw new Error(`Fixture failed to build the grid: ${initError}`);
    }

    await expect(this.grid.locator('.ht_master tbody td').first()).toBeVisible();
  }

  /**
   * Opens a popup with its anchor at a spot of the viewport, and returns what its placement read and where
   * it landed once its box holds still.
   *
   * @param {PopupId} popup The popup.
   * @param {Spot} spot Where its anchor is put.
   * @returns {Promise<Observation>} The placement's inputs and result.
   */
  async openAt(popup: PopupId, spot: Spot): Promise<Observation> {
    const setup = POPUP_SETUP[popup];
    const [row, col] = 'cell' in setup.placeAnchor ? setup.placeAnchor.cell : [0, 0];

    if (popup.includes('-list')) {
      // Selected first: the selection would scroll the window to its cell after the anchor was placed.
      await this.page.evaluate(([r, c]) => window.hot.selectCell(r, c), [row, col]);
    }

    await this.placeAnchor(setup.placeAnchor, spot);
    await this.open(popup);

    return this.stableObservation(popup);
  }

  /**
   * Closes the open popup and waits until it is gone, so the next spot opens it afresh.
   *
   * @param {PopupId} popup The popup.
   */
  async close(popup: PopupId): Promise<void> {
    if (popup === 'comment-editor') {
      await this.page.evaluate(() => window.hot.getPlugin('comments').hide());
    } else {
      await this.page.keyboard.press('Escape');

      if (popup === 'submenu') {
        await this.page.keyboard.press('Escape');
      }
    }

    await expect.poll(() => this.page.evaluate(() => {
      const editor = window.hot.getActiveEditor();
      const openMenus = [...document.querySelectorAll<HTMLElement>('.htContextMenu, .htDropdownMenu, '
        + '.htSheetsBarMenu, .htComments')].filter(element => element.getClientRects().length > 0
        && !element.classList.contains('htGhostTable'));

      return openMenus.length === 0 && !(editor && editor.isOpened());
    })).toBe(true);
  }

  /**
   * Scrolls the window so the anchor sits at the spot, and waits until it does.
   *
   * @param {AnchorRef} anchor The anchor.
   * @param {Spot} spot Where it goes.
   */
  async placeAnchor(anchor: AnchorRef, spot: Spot): Promise<void> {
    const offset = () => this.page.evaluate(([ref, where]) => {
      const box = readAnchor(ref);
      const { clientWidth, clientHeight } = document.documentElement;
      const targetLeft = where === 'right' ? clientWidth - 20 - box.width : where === 'left' ? 20 : 640;
      const targetTop = where === 'bottom' ? clientHeight - 20 - box.height : 200;

      return [box.left - targetLeft, box.top - targetTop];

      /**
       * Reads the anchor's box. Defined inside the evaluation, because only this callback reaches the page.
       *
       * @param {AnchorRef} target The anchor.
       * @returns {DOMRect} Its box, or a box of no size at the center of its cell for a point.
       */
      function readAnchor(target: AnchorRef): DOMRect {
        if ('selector' in target) {
          const match = document.querySelectorAll(target.selector)[target.index ?? 0];
          const element = target.closest ? match?.closest(target.closest) : match;

          if (!element) {
            throw new Error(`No anchor matches ${target.selector}`);
          }

          return element.getBoundingClientRect();
        }

        const cell = window.hot.getCell(target.cell[0], target.cell[1]);

        if (!cell) {
          throw new Error(`Cell ${target.cell.join(', ')} is not rendered`);
        }

        const box = cell.getBoundingClientRect();

        return target.point ? new DOMRect(box.left + box.width / 2, box.top + box.height / 2, 0, 0) : box;
      }
    }, [anchor, spot] as const);

    const [dx, dy] = await offset();

    await this.page.evaluate(([x, y]) => window.scrollBy(x, y), [dx, dy]);
    await expect.poll(async() => (await offset()).every(delta => Math.abs(delta) <= 1)).toBe(true);
  }

  /**
   * Opens the popup from its anchor, the way a user does; the comment editor opens through `showAtCell()`.
   *
   * @param {PopupId} popup The popup.
   */
  async open(popup: PopupId): Promise<void> {
    const setup = POPUP_SETUP[popup];

    switch (popup) {
      case 'context-menu':
      case 'submenu': {
        const point = await this.page.evaluate(([r, c]) => {
          const box = window.hot.getCell(r, c)!.getBoundingClientRect();

          return [box.left + box.width / 2, box.top + box.height / 2];
        }, (setup.placeAnchor as { cell: [number, number] }).cell);

        await this.page.mouse.click(point[0], point[1], { button: 'right' });
        await expect(this.page.locator(MENU_SELECTOR.context)).toBeVisible();

        if (popup === 'submenu') {
          await this.page.locator(MENU_SELECTOR.context).getByText('Alignment', { exact: true }).hover();
          await expect(this.page.locator(MENU_SELECTOR.submenu)).toBeVisible();
        }
        break;
      }
      case 'column-menu':
      case 'sheets-bar-tab-menu':
      case 'sheets-bar-all-sheets-menu': {
        const { selector, index } = setup.placeAnchor as { selector: string; index?: number };

        await this.page.locator(selector).nth(index ?? 0).click();
        await expect.poll(() => this.page.evaluate(sel => [...document.querySelectorAll(sel)]
          .some(element => element.getClientRects().length > 0), (setup.popup as { selector: string }).selector))
          .toBe(true);
        break;
      }
      case 'comment-editor':
        await this.page.evaluate(([r, c]) => {
          window.hot.getPlugin('comments').showAtCell(r, c);
        }, (setup.placeAnchor as { cell: [number, number] }).cell);
        break;
      default:
        await this.page.keyboard.press('Enter');
        await expect.poll(() => this.page.evaluate(() => Boolean(window.hot.getActiveEditor()?.isOpened())))
          .toBe(true);
    }
  }

  /**
   * Reads the observation until two reads in a row give the popup the same box: a menu measures and
   * places itself again after it opens, and a list fills its rows a moment later.
   *
   * @param {PopupId} popup The popup.
   * @returns {Promise<Observation>} The settled observation.
   */
  async stableObservation(popup: PopupId): Promise<Observation> {
    let previous: Observation | null = null;
    let settled: Observation | null = null;

    await expect.poll(async() => {
      const current = await this.observe(popup);
      // The popup, its anchor, and the window scroll, so a late re-placement or a late window scroll is waited out.
      const key = (observation: Observation) => JSON.stringify([observation.result.rect, observation.reads.anchor,
        observation.reads.scroll]);
      const same = previous !== null && key(previous) === key(current) && current.result.rect.width > 0;

      previous = current;
      settled = same ? current : null;

      return same;
    }, { intervals: [50, 100, 200] }).toBe(true);

    return settled!;
  }

  /**
   * Reads what the popup's placement reads and where the popup is, in one evaluation.
   *
   * @param {PopupId} popup The popup.
   * @returns {Promise<Observation>} The placement's inputs and result.
   */
  async observe(popup: PopupId): Promise<Observation> {
    const setup = POPUP_SETUP[popup];
    const observation = await this.page.evaluate(([anchorRef, popupRef]) => {
      const toRect = (box: DOMRect) => ({
        top: Math.round(box.top * 100) / 100,
        left: Math.round(box.left * 100) / 100,
        width: Math.round(box.width * 100) / 100,
        height: Math.round(box.height * 100) / 100,
      });
      const anchor = (() => {
        if ('selector' in anchorRef) {
          const element = document.querySelectorAll(anchorRef.selector)[anchorRef.index ?? 0];

          if (!element) {
            throw new Error(`No anchor matches ${anchorRef.selector}`);
          }

          return element.getBoundingClientRect();
        }

        const box = window.hot.getCell(anchorRef.cell[0], anchorRef.cell[1])!.getBoundingClientRect();

        return anchorRef.point ? new DOMRect(box.left + box.width / 2, box.top + box.height / 2, 0, 0) : box;
      })();
      const element = (() => {
        if ('activeEditorList' in popupRef) {
          return (window.hot.getActiveEditor() as unknown as { htContainer: HTMLElement }).htContainer;
        }

        return [...document.querySelectorAll<HTMLElement>(popupRef.selector)]
          .find(candidate => candidate.getClientRects().length > 0 && !candidate.classList.contains('htGhostTable'))
          ?? null;
      })();

      if (!element) {
        throw new Error('The popup is not open');
      }

      const { documentElement } = document;
      const holder = document.querySelector('[data-testid="grid"] .ht_master .wtHolder')!;
      const style = element.style;
      const position = getComputedStyle(element).position;
      // The fixture puts no transformed or filtered ancestor around the grid, so a fixed popup's containing block
      // is the viewport's client box. `offsetParent` falls back to `body` when no ancestor is positioned, while
      // the containing block is then the initial one, which sits at the document's origin.
      const parent = position === 'fixed' ? null : element.offsetParent as HTMLElement | null;
      const positioned = parent !== null && getComputedStyle(parent).position !== 'static';
      const containingBlock = parent === null || !positioned
        ? {
          element: parent === null ? 'viewport' : 'initial',
          position: parent === null ? 'fixed' : 'static',
          rect: parent === null
            ? { top: 0, left: 0, width: documentElement.clientWidth, height: documentElement.clientHeight }
            : { top: -window.scrollY, left: -window.scrollX, width: documentElement.clientWidth,
              height: documentElement.clientHeight },
        }
        : {
          element: parent.tagName.toLowerCase(),
          position: getComputedStyle(parent).position,
          rect: toRect(new DOMRect(parent.getBoundingClientRect().left + parent.clientLeft,
            parent.getBoundingClientRect().top + parent.clientTop, parent.clientWidth, parent.clientHeight)),
        };

      return {
        reads: {
          viewport: {
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            clientWidth: documentElement.clientWidth,
            clientHeight: documentElement.clientHeight,
          },
          scroll: { x: window.scrollX, y: window.scrollY },
          direction: {
            document: getComputedStyle(documentElement).direction,
            grid: window.hot.isRtl() ? 'rtl' : 'ltr',
            container: getComputedStyle(element).direction,
          },
          anchor: toRect(anchor),
          workspace: toRect(holder.getBoundingClientRect()),
          containingBlock,
        },
        result: {
          rect: toRect(element.getBoundingClientRect()),
          written: {
            position,
            top: style.top,
            left: style.left,
            right: style.right,
            bottom: style.bottom,
          },
        },
      };
    }, [setup.measureAnchor, setup.popup] as const);
    const { viewport } = observation.reads;

    return {
      ...observation,
      result: {
        ...observation.result,
        relation: classifyRelation(observation.reads.anchor, observation.result.rect,
          viewport.clientWidth, viewport.clientHeight),
      },
    };
  }
}
