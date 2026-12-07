import { type Locator, expect } from '@playwright/test';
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

    return highlighted === -1 ? null : labels[highlighted];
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
   * Reads the drawn options in one pass: each row's cells joined with a tab, the index of the
   * highlighted row (`-1` for none), and for each row whether it lies whole inside the list's own scroll
   * box (its `.wtHolder`), within a pixel.
   *
   * @returns {Promise<{ labels: string[], highlighted: number, whole: boolean[] }>} The options.
   */
  async #readOptions(): Promise<{ labels: string[], highlighted: number, whole: boolean[] }> {
    return this.#options.evaluateAll((rows) => {
      const holder = rows[0]?.closest('.wtHolder')?.getBoundingClientRect();

      return {
        labels: rows.map(row => Array.from(row.querySelectorAll('td'))
          .map(cell => (cell.textContent ?? '').trim())
          .join('\t')),
        highlighted: rows.findIndex(row => row.querySelector('td.current') !== null),
        whole: rows.map((row) => {
          const rect = row.getBoundingClientRect();

          return holder !== undefined && rect.top >= holder.top - 1 && rect.bottom <= holder.bottom + 1;
        }),
      };
    });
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
    return this.#options.evaluateAll(rows => rows.map((row) => {
      const option = row.querySelector('td');

      return {
        label: Array.from(row.querySelectorAll('td')).map(cell => (cell.textContent ?? '').trim()).join('\t'),
        id: option?.getAttribute('id') || null,
        role: option?.getAttribute('role') ?? null,
        selected: option?.getAttribute('aria-selected') === 'true',
        setSize: option?.getAttribute('aria-setsize') ?? null,
        posInSet: option?.getAttribute('aria-posinset') ?? null,
      };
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
   * Where the open list stands and what it shows: its box in the viewport, the width of its first option,
   * whether its content is wider than its box, the distance from one option to the next, and the labels (read as `optionLabels()` reads them) of
   * the options that lie whole inside the list's own scroll box, top to bottom. Only that box is
   * measured: an ancestor that clips the list (the grid's root, a modal) is not, so an option that
   * `visibleOptions` names can still be cut off by it.
   *
   * @returns {Promise<ComboboxGeometry>} The geometry.
   */
  async geometry(): Promise<ComboboxGeometry> {
    const { labels, whole } = await this.#readOptions();
    const shape = await this.#list.evaluate((list) => {
      const holder = list.querySelector('.ht_master .wtHolder') ?? list;
      const box = list.getBoundingClientRect();
      const first = list.querySelector('.ht_master .htCore tbody tr td');
      const rows = Array.from(list.querySelectorAll('.ht_master .htCore tbody tr'))
        .map(row => row.getBoundingClientRect());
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
      };
    });

    return { ...shape, visibleOptions: labels.filter((_label, index) => whole[index]) };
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
