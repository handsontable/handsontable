import { type Page, type Locator, expect } from '@playwright/test';
import { assertKnownBundle, awaitBundle } from '../bundle';

/**
 * Escapes a Filter-by-value, header, or condition label so it can be used
 * in a `^…$` exact-match regexp. Password hashes are runs of `*`, which
 * would otherwise throw `Nothing to repeat`.
 *
 * @param {string} label The visible list, header, or condition label.
 * @returns {string} The label with regexp special characters escaped.
 */
export function escapeRegExp(label: string): string {
  return label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Page Object for the "filter by value" dropdown-menu fixture.
 *
 * The filters dropdown is grid-internal DOM, so it cannot carry fixture-stamped
 * `data-testid` attributes. Its class hooks (`.htUISelect`, `.htUIMultipleSelect`,
 * `.htUIButtonOK`) are the plugin's own stable names and live only here — a spec
 * never spells them out.
 */
export class FiltersValueListPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: string;
  readonly fixture: string;
  readonly menu: Locator;
  readonly valueList: Locator;
  readonly valueListHolder: Locator;
  readonly valueLabels: Locator;
  readonly searchInput: Locator;
  readonly conditionsMenu: Locator;
  readonly okButton: Locator;
  readonly cancelButton: Locator;
  readonly valueActionLinks: Locator;
  readonly selectAllLink: Locator;
  readonly clearAllLink: Locator;

  /**
   * Builds the page object for one fixture, theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {string} theme The active theme.
   * @param {string} bundle The active bundle.
   * @param {string} fixture The fixture file to open. The locale variant seeds Turkish values on a
   *   `tr-TR` grid, the value-order variant configures `filterValueComparator`; everything else
   *   about these pages is the same, so they share this object.
   */
  constructor(page: Page, theme = 'main', bundle = 'umd', fixture = 'filters-value-list.html') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.fixture = fixture;
    // A submenu's container carries this class too (`Menu.createContainer()` adds the parent's class
    // and `<class>Sub_<item>`), and a closed submenu stays in the DOM, hidden, until its parent
    // closes. Leaving those containers out keeps `menu` one element while a submenu exists.
    this.menu = page.locator('.htDropdownMenu:not([class*="htDropdownMenuSub_"])');
    this.valueList = this.menu.locator('.htUIMultipleSelect .ht_master .htCore tbody tr');
    this.valueListHolder = this.menu.locator('.htUIMultipleSelect .ht_master > .wtHolder');
    this.valueLabels = this.menu.locator('.htUIMultipleSelect .ht_master .htCore tbody label');
    this.searchInput = this.menu.locator('.htUIMultipleSelectSearch input');
    // Each of the two condition selects owns a `.htFiltersConditionsMenu` container; only the
    // opened one is rendered.
    this.conditionsMenu = page.locator('.htFiltersConditionsMenu:visible');
    this.okButton = this.menu.locator('.htUIButtonOK input');
    this.cancelButton = this.menu.locator('.htUIButtonCancel input');
    // The two links above the list, found by the plugin's class names and not by their text, which
    // follows the language and the default label.
    this.valueActionLinks = this.menu.locator('.htUIMultipleSelect a');
    this.selectAllLink = this.menu.locator('.htUIMultipleSelect .htUISelectAll a');
    this.clearAllLink = this.menu.locator('.htUIMultipleSelect .htUIClearAll a');
  }


  /**
   * Navigate to the fixture and wait for the grid to render. The active theme and
   * bundle are passed as query params so the fixture loads the matching stylesheet
   * and Handsontable build.
   *
   * @param {string} [query] More query params for the fixture, e.g. `aria=off`.
   */
  async goto(query = ''): Promise<void> {
    assertKnownBundle(this.bundle, '(page, theme, bundle, fixture)');

    await this.page.goto(
      `/tests/fixtures/demo/${this.fixture}?theme=${this.theme}&bundle=${this.bundle}${query ? `&${query}` : ''}`);
    // The bundle first: it is several megabytes and every worker pulls its own copy, so on a cold
    // server the cell assertion alone times out before the grid has a chance to build.
    await awaitBundle(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /** A single data cell, by visual row/column, via its stable test id. */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The data cells currently rendered in the given column, top to bottom.
   *
   * @param {number} col The visual column index.
   * @returns {Locator} One element per rendered cell.
   */
  columnCells(col: number): Locator {
    return this.page.locator(`.ht_master .htCore tbody td[data-testid$="-${col}"]`);
  }

  /** The values currently rendered in the given column, top to bottom. */
  async columnValues(col: number): Promise<string[]> {
    return this.columnCells(col).allTextContents();
  }

  /**
   * Type a value into a data cell, replacing what it held.
   *
   * Typing straight onto a selected cell starts a fresh edit, so the new value replaces the old
   * one. Opening the editor with a double click would keep the old text and append to it instead.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {string} value The value to type.
   */
  async typeIntoCell(row: number, col: number, value: string): Promise<void> {
    await this.cell(row, col).click();
    await this.page.keyboard.type(value);
    await this.page.keyboard.press('Enter');

    await expect(this.cell(row, col)).toHaveText(value);
  }

  /** Open the dropdown menu of the column with the given header label. */
  async openMenu(headerLabel: string): Promise<void> {
    await this.page
      .locator('.ht_clone_top th')
      .filter({ hasText: new RegExp(`^${escapeRegExp(headerLabel)}$`) })
      .locator('.changeType')
      .click();

    await expect(this.menu).toBeVisible();
    await expect(this.valueList.first()).toBeVisible();
  }

  /**
   * Open the dropdown menu of a column whose value list is empty.
   *
   * A column that is not filtered itself builds its list from the rows still on screen, so another
   * column's filter can leave it with nothing to list. `openMenu()` waits for a first row and would
   * time out here, so this variant waits for the list container instead.
   *
   * @param {string} headerLabel The column header's visible label.
   */
  async openEmptyMenu(headerLabel: string): Promise<void> {
    await this.page
      .locator('.ht_clone_top th')
      .filter({ hasText: new RegExp(`^${escapeRegExp(headerLabel)}$`) })
      .locator('.changeType')
      .click();

    await expect(this.menu).toBeVisible();
    await expect(this.menu.locator('.htUIMultipleSelect')).toBeVisible();
  }

  /** The list items that currently carry the grid's focus highlight. */
  focusedListItems(): Locator {
    return this.menu.locator('.htUIMultipleSelect .ht_master .htCore tbody td.current');
  }

  /**
   * Opens the dropdown menu of the given column from the keyboard, the way a user reaches it without
   * the mouse. The keyboard path keeps the by-value list alive across menu openings, which the click
   * path does not, so a focus ring left in the list survives into the next opening.
   *
   * @param {number} row Visual row index to select first.
   * @param {number} col Visual column index whose menu opens.
   */
  async openMenuWithKeyboard(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => (window as unknown as {
      hot: { selectCell: (row: number, column: number) => void }
    }).hot.selectCell(r, c), [row, col]);
    await this.page.keyboard.press('Alt+Shift+ArrowDown');

    await expect(this.menu).toBeVisible();
    await expect(this.valueList.first()).toBeVisible();
  }

  /** Close the menu with the Escape key and wait for it to go away. */
  async escapeMenu(): Promise<void> {
    await this.page.keyboard.press('Escape');
    await expect(this.menu).toBeHidden();
  }

  /** Confirm the menu with the "OK" button and wait for it to close. */
  async confirmMenu(): Promise<void> {
    await this.okButton.click();
    await expect(this.menu).toBeHidden();
  }

  /**
   * Pick a condition in the first "Filter by condition" select.
   *
   * @param {string} conditionLabel The condition's visible label, e.g. "Contains" or "None".
   */
  async selectCondition(conditionLabel: string): Promise<void> {
    await this.menu.locator('.htFiltersMenuCondition .htUISelect').first().click();

    await expect(this.conditionsMenu).toBeVisible();
    await this.conditionsMenu.locator('td')
      .filter({ hasText: new RegExp(`^${escapeRegExp(conditionLabel)}$`) })
      .click();
    await expect(this.conditionsMenu).toBeHidden();
  }

  /**
   * Pick a condition in the "Filter by condition" select and type its argument.
   *
   * @param {string} conditionLabel The condition's visible label, e.g. "Contains".
   * @param {string} value The value typed into the condition's input.
   */
  async applyCondition(conditionLabel: string, value: string): Promise<void> {
    await this.selectCondition(conditionLabel);

    const input = this.menu.locator('.htFiltersMenuCondition .htUIInput input').first();

    await expect(input).toBeVisible();
    // `InputUI` syncs its value on `input` as well as on `keyup` and `change`, and `fill()`
    // dispatches `input` - so no trailing key press is needed to commit the value.
    await input.fill(value);
  }

  /**
   * Change the grid's `locale` setting after construction.
   *
   * @param {string} locale A BCP 47 tag, e.g. `en-US`.
   */
  async setLocale(locale: string): Promise<void> {
    await this.page.evaluate(tag => (window as unknown as {
      hot: { updateSettings(settings: { locale: string }): void };
    }).hot.updateSettings({ locale: tag }), locale);
  }

  /**
   * Type a term into the value list's search box, narrowing the list to the values that contain it.
   *
   * The comparison is locale-aware on both sides — the term and every listed value are lowercased
   * with the column's locale — so the caller waits on `valueLabels`, not on this call.
   *
   * @param {string} term The search term. Pass an empty string to clear the box.
   */
  async searchValues(term: string): Promise<void> {
    // `MultipleSelectUI` reads the box on the native `input` event, which `fill()` dispatches.
    await this.searchInput.fill(term);
  }

  /**
   * The width of the value list's one column next to the box that shows it, read in one evaluation.
   *
   * @returns {Promise<object>} `column` (the `<col>` width), `box` (the list holder's client width) and
   *   `scroll` (its scroll width), in CSS pixels.
   */
  async listWidth(): Promise<{ column: number; box: number; scroll: number }> {
    return this.valueListHolder.evaluate(holder => ({
      column: parseFloat((holder.querySelector('col') as HTMLElement).style.width),
      box: holder.clientWidth,
      scroll: holder.scrollWidth,
    }));
  }

  /**
   * Scrolls the value list to its start or its end and reads how far the text of the label starting
   * with the given prefix runs past the inline-end edge of its cell, which clips it, in pixels. Zero or
   * less means the text fits. The text itself is measured (a range over its text node), because the
   * label is as wide as its cell and does not wrap: a column too narrow clips the text inside the label
   * without moving the label's edge.
   *
   * @param {string} labelPrefix The start of the label to read.
   * @param {object} options Options.
   * @param {string} options.scrollTo Where to scroll the list first, so the label's row is rendered.
   * @param {string} options.dir The grid's layout direction, which decides the inline-end edge.
   * @returns {Promise<number>} The clipped width in pixels, rounded.
   */
  async labelTextOverflow(
    labelPrefix: string,
    { scrollTo, dir }: { scrollTo: 'start' | 'end'; dir: 'ltr' | 'rtl' }
  ): Promise<number> {
    await this.valueListHolder.evaluate((el, edge) => {
      el.scrollTop = edge === 'end' ? el.scrollHeight : 0;
    }, scrollTo);

    const handle = await this.page.waitForFunction(([el, prefix, isRtl]) => {
      const labels = Array.from((el as HTMLElement).querySelectorAll('.htCore tbody label'));
      const label = labels.find(node => node.textContent?.startsWith(prefix as string));

      if (!label) {
        return null;
      }

      // The text sits in a node of its own inside the label, next to the checkbox.
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      let text: Node | null = walker.nextNode();

      while (text && !text.textContent?.startsWith(prefix as string)) {
        text = walker.nextNode();
      }

      if (!text) {
        return null;
      }

      const range = document.createRange();

      range.selectNodeContents(text);

      const textBox = range.getBoundingClientRect();
      const cellBox = (label.closest('td') as HTMLElement).getBoundingClientRect();

      // Wrapped, because an overflow of 0 is falsy and would keep the wait polling.
      return { overflow: Math.round(isRtl ? cellBox.left - textBox.left : textBox.right - cellBox.right) };
    }, [await this.valueListHolder.elementHandle(), labelPrefix, dir === 'rtl'] as const, { polling: 50 });

    return (await handle.jsonValue() as { overflow: number }).overflow;
  }

  /**
   * Loads the `HtLateFont` face the width fixture's list labels ask for with `?font=late`. It is a system
   * font drawn at twice its size (`size-adjust`), so it needs no network and the labels get much wider.
   * Resolves once the face has loaded; the document fires `loadingdone` then. Throws when none of the
   * local fonts exists, so a missing font fails the test instead of passing it with nothing loaded.
   */
  async loadLateFont(): Promise<void> {
    await this.page.evaluate(async() => {
      const face = new FontFace(
        'HtLateFont',
        'local("DejaVu Sans"), local("Liberation Sans"), local("Arial"), local("Helvetica"), local("Noto Sans")',
        { sizeAdjust: '200%' },
      );

      document.fonts.add(face);
      await face.load();
    });
  }

  /**
   * How many times the `modifyAutoColumnSizeSeed` hook ran for the value list's own cells since the
   * page loaded. A full AutoColumnSize sweep of the list runs it once per listed value. Only the
   * width fixture (`filters-value-list-width.html`) keeps this count.
   *
   * @returns {Promise<number>} The call count.
   */
  async listSeedCalls(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { listSeedCalls: number }).listSeedCalls);
  }

  /**
   * How many times the `modifyAutoColumnSizeSeed` hook ran for any other grid since the page loaded,
   * the outer grid included. Only the width fixture keeps this count.
   *
   * @returns {Promise<number>} The call count.
   */
  async gridSeedCalls(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { gridSeedCalls: number }).gridSeedCalls);
  }

  /**
   * How many ghost tables were inserted into the value list since the page loaded, one per measurement
   * of its column. Only the width fixture keeps this count.
   *
   * @returns {Promise<number>} The insertion count.
   */
  async listGhostTables(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { listGhostTables: number }).listGhostTables);
  }

  /**
   * The "filter by value" list as `[checked, label]` pairs, in display order.
   *
   * @returns {Promise<Array>} One entry per listed value.
   */
  async listedValues(): Promise<{ checked: boolean; label: string }[]> {
    const rows = await this.valueList.all();

    return Promise.all(rows.map(async(row) => ({
      checked: await row.locator('input[type="checkbox"]').isChecked(),
      label: (await row.locator('label').innerText()).trim(),
    })));
  }

  /**
   * Every item of the "filter by value" list, including those past the fold.
   *
   * The list is virtualized, so `listedValues()` sees only the rows that are rendered. This scrolls
   * the list from top to bottom one page at a time, collects each page, and scrolls back to the top.
   * Each page is read in one evaluation (Walkontable recycles row nodes, so separate reads could pair
   * one row's checkbox with another row's label), and each scroll waits until the rendered labels
   * change or the end of the list is reached, never a frame count.
   *
   * @returns {Promise<Array>} One entry per listed value, in display order.
   */
  async allListedValues(): Promise<{ checked: boolean; label: string }[]> {
    const holder = this.valueListHolder;
    // One evaluation per page, so a row's checkbox and label always come from the same node: Walkontable
    // recycles `<tr>` nodes on scroll. The list table is `role="presentation"` and carries no
    // `aria-rowcount`, so "last item rendered" cannot be read from the DOM; the end is found instead
    // from the scroll position clamping (set synchronously by the browser). Each scroll waits until the
    // rendered rows cover the whole viewport again: a repaint that has not happened yet leaves the old
    // rows scrolled out of view and a gap at the bottom.
    const readRows = () => holder.evaluate(el => Array.from(el.querySelectorAll('.htCore tbody tr')).map((row) => {
      const checkbox = row.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      const label = row.querySelector('label') as HTMLElement | null;

      if (!checkbox || !label) {
        throw new Error('A rendered row of the filter-by-value list has no checkbox or label.');
      }

      return { checked: checkbox.checked, label: label.innerText.trim() };
    }));
    // A render-state wait, not an assertion: the rows only have to cover the viewport, which says
    // nothing about the theme's row heights.
    const waitForViewportCovered = async() => this.page.waitForFunction((el) => {
      if (!el) {
        return false;
      }

      const rows = el.querySelectorAll('.htCore tbody tr');
      const first = rows[0]?.getBoundingClientRect();
      const last = rows[rows.length - 1]?.getBoundingClientRect();
      const box = el.getBoundingClientRect();

      return !!first && !!last && first.top <= box.top + 1 && box.bottom - last.bottom < last.height;
    }, await holder.elementHandle(), { polling: 50 });
    const scrollTo = (top: number) => holder.evaluate((el, value) => {
      el.scrollTop = value;

      return el.scrollTop;
    }, top);
    const collected: { checked: boolean; label: string }[] = [];
    const MAX_PAGES = 200;

    await scrollTo(0);
    await expect.poll(async () => (await readRows()).length).toBeGreaterThan(0);

    for (let page = 0; page < MAX_PAGES; page++) {
      const rows = await readRows();

      for (const item of rows) {
        if (!collected.some(({ label }) => label === item.label)) {
          collected.push(item);
        }
      }

      const { top, height } = await holder.evaluate(el => ({ top: el.scrollTop, height: el.clientHeight }));

      // The browser clamps `scrollTop` at once, so an unchanged position means the end was reached and
      // the rows read above are the last render.
      if (await scrollTo(top + height - 1) === top) {
        break;
      }

      if (page === MAX_PAGES - 1) {
        throw new Error(`The filter-by-value list did not reach its end within ${MAX_PAGES} pages; ` +
          `${collected.length} values were read, so the list would be returned incomplete.`);
      }

      // Settled once the repaint has filled the viewport.
      await waitForViewportCovered();
    }

    await scrollTo(0);

    return collected;
  }

  /**
   * Check the "filter by value" item carrying the given label.
   *
   * The value box is about 110px tall and virtualized, so it holds roughly four rows. A row at or
   * past that fold used to flake — Playwright scrolled the inner list first, the row moved out
   * from under the pointer, and the press landed outside the menu and closed it. DEV-1159 (#13544)
   * fixed that in the product: the mouse single-scroll strategy skips the whole move for a
   * non-oversized last-partial click, which is what keeps a real click on a virtualized checkbox
   * from moving the list. So a below-fold value is a legitimate target, and
   * `filters-value-list.spec.ts` keeps clicking one on purpose as coverage of that skip. Do not
   * dodge the fold with a different value or `force: true` — see the Filters plugin's AGENTS.md.
   *
   * @param {string} label The value's visible label.
   */
  async checkValue(label: string): Promise<void> {
    const checkbox = this.valueList
      .filter({ has: this.page.locator('label', { hasText: new RegExp(`^${escapeRegExp(label)}$`) }) })
      .locator('input[type="checkbox"]');

    await checkbox.click();
    await expect(checkbox).toBeChecked();
  }

  /**
   * The filter conditions the grid currently holds, as the plugin exports them. Some defects only
   * show here — a condition naming a value that no longer exists matches nothing, so the rows on
   * screen look correct while the column still reads as filtered.
   *
   * @returns {Promise<Array>} One entry per filtered column.
   */
  async exportedConditions(): Promise<unknown[]> {
    return this.page.evaluate(() => (window as unknown as {
      hot: { getPlugin(name: string): { exportConditions(): unknown[] } };
    }).hot.getPlugin('filters').exportConditions());
  }

  /** Click the "Select all" link, which checks every value the filter holds. */
  async selectAllValues(): Promise<void> {
    await this.selectAllLink.click();

    await expect(this.valueList.first().locator('input[type="checkbox"]')).toBeChecked();
  }

  /**
   * Switch the grid to a dictionary that gives the two links above the list these labels. The menu
   * has to be opened (again) afterwards to show them.
   *
   * @param {string} languageCode A code for the throwaway dictionary, e.g. `x-es-MX`.
   * @param {string} selectAll The label of the "Select all" link.
   * @param {string} clear The label of the link that unchecks every value.
   */
  async useLinkLabels(languageCode: string, selectAll: string, clear: string): Promise<void> {
    await this.page.evaluate(({ code, selectAllLabel, clearLabel }) => {
      const { Handsontable, hot } = window as unknown as {
        Handsontable: { languages: {
          getLanguageDictionary(code: string): Record<string, unknown>;
          registerLanguageDictionary(dictionary: Record<string, unknown>): void;
        } };
        hot: { updateSettings(settings: object): void };
      };

      Handsontable.languages.registerLanguageDictionary({
        ...Handsontable.languages.getLanguageDictionary('en-US'),
        languageCode: code,
        'Filters:buttons.selectAll': selectAllLabel,
        'Filters:buttons.clear': clearLabel,
      });
      hot.updateSettings({ language: code });
    }, { code: languageCode, selectAllLabel: selectAll, clearLabel: clear });
  }

  /**
   * How far the link that unchecks every value runs past the right edge of the row that holds the
   * two links, in pixels. Zero or less means it fits. Both boxes are read in one evaluation, so a
   * redraw cannot land between them.
   *
   * @returns {Promise<number>} The overflow in pixels, rounded.
   */
  async clearLinkOverflow(): Promise<number> {
    return this.menu.locator('.htUISelectionControls').evaluate((row) => {
      const link = row.querySelector('.htUIClearAll a') as HTMLElement;

      return Math.round(link.getBoundingClientRect().right - row.getBoundingClientRect().right);
    });
  }

  /**
   * Click the "Select none" link, which unchecks every value the filter holds. The link is found by
   * its class, so a change of the default label or of the language does not break the helper.
   *
   * @param {object} [options] Options.
   * @param {boolean} [options.expectEmptyList] Set when the list holds no values, so there are no
   *   checkboxes to wait for.
   */
  async clearAllValues({ expectEmptyList = false } = {}): Promise<void> {
    await this.clearAllLink.click();

    if (expectEmptyList) {
      return;
    }

    // The inner list is its own Handsontable, so wait for it to repaint before the caller confirms
    // the menu - otherwise OK can read the pre-clear checkboxes.
    await expect(this.valueList.first().locator('input[type="checkbox"]')).not.toBeChecked();
  }

  /**
   * Uncheck the "filter by value" item carrying the given label.
   *
   * Same virtualized fold as `checkValue()`, and the same answer: the product handles it since
   * DEV-1159, so a below-fold value is a legitimate target.
   *
   * @param {string} label The value's visible label.
   */
  async uncheckValue(label: string): Promise<void> {
    const checkbox = this.valueList
      .filter({ has: this.page.locator('label', { hasText: new RegExp(`^${escapeRegExp(label)}$`) }) })
      .locator('input[type="checkbox"]');

    await checkbox.click();
    await expect(checkbox).not.toBeChecked();
  }

  /**
   * Add a filter condition to a column through the plugin API and apply it, the way the documented
   * `filter()` recipe does. This is the API counterpart to the menu-driven `applyCondition()`.
   *
   * @param {number} column The visual column index.
   * @param {string} name The condition short name (e.g. `eq`, `by_value`).
   * @param {Array} args The condition arguments.
   */
  async addFilter(column: number, name: string, args: unknown[]): Promise<void> {
    await this.page.evaluate(({ column: col, name: conditionName, args: conditionArgs }) => {
      const plugin = window.hot.getPlugin('filters');

      plugin.addCondition(col, conditionName, conditionArgs);
      plugin.filter();
    }, { column, name, args });
  }

  /**
   * Replace the grid's source data while keeping the `filters` option in the payload, exactly as the
   * React and Angular wrappers re-send their whole settings object on every update. Passing `filters`
   * is what makes `updateSettings` run the Filters plugin's `updatePlugin` (disable + enable) cycle.
   *
   * @param {Array} data The new source data.
   */
  async replaceData(data: unknown[][]): Promise<void> {
    await this.page.evaluate((newData) => {
      window.hot.updateSettings({ data: newData, filters: true });
    }, data);
  }

  /**
   * Re-configure the grid with `updateSettings()`, the way a host application changes options at
   * runtime. The payload crosses into the page, so it must be serializable, and any function it
   * carries (a comparator, for example) is built inside the page from a source string.
   *
   * @param {string} settingsSource JavaScript source of an object literal, evaluated in the page.
   */
  async updateSettings(settingsSource: string): Promise<void> {
    await this.page.evaluate((source) => {
      // eslint-disable-next-line no-new-func
      window.hot.updateSettings(new Function(`return (${source});`)());
    }, settingsSource);
  }

  /**
   * Append an empty row under the last one the grid shows, the way a toolbar "add row" button does.
   *
   * @returns {Promise<number>} The visual index of the row that was added.
   */
  async insertRowBelowLast(): Promise<number> {
    const newIndex = await this.page.evaluate(() => {
      window.hot.alter('insert_row_below', window.hot.countRows() - 1);

      return window.hot.countRows() - 1;
    });

    await expect(this.cell(newIndex, 0)).toBeVisible();

    return newIndex;
  }

  /**
   * Write a value into a cell through the API, which fires `afterChange`.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {string} value The new value.
   */
  async setCellValue(row: number, col: number, value: string): Promise<void> {
    await this.page.evaluate(({ row: r, col: c, value: v }) => {
      window.hot.setDataAtCell(r, c, v);
    }, { row, col, value });
  }

  /**
   * The values of every row the grid keeps in the given column, read through `getDataAtCol()`, so
   * rows outside the rendered viewport count too.
   *
   * @param {number} col The visual column index.
   * @returns {Promise<Array>} One value per visual row.
   */
  async columnData(col: number): Promise<unknown[]> {
    return this.page.evaluate(column => window.hot.getDataAtCol(column), col);
  }

  /** The number of rows the grid currently shows (source rows minus the filtered-out ones). */
  async visibleRowCount(): Promise<number> {
    return this.page.evaluate(() => window.hot.countRows());
  }

  /**
   * Collapse a nested parent by clicking the collapse button in its row header (the inline-start
   * clone paints the headers the user sees), then wait until the grid shows fewer rows. The header is
   * found by the `row-header-<visual row>` test id the fixture stamps in `afterGetRowHeader`, never by
   * its rendered position, which differs from the visual row once the grid scrolls.
   *
   * @param {number} row The parent's visual row index.
   */
  async collapseNestedParent(row: number): Promise<void> {
    const rowsBefore = await this.visibleRowCount();

    await this.page
      .locator(`.ht_clone_inline_start [data-testid="row-header-${row}"] .ht_nestingCollapse`)
      .click();

    await expect.poll(() => this.visibleRowCount()).toBeLessThan(rowsBefore);
  }

  /**
   * Expand a collapsed nested parent by clicking the expand button in its row header (found by its
   * `row-header-<visual row>` test id), then wait until the grid shows more rows.
   *
   * @param {number} row The parent's visual row index.
   */
  async expandNestedParent(row: number): Promise<void> {
    const rowsBefore = await this.visibleRowCount();

    await this.page
      .locator(`.ht_clone_inline_start [data-testid="row-header-${row}"] .ht_nestingExpand`)
      .click();

    await expect.poll(() => this.visibleRowCount()).toBeGreaterThan(rowsBefore);
  }
}
