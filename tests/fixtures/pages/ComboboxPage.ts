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
 * The option rows of an open list, as a selector relative to the editor's holder (`.handsontableInputHolder`).
 * It is for a read that must take the rows and the editor's own state in ONE `evaluate()` (the deferred
 * autocomplete query: `AutocompleteChoicesListPage.listState()`), where two calls of this page object
 * could describe two different lists. Pass it into the evaluation as an argument, never as a literal of
 * the caller's own.
 */
export const COMBOBOX_OPTION_ROWS = '.handsontableEditor .ht_master .htCore tbody tr';

/**
 * The highlighted option's mark, relative to one option row. Read with `COMBOBOX_OPTION_ROWS`.
 */
export const COMBOBOX_HIGHLIGHTED_CELL = 'td.current';

/**
 * The cells of one option row, relative to the row. An option's label is its cells' trimmed texts joined
 * with a tab (see `ComboboxPage.#readOptions()`, which owns that rule). Read with `COMBOBOX_OPTION_ROWS`.
 */
export const COMBOBOX_OPTION_CELLS = 'td';

/**
 * The part of an option the editor marks as the typed phrase, relative to one option row. Read with
 * `COMBOBOX_OPTION_ROWS`.
 */
export const COMBOBOX_MATCH_MARK = 'strong';

/**
 * The list element of an editor, relative to the editor's holder (`.handsontableInputHolder`). For a
 * measurement that must be taken together with other boxes of the page in one `evaluate()`
 * (`EditorContainerResizePage.editorState()`, `HandsontableEditorListPositionPage.geometry()`).
 */
export const COMBOBOX_LIST = '.handsontableEditor';

/**
 * The option cells of an open list, relative to the list element (`COMBOBOX_LIST`). For a read that
 * measures them together with other boxes of the page in one `evaluate()`
 * (`DropdownEditorClipPage.reachableOptions()`).
 */
export const COMBOBOX_LIST_OPTIONS = '.ht_master tbody td';

/**
 * The scrolling element of an open list, relative to the list element (`COMBOBOX_LIST`). For a read
 * that scrolls it inside one `evaluate()` (`DropdownEditorClipPage.reachableAcrossListScroll()`).
 */
export const COMBOBOX_LIST_SCROLLER = '.ht_master > .wtHolder';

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
 * Page object for the option list of the `autocomplete`, `dropdown` and `handsontable` editors.
 *
 * Today the list is a nested Handsontable grid inside the editor's holder: each option is a table row,
 * and the highlighted option's cell carries `current`. This class hides that DOM from the specs. When the
 * list is rebuilt as semantic DOM, only this file changes.
 *
 * It reads the DOM only, never the grid instance, so it works in every host. The list renders inside
 * the grid's root, so its scope is the document of the grid (a frame for a grid in an iframe), also
 * when the menus render elsewhere through `uiContainer`. Keys stay with `page.keyboard` in the spec.
 */
export class ComboboxPage {
  readonly scope: UiScope;
  readonly input: Locator;
  readonly #list: Locator;
  readonly #options: Locator;
  readonly #anyList: Locator;

  /**
   * Builds the page object for the open editor's list.
   *
   * @param {UiScope} scope The page or the frame that holds the grid.
   */
  constructor(scope: UiScope) {
    const holder = scope.locator('.handsontableInputHolder:not(.ht_editor_hidden)');

    this.scope = scope;
    this.input = holder.locator('.handsontableInput');
    this.#list = holder.locator('.handsontableEditor');
    this.#options = this.#list.locator('.ht_master .htCore tbody tr');
    this.#anyList = scope.locator('.handsontableInputHolder .handsontableEditor');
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
   * The labels of the drawn options, top to bottom: each option's cells joined with a tab, so an
   * option of a `handsontable` editor with several columns reads as its whole row. The list is
   * virtualized, so a long list has options this does not return.
   *
   * @returns {Promise<string[]>} The labels.
   */
  async optionLabels(): Promise<string[]> {
    return (await this.#readOptions()).labels;
  }

  /**
   * The label of the highlighted option, read as `optionLabels()` reads it, or `null` when no option
   * is highlighted.
   *
   * @returns {Promise<string|null>} The label.
   */
  async highlightedOption(): Promise<string | null> {
    const { labels, highlighted } = await this.#readOptions();

    return highlighted.length === 0 ? null : labels[highlighted[0]];
  }

  /**
   * The label of the drawn option the pointer is over, read as `optionLabels()` reads it, or `null` when
   * the pointer is over none. A hover paints the option and moves no highlight: `highlightedOption()` is
   * the option the keys reached.
   *
   * @returns {Promise<string|null>} The label.
   */
  async hoveredOption(): Promise<string | null> {
    return this.#options.evaluateAll((rows) => {
      const row = rows.find(candidate => candidate.matches(':hover'));

      return row === undefined ? null : Array.from(row.querySelectorAll('td'))
        .map(cell => (cell.textContent ?? '').trim())
        .join('\t');
    });
  }

  /**
   * The labels of every highlighted option, read as `optionLabels()` reads them, top to bottom. A list
   * that keeps exactly one option highlighted reads as one label.
   *
   * @returns {Promise<string[]>} The labels.
   */
  async highlightedOptions(): Promise<string[]> {
    const { labels, highlighted } = await this.#readOptions();

    return highlighted.map(index => labels[index]);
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
   * moved on.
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
    return this.#anyList.locator('.ht_master .htCore tbody tr').evaluateAll((rows, cells) => rows.map(row =>
      // The label rule is `#readOptions()`: the trimmed texts of the cells, joined with a tab.
      Array.from(row.querySelectorAll(cells)).map(cell => (cell.textContent ?? '').trim()).join('\t')),
    COMBOBOX_OPTION_CELLS);
  }

  /**
   * The label of the highlighted option of the editor list in the scope, read as `optionLabels()` reads
   * it, whether or not its editor is shown, or `null` when no option is highlighted. A closed editor's
   * list keeps its highlight, which this reads where `highlightedOption()` reads nothing.
   *
   * @returns {Promise<string|null>} The label.
   */
  async renderedHighlightedOption(): Promise<string | null> {
    return this.#anyList.locator('.ht_master .htCore tbody tr').evaluateAll((rows, [cells, highlightedCell]) => {
      const row = rows.find(candidate => candidate.querySelector(highlightedCell) !== null);

      // The label rule is `#readOptions()`: the trimmed texts of the cells, joined with a tab.
      return row === undefined ? null
        : Array.from(row.querySelectorAll(cells)).map(cell => (cell.textContent ?? '').trim()).join('\t');
    }, [COMBOBOX_OPTION_CELLS, COMBOBOX_HIGHLIGHTED_CELL] as const);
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
   * The names of every `aria-*` attribute on the editor's input, on the list itself, and on the drawn
   * options (each name once, in the order first met). With `ariaTags: false` the editor writes none of
   * its own.
   *
   * @returns {Promise<{ input: string[], list: string[], options: string[] }>} The attribute names.
   */
  async ariaAttributeNames(): Promise<{ input: string[], list: string[], options: string[] }> {
    const input = await this.input.evaluate(field => field.getAttributeNames().filter(name => name.startsWith('aria-')));
    const { list, options } = await this.#list.evaluate((root) => {
      const ariaNames = (element: Element) => element.getAttributeNames().filter(name => name.startsWith('aria-'));

      return {
        list: ariaNames(root),
        options: [...new Set(Array.from(root.querySelectorAll('.ht_master .htCore tbody tr td')).flatMap(ariaNames))],
      };
    });

    return { input, list, options };
  }

  /**
   * Each drawn option's label and marked phrases, top to bottom, in one read: the label as
   * `optionLabels()` reads it, and the text of the parts of the option the editor marks as matching what
   * was typed (today a `strong` element). An option with no match has no marks. The label says where in
   * the option the phrase sits.
   *
   * @returns {Promise<{ label: string, marks: string[] }[]>} One entry per drawn option.
   */
  async markedOptions(): Promise<{ label: string, marks: string[] }[]> {
    return this.#options.evaluateAll((rows, [cells, mark]) => rows.map(row => ({
      // The label rule is `#readOptions()`: the trimmed texts of the cells, joined with a tab.
      label: Array.from(row.querySelectorAll(cells)).map(cell => (cell.textContent ?? '').trim()).join('\t'),
      marks: Array.from(row.querySelectorAll(mark)).map(node => node.textContent ?? ''),
    })), [COMBOBOX_OPTION_CELLS, COMBOBOX_MATCH_MARK] as const);
  }

  /**
   * How many nodes inside the open list the accessibility tree could expose besides its options: a
   * table row, a row group, a table that is not presentational, or a wrapper `div` that is neither
   * presentational nor hidden from the tree. A list that exposes only its options reads `0`.
   *
   * @returns {Promise<number>} The number of nodes.
   */
  async exposedNonOptionCount(): Promise<number> {
    return this.#list.evaluate(list => list.querySelectorAll([
      '[role="row"]',
      '[role="rowgroup"]',
      'table:not([role="presentation"])',
      'div:not([role="presentation"], [aria-hidden="true"], [aria-hidden="true"] *)',
    ].join(', ')).length);
  }

  /**
   * The elements inside the open list that carry a `tabindex`, and so could take the focus, each read as
   * its tag and first class (`td`, `div.wtHolder`). An empty list means no part of the list is a tab stop.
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
   * The first cell of the one drawn option with this label, read as `optionLabels()` reads it. It waits
   * for an option to be drawn, and throws when no drawn option, or more than one, has the label.
   *
   * @param {string} label The option's label.
   * @returns {Promise<Locator>} The option's first cell.
   */
  async #uniqueOption(label: string): Promise<Locator> {
    await expect(this.#options.first()).toBeVisible();

    const labels = await this.optionLabels();
    const matches = labels.flatMap((option, index) => (option === label ? [index] : []));

    if (matches.length !== 1) {
      throw new Error(`Expected one option labeled ${JSON.stringify(label)}, found ${matches.length}.`);
    }

    return this.#options.nth(matches[0]).locator('td').first();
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
   * The box of the table that holds the open list's options, or `null` while no list is open. It is not
   * the box the list shows: the table can be taller than the box that shows it, which scrolls.
   *
   * @returns {Promise<ComboboxBox|null>} The box.
   */
  async listBox(): Promise<ComboboxBox | null> {
    return this.#list.locator('.ht_master .htCore').boundingBox();
  }

  /**
   * The box of the first drawn option, or `null` while no option is drawn.
   *
   * @returns {Promise<ComboboxBox|null>} The box.
   */
  async firstOptionBox(): Promise<ComboboxBox | null> {
    return this.#options.first().locator('td').first().boundingBox();
  }

  /**
   * The height of the open list's visible area, in CSS pixels: what the editor sized the list to, which
   * does not account for a clip above the list (`optionVisibleHeight()` does).
   *
   * @returns {Promise<number>} The height.
   */
  async listHeight(): Promise<number> {
    return this.#list.locator('.ht_master .wtHolder').evaluate(holder => holder.getBoundingClientRect().height);
  }

  /**
   * Whether the list holds more options than it shows, so that it scrolls.
   *
   * @returns {Promise<boolean>} `true` when the list scrolls.
   */
  async isScrollable(): Promise<boolean> {
    return this.#list.evaluate((list) => {
      const holder = list.querySelector('.ht_master .wtHolder');

      return holder !== null && holder.scrollHeight > holder.clientHeight;
    });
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
   * own box, which a list that follows its cell writes on every scroll. A list is created when its
   * editor first opens, so call this after opening every editor the watched steps use:
   * `redrawCount()` throws on a list that appeared later, which it cannot have watched. Read the count
   * with `redrawCount()`. Pair it with a step that does redraw the list, so a count of zero cannot come
   * from a watcher that sees nothing.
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
   * Reads the drawn options in one pass: each row's cells joined with a tab (the label rule of this
   * page object, which every other reader of an option's label follows), and the indexes of the rows
   * that hold a highlighted cell, top to bottom.
   *
   * @returns {Promise<{ labels: string[], highlighted: number[] }>} The options.
   */
  async #readOptions(): Promise<{ labels: string[], highlighted: number[] }> {
    return this.#options.evaluateAll((rows, [cells, highlightedCell]) => ({
      labels: rows.map(row => Array.from(row.querySelectorAll(cells))
        .map(cell => (cell.textContent ?? '').trim())
        .join('\t')),
      highlighted: rows.flatMap((row, index) => (row.querySelector(highlightedCell) !== null ? [index] : [])),
    }), [COMBOBOX_OPTION_CELLS, COMBOBOX_HIGHLIGHTED_CELL] as const);
  }

  /**
   * The cell of an option by its text, drawn or not: for a wait that must also see the option gone.
   *
   * @param {string} label The option's label, for a single-column option.
   * @returns {Locator} The cell.
   */
  #optionCells(label: string): Locator {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    return this.#list.locator('.ht_master .htCore tbody td').filter({ hasText: new RegExp(`^\\s*${escaped}\\s*$`) });
  }

  /**
   * Follows the open input's `aria-controls` and `aria-activedescendant` to the elements they name.
   *
   * @returns {Promise<ComboboxReferences>} The resolved references.
   */
  async references(): Promise<ComboboxReferences> {
    return this.input.evaluate((input) => {
      const root = input.getRootNode() as Document | ShadowRoot;
      const listRoot = input.closest('.handsontableInputHolder')?.querySelector('.handsontableEditor') ?? null;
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
          label: (active.textContent ?? '').trim(),
          inList: listRoot !== null && listRoot.contains(active),
        },
      };
    });
  }

  /**
   * The ARIA attributes on the open list itself.
   *
   * @returns {Promise<ComboboxListAria>} The attributes, `null` where absent.
   */
  async listAria(): Promise<ComboboxListAria> {
    return this.#list.evaluate(list => ({
      role: list.getAttribute('role'),
      live: list.getAttribute('aria-live'),
      relevant: list.getAttribute('aria-relevant'),
    }));
  }

  /**
   * Each drawn option's label, read as `optionLabels()` reads it, its `id`, and its ARIA attributes
   * (`selected` is `aria-selected="true"`), top to bottom, in one read. The list is virtualized, so a long list has options this does not return.
   *
   * @returns {Promise<ComboboxOptionAria[]>} One entry per drawn option.
   */
  async optionAria(): Promise<ComboboxOptionAria[]> {
    return this.#options.evaluateAll((rows, cells) => rows.map((row) => {
      const option = row.querySelector(cells);

      return {
        // The label rule is `#readOptions()`: the trimmed texts of the cells, joined with a tab.
        label: Array.from(row.querySelectorAll(cells)).map(cell => (cell.textContent ?? '').trim()).join('\t'),
        id: option?.getAttribute('id') || null,
        role: option?.getAttribute('role') ?? null,
        selected: option?.getAttribute('aria-selected') === 'true',
        setSize: option?.getAttribute('aria-setsize') ?? null,
        posInSet: option?.getAttribute('aria-posinset') ?? null,
      };
    }), COMBOBOX_OPTION_CELLS);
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
    return this.#options.evaluateAll(rows => rows.map(row => Array.from(row.querySelectorAll('td strong'))
      .map(mark => mark.textContent ?? '')));
  }

  /**
   * Where the open list stands and what it shows: its box in the viewport, the width of its first option,
   * whether its content is wider than its box, the distance from one option to the next, and the labels (read as `optionLabels()` reads them) of
   * the options that lie whole inside the list's own scroll box, top to bottom. Only that box is
   * measured: an ancestor that clips the list (the grid's root, a modal) is not, so an option that
   * `visibleOptions` names can still be cut off by it.
   *
   * @returns {Promise<ComboboxGeometry>} The geometry.
   */
  async geometry(): Promise<ComboboxGeometry> {
    // One evaluation, so the box, the pitch and the whole options describe the same draw of the list.
    return this.#list.evaluate((list, cells) => {
      const scroller = list.querySelector('.ht_master .wtHolder');
      const holder = scroller ?? list;
      const box = list.getBoundingClientRect();
      const scrollBox = scroller?.getBoundingClientRect();
      const first = list.querySelector('.ht_master .htCore tbody tr td');
      const rowElements = Array.from(list.querySelectorAll('.ht_master .htCore tbody tr'));
      const rows = rowElements.map(row => row.getBoundingClientRect());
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
          .filter((_row, index) => scrollBox !== undefined
            && rows[index].top >= scrollBox.top - 1 && rows[index].bottom <= scrollBox.bottom + 1)
          // The label rule is `#readOptions()`: the trimmed texts of the cells, joined with a tab.
          .map(row => Array.from(row.querySelectorAll(cells)).map(cell => (cell.textContent ?? '').trim()).join('\t')),
      };
    }, COMBOBOX_OPTION_CELLS);
  }

  /**
   * How the list's visible box fits its options, read in one evaluation: how many options show whole
   * (within half a pixel), how much room is left below the last of them, and whether the list overflows
   * vertically or horizontally.
   *
   * @returns {Promise<ComboboxListFit>} The fit.
   */
  async listFit(): Promise<ComboboxListFit> {
    return this.#list.evaluate((list) => {
      const holder = list.querySelector('.ht_master .wtHolder') as HTMLElement;
      const box = holder.getBoundingClientRect();
      const rows = Array.from(list.querySelectorAll('.ht_master .htCore tbody tr'));
      const whole = rows.filter((row) => {
        const rect = row.getBoundingClientRect();

        return rect.top >= box.top - 0.5 && rect.bottom <= box.bottom + 0.5;
      });

      const lastWhole = whole.length > 0 ? whole[whole.length - 1].getBoundingClientRect().bottom : box.top;

      return {
        wholeOptions: whole.length,
        slack: Math.round(box.bottom - lastWhole),
        scrollsVertically: holder.scrollHeight > holder.clientHeight + 1,
        scrollsHorizontally: holder.scrollWidth > holder.clientWidth + 1,
      };
    });
  }

  /**
   * The width of the content area of the list's box, in pixels: the room its options and its scrollbar
   * share, without the box's border.
   *
   * @returns {Promise<number>} The width.
   */
  async listContentWidth(): Promise<number> {
    return this.#list.evaluate(list => list.clientWidth);
  }

  /**
   * The width of the scrollbar the list's box draws, in pixels: the box's outer width minus the width of
   * its content area. It is 0 when the browser draws no scrollbar (a headless launch hides them) or the
   * scrollbar overlays the content.
   *
   * @returns {Promise<number>} The width.
   */
  async listScrollbarWidth(): Promise<number> {
    return this.#list.evaluate((list) => {
      const holder = list.querySelector('.ht_master .wtHolder') as HTMLElement;

      return holder.offsetWidth - holder.clientWidth;
    });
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
   * virtualized, so a long list has options this does not return.
   *
   * @returns {Promise<string[][]>} One list of tag names per drawn option.
   */
  async optionElementTags(): Promise<string[][]> {
    return this.#options.evaluateAll(rows => rows.map(row => Array.from(row.querySelectorAll('td *'))
      .map(element => element.localName)));
  }
}

/**
 * Follows `aria-controls` and `aria-activedescendant` of the ACTIVE editor's field to the elements they
 * name, in one `evaluate()`, and tells whether the active descendant is the highlighted option. Unlike
 * `ComboboxPage.references()`, whose input is the one in a shown holder, it starts from the editor
 * instance's field (`window.hot`, which the fixture exposes), so it also reads while the list is hidden
 * (a grid scroll hid it, a theme change closed it): a field that keeps a reference to a hidden list reads
 * as that reference instead of as a timeout.
 *
 * @param {Page} page The page of the fixture.
 * @returns {Promise<ComboboxFieldReferences>} The references.
 */
export async function readActiveEditorReferences(page: Page): Promise<ComboboxFieldReferences> {
  return page.evaluate(([listSelector, optionRows, highlightedCell]) => {
    const { hot } = window as unknown as { hot: { getActiveEditor(): { TEXTAREA?: HTMLElement } | undefined } };
    const input = hot.getActiveEditor()?.TEXTAREA;

    if (!input) {
      throw new Error('There is no active editor with a field to read');
    }

    const root = input.getRootNode() as Document | ShadowRoot;
    const holder = input.closest('.handsontableInputHolder');
    const listRoot = holder?.querySelector(listSelector) ?? null;
    const controlsNamed = input.getAttribute('aria-controls');
    const activeNamed = input.getAttribute('aria-activedescendant');
    const controls = controlsNamed === null ? null : root.getElementById(controlsNamed);
    const active = activeNamed === null ? null : root.getElementById(activeNamed);
    const highlightedRow = Array.from(holder?.querySelectorAll(optionRows) ?? [])
      .find(row => row.querySelector(highlightedCell) !== null) ?? null;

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
        label: (active.textContent ?? '').trim(),
        inList: listRoot !== null && listRoot.contains(active),
      },
      activeIsHighlighted: active !== null && highlightedRow !== null && highlightedRow.contains(active),
    };
  }, [COMBOBOX_LIST, COMBOBOX_OPTION_ROWS, COMBOBOX_HIGHLIGHTED_CELL] as const);
}
