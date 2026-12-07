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
   * Reads the drawn options in one pass: each row's cells joined with a tab, and the index of the
   * highlighted row (`-1` for none).
   *
   * @returns {Promise<{ labels: string[], highlighted: number }>} The options.
   */
  async #readOptions(): Promise<{ labels: string[], highlighted: number }> {
    return this.#options.evaluateAll(rows => ({
      labels: rows.map(row => Array.from(row.querySelectorAll('td'))
        .map(cell => (cell.textContent ?? '').trim())
        .join('\t')),
      highlighted: rows.findIndex(row => row.querySelector('td.current') !== null),
    }));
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
    await expect(this.#options.first()).toBeVisible();

    const labels = await this.optionLabels();
    const matches = labels.flatMap((option, index) => (option === label ? [index] : []));

    if (matches.length !== 1) {
      throw new Error(`Expected one option labeled ${JSON.stringify(label)}, found ${matches.length}.`);
    }

    await this.#options.nth(matches[0]).locator('td').first().click();
    await this.expectClosed();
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
