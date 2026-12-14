import { type Locator, type Page, expect } from '@playwright/test';
import { awaitBundle, type Bundle } from '../bundle';
import { MENU_SELECTOR } from './MenuViewportClampPage';

/**
 * The popups whose placement is recorded, one per placement path of today's code.
 */
export const POPUP_IDS = [
  'context-menu',
  'context-menu-keyboard',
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
  'autocomplete-list-holder-end',
  'dropdown-list-holder-end',
  'multiselect-list-holder-end',
  'comment-editor',
  'filters-condition-list',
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
 * - `bottom`: the anchor's bottom edge 20px from the viewport's bottom edge,
 * - `cramped`: the anchor centered in a viewport of `CRAMPED_VIEWPORT`, where the popup fits on no side,
 *   so the code's clamps decide where it lands.
 *
 * The fixture's menus are four items long and its lists ten rows long. Every other spot opens in the
 * project's own viewport (1280 by 720px). The `open` spot leaves more room below than above, so a popup
 * that needs nearly all of it still opens below. A menu's inline room clears its width by about 100px on every
 * theme (measured with macOS fonts); a list caps its height to the room it has. How close each relation comes to the thresholds
 * of `classifyRelation()` is stated in `tests/AGENTS.md` ("Popup placement fixtures").
 */
export const SPOTS = ['open', 'right', 'left', 'bottom', 'cramped'] as const;

/**
 * The viewport of the `cramped` spot: no popup fits on any side of an anchor at its center. A cell there has
 * 14 to 19px below it and 70px on each inline side. Every menu is 215 to 217px wide and 96px or taller, and the
 * comment editor is 238 by 92px, so the code's clamps decide where each lands. The autocomplete and dropdown
 * lists never get shorter than one row (28 to 37px), so `#writeDropdownTop` lifts each one until its bottom
 * meets the viewport's. The multi-select list (91 to 139px) has no clamp and runs past that edge.
 */
export const CRAMPED_VIEWPORT = { width: 240, height: 64 };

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
 * `above`, `top-aligned`, `bottom-aligned`, `viewport-top`, `viewport-bottom`, `viewport-fill` or `overlap`;
 * the inline relation is one of `right-of`, `left-of`, `left-aligned`, `right-aligned`, `viewport-left`,
 * `viewport-right`, `viewport-fill` or `overlap`. `viewport-fill` is a popup as tall or as wide as the viewport. A gap is the distance in pixels the relation is measured by: from the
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
 * The inline style a placement wrote on an element: its computed `position` and its four inline sides.
 */
export interface Written {
  position: string;
  top: string;
  left: string;
  right: string;
  bottom: string;
}

/**
 * What one placement of a popup read and where the popup landed. `reads` holds the inputs of today's
 * placement code that the page can read: the viewport's inner and client sizes, the window's scroll, the
 * three directions, the anchor, the grid's workspace and root, the grid's own workspace width and window
 * scroll flags, the edited cell's rect for an editor's list, the holder's scroll, and the containing block the
 * written style is measured from. The constants the code adds (offsets, margins) are in each fixture's
 * `config`, and the reads no element exposes (a pointer's coordinates past the anchor's point) are named in
 * its `notes`. `result` holds the
 * popup's box, the inline style the placement wrote, and its relation to the anchor.
 */
export interface Observation {
  reads: {
    viewport: { innerWidth: number; innerHeight: number; clientWidth: number; clientHeight: number };
    scroll: { x: number; y: number };
    direction: { document: string; grid: string; container: string };
    anchor: Rect;
    workspace: Rect;
    // The grid's root wrapper, `hot.view.getWorkspaceWidth()`, whether the window scrolls the grid on each axis
    // (`hot.view.isHorizontallyScrollableByWindow()` and its vertical twin), for an editor's list the editor's
    // `getEditedCellRect()`, and the holder's own scroll: what the lists' flips are computed from.
    grid: {
      root: Rect;
      workspaceWidth: number;
      scrollableByWindow: { horizontal: boolean; vertical: boolean };
      editedCellRect: { top: number; start: number; width: number; height: number } | null;
      holderScroll: { top: number; left: number };
      // The open editor's `TEXTAREA_PARENT` box, the origin of every coordinate the autocomplete and dropdown
      // lists write (`HandsontableEditor#holderRect()`); `null` without an open editor, and for the multi-select
      // editor, which has none and places its wrapper from `root` and `editedCellRect`.
      editorHolder: Rect | null;
    };
    // For a submenu, the parent menu's insets that `Positioner` moves it by instead of offsets, read the way it
    // reads them (`parseInt` of the computed values): the parent's `.ht_master` top padding and top border,
    // and its `.htCore` left and right border widths. `null` for every other popup.
    parentMenuInsets: { paddingTop: number; borderTop: number; borderLeft: number; borderRight: number } | null;
    // For the comment editor, the size its placement computes with: the textarea's `offsetWidth` and
    // `offsetHeight` (`CommentEditor#getSize()`), which differ from the measured box. `null` for every other popup.
    commentInputSize: { width: number; height: number } | null;
    // For the column menu, the box of the header button around the icon it is anchored at: a menu that opens
    // above keeps its gap from the button's top edge (`DropdownMenu#getAboveOffset`). Absent for every other popup.
    trigger?: Rect;
    // The box `written` is measured from: the viewport's client box for a fixed popup; for an absolutely
    // positioned one, the padding box of its nearest positioned ancestor, or the initial containing block
    // (`initial`: the viewport's size at the document's origin) when no ancestor is positioned.
    containingBlock: { element: string; position: string; rect: Rect };
  };
  result: {
    rect: Rect;
    // The style of the element the placement writes on: the popup itself, or the multi-select list's wrapper.
    written: Written;
    // The multi-select list's own style, which its vertical flip writes inside the wrapper.
    listWritten?: Written;
    relation: Relation;
  };
}

/**
 * How a spec reaches a popup's anchor: a cell (its box, or the point at its center), or an element.
 */
type AnchorRef = { cell: [number, number]; point?: boolean } | { selector: string; index?: number; closest?: string };

/**
 * How a spec finds the popup's own element: a selector (the first visible match), or the active
 * editor's list (`EDITOR_CHOICES_LIST` under its holder). `writtenOn: 'parent'` names a popup whose placement writes on its parent
 * element (the multi-select list's wrapper) rather than on the popup.
 */
type PopupRef = { selector: string; writtenOn?: 'parent' } | { activeEditorList: string };

/**
 * The grid a popup needs: `cells` for the menus, the lists and the comment editor, `sheets` for the sheets
 * bar, `<editor>-end` for the `cells` grid with that list editor in its last column too, `filters` for
 * the `cells` grid whose column menu holds the condition filter, and `<editor>-holder` for a smaller grid
 * that scrolls its own holder, with that list editor in its last column.
 */
export type Surface = 'cells' | 'sheets' | 'autocomplete-end' | 'dropdown-end' | 'multiselect-end' | 'filters'
  | 'autocomplete-holder' | 'dropdown-holder' | 'multiselect-holder';

interface PopupSetup {
  surface: Surface;
  // The anchor a spot is placed for, and the anchor the relation is measured against (a submenu is placed
  // with its context menu's pointer and measured against its parent row).
  placeAnchor: AnchorRef;
  measureAnchor: AnchorRef;
  popup: PopupRef;
}

/**
 * The list of choices of the autocomplete and dropdown editors: the popup in the editor's holder.
 */
const EDITOR_CHOICES_LIST = '.ht-editor__list';
const SHEETS_CHEVRON = '.ht-sheets-bar__tab--active .ht-sheets-bar__tab-chevron';
const SHEETS_ALL = '.ht-sheets-bar__all';
const ANCHOR_ROW = 6;
const LAST_COLUMN = 8;
// The last cell of the `<editor>-holder` grid, which `goto()` scrolls to the holder's block end and inline end.
const HOLDER_LAST_CELL: [number, number] = [59, 29];
// The header buttons of the top overlay, in column order in both directions; the column menu opens from column 6's.
const COLUMN_MENU_BUTTON = '[data-testid="grid"] .ht_clone_top .changeType';
// The column menu opens from the icon inside the button, not the button's box (`DropdownMenu#getButtonRect`).
const COLUMN_MENU_ICON = `${COLUMN_MENU_BUTTON} .ht-icon`;
// The condition select of the column menu's condition filter: the condition list opens from its box.
const CONDITION_SELECT = `${MENU_SELECTOR.dropdown} .htFiltersMenuCondition .htUISelect`;

export const POPUP_SETUP: Record<PopupId, PopupSetup> = {
  'context-menu': {
    surface: 'cells',
    placeAnchor: { cell: [ANCHOR_ROW, 6], point: true },
    measureAnchor: { cell: [ANCHOR_ROW, 6], point: true },
    popup: { selector: MENU_SELECTOR.context },
  },
  'context-menu-keyboard': {
    surface: 'cells',
    // Opened by Shift+F10 on the selected cell, so placed and measured by the cell's box, not a pointer.
    placeAnchor: { cell: [ANCHOR_ROW, 6] },
    measureAnchor: { cell: [ANCHOR_ROW, 6] },
    popup: { selector: MENU_SELECTOR.context },
  },
  'column-menu': {
    surface: 'cells',
    // Placed by its whole header cell: a press on the button of a header the viewport cuts selects the column,
    // and the selection scrolls the window to show it, which moves the anchor and closes the menu.
    placeAnchor: { selector: COLUMN_MENU_BUTTON, index: 6, closest: 'th' },
    measureAnchor: { selector: COLUMN_MENU_ICON, index: 6 },
    popup: { selector: MENU_SELECTOR.dropdown },
  },
  submenu: {
    surface: 'cells',
    placeAnchor: { cell: [ANCHOR_ROW, 6], point: true },
    measureAnchor: { selector: `${MENU_SELECTOR.context} > .ht-menu__list > li[role="menuitem"][aria-label="Alignment"]` },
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
    popup: { activeEditorList: EDITOR_CHOICES_LIST },
  },
  'dropdown-list': {
    surface: 'cells',
    placeAnchor: { cell: [ANCHOR_ROW, 3] },
    measureAnchor: { cell: [ANCHOR_ROW, 3] },
    popup: { activeEditorList: EDITOR_CHOICES_LIST },
  },
  'multiselect-list': {
    surface: 'cells',
    placeAnchor: { cell: [ANCHOR_ROW, 4] },
    measureAnchor: { cell: [ANCHOR_ROW, 4] },
    popup: { selector: '.ht-multi-select-editor', writtenOn: 'parent' },
  },
  'autocomplete-list-last-column': {
    surface: 'autocomplete-end',
    placeAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    measureAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    popup: { activeEditorList: EDITOR_CHOICES_LIST },
  },
  'dropdown-list-last-column': {
    surface: 'dropdown-end',
    placeAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    measureAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    popup: { activeEditorList: EDITOR_CHOICES_LIST },
  },
  'multiselect-list-last-column': {
    surface: 'multiselect-end',
    placeAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    measureAnchor: { cell: [ANCHOR_ROW, LAST_COLUMN] },
    popup: { selector: '.ht-multi-select-editor', writtenOn: 'parent' },
  },
  'autocomplete-list-holder-end': {
    surface: 'autocomplete-holder',
    placeAnchor: { cell: HOLDER_LAST_CELL },
    measureAnchor: { cell: HOLDER_LAST_CELL },
    popup: { activeEditorList: EDITOR_CHOICES_LIST },
  },
  'dropdown-list-holder-end': {
    surface: 'dropdown-holder',
    placeAnchor: { cell: HOLDER_LAST_CELL },
    measureAnchor: { cell: HOLDER_LAST_CELL },
    popup: { activeEditorList: EDITOR_CHOICES_LIST },
  },
  'multiselect-list-holder-end': {
    surface: 'multiselect-holder',
    placeAnchor: { cell: HOLDER_LAST_CELL },
    measureAnchor: { cell: HOLDER_LAST_CELL },
    popup: { selector: '.ht-multi-select-editor', writtenOn: 'parent' },
  },
  'comment-editor': {
    surface: 'cells',
    placeAnchor: { cell: [ANCHOR_ROW, 5] },
    measureAnchor: { cell: [ANCHOR_ROW, 5] },
    popup: { selector: '.htComments' },
  },
  'filters-condition-list': {
    surface: 'filters',
    // The spot places the header the column menu opens from; the condition list opens from the menu's select.
    placeAnchor: { selector: COLUMN_MENU_BUTTON, index: 6, closest: 'th' },
    measureAnchor: { selector: CONDITION_SELECT },
    popup: { selector: '.htFiltersConditionsMenu' },
  },
};

// How far apart two edges may be and still count as touching (adjacency), and as lined up (alignment):
// a menu's offsets and its container's padding and border move an edge by a few pixels.
// A submenu sits a parent menu's padding and border (9px on the main theme, 12px on horizon) off its parent row,
// so alignment allows 20px. The column menu hangs 3.5 to 4px below the icon in its header button.
// The popups that open on the selected cell: the editors' lists and the keyboard-opened context menu.
const SELECTED_FIRST: PopupId[] = POPUP_IDS.filter(id => /-list(-last-column|-holder-end)?$/.test(id)
  && id !== 'filters-condition-list' || id === 'context-menu-keyboard');
const TOUCH = 8;
const ALIGN = 20;
// In the `cramped` spot a clamp decides where the popup lands, so the viewport's edges name the relation first:
// a popup with both edges within `VIEWPORT_FILL` of the viewport's spans it, and otherwise the nearer edge within
// `VIEWPORT_TOUCH` names it. Clamps put an edge 0 or 1px from the viewport's; the comment editor's sit 8px and 4px.
const VIEWPORT_FILL = 1.5;
const VIEWPORT_TOUCH = 10;

/**
 * Names a popup's relation to the viewport on one axis, for the `cramped` spot.
 *
 * @param {number} start The distance from the viewport's start edge to the popup's start edge.
 * @param {number} end The distance from the popup's end edge to the viewport's end edge.
 * @param {[string, string]} names The relation names for the start and the end edge.
 * @returns {[string, number] | null} The relation and its gap, or `null` when no edge is near the viewport's.
 */
function viewportRelation(start: number, end: number, names: [string, string]): [string, number] | null {
  if (Math.max(Math.abs(start), Math.abs(end)) <= VIEWPORT_FILL) {
    return ['viewport-fill', start];
  }

  if (Math.min(Math.abs(start), Math.abs(end)) > VIEWPORT_TOUCH) {
    return null;
  }

  return Math.abs(start) <= Math.abs(end) ? [names[0], start] : [names[1], end];
}

/**
 * Classifies where a popup sits relative to its anchor. Each relation is measured by an edge next to the
 * anchor or the viewport, never by the popup's size, so a relation and its gap stay the same where text
 * measures wider or narrower (another operating system's fonts).
 *
 * @param {Rect} anchor The anchor's box.
 * @param {Rect} popup The popup's box.
 * @param {number} viewportWidth The viewport's client width.
 * @param {number} viewportHeight The viewport's client height.
 * @param {boolean} [viewportFirst=false] Whether an edge at the viewport's edge names the relation before the
 * anchor does: in the `cramped` spot, where the popup's distance to its anchor follows its size.
 * @returns {Relation} The relation on each axis and its gap.
 */
export function classifyRelation(anchor: Rect, popup: Rect, viewportWidth: number, viewportHeight: number,
  viewportFirst = false): Relation {
  const round = (value: number) => Math.round(value * 100) / 100;
  const anchorBottom = anchor.top + anchor.height;
  const anchorRight = anchor.left + anchor.width;
  const popupBottom = popup.top + popup.height;
  const popupRight = popup.left + popup.width;
  let block: [string, number] = ['overlap', popup.top - anchor.top];
  let inline: [string, number] = ['overlap', popup.left - anchor.left];
  const viewportBlock = viewportFirst ?
    viewportRelation(popup.top, viewportHeight - popupBottom, ['viewport-top', 'viewport-bottom']) : null;
  const viewportInline = viewportFirst ?
    viewportRelation(popup.left, viewportWidth - popupRight, ['viewport-left', 'viewport-right']) : null;

  if (viewportBlock) {
    block = viewportBlock;
  } else if (popup.top >= anchorBottom - TOUCH) {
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

  if (viewportInline) {
    inline = viewportInline;
  } else if (popup.left >= anchorRight - TOUCH) {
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
  // The project's viewport, which every spot but `cramped` opens in.
  #viewport: { width: number; height: number } | null = null;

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

    if (surface.endsWith('-holder')) {
      await this.scrollHolderToEnd();
    }
  }

  /**
   * Scrolls the grid's own holder to its block end and inline end, and waits until the last cell is drawn
   * there, fully visible.
   */
  async scrollHolderToEnd(): Promise<void> {
    const [row, col] = HOLDER_LAST_CELL;

    await this.page.evaluate(([r, c]) => window.hot.scrollViewportTo({
      row: r, col: c, verticalSnap: 'bottom', horizontalSnap: 'end',
    }), [row, col]);
    await expect.poll(() => this.page.evaluate(([r, c]) => {
      const view = (window.hot as unknown as { view: {
        getLastFullyVisibleRow(): number;
        getLastFullyVisibleColumn(): number;
      } }).view;

      return window.hot.getCell(r, c) !== null && view.getLastFullyVisibleRow() === r
        && view.getLastFullyVisibleColumn() === c;
    }, [row, col])).toBe(true);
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

    this.#viewport ??= this.page.viewportSize();

    const viewport = spot === 'cramped' ? CRAMPED_VIEWPORT : this.#viewport!;
    const current = this.page.viewportSize();

    if (current?.width !== viewport.width || current?.height !== viewport.height) {
      await this.page.setViewportSize(viewport);
      await expect.poll(() => this.page.evaluate(() => [document.documentElement.clientWidth,
        document.documentElement.clientHeight])).toEqual([viewport.width, viewport.height]);
    }

    if (SELECTED_FIRST.includes(popup)) {
      // Selected first: the selection would scroll the window to its cell after the anchor was placed.
      await this.page.evaluate(([r, c]) => window.hot.selectCell(r, c), [row, col]);
    }

    await this.placeAnchor(setup.placeAnchor, spot);
    await this.open(popup);

    return this.stableObservation(popup, spot === 'cramped');
  }

  /**
   * Opens the column menu with Shift+Alt+ArrowDown, its header button at a spot. The column is selected before
   * the header is placed: a selection made afterwards can scroll the window off the spot.
   *
   * @param {Spot} spot Where the header button goes.
   * @returns {Promise<Observation>} The placement's inputs and result.
   */
  async openColumnMenuWithKeyboardAt(spot: Spot): Promise<Observation> {
    const setup = POPUP_SETUP['column-menu'];
    const { selector, index } = setup.placeAnchor as { selector: string; index: number };
    const column = await this.page.evaluate(([sel, i]) => {
      const header = document.querySelectorAll(sel)[i]!.closest('th')!;
      const col = window.hot.getCoords(header)!.col;

      window.hot.selectColumns(col);

      return col;
    }, [selector, index] as const);

    await this.placeAnchor(setup.placeAnchor, spot);

    const anchorColumn = await this.page.evaluate(([sel, i]) => window.hot
      .getCoords(document.querySelectorAll(sel)[i]!.closest('th')!)!.col, [selector, index] as const);

    expect(anchorColumn, 'the placed header button belongs to the selected column').toBe(column);

    await this.page.evaluate(() => window.hot.listen());
    await this.page.keyboard.press('Shift+Alt+ArrowDown');

    return this.stableObservation('column-menu');
  }

  /**
   * Closes the open popup and waits until it is gone, so the next spot opens it afresh.
   *
   * @param {PopupId} popup The popup.
   */
  async close(popup: PopupId): Promise<void> {
    if (popup === 'comment-editor') {
      await this.page.evaluate(() => window.hot.getPlugin('comments').hide());
    } else if (popup === 'filters-condition-list') {
      // Closes the condition list with the column menu around it.
      await this.page.evaluate(() => window.hot.getPlugin('dropdownMenu').close());
    } else {
      await this.page.keyboard.press('Escape');

      if (popup === 'submenu') {
        await this.page.keyboard.press('Escape');
      }
    }

    await expect.poll(() => this.page.evaluate(() => {
      const editor = window.hot.getActiveEditor();
      const openMenus = [...document.querySelectorAll<HTMLElement>('.htContextMenu, .htDropdownMenu, '
        + '.htSheetsBarMenu, .htComments, .htFiltersConditionsMenu')].filter(element => element.getClientRects().length > 0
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
      const targets: Record<string, [number, number]> = {
        open: [640, 200],
        right: [clientWidth - 20 - box.width, 200],
        left: [20, 200],
        bottom: [640, clientHeight - 20 - box.height],
        cramped: [(clientWidth - box.width) / 2, (clientHeight - box.height) / 2],
      };
      const [targetLeft, targetTop] = targets[where];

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
   * Opens the popup from its anchor, the way a user does. The comment editor opens through `showAtCell()`, and
   * the condition list through its select's `openOptions()`, which a click on the select calls: in the `cramped`
   * viewport the select can lie past the viewport's edge, where a click would scroll the window first.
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
      case 'context-menu-keyboard':
        // The cell was selected before the spot was placed; Shift+F10 opens the menu at the selection.
        await this.page.keyboard.press('Shift+F10');
        await expect(this.page.locator(MENU_SELECTOR.context)).toBeVisible();
        break;
      case 'filters-condition-list':
      case 'column-menu':
      case 'sheets-bar-tab-menu':
      case 'sheets-bar-all-sheets-menu': {
        const { selector, index } = setup.placeAnchor as { selector: string; index?: number };

        await this.page.locator(selector).nth(index ?? 0).click();

        if (popup === 'filters-condition-list') {
          await expect(this.page.locator(MENU_SELECTOR.dropdown)).toBeVisible();
          await this.page.evaluate(() => {
            // The component and its select are the plugin's own, not part of its public typings.
            const filters = window.hot.getPlugin('filters') as unknown as {
              components: Map<string, { getSelectElement(): { openOptions(): void } }>;
            };

            filters.components.get('filter_by_condition')!.getSelectElement().openOptions();
          });
        }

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
   * @param {boolean} [viewportFirst=false] Whether the relation is named by the viewport's edges first.
   * @returns {Promise<Observation>} The settled observation.
   */
  async stableObservation(popup: PopupId, viewportFirst = false): Promise<Observation> {
    let previous: Observation | null = null;
    let settled: Observation | null = null;

    await expect.poll(async() => {
      const current = await this.observe(popup, viewportFirst);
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
   * @param {boolean} [viewportFirst=false] Whether the relation is named by the viewport's edges first.
   * @returns {Promise<Observation>} The placement's inputs and result.
   */
  async observe(popup: PopupId, viewportFirst = false): Promise<Observation> {
    const setup = POPUP_SETUP[popup];
    const observation = await this.page.evaluate(([anchorRef, popupRef, popupId]) => {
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
          // Read off the active editor's holder, so a list left over from another cell is never the one measured.
          return (window.hot.getActiveEditor() as unknown as { TEXTAREA_PARENT: HTMLElement })
            .TEXTAREA_PARENT.querySelector<HTMLElement>(popupRef.activeEditorList);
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
      // The element the placement writes on: the popup, or the multi-select list's wrapper.
      const writer = 'writtenOn' in popupRef && popupRef.writtenOn === 'parent' ? element.parentElement! : element;
      const readWritten = (target: HTMLElement) => ({
        position: getComputedStyle(target).position,
        top: target.style.top,
        left: target.style.left,
        right: target.style.right,
        bottom: target.style.bottom,
      });
      const position = getComputedStyle(writer).position;
      const view = (window.hot as unknown as { view: {
        getWorkspaceWidth(): number;
        isHorizontallyScrollableByWindow(): boolean;
        isVerticallyScrollableByWindow(): boolean;
      }; }).view;
      const editor = window.hot.getActiveEditor() as unknown as {
        isOpened(): boolean;
        getEditedCellRect?(): { top: number; start: number; width: number; height: number } | undefined;
      } | undefined;
      const cellRect = editor?.isOpened() && editor.getEditedCellRect ? editor.getEditedCellRect() ?? null : null;
      const editorHolder = editor?.isOpened()
        ? (editor as unknown as { TEXTAREA_PARENT?: HTMLElement }).TEXTAREA_PARENT ?? null
        : null;
      const commentInput = popupId === 'comment-editor'
        ? (window.hot.getPlugin('comments') as unknown as { getEditorInputElement(): HTMLElement })
          .getEditorInputElement()
        : null;
      const commentInputSize = commentInput && { width: commentInput.offsetWidth, height: commentInput.offsetHeight };
      const triggerElement = popupId === 'column-menu' && 'selector' in anchorRef
        ? document.querySelectorAll(anchorRef.selector)[anchorRef.index ?? 0]?.closest('.changeType')
        : null;
      const parentMenuInsets = (() => {
        if (popupId !== 'submenu' || !('selector' in anchorRef)) {
          return null;
        }

        const parentMenu = document.querySelectorAll(anchorRef.selector)[anchorRef.index ?? 0]?.closest('.htMenu');

        if (!parentMenu) {
          throw new Error('The submenu\'s parent menu is not open');
        }

        // The parent's list of items draws the menu box, so its top padding and border move the submenu.
        // The inline insets were the borders of the old menu grid's table, which sat between the box and the
        // items; no element sits there in a list, so they are zero.
        const list = getComputedStyle(parentMenu.querySelector(':scope > .ht-menu__list')!);

        return {
          paddingTop: Number.parseInt(list.paddingTop, 10),
          borderTop: Number.parseInt(list.borderTop, 10),
          borderLeft: 0,
          borderRight: 0,
        };
      })();
      // The fixture puts no transformed or filtered ancestor around the grid, so a fixed popup's containing block
      // is the viewport's client box. `offsetParent` falls back to `body` when no ancestor is positioned, while
      // the containing block is then the initial one, which sits at the document's origin.
      const parent = position === 'fixed' ? null : writer.offsetParent as HTMLElement | null;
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
          grid: {
            root: toRect(window.hot.rootElement.getBoundingClientRect()),
            workspaceWidth: view.getWorkspaceWidth(),
            scrollableByWindow: {
              horizontal: view.isHorizontallyScrollableByWindow(),
              vertical: view.isVerticallyScrollableByWindow(),
            },
            editedCellRect: cellRect && {
              top: cellRect.top, start: cellRect.start, width: cellRect.width, height: cellRect.height,
            },
            holderScroll: { top: holder.scrollTop, left: holder.scrollLeft },
            editorHolder: editorHolder && toRect(editorHolder.getBoundingClientRect()),
          },
          parentMenuInsets,
          commentInputSize,
          ...(triggerElement ? { trigger: toRect(triggerElement.getBoundingClientRect()) } : {}),
          containingBlock,
        },
        result: {
          rect: toRect(element.getBoundingClientRect()),
          written: readWritten(writer),
          ...(writer === element ? {} : { listWritten: readWritten(element) }),
        },
      };
    }, [setup.measureAnchor, setup.popup, popup] as const);
    const { viewport } = observation.reads;

    return {
      ...observation,
      result: {
        ...observation.result,
        relation: classifyRelation(observation.reads.anchor, observation.result.rect,
          viewport.clientWidth, viewport.clientHeight, viewportFirst),
      },
    };
  }
}
