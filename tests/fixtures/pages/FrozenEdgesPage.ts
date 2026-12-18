import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, BUNDLE_POLLING_MS, type Bundle } from '../bundle';
import { flattenAxTree } from '../../a11y/checks/ax-tree';
import { gridRows, structureFindings } from '../../lib/aria-tree.mjs';

/**
 * Which edges of the grid are frozen, as the fixture's `?edges=` allowlist spells them.
 */
export type FrozenEdges = 'none' | 'top-start' | 'bottom-end' | 'all';

/**
 * One table section (a `thead` or a `tbody`) of the master table or of an overlay clone.
 */
export interface TableSection {
  /**
   * The table the section belongs to: `master`, or the clone's name (`clone_top`, `clone_inline_start`, …).
   */
  table: string;
  /**
   * `thead` or `tbody`.
   */
  tag: string;
  /**
   * The section's `role` attribute, or `null` when it has none.
   */
  role: string | null;
  /**
   * The number of rows the section holds.
   */
  rows: number;
  /**
   * The number of cells the section's rows hold together.
   */
  cells: number;
  /**
   * How many of the section's rows carry the `row` role.
   */
  rowRoles: number;
  /**
   * How many of the section's rows carry `aria-rowindex`.
   */
  rowIndexes: number;
}

/**
 * Page object for `demo/frozen-edges.html`: a small grid whose frozen edges the query picks, so every
 * overlay clone the grid can build is reachable.
 */
export class FrozenEdgesPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
  }

  /**
   * Opens the fixture with the given frozen edges and waits for the grid to be built.
   *
   * @param edges The frozen edges.
   * @param headers Whether the grid has row and column headers.
   * @param aria Whether the grid writes accessibility attributes (`ariaTags`).
   */
  async goto(edges: FrozenEdges = 'none', headers: 'on' | 'off' = 'on', aria: 'on' | 'off' = 'on'): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/frozen-edges.html?theme=${this.theme}&bundle=${this.bundle}`
      + `&edges=${edges}&headers=${headers}&aria=${aria}`
    );
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
  }

  /**
   * Every table section of the grid, read in one evaluation: the master's and each clone's `thead` and
   * `tbody`, with its role and its row count.
   *
   * @returns The sections, in document order.
   */
  async sections(): Promise<TableSection[]> {
    return this.grid.evaluate(root => Array.from(root.querySelectorAll('table.htCore > thead, table.htCore > tbody'), (section) => {
      const holder = section.closest('.ht_master, [class*="ht_clone_"]');
      const name = Array.from(holder?.classList ?? []).find(item => item === 'ht_master' || item.startsWith('ht_clone_')) ?? 'unknown';

      return {
        table: name.replace(/^ht_/, ''),
        tag: section.tagName.toLowerCase(),
        role: section.getAttribute('role'),
        rows: section.querySelectorAll(':scope > tr').length,
        cells: section.querySelectorAll(':scope > tr > *').length,
        rowRoles: section.querySelectorAll(':scope > tr[role="row"]').length,
        rowIndexes: section.querySelectorAll(':scope > tr[aria-rowindex]').length,
      };
    }));
  }

  /**
   * One section of one table.
   *
   * @param table The table: `master` or a clone's name.
   * @param tag `thead` or `tbody`.
   * @returns The section.
   */
  async section(table: string, tag: 'thead' | 'tbody'): Promise<TableSection | undefined> {
    return (await this.sections()).find(item => item.table === table && item.tag === tag);
  }

  /**
   * Applies settings to the grid. `updateSettings()` renders before it returns.
   *
   * @param settings The settings.
   */
  async updateSettings(settings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate((value) => {
      (window as unknown as { hot: { updateSettings(settings: object): void } }).hot.updateSettings(value);
    }, settings);
  }

  /**
   * Replaces the grid's data. `loadData()` renders before it returns.
   *
   * @param data The rows.
   */
  async loadData(data: unknown[][]): Promise<void> {
    await this.page.evaluate((value) => {
      (window as unknown as { hot: { loadData(data: unknown[][]): void } }).hot.loadData(value);
    }, data);
  }

  /**
   * The grid's row groups in DOM order, which is the order the accessibility tree keeps, each as
   * `table section` (`top head`, `master body`) with the section's row count.
   *
   * @returns The row groups.
   */
  async rowGroups(): Promise<Array<{ name: string, rows: number }>> {
    return this.page.evaluate(() => {
      const root = (window as unknown as { hot: { rootElement: HTMLElement } }).hot.rootElement;

      return Array.from(root.querySelectorAll('thead[role="rowgroup"], tbody[role="rowgroup"]'), (section) => {
        const holder = section.closest('.ht_master, [class*="ht_clone_"]');
        const table = Array.from(holder?.classList ?? []).find(item => item === 'ht_master' || item.startsWith('ht_clone_'));

        return {
          name: `${(table ?? 'unknown').replace(/^ht_(clone_)?/, '')} ${section.tagName === 'THEAD' ? 'head' : 'body'}`,
          rows: section.querySelectorAll(':scope > tr').length,
        };
      });
    });
  }

  /**
   * The `aria-owns` attribute of the grid's root element (the element that carries the grid role).
   *
   * @returns The attribute, or `null` when the root has none.
   */
  async rootOwns(): Promise<string | null> {
    return this.page.evaluate(
      () => (window as unknown as { hot: { rootElement: HTMLElement } }).hot.rootElement.getAttribute('aria-owns')
    );
  }

  /**
   * The grid as Chromium's accessibility tree holds it, which is what a screen reader gets: the cell
   * roles and the cell names of each row that holds cells in reading order, the number of rows that hold
   * none, the number of cells that sit in no row, and the kinds of the structural findings of the tree
   * check. A row with no cell is counted and not listed, so a spec that compares the rows also has to
   * assert `emptyRows`.
   *
   * @returns The rows, the empty row count, the orphan count and the finding kinds.
   */
  async accessibilityTree(): Promise<{
    rows: string[][], names: string[][], emptyRows: number, orphanCells: number, findings: string[],
  }> {
    const cdp = await this.page.context().newCDPSession(this.page);

    try {
      await cdp.send('Accessibility.enable');

      const nodes = await flattenAxTree(this.page, cdp, '[data-testid="grid"]');

      const allRows = gridRows(nodes);
      const rows = allRows.filter(row => row.cells.length > 0);
      const cellRoles = new Set(['gridcell', 'columnheader', 'rowheader']);
      const roleOf = new Map(nodes.map(item => [item.id, item.role]));

      return {
        rows: rows.map(row => row.cells.map(cell => cell.role)),
        names: rows.map(row => row.cells.map(cell => cell.name)),
        emptyRows: allRows.length - rows.length,
        orphanCells: nodes.filter(item => cellRoles.has(item.role) && roleOf.get(item.parent ?? '') !== 'row').length,
        findings: structureFindings(nodes).map(item => item.kind),
      };
    } finally {
      await cdp.detach();
    }
  }

  /**
   * The cells Chromium places on a column other than the one their `aria-colindex` names, row by row of the
   * grid's tree. Chromium builds one table of the grid's rows (`AXTableInfo`) and places a row's cells one
   * after another, each over as many columns as its own `colspan` and on as many rows as its own `rowspan`
   * (it ignores `aria-colspan` and `aria-rowspan` on a native cell), skipping the columns a cell of an
   * earlier row still spans. So a header part narrower than its header moves every cell after it in the
   * row, and a merged block moves the cells beside it in every row it spans.
   *
   * @returns One entry per misplaced cell: its name, the column it lands on, and the column it names.
   */
  async misplacedCells(): Promise<string[]> {
    const cdp = await this.page.context().newCDPSession(this.page);

    try {
      await cdp.send('Accessibility.enable');

      const nodes = await flattenAxTree(this.page, cdp, '[data-testid="grid"]');
      const misplaced: string[] = [];

      // Per grid: the columns each later row of it has taken by a cell that spans rows, by the row's place.
      const spannedFromAbove = new Map<string, Array<Set<number>>>();

      gridRows(nodes).forEach((row: {
        grid: string | null,
        cells: Array<{ name: string, attrs: Record<string, string> }>,
      }) => {
        const grid = row.grid ?? '';
        const taken = spannedFromAbove.get(grid) ?? [];
        const own = taken.shift() ?? new Set<number>();
        let column = 1;

        spannedFromAbove.set(grid, taken);
        row.cells.forEach((cell) => {
          const named = Number(cell.attrs['aria-colindex']);
          const colspan = Number(cell.attrs.colspan ?? 1);
          const rowspan = Number(cell.attrs.rowspan ?? 1);

          while (own.has(column)) {
            column += 1;
          }
          if (named !== column) {
            misplaced.push(`${cell.name} at ${column}, names ${named}`);
          }
          for (let below = 0; below < rowspan - 1; below++) {
            taken[below] ??= new Set<number>();

            for (let offset = 0; offset < colspan; offset++) {
              taken[below].add(column + offset);
            }
          }
          column += colspan;
        });
      });

      return misplaced;
    } finally {
      await cdp.detach();
    }
  }

  /**
   * Makes the next page load report Windows as its platform, before the bundle reads it. Call before `goto()`.
   */
  async emulateWindows(): Promise<void> {
    await this.page.addInitScript(() => {
      Object.defineProperty(navigator, 'platform', { get: () => 'Win32' });
    });
  }

  /**
   * The column header each exposed data cell points at through `aria-describedby`, by the cell's text. A
   * cell with no reference, or one that does not resolve to a column header, maps to `null`.
   *
   * @returns The header text per cell, for every cell not hidden from the accessibility tree.
   */
  async columnHeaderReferences(): Promise<Record<string, string | null>> {
    return this.page.evaluate(() => {
      const root = document.querySelector('[data-testid="grid"]') as HTMLElement;
      const references: Record<string, string | null> = {};

      root.querySelectorAll('td[role="gridcell"]:not([aria-hidden="true"])').forEach((td) => {
        const header = (td.getAttribute('aria-describedby') ?? '').split(' ')
          .map(id => (id ? document.getElementById(id) : null))
          .find(element => element?.getAttribute('role') === 'columnheader');

        references[td.textContent ?? ''] = header ? (header.textContent ?? '').trim() : null;
      });

      return references;
    });
  }

  /**
   * Replaces the data with a grid of the given size in a viewport that scrolls both ways, and scrolls to
   * the given cell. Ends when the cell is rendered.
   *
   * @param rows The number of rows.
   * @param columns The number of columns.
   * @param target The cell to scroll to.
   * @param target.row The row.
   * @param target.col The column.
   */
  async makeScrollableAndScrollTo(rows: number, columns: number, target: { row: number, col: number }): Promise<void> {
    await this.page.evaluate(([rowCount, columnCount, cell]) => {
      const { hot, Handsontable } = window as unknown as {
        hot: { updateSettings(settings: object): void, scrollViewportTo(cell: object): void },
        Handsontable: { helper: { createSpreadsheetData(rows: number, columns: number): unknown[][] } },
      };

      hot.updateSettings({
        data: Handsontable.helper.createSpreadsheetData(rowCount as number, columnCount as number), width: 600, height: 320,
      });
      hot.scrollViewportTo(cell as object);
    }, [rows, columns, target] as const);
    await this.page.waitForFunction(
      cell => (window as unknown as { hot: { getCell(row: number, col: number): unknown } }).hot.getCell(cell.row, cell.col) !== null,
      target,
      { polling: BUNDLE_POLLING_MS },
    );
  }

  /**
   * Replaces the data with a generated grid of the given size and sets the grid's height, in one
   * `updateSettings()` call, which renders before it returns.
   *
   * @param rows The number of rows.
   * @param columns The number of columns.
   * @param height The grid's height in pixels.
   */
  async replaceDataAndHeight(rows: number, columns: number, height: number): Promise<void> {
    await this.page.evaluate(([rowCount, columnCount, gridHeight]) => {
      const { hot, Handsontable } = window as unknown as {
        hot: { updateSettings(settings: object): void },
        Handsontable: { helper: { createSpreadsheetData(rows: number, columns: number): unknown[][] } },
      };

      hot.updateSettings({ data: Handsontable.helper.createSpreadsheetData(rowCount, columnCount), height: gridHeight });
    }, [rows, columns, height] as const);
  }

  /**
   * Turns the wheel over the main table's rows, one step at a time, and waits after each step for the
   * rows to scroll and for the frame that draws them.
   *
   * @param steps The number of wheel steps.
   * @param deltaY The distance of one step in pixels.
   */
  async wheelRows(steps: number, deltaY: number): Promise<void> {
    const holder = this.page.locator('.ht_master .wtHolder').first();
    const scrollTop = () => holder.evaluate(element => element.scrollTop);

    await holder.hover();

    for (let step = 0; step < steps; step++) {
      const before = await scrollTop();

      await this.page.mouse.wheel(0, deltaY);
      await expect.poll(scrollTop).toBeGreaterThan(before);
      await this.page.evaluate(() => new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }));
    }
  }

  /**
   * Renders the grid again with nothing changed.
   */
  async render(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as { hot: { render(): void } }).hot.render());
  }

  /**
   * Starts to record, in the page, every row or cell put into a table, every row of a table that was itself
   * put into the grid again, and every write of a row's `aria-owns`, in the order they happen. Read the
   * record with `ownedListWrites()`.
   */
  async watchOwnedLists(): Promise<void> {
    await this.page.evaluate(() => {
      const root = (window as unknown as { hot: { rootElement: HTMLElement } }).hot.rootElement;
      const record = {
        step: 0, attached: new Map<Node, number>(), written: new Map<Node, number>(), writes: 0, rewrites: 0,
      };
      const noteRow = (row: Node) => record.attached.set(row, record.step);
      const consume = (mutations: MutationRecord[]) => {
        mutations.forEach((mutation) => {
          record.step += 1;

          if (mutation.type === 'attributes') {
            record.written.set(mutation.target, record.step);
            record.writes += 1;
            record.rewrites += mutation.oldValue !== null &&
              (mutation.target as Element).getAttribute('aria-owns') === mutation.oldValue ? 1 : 0;

            return;
          }
          mutation.addedNodes.forEach((node) => {
            if (node.nodeName === 'TR') {
              noteRow(node);

            } else if (node.nodeName === 'TD' || node.nodeName === 'TH') {
              noteRow(mutation.target);

            } else if (node instanceof Element) {
              node.querySelectorAll('tr').forEach(noteRow);
            }
          });
        });
      };
      const observer = new MutationObserver(consume);

      observer.observe(root, {
        subtree: true, childList: true, attributes: true, attributeFilter: ['aria-owns'], attributeOldValue: true,
      });
      (window as unknown as { htOwnedLists: object }).htOwnedLists = { record, read: () => consume(observer.takeRecords()) };
    });
  }

  /**
   * What happened to the rows that list cells in `aria-owns` since the last call (or since
   * `watchOwnedLists()`), read in one evaluation: `owners` is the number of such rows now, `attached` the
   * number of them that were put into the grid again, or list a cell whose row was, `missed` the number of
   * those whose `aria-owns` was not written after that, `writes` the number of `aria-owns` writes on
   * any row, and `rewrites` the number of rows whose list was removed and set again with the same value
   * (the observer delivers its records after the draw, so a removed list that is back reads as its old
   * value). The record starts over after the read.
   *
   * @returns The counts.
   */
  async ownedListWrites(): Promise<{
    owners: number, attached: number, missed: number, writes: number, rewrites: number,
  }> {
    return this.page.evaluate(() => {
      const { hot, htOwnedLists } = window as unknown as {
        hot: { rootElement: HTMLElement },
        htOwnedLists: {
          record: { attached: Map<Node, number>, written: Map<Node, number>, writes: number, rewrites: number },
          read(): void,
        },
      };

      htOwnedLists.read();

      const { record } = htOwnedLists;
      const owners = Array.from(hot.rootElement.querySelectorAll('tr[aria-owns]'));
      let attached = 0;
      let missed = 0;

      owners.forEach((row) => {
        const listed = (row.getAttribute('aria-owns') ?? '').split(' ')
          .map(id => hot.rootElement.ownerDocument.getElementById(id)?.parentNode)
          .filter(parent => parent !== null && parent !== undefined) as Node[];
        const lastAttached = Math.max(-1, ...[row, ...listed].map(item => record.attached.get(item) ?? -1));

        if (lastAttached >= 0) {
          attached += 1;
          missed += (record.written.get(row) ?? -1) > lastAttached ? 0 : 1;
        }
      });

      const result = { owners: owners.length, attached, missed, writes: record.writes, rewrites: record.rewrites };

      record.attached.clear();
      record.written.clear();
      record.writes = 0;
      record.rewrites = 0;

      return result;
    });
  }

  /**
   * Selects a cell through the API, so the keyboard acts on the grid from it.
   *
   * @param row The row.
   * @param col The column.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(
      ([cellRow, cellCol]) => (window as unknown as { hot: { selectCell(row: number, col: number): void } }).hot.selectCell(cellRow, cellCol),
      [row, col] as const,
    );
  }

  /**
   * The element that holds the browser focus: its text, and whether it or an ancestor is hidden from
   * assistive technology.
   *
   * @returns The focused element's text and hidden state.
   */
  async focused(): Promise<{ text: string, hidden: boolean }> {
    return this.page.evaluate(() => {
      const element = document.activeElement;

      return { text: element?.textContent ?? '', hidden: element?.closest('[aria-hidden="true"]') !== null };
    });
  }

  /**
   * The row and the row group the focused cell sits in, as the DOM states them: the `role` of the cell's
   * parent and of that row's table section, the `role` of the row that lists the cell in `aria-owns`
   * (`null` when no row lists it), and whether that row is the cell's parent.
   *
   * @returns The roles.
   */
  async focusedCellRow(): Promise<{
    parentRole: string | null, sectionRole: string | null, ownerRole: string | null, ownerIsParent: boolean,
  }> {
    return this.page.evaluate(() => {
      const cell = document.activeElement;
      const row = cell?.parentElement ?? null;
      const owner = cell?.id ? document.querySelector(`[aria-owns~="${cell.id}"]`) : null;

      return {
        parentRole: row?.getAttribute('role') ?? null,
        sectionRole: row?.parentElement?.getAttribute('role') ?? null,
        ownerRole: owner?.getAttribute('role') ?? null,
        ownerIsParent: owner !== null && owner === row,
      };
    });
  }

  /**
   * The tag name of the element that holds the browser focus.
   *
   * @returns The tag name, or `null` when nothing holds the focus.
   */
  async focusedTag(): Promise<string | null> {
    return this.page.evaluate(() => document.activeElement?.tagName ?? null);
  }

  /**
   * The overlay table that holds the browser focus, by its first class (`ht_master`, `ht_clone_top`), or
   * `null` when the focus is outside the grid.
   *
   * @returns The class name.
   */
  async focusedTable(): Promise<string | null> {
    return this.page.evaluate(() => {
      const overlay = document.activeElement?.closest('.ht_master, [class*="ht_clone_"]');

      return overlay ? [...overlay.classList].find(name => name.startsWith('ht_')) ?? null : null;
    });
  }

  /**
   * The accessibility snapshot of the grid, as Playwright writes it.
   *
   * @returns The snapshot.
   */
  async ariaSnapshot(): Promise<string> {
    return this.grid.ariaSnapshot();
  }
}
