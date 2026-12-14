import { type Locator, type Page, expect } from '@playwright/test';
import { type UiScope } from './MenuPage';

/**
 * What the open list's input points at, resolved in the page: each id reference is followed to the
 * element it names in the input's own document or shadow root, so a reference to a missing element
 * reads as `null`.
 */
export interface ComboboxReferences {
  /**
   * The element `aria-controls` names: its role, and whether it is the open list itself.
   */
  controls: { role: string | null, isList: boolean } | null;
  /**
   * The element `aria-activedescendant` names: its role, its `aria-selected`, its text, and whether it
   * sits inside the open list.
   */
  activeDescendant: { role: string | null, selected: string | null, label: string, inList: boolean } | null;
}

/**
 * What the active editor's field points at, read by `readActiveEditorReferences()`: the raw attribute
 * values, and what each names (see `ComboboxReferences`), with whether the active descendant is the
 * option the list highlights.
 */
export interface ComboboxFieldReferences extends ComboboxReferences {
  /**
   * The value of `aria-controls`, or `null` when the field has none.
   */
  controlsNamed: string | null;
  /**
   * The value of `aria-activedescendant`, or `null` when the field has none.
   */
  activeNamed: string | null;
  /**
   * Whether the active descendant is the highlighted option itself (the same element, not one of the
   * same text).
   */
  activeIsHighlighted: boolean;
}

/**
 * The ARIA attributes the open list writes on itself.
 */
export interface ComboboxListAria {
  role: string | null;
  live: string | null;
  relevant: string | null;
}

/**
 * The ARIA attributes one drawn option carries.
 */
export interface ComboboxOptionAria {
  label: string;
  id: string | null;
  role: string | null;
  selected: boolean;
  setSize: string | null;
  posInSet: string | null;
}

/**
 * Where the open list stands and what it shows.
 */
export interface ComboboxGeometry {
  /**
   * The list's box in the viewport, in CSS pixels.
   */
  box: { left: number, top: number, right: number, bottom: number, width: number, height: number };
  /**
   * The width of the first drawn option.
   */
  firstOptionWidth: number;
  /**
   * Whether the list's content is wider than its box.
   */
  overflowsHorizontally: boolean;
  /**
   * The distance between the tops of the first two drawn options (the height of the only one when one is
   * drawn), in CSS pixels.
   */
  optionPitch: number;
  /**
   * The labels of the drawn options that lie whole inside the list's own scroll box. An ancestor that
   * clips the list is not measured.
   */
  visibleOptions: string[];
}

/**
 * How the open list's box fits its options.
 */
export interface ComboboxListFit {
  /**
   * How many options lie whole inside the list's visible box.
   */
  wholeOptions: number;
  /**
   * Whether the options are taller than the box, so the list scrolls vertically.
   */
  scrollsVertically: boolean;
  /**
   * Whether the options are wider than the box, so the list scrolls horizontally.
   */
  scrollsHorizontally: boolean;
  /**
   * The free space below the last whole option inside the box, in whole pixels: 0 when the box ends where
   * that option does, a row or more when the box is taller than the options it holds (the list reserves
   * room for options it does not draw).
   */
  slack: number;
}

/**
 * The editor lists come in two shapes, and every selector below matches both, so a caller does not choose.
 * The `autocomplete` and `dropdown` editors draw a semantic list: a popup (`.ht-editor__list`) that holds
 * `ul.ht-listbox`, whose `li` options are the rows, with the current one marked `data-ht-active`. The
 * `handsontable` editor still draws a nested grid (`.handsontableEditor`): each option is a table row and the
 * current one has a `td.current`.
 */
const GRID_LIST = '.handsontableEditor';
const GRID_ROWS = `${GRID_LIST} .ht_master .htCore tbody tr`;
const POPUP_LIST = '.ht-editor__list';
const POPUP_OPTIONS = `${POPUP_LIST} li.ht-listbox__option`;
/**
 * The drawn label of a `li` option that marks a match, relative to the option. Such an option also holds a
 * visually hidden copy of its label for assistive technology, so its own text is the label twice: read the
 * drawn one, or the `li` itself when it has none.
 */
const POPUP_OPTION_LABEL = ':scope > .ht-listbox__label';
/**
 * The element the input's `aria-controls` names: the nested grid's root, or the `ul` of a semantic list.
 */
const LIST_ROOT = `:is(${GRID_LIST}, ${POPUP_LIST} ul.ht-listbox)`;
/**
 * The element that scrolls the options, relative to the list element: the nested grid's holder, or the `ul`.
 */
const SCROLLER = ':is(.ht_master .wtHolder, ul.ht-listbox)';

/**
 * The option rows of an open list, as a selector relative to the editor's holder (`.handsontableInputHolder`):
 * a table row of the nested grid, or a `li` of a semantic list. It is for a read that must take the rows and
 * the editor's own state in ONE `evaluate()` (the deferred autocomplete query:
 * `AutocompleteChoicesListPage.listState()`), where two calls of this page object could describe two
 * different lists. Pass it into the evaluation as an argument, never as a literal of the caller's own.
 *
 * A row's label is the trimmed texts of its `COMBOBOX_OPTION_CELLS` joined with a tab, and a `li` row has
 * none: its own trimmed text is the label (`ComboboxPage.#readRows()` owns the rule).
 */
export const COMBOBOX_OPTION_ROWS = `:is(${GRID_ROWS}, ${POPUP_OPTIONS})`;

/**
 * The mark of the highlighted option inside a ROW OF THE NESTED GRID, relative to the row. A `li` row of a
 * semantic list carries its own mark (`data-ht-active`) and has no such descendant: read both shapes at once
 * with `COMBOBOX_HIGHLIGHTED_ROW` or `COMBOBOX_HIGHLIGHTED_OPTION`.
 */
export const COMBOBOX_HIGHLIGHTED_CELL = 'td.current';

/**
 * The highlighted option's ROW (a `tr` holding a `td.current`, or the `li` marked `data-ht-active`),
 * relative to the editor's holder. At most one matches in a list that keeps one option current.
 */
export const COMBOBOX_HIGHLIGHTED_ROW = `:is(${GRID_ROWS}:has(${COMBOBOX_HIGHLIGHTED_CELL}), ${POPUP_OPTIONS}[data-ht-active])`;

/**
 * The element that draws the highlight (the `td.current` of the nested grid, or the `li` of a semantic list),
 * relative to the editor's holder. For a read of its look (`ForcedColorsPage`).
 */
export const COMBOBOX_HIGHLIGHTED_OPTION =
  `:is(${GRID_ROWS} ${COMBOBOX_HIGHLIGHTED_CELL}, ${POPUP_OPTIONS}[data-ht-active])`;

/**
 * The cells of one option row of the NESTED GRID, relative to the row. A `li` row of a semantic list has no
 * cell: its own text is the label, so a reader of `COMBOBOX_OPTION_ROWS` falls back to the row itself when this
 * selector finds nothing (`ComboboxPage.#readRows()` owns the rule).
 */
export const COMBOBOX_OPTION_CELLS = 'td';

/**
 * The part of an option the editor marks as the typed phrase, relative to one option row (`strong` in both
 * shapes: `strong.ht-listbox__match` in a semantic list). Read with `COMBOBOX_OPTION_ROWS`.
 */
export const COMBOBOX_MATCH_MARK = 'strong';

/**
 * The list element of an editor, relative to the editor's holder (`.handsontableInputHolder`): the nested
 * grid's root, or the popup of a semantic list (`position: fixed`, `data-ht-open` while open, `display: none`
 * while closed). It matches as a compound, so `${COMBOBOX_LIST} <descendant>` and `holder.querySelector()`
 * work. For a measurement that must be taken together with other boxes of the page in one `evaluate()`
 * (`EditorContainerResizePage.editorState()`, `HandsontableEditorListPositionPage.geometry()`).
 */
export const COMBOBOX_LIST = `:is(${GRID_LIST}, ${POPUP_LIST})`;

/**
 * The option elements of an open list (a `td` of the nested grid, a `li` of a semantic list), relative to the
 * list element (`COMBOBOX_LIST`). For a read that measures them together with other boxes of the page in one
 * `evaluate()` (`DropdownEditorClipPage.reachableOptions()`).
 */
export const COMBOBOX_LIST_OPTIONS = ':is(.ht_master tbody td, li.ht-listbox__option)';

/**
 * The scrolling element of an open list (`.wtHolder` of the nested grid, the `ul` of a semantic list), relative
 * to the list element (`COMBOBOX_LIST`). For a read that scrolls it inside one `evaluate()`
 * (`DropdownEditorClipPage.reachableAcrossListScroll()`).
 */
export const COMBOBOX_LIST_SCROLLER = ':is(.wtHolder, ul.ht-listbox)';

/**
 * A box in the page's coordinates, in CSS pixels.
 */
export interface ComboboxBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * One drawn option as `ComboboxPage` reads it from the page, in either shape.
 */
interface OptionRow {
  /**
   * `list` for a `li` of a semantic list, `grid` for a table row of the nested grid.
   */
  shape: 'grid' | 'list';
  label: string;
  highlighted: boolean;
  hovered: boolean;
  marks: string[];
  tags: string[];
  id: string | null;
  role: string | null;
  selected: boolean;
  setSize: string | null;
  posInSet: string | null;
}

/**
 * Page object for the option list of the `autocomplete`, `dropdown` and `handsontable` editors.
 *
 * The list has two shapes, and this class reads both with the same methods, so a spec never says which:
 *
 * - `list`: the `autocomplete` and `dropdown` editors draw `div.ht-popup.ht-editor__list` (`position: fixed`,
 *   `data-ht-open` while open, `display: none` while closed) holding `ul.ht-listbox`, the scroll container,
 *   with one `li.ht-listbox__option` per drawn option. The current option has `data-ht-active`.
 * - `grid`: the `handsontable` editor still draws a nested Handsontable grid (`.handsontableEditor`): each
 *   option is a table row, and the highlighted option's cell carries `current`.
 *
 * Which shape applies is read from the DOM of the open holder at each call (the tag of an option row says
 * it), so a caller builds `new ComboboxPage(scope)` for every editor type. An editor holder holds one shape.
 *
 * It reads the DOM only, never the grid instance, so it works in every host. The list renders inside
 * the grid's root, so its scope is the document of the grid (a frame for a grid in an iframe), also
 * when the menus render elsewhere through `uiContainer`. Keys stay with `page.keyboard` in the spec.
 */
export class ComboboxPage {
  readonly scope: UiScope;
  readonly input: Locator;
  readonly #holder: Locator;
  readonly #list: Locator;
  readonly #listRoot: Locator;
  readonly #options: Locator;
  readonly #targets: Locator;
  readonly #anyList: Locator;
  readonly #anyOptions: Locator;

  /**
   * Builds the page object for the open editor's list.
   *
   * @param {UiScope} scope The page or the frame that holds the grid.
   */
  constructor(scope: UiScope) {
    const holder = scope.locator('.handsontableInputHolder:not(.ht_editor_hidden)');
    const anyHolder = scope.locator('.handsontableInputHolder');

    this.scope = scope;
    this.#holder = holder;
    // The field is the same input in both shapes: `input.ht-editor__input.handsontableInput`.
    this.input = holder.locator('.handsontableInput');
    this.#list = holder.locator(`${GRID_LIST}, ${POPUP_LIST}`);
    this.#listRoot = holder.locator(LIST_ROOT);
    this.#options = holder.locator(`${GRID_ROWS}, ${POPUP_OPTIONS}`);
    // The element a press, a hover or a tap aims at: the first cell of a table row, or the `li` itself.
    this.#targets = holder.locator(`${GRID_ROWS} td:first-of-type, ${POPUP_OPTIONS}`);
    this.#anyList = anyHolder.locator(`${GRID_LIST}, ${POPUP_LIST}`);
    this.#anyOptions = anyHolder.locator(`${GRID_ROWS}, ${POPUP_OPTIONS}`);
  }

  /**
   * Waits for the list to be open.
   */
  async expectOpen(): Promise<void> {
    await expect(this.#list).toBeVisible();
  }

  /**
   * Waits for the list to be closed.
   */
  async expectClosed(): Promise<void> {
    await expect(this.#list).toBeHidden();
  }

  /**
   * The labels of the drawn options, top to bottom. In the nested grid an option's cells are joined with a
   * tab, so an option of a `handsontable` editor with several columns reads as its whole row; a `li` reads as
   * its trimmed text. The list is virtualized, so a long list has options this does not return.
   *
   * @returns {Promise<string[]>} The labels.
   */
  async optionLabels(): Promise<string[]> {
    return (await this.#readRows(this.#options)).map(row => row.label);
  }

  /**
   * The label of the highlighted option, read as `optionLabels()` reads it, or `null` when no option
   * is highlighted.
   *
   * @returns {Promise<string|null>} The label.
   */
  async highlightedOption(): Promise<string | null> {
    return (await this.highlightedOptions())[0] ?? null;
  }

  /**
   * The label of the drawn option the pointer is over, read as `optionLabels()` reads it, or `null` when
   * the pointer is over none. A hover paints the option and moves no highlight: `highlightedOption()` is
   * the option the keys reached.
   *
   * @returns {Promise<string|null>} The label.
   */
  async hoveredOption(): Promise<string | null> {
    return (await this.#readRows(this.#options)).find(row => row.hovered)?.label ?? null;
  }

  /**
   * The labels of every highlighted option, read as `optionLabels()` reads them, top to bottom. A list
   * that keeps exactly one option highlighted reads as one label.
   *
   * @returns {Promise<string[]>} The labels.
   */
  async highlightedOptions(): Promise<string[]> {
    return (await this.#readRows(this.#options)).filter(row => row.highlighted).map(row => row.label);
  }

  /**
   * Whether any editor list in the scope is displayed, whether or not its editor is shown. Unlike
   * `expectClosed()`, it still sees a list an editor that already closed displays by mistake: a closed
   * editor's holder is marked hidden, which `expectOpen()` and `expectClosed()` treat as no list at all.
   * Use it for a test about what a closed editor's list does (a late `source` answer, a scroll).
   *
   * @returns {Promise<boolean>} `true` when a list is displayed.
   */
  async isDisplayed(): Promise<boolean> {
    return (await this.displayedListCount()) > 0;
  }

  /**
   * How many editor lists in the scope are displayed, whether or not their editors are shown. A grid
   * has one list on screen at a time, so a count above `1` is a list left on screen by an editor that
   * moved on. A semantic list that is closed keeps its popup in the DOM with `display: none`, which does
   * not count.
   *
   * @returns {Promise<number>} The number of displayed lists.
   */
  async displayedListCount(): Promise<number> {
    return this.#anyList.evaluateAll(lists => lists.filter(list => list.checkVisibility()).length);
  }

  /**
   * The labels of the drawn options of every editor list in the scope, read as `optionLabels()` reads
   * them, whether or not the editor is shown. A closed editor's list reads here too, so a test that
   * asserts a closed editor's list stays empty is not vacuous.
   *
   * @returns {Promise<string[]>} The labels.
   */
  async renderedOptionLabels(): Promise<string[]> {
    return (await this.#readRows(this.#anyOptions)).map(row => row.label);
  }

  /**
   * The label of the highlighted option of the editor list in the scope, read as `optionLabels()` reads
   * it, whether or not its editor is shown, or `null` when no option is highlighted. A closed editor's
   * list keeps its highlight, which this reads where `highlightedOption()` reads nothing.
   *
   * @returns {Promise<string|null>} The label.
   */
  async renderedHighlightedOption(): Promise<string | null> {
    return (await this.#readRows(this.#anyOptions)).find(row => row.highlighted)?.label ?? null;
  }

  /**
   * Whether the browser focus is on an element inside an editor list, whether or not its editor is shown.
   *
   * @returns {Promise<boolean>} `true` when the focus is in a list.
   */
  async hasFocus(): Promise<boolean> {
    return this.#anyList.evaluateAll(lists => lists.some(list => list.contains(list.ownerDocument.activeElement)));
  }

  /**
   * The names of every `aria-*` attribute on the editor's input, on the list itself (the nested grid's root,
   * or the popup and the `ul` of a semantic list), and on the drawn options (each name once, in the order
   * first met). With `ariaTags: false` the editor writes none of its own.
   *
   * @returns {Promise<{ input: string[], list: string[], options: string[] }>} The attribute names.
   */
  async ariaAttributeNames(): Promise<{ input: string[], list: string[], options: string[] }> {
    const input = await this.input.evaluate(field => field.getAttributeNames().filter(name => name.startsWith('aria-')));
    const list = await this.#list.evaluate((root, listRootSelector) => {
      const ariaNames = (element: Element) => element.getAttributeNames().filter(name => name.startsWith('aria-'));
      const inner = root.querySelector(listRootSelector);

      return [...new Set([...ariaNames(root), ...(inner ? ariaNames(inner) : [])])];
    }, LIST_ROOT);
    const options = await this.#options.evaluateAll((rows) => {
      const ariaNames = (element: Element) => element.getAttributeNames().filter(name => name.startsWith('aria-'));

      return [...new Set(rows.flatMap(row => (row.localName === 'li' ? ariaNames(row)
        : Array.from(row.querySelectorAll('td')).flatMap(ariaNames))))];
    });

    return { input, list, options };
  }

  /**
   * Each drawn option's label and marked phrases, top to bottom, in one read: the label as
   * `optionLabels()` reads it, and the text of the parts of the option the editor marks as matching what
   * was typed (a `strong` element). An option with no match has no marks. The label says where in
   * the option the phrase sits.
   *
   * @returns {Promise<{ label: string, marks: string[] }[]>} One entry per drawn option.
   */
  async markedOptions(): Promise<{ label: string, marks: string[] }[]> {
    return (await this.#readRows(this.#options)).map(({ label, marks }) => ({ label, marks }));
  }

  /**
   * How many nodes inside the open list the accessibility tree could expose besides its options. In the
   * nested grid: a table row, a row group, a table that is not presentational, or a wrapper `div` that is
   * neither presentational nor hidden from the tree. In a semantic list: any element inside the popup other
   * than its `ul` listbox, the option `li` and what an option holds, that is neither presentational nor
   * hidden from the tree. A list that exposes only its options reads `0`.
   *
   * @returns {Promise<number>} The number of nodes.
   */
  async exposedNonOptionCount(): Promise<number> {
    return this.#list.evaluate((list) => {
      if (list.matches('.ht-editor__list')) {
        return Array.from(list.querySelectorAll('*')).filter(element => !element.matches('ul.ht-listbox')
          && element.closest('li.ht-listbox__option') === null
          && element.closest('[role="presentation"], [aria-hidden="true"]') === null).length;
      }

      return list.querySelectorAll([
        '[role="row"]',
        '[role="rowgroup"]',
        'table:not([role="presentation"])',
        'div:not([role="presentation"], [aria-hidden="true"], [aria-hidden="true"] *)',
      ].join(', ')).length;
    });
  }

  /**
   * The elements inside the open list that carry a `tabindex`, and so could take the focus, each read as
   * its tag and first class (`td`, `div.wtHolder`, `li.ht-list__item`). An empty list means no part of the
   * list is a tab stop.
   *
   * @returns {Promise<string[]>} One description per element.
   */
  async focusableElements(): Promise<string[]> {
    return this.#list.evaluate(list => Array.from(list.querySelectorAll('[tabindex]'))
      .map(element => `${element.tagName.toLowerCase()}${element.classList[0] ? `.${element.classList[0]}` : ''}`));
  }

  /**
   * Waits for the option with this label to be drawn and visible.
   *
   * @param {string} label The option's label.
   */
  async expectOptionVisible(label: string): Promise<void> {
    await expect(this.#optionCells(label)).toBeVisible();
  }

  /**
   * Waits for the option with this label not to be drawn, or not to be visible: the list is closed,
   * narrowed, or scrolled past it.
   *
   * @param {string} label The option's label.
   */
  async expectOptionHidden(label: string): Promise<void> {
    await expect(this.#optionCells(label)).toBeHidden();
  }

  /**
   * Moves the pointer onto the option with this label, read as `optionLabels()` reads it. It throws
   * when no drawn option, or more than one, has the label.
   *
   * @param {string} label The option's label.
   */
  async hoverOption(label: string): Promise<void> {
    await (await this.#uniqueOption(label)).hover();
  }

  /**
   * The element to aim at for the one drawn option with this label, read as `optionLabels()` reads it: its
   * first cell in the nested grid, the `li` in a semantic list. It waits for an option to be drawn, and
   * throws when no drawn option, or more than one, has the label.
   *
   * @param {string} label The option's label.
   * @returns {Promise<Locator>} The option's element.
   */
  async #uniqueOption(label: string): Promise<Locator> {
    await expect(this.#options.first()).toBeVisible();

    const labels = await this.optionLabels();
    const matches = labels.flatMap((option, index) => (option === label ? [index] : []));

    if (matches.length !== 1) {
      throw new Error(`Expected one option labeled ${JSON.stringify(label)}, found ${matches.length}.`);
    }

    return this.#targets.nth(matches[0]);
  }

  /**
   * Taps the option with this label on a touch screen. It throws when no drawn option, or more than one,
   * has the label.
   *
   * @param {string} label The option's label.
   */
  async tapOption(label: string): Promise<void> {
    await (await this.#uniqueOption(label)).tap();
  }

  /**
   * A capture of the option with this label, as the page draws it: for a test that compares how the
   * option looks before and after a state change. It throws when no drawn option, or more than one, has
   * the label.
   *
   * @param {string} label The option's label.
   * @returns {Promise<Buffer>} The PNG capture.
   */
  async optionScreenshot(label: string): Promise<Buffer> {
    return (await this.#uniqueOption(label)).screenshot();
  }

  /**
   * The box that holds the open list's options, or `null` while no list is open: the table of the nested
   * grid, which can be taller than the box that shows it, which scrolls; in a semantic list the `ul` that
   * scrolls, which is the box that shows the options (their total height is `scrollHeight`, not a box).
   *
   * @returns {Promise<ComboboxBox|null>} The box.
   */
  async listBox(): Promise<ComboboxBox | null> {
    return this.#holder.locator(`${GRID_LIST} .ht_master .htCore, ${POPUP_LIST} ul.ht-listbox`).boundingBox();
  }

  /**
   * The box of the first drawn option, or `null` while no option is drawn.
   *
   * @returns {Promise<ComboboxBox|null>} The box.
   */
  async firstOptionBox(): Promise<ComboboxBox | null> {
    return this.#targets.first().boundingBox();
  }

  /**
   * The height of the open list's visible area, in CSS pixels: what the editor sized the list to, which
   * does not account for a clip above the list (`optionVisibleHeight()` does). In a semantic list it is the
   * height of the scrolling `ul`, without the popup's border.
   *
   * @returns {Promise<number>} The height.
   */
  async listHeight(): Promise<number> {
    return this.#list.evaluate((list, scrollerSelector) => {
      const scroller = list.querySelector(scrollerSelector) as HTMLElement;

      return scroller.getBoundingClientRect().height;
    }, SCROLLER);
  }

  /**
   * Whether the list holds more options than it shows, so that it scrolls.
   *
   * @returns {Promise<boolean>} `true` when the list scrolls.
   */
  async isScrollable(): Promise<boolean> {
    return this.#list.evaluate((list, scrollerSelector) => {
      const scroller = list.querySelector(scrollerSelector);

      return scroller !== null && scroller.scrollHeight > scroller.clientHeight;
    }, SCROLLER);
  }

  /**
   * How much of the option with this label is genuinely on screen, in CSS pixels: the part the browser
   * counts as intersecting the viewport once every clipping ancestor has cut the option. Playwright's
   * `toBeVisible()` has the opposite blind spot: it only needs a non-empty box. It throws when no drawn
   * option, or more than one, has the label.
   *
   * @param {string} label The option's label.
   * @returns {Promise<number>} The visible height.
   */
  async optionVisibleHeight(label: string): Promise<number> {
    return (await this.#uniqueOption(label)).evaluate((element: Element) => new Promise<number>((resolve) => {
      const view = element.ownerDocument.defaultView;

      if (!view) {
        throw new Error('the option is not attached to a rendered document');
      }

      const observer = new view.IntersectionObserver((entries) => {
        observer.disconnect();
        resolve(entries[entries.length - 1].intersectionRect.height);
      });

      observer.observe(element);
    }));
  }

  /**
   * Starts counting the redraws of every editor list the scope holds now, whether or not its editor is
   * shown: the DOM changes inside it (attributes, nodes and text) other than the `style` of the list's
   * own box (the nested grid's root, the popup of a semantic list), which a list that follows its cell
   * writes on every scroll. A list is created when its editor first opens, so call this after opening every
   * editor the watched steps use: `redrawCount()` throws on a list that appeared later, which it cannot
   * have watched. Read the count with `redrawCount()`. Pair it with a step that does redraw the list, so a
   * count of zero cannot come from a watcher that sees nothing.
   *
   * A semantic list redraws by changing the options of its `ul`, so a step that opens or closes the popup
   * counts too (`data-ht-open` is an attribute of the popup).
   */
  async watchRedraws(): Promise<void> {
    await this.#anyList.evaluateAll((roots) => {
      if (roots.length === 0) {
        throw new Error('watchRedraws() found no editor list');
      }

      const view = roots[0].ownerDocument.defaultView as unknown as {
        htComboboxRedraws?: { observer: MutationObserver, count: number, roots: Element[] },
      };
      const redraws = (records: MutationRecord[]) => records
        .filter(record => !(roots.includes(record.target as Element) && record.attributeName === 'style')).length;

      view.htComboboxRedraws?.observer.disconnect();

      const watch = { count: 0, roots, observer: new MutationObserver((records) => {
        watch.count += redraws(records);
      }) };

      roots.forEach((root) => {
        watch.observer.observe(root, { attributes: true, childList: true, subtree: true, characterData: true });
      });
      view.htComboboxRedraws = watch;
    });
  }


  /**
   * The number of redraws of the list since `watchRedraws()`, including those not yet delivered. A list
   * its editor closed still counts: it redraws on a resize or a theme change.
   *
   * @returns {Promise<number>} The count.
   */
  async redrawCount(): Promise<number> {
    return this.#anyList.evaluateAll((roots) => {
      const view = roots[0]?.ownerDocument.defaultView as unknown as {
        htComboboxRedraws?: { observer: MutationObserver, count: number, roots: Element[] },
      };
      const watch = view?.htComboboxRedraws;

      if (!watch) {
        throw new Error('redrawCount() needs watchRedraws() first');
      }

      if (roots.some(root => !watch.roots.includes(root))) {
        throw new Error('redrawCount() found an editor list that appeared after watchRedraws(): '
          + 'call watchRedraws() after opening every editor the watched steps use');
      }

      // `takeRecords()` empties the observer's queue, so what it returns joins the count: a second read
      // would otherwise lose it.
      watch.count += watch.observer.takeRecords()
        .filter(record => !(watch.roots.includes(record.target as Element) && record.attributeName === 'style')).length;

      return watch.count;
    });
  }


  /**
   * Moves the pointer over the open list, so a wheel turn that follows scrolls it.
   */
  async hoverList(): Promise<void> {
    await this.#list.hover();
  }

  /**
   * Reads the drawn options in one pass, whatever the shape: each option's label (a table row's cells
   * joined with a tab, a `li`'s own text, trimmed: the label rule of this page object, which every other
   * reader of an option's label follows), whether it is highlighted (`td.current` in a row,
   * `data-ht-active` on a `li`) or hovered, the text of its marked phrases, the tags of the elements it
   * draws, and its ARIA attributes.
   *
   * @param {Locator} options The option rows to read (those of the open holder, or of every holder).
   * @returns {Promise<OptionRow[]>} The options, top to bottom.
   */
  async #readRows(options: Locator): Promise<OptionRow[]> {
    return options.evaluateAll((rows, [cells, highlightedCell, mark, optionLabel]) => rows.map((row) => {
      const isList = row.localName === 'li';
      // The option's own elements: its cells in the nested grid, the `li` itself in a semantic list.
      const own = isList ? [row] : Array.from(row.querySelectorAll(cells));
      // What the option draws: the cells, or the `li`'s drawn label (see `POPUP_OPTION_LABEL`).
      const drawn = isList ? [row.querySelector(optionLabel) ?? row] : own;
      const first = own[0] as Element | undefined;

      return {
        shape: isList ? 'list' as const : 'grid' as const,
        label: drawn.map(cell => (cell.textContent ?? '').trim()).join('\t'),
        highlighted: isList ? row.hasAttribute('data-ht-active') : row.querySelector(highlightedCell) !== null,
        hovered: row.matches(':hover'),
        marks: Array.from(row.querySelectorAll(mark)).map(node => node.textContent ?? ''),
        tags: Array.from((isList ? drawn[0] : row).querySelectorAll(isList ? '*' : `${cells} *`))
          .map(element => element.localName),
        id: first?.getAttribute('id') || null,
        role: first?.getAttribute('role') ?? null,
        selected: first?.getAttribute('aria-selected') === 'true',
        setSize: first?.getAttribute('aria-setsize') ?? null,
        posInSet: first?.getAttribute('aria-posinset') ?? null,
      };
    }), [COMBOBOX_OPTION_CELLS, COMBOBOX_HIGHLIGHTED_CELL, COMBOBOX_MATCH_MARK, POPUP_OPTION_LABEL] as const);
  }

  /**
   * The element of an option by its text, drawn or not: for a wait that must also see the option gone.
   * A `td` of the nested grid, or the `li` of a semantic list.
   *
   * @param {string} label The option's label, for a single-column option.
   * @returns {Locator} The element.
   */
  #optionCells(label: string): Locator {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // An option that marks a match is matched by its drawn label (`POPUP_OPTION_LABEL`), not its whole text.
    return this.#holder.locator(
      `${GRID_ROWS} td, ${POPUP_OPTIONS}:not(:has(> .ht-listbox__label)), ${POPUP_OPTIONS} > .ht-listbox__label`,
    ).filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`) });
  }

  /**
   * Follows the open input's `aria-controls` and `aria-activedescendant` to the elements they name.
   *
   * @returns {Promise<ComboboxReferences>} The resolved references.
   */
  async references(): Promise<ComboboxReferences> {
    return this.input.evaluate((input, listRootSelector) => {
      const root = input.getRootNode() as Document | ShadowRoot;
      const listRoot = input.closest('.handsontableInputHolder')?.querySelector(listRootSelector) ?? null;
      const resolve = (name: string) => {
        const id = input.getAttribute(name);

        return id === null ? null : root.getElementById(id);
      };
      const controls = resolve('aria-controls');
      const active = resolve('aria-activedescendant');

      return {
        controls: controls === null ? null : {
          role: controls.getAttribute('role'),
          isList: controls === listRoot,
        },
        activeDescendant: active === null ? null : {
          role: active.getAttribute('role'),
          selected: active.getAttribute('aria-selected'),
          // The drawn label of an option that marks a match (`POPUP_OPTION_LABEL`), or the option's own text.
          label: ((active.querySelector(':scope > .ht-listbox__label') ?? active).textContent ?? '').trim(),
          inList: listRoot !== null && listRoot.contains(active),
        },
      };
    }, LIST_ROOT);
  }

  /**
   * The ARIA attributes on the open list itself: the nested grid's root, or the `ul` of a semantic list
   * (the element the input's `aria-controls` names).
   *
   * @returns {Promise<ComboboxListAria>} The attributes, `null` where absent.
   */
  async listAria(): Promise<ComboboxListAria> {
    return this.#listRoot.evaluate(list => ({
      role: list.getAttribute('role'),
      live: list.getAttribute('aria-live'),
      relevant: list.getAttribute('aria-relevant'),
    }));
  }

  /**
   * Each drawn option's label, read as `optionLabels()` reads it, its `id`, and its ARIA attributes
   * (`selected` is `aria-selected="true"`), top to bottom, in one read. The list is virtualized, so a long
   * list has options this does not return.
   *
   * @returns {Promise<ComboboxOptionAria[]>} One entry per drawn option.
   */
  async optionAria(): Promise<ComboboxOptionAria[]> {
    return (await this.#readRows(this.#options)).map(({ label, id, role, selected, setSize, posInSet }) => ({
      label, id, role, selected, setSize, posInSet,
    }));
  }

  /**
   * Clicks the option with this label, read as `optionLabels()` reads it, and waits for the list to
   * close. It throws when no drawn option, or more than one, has the label.
   *
   * @param {string} label The option's label.
   */
  async pickOption(label: string): Promise<void> {
    await (await this.#uniqueOption(label)).click();
    await this.expectClosed();
  }

  /**
   * The fragments the list marks as the typed phrase in each drawn option, top to bottom: one array
   * per option, empty for an option with no mark. The list is virtualized, so a long list has options
   * this does not return.
   *
   * @returns {Promise<string[][]>} The marked text of each option.
   */
  async matchHighlights(): Promise<string[][]> {
    return (await this.#readRows(this.#options)).map(row => row.marks);
  }

  /**
   * Where the open list stands and what it shows: its box in the viewport (the border box of the nested
   * grid's root, or of the popup of a semantic list), the width of its first option, whether its content is
   * wider than its box, the distance from one option to the next, and the labels (read as `optionLabels()`
   * reads them) of the options that lie whole inside the list's own scroll box (the content box of the
   * scrolling element), top to bottom. Only that box is measured: an ancestor that clips the list (the
   * grid's root, a modal) is not, so an option that `visibleOptions` names can still be cut off by it.
   *
   * @returns {Promise<ComboboxGeometry>} The geometry.
   */
  async geometry(): Promise<ComboboxGeometry> {
    // One evaluation, so the box, the pitch and the whole options describe the same draw of the list.
    return this.#list.evaluate((list, [scrollerSelector, cells, optionLabel]) => {
      const isList = list.matches('.ht-editor__list');
      const scroller = list.querySelector(scrollerSelector);
      const holder = scroller ?? list;
      const box = list.getBoundingClientRect();
      const scrollRect = scroller?.getBoundingClientRect();
      const rowElements = Array.from(list.querySelectorAll(isList ? 'li.ht-listbox__option' : '.ht_master .htCore tbody tr'));
      const first = isList ? rowElements[0] : list.querySelector('.ht_master .htCore tbody tr td');
      const rows = rowElements.map(row => row.getBoundingClientRect());
      // The scroll box is the content box of the scrolling element: a border of the `ul` is not room.
      const scrollTop = scroller !== null && scrollRect !== undefined ? scrollRect.top + scroller.clientTop : 0;
      const scrollBottom = scroller !== null ? scrollTop + scroller.clientHeight : 0;
      let optionPitch = 0;

      if (rows.length > 1) {
        optionPitch = rows[1].top - rows[0].top;
      } else if (rows.length === 1) {
        optionPitch = rows[0].height;
      }

      return {
        box: {
          left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height,
        },
        firstOptionWidth: first?.getBoundingClientRect().width ?? 0,
        overflowsHorizontally: list.scrollWidth > list.clientWidth || holder.scrollWidth > holder.clientWidth,
        optionPitch,
        visibleOptions: rowElements
          .filter((_row, index) => scroller !== null
            && rows[index].top >= scrollTop - 1 && rows[index].bottom <= scrollBottom + 1)
          // The label rule is `#readRows()`: the trimmed texts of the cells, joined with a tab; a `li` is its own.
          .map(row => (isList ? [row.querySelector(optionLabel) ?? row] : Array.from(row.querySelectorAll(cells)))
            .map(cell => (cell.textContent ?? '').trim()).join('\t')),
      };
    }, [SCROLLER, COMBOBOX_OPTION_CELLS, POPUP_OPTION_LABEL] as const);
  }

  /**
   * How the list's visible box fits its options, read in one evaluation: how many options show whole
   * (within half a pixel), how much room is left below the last of them, and whether the list overflows
   * vertically or horizontally.
   *
   * @returns {Promise<ComboboxListFit>} The fit.
   */
  async listFit(): Promise<ComboboxListFit> {
    return this.#list.evaluate((list, scrollerSelector) => {
      const isList = list.matches('.ht-editor__list');
      const holder = list.querySelector(scrollerSelector) as HTMLElement;
      const rect = holder.getBoundingClientRect();
      // The visible box is the scroller's content box: a `ul`'s own border is not room for an option.
      const boxTop = rect.top + holder.clientTop;
      const boxBottom = isList ? boxTop + holder.clientHeight : rect.bottom;
      const rows = Array.from(list.querySelectorAll(isList ? 'li.ht-listbox__option' : '.ht_master .htCore tbody tr'));
      const whole = rows.filter((row) => {
        const rowRect = row.getBoundingClientRect();

        return rowRect.top >= boxTop - 0.5 && rowRect.bottom <= boxBottom + 0.5;
      });

      const lastWhole = whole.length > 0 ? whole[whole.length - 1].getBoundingClientRect().bottom : boxTop;

      return {
        wholeOptions: whole.length,
        slack: Math.round(boxBottom - lastWhole),
        scrollsVertically: holder.scrollHeight > holder.clientHeight + 1,
        scrollsHorizontally: holder.scrollWidth > holder.clientWidth + 1,
      };
    }, SCROLLER);
  }

  /**
   * The width of the content area of the list's box, in pixels: the room its options and its scrollbar
   * share, without the box's border (the nested grid's root, or the popup of a semantic list).
   *
   * @returns {Promise<number>} The width.
   */
  async listContentWidth(): Promise<number> {
    return this.#list.evaluate(list => list.clientWidth);
  }

  /**
   * The width of the scrollbar the list's box draws, in pixels: the scrolling element's outer width minus
   * the width of its content area. It is 0 when the browser draws no scrollbar (a headless launch hides
   * them) or the scrollbar overlays the content.
   *
   * @returns {Promise<number>} The width.
   */
  async listScrollbarWidth(): Promise<number> {
    return this.#list.evaluate((list, scrollerSelector) => {
      const holder = list.querySelector(scrollerSelector) as HTMLElement;

      // A border of the scroller is not a scrollbar.
      return holder.offsetWidth - holder.clientWidth - (holder.clientLeft * 2);
    }, SCROLLER);
  }

  /**
   * Scrolls the list with the mouse wheel over it and waits until the drawn options change, which is
   * the list answering the scroll. The list has to be longer than its box, and the distance has to
   * move it past a whole option.
   *
   * @param {number} deltaY The wheel distance in pixels.
   */
  async scrollListBy(deltaY: number): Promise<void> {
    // The list can be drawn after this call: a scroll needs its options first.
    await expect(this.#options.first()).toBeVisible();

    const before = await this.optionLabels();

    await this.#list.hover();
    await this.#list.page().mouse.wheel(0, deltaY);
    await expect.poll(() => this.optionLabels()).not.toEqual(before);
  }

  /**
   * The tag names of the elements drawn inside each option, top to bottom, in document order, so an
   * option written as markup reads as its elements and one written as text reads as none. The list is
   * virtualized, so a long list has options this does not return. The phrase a list marks as matching
   * the typed text is a `strong` element too.
   *
   * @returns {Promise<string[][]>} One list of tag names per drawn option.
   */
  async optionElementTags(): Promise<string[][]> {
    return (await this.#readRows(this.#options)).map(row => row.tags);
  }
}

/**
 * Follows `aria-controls` and `aria-activedescendant` of the ACTIVE editor's field to the elements they
 * name, in one `evaluate()`, and tells whether the active descendant is the highlighted option. Unlike
 * `ComboboxPage.references()`, whose input is the one in a shown holder, it starts from the editor
 * instance's field (`window.hot`, which the fixture exposes), so it also reads while the list is hidden
 * (a grid scroll hid it, a theme change closed it): a field that keeps a reference to a hidden list reads
 * as that reference instead of as a timeout. It reads both list shapes (a semantic list's `ul` is the list the
 * field controls; the nested grid's root is the list of a `handsontable` editor).
 *
 * @param {Page} page The page of the fixture.
 * @returns {Promise<ComboboxFieldReferences>} The references.
 */
export async function readActiveEditorReferences(page: Page): Promise<ComboboxFieldReferences> {
  return page.evaluate(([listRootSelector, highlightedRowSelector]) => {
    const { hot } = window as unknown as { hot: { getActiveEditor(): { TEXTAREA?: HTMLElement } | undefined } };
    const input = hot.getActiveEditor()?.TEXTAREA;

    if (!input) {
      throw new Error('There is no active editor with a field to read');
    }

    const root = input.getRootNode() as Document | ShadowRoot;
    const holder = input.closest('.handsontableInputHolder');
    const listRoot = holder?.querySelector(listRootSelector) ?? null;
    const controlsNamed = input.getAttribute('aria-controls');
    const activeNamed = input.getAttribute('aria-activedescendant');
    const controls = controlsNamed === null ? null : root.getElementById(controlsNamed);
    const active = activeNamed === null ? null : root.getElementById(activeNamed);
    const highlightedRow = holder?.querySelector(highlightedRowSelector) ?? null;

    return {
      controlsNamed,
      activeNamed,
      controls: controls === null ? null : {
        role: controls.getAttribute('role'),
        isList: controls === listRoot,
      },
      activeDescendant: active === null ? null : {
        role: active.getAttribute('role'),
        selected: active.getAttribute('aria-selected'),
        // The drawn label of an option that marks a match (`POPUP_OPTION_LABEL`), or the option's own text.
        label: ((active.querySelector(':scope > .ht-listbox__label') ?? active).textContent ?? '').trim(),
        inList: listRoot !== null && listRoot.contains(active),
      },
      activeIsHighlighted: active !== null && highlightedRow !== null && highlightedRow.contains(active),
    };
  }, [LIST_ROOT, COMBOBOX_HIGHLIGHTED_ROW] as const);
}
