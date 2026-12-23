import type { HotInstance } from '../core/types';
import type { CellProperties } from '../settings';
import type { BaseRenderer } from '../renderers/baseRenderer';
import { renderCell } from '../renderers/renderCell';
import { addClass } from './../helpers/dom/element';
import { snapToLayoutUnit } from './../helpers/dom/layoutUnit';
import { arrayEach } from './../helpers/array';
import { throwWithCause } from '../helpers/errors';
import { colToPropOrIndex } from '../helpers/columnProp';

/**
 * Structure returned by createTable().
 */
interface GhostTableStruct {
  fragment: DocumentFragment;
  table: HTMLTableElement;
  tHead: HTMLTableSectionElement;
  tBody: HTMLTableSectionElement;
  colGroup: HTMLTableColElement;
  tr: HTMLTableRowElement;
  th: HTMLTableCellElement;
}

/**
 * Structure returned by createContainer().
 */
interface GhostContainerStruct {
  fragment: DocumentFragment;
  container: HTMLDivElement;
}

/**
 * A single string entry within a sample.
 */
interface SampleString {
  col?: number;
  row?: number;
  value: unknown;
  /**
   * The merged block the value belongs to, when it is sampled on a covered cell that the block is drawn on.
   */
  block?: { row: number; col: number; colspan: number };
}

/**
 * A sample entry in the samples Map.
 */
interface SampleEntry {
  strings: SampleString[];
  [key: string]: unknown;
}

/**
 * @class GhostTable
 */
class GhostTable {
  /**
   * Handsontable instance.
   *
   * @type {Core}
   */
  hot: HotInstance | null = null;
  /**
   * Container element where every table will be injected.
   *
   * @type {HTMLElement|null}
   */
  container: GhostContainerStruct | null = null;
  /**
   * Flag which determine is table was injected to DOM.
   *
   * @type {boolean}
   */
  injected = false;
  /**
   * Added rows collection.
   *
   * @type {Array}
   */
  rows: Record<string, unknown>[] = [];
  /**
   * Added columns collection.
   *
   * @type {Array}
   */
  columns: Record<string, unknown>[] = [];
  /**
   * Samples prepared for calculations.
   *
   * @type {Map}
   * @default {null}
   */
  samples: Map<string | number, SampleEntry> | null = null;
  /**
   * Ghost table settings.
   *
   * @type {object}
   * @default {Object}
   */
  settings: Record<string, unknown> = {
    useHeaders: true
  };
  /**
   * Table element.
   *
   * @type {unknown}
   */
  table: GhostTableStruct | null = null;

  /**
   * Initializes the ghost table utility with a reference to the Handsontable instance used for DOM context.
   */
  constructor(hotInstance: HotInstance | object) {
    this.hot = hotInstance as HotInstance;
  }

  /**
   * Add row.
   *
   * @param {number} row Visual row index.
   * @param {Map} samples Samples Map object.
   */
  addRow(row: number, samples: Map<string | number, SampleEntry>) {
    if (this.columns.length) {
      throwWithCause('Doesn\'t support multi-dimensional table');
    }
    if (!this.rows.length) {
      this.container = this.createContainer(this.hot!.rootElement.className);
    }
    const rowObject: Record<string, unknown> = { row };

    this.rows.push(rowObject);

    this.samples = samples;
    this.table = this.createTable(this.hot!.table.className);
    this.table.colGroup.appendChild(this.createColGroupsCol(row));
    this.table.tr.appendChild(this.createRow(row));

    this.container!.container.appendChild(this.table.fragment);

    rowObject.table = this.table.table;
  }

  /**
   * Add a row consisting of the column headers.
   *
   * @param {Map} samples A map with sampled table values.
   */
  addColumnHeadersRow(samples: Map<string | number, SampleEntry>) {
    const colHeader = this.hot!.getColHeader(0);

    if (colHeader !== null && colHeader !== undefined) {
      const rowObject: Record<string, unknown> = { row: -1 };

      this.rows.push(rowObject);

      this.container = this.createContainer(this.hot!.rootElement.className);
      this.samples = samples;
      this.table = this.createTable(this.hot!.table.className);

      // `appendColumnHeadersRow()` builds the column group itself, from the cells it renders.
      this.appendColumnHeadersRow();

      this.container.container.appendChild(this.table.fragment);

      rowObject.table = this.table.table;
    }
  }

  /**
   * Add a column consisting of the row headers of the sampled rows.
   *
   * The mirror image of {@link GhostTable#addColumnHeadersRow}: that one measures how tall the
   * column headers are, this one measures how wide the row headers are. The column is registered
   * under a negative index (`-1` for the first header level, `-2` for the second, and so on),
   * matching the convention that the row header sits at column `-1`.
   *
   * @param {Map} samples A map with sampled row header labels, keyed the way
   *                      {@link SamplesGenerator} keys them. Only the row indexes are read - the
   *                      label itself is rendered by the grid's own row header renderers.
   * @param {number} [headerLevel=0] The row header level, counting from the grid's edge.
   * @param {Function} [renderer] The renderer that fills one header cell of that level. Defaults to
   *                              the grid's own first-level row header renderer.
   */
  addRowHeadersColumn(
    samples: Map<string | number, SampleEntry>,
    headerLevel = 0,
    renderer?: (visualRow: number, TH: HTMLTableCellElement) => void
  ) {
    if (this.rows.length) {
      throwWithCause('Doesn\'t support multi-dimensional table');
    }
    // `hasRowHeaders()` answers whether the SETTING is on, which is not the same question. A
    // renderer pushed through `afterGetRowHeaderRenderers` draws a row header column with the
    // setting off, and measuring one used to leave `container` null here and then dereference it in
    // `getWidths()` - killing the draw the measurement was called from. So the setting only decides
    // whether the DEFAULT renderer has anything to draw; a caller that brings its own is trusted.
    if (samples.size === 0 || (!renderer && !this.hot!.hasRowHeaders())) {
      return;
    }
    if (!this.columns.length) {
      this.container = this.createContainer(this.hot!.rootElement.className);
    }
    const columnObject: Record<string, unknown> = { col: -1 - headerLevel };

    this.columns.push(columnObject);
    this.samples = samples;

    // `createTable` reads the row/column counts to decide the table's orientation, so it has to run
    // after the `push` above - the horizontal branch is what overrides the `width: 0` and
    // `table-layout: fixed` that the copied `htCore` class would otherwise impose (#4363).
    this.table = this.createTable(this.hot!.table.className);
    this.table.tBody.appendChild(this.createRowHeadersCol(renderer));
    this.container!.container.appendChild(this.table.fragment);

    columnObject.table = this.table.table;
  }

  /**
   * Add column.
   *
   * @param {number} column Visual column index.
   * @param {Map} samples A map with sampled table values.
   */
  addColumn(column: number, samples: Map<string | number, SampleEntry>) {
    if (this.rows.length) {
      throwWithCause('Doesn\'t support multi-dimensional table');
    }
    if (!this.columns.length) {
      this.container = this.createContainer(this.hot!.rootElement.className);
    }
    const columnObject: Record<string, unknown> = { col: column };

    this.columns.push(columnObject);

    this.samples = samples;
    this.table = this.createTable(this.hot!.table.className);

    if (this.getSetting('useHeaders') && this.hot!.getColHeader(column) !== null) {
      // Please keep in mind that the renderable column index equal to the visual columns index for the GhostTable.
      // We render all columns.
      this.hot!.view.appendColHeader(column, this.table.th, undefined, -1);
    }
    this.table.tBody.appendChild(this.createCol(column));
    this.container!.container.appendChild(this.table.fragment);

    columnObject.table = this.table.table;
  }

  /**
   * Gives the content to the cells whose renderer could not (see `GhostCells`). Call it before the sizes are read,
   * and outside of a batch: the content's own code can run then, and update the grid.
   *
   * Such an update can measure through this table too, so the table is empty meanwhile and gets its state back after.
   *
   * @returns {boolean} `false` when that code destroyed the grid, and there is nothing left to measure.
   */
  fillCells(): boolean {
    const ghostCells = (this.hot as Partial<HotInstance>)._getGhostCells?.();

    if (!ghostCells?.hasRequests()) {
      return true;
    }

    if (!this.injected) {
      this.injectTable();
    }

    const { container, rows, columns, samples, table } = this;
    let hasFailed = true;

    this.container = null;
    this.injected = false;
    this.rows = [];
    this.columns = [];
    this.samples = null;
    this.table = null;

    try {
      ghostCells.fill(columns.map(({ col }) => col as number), rows.map(({ row }) => row as number));
      hasFailed = false;
    } finally {
      this.container = container;
      this.injected = true;
      this.rows = rows;
      this.columns = columns;
      this.samples = samples;
      this.table = table;

      if (hasFailed) {
        this.clean();
      }
    }

    if (this.hot!.isDestroyed) {
      this.clean();

      return false;
    }

    return true;
  }

  /**
   * Get calculated heights.
   *
   * @param {Function} callback Callback which will be fired for each calculated row.
   */
  getHeights(callback: Function) {
    if (!this.injected) {
      this.injectTable();
    }

    arrayEach(this.rows, (row: Record<string, unknown>) => {
      // Use getBoundingClientRect() instead of offsetHeight for sub-pixel precision. The height is
      // handed over snapped to the layout grid and NOT rounded: how a fraction rounds depends on the
      // row (a default-height row and a taller one need different rounding), which the caller knows.
      const { height } = (row.table as HTMLTableElement).getBoundingClientRect();

      callback(row.row, snapToLayoutUnit(height));
    });
  }

  /**
   * Get calculated widths.
   *
   * @param {Function} callback Callback which will be fired for each calculated column.
   */
  getWidths(callback: Function) {
    if (!this.injected) {
      this.injectTable();
    }
    arrayEach(this.columns, (column: Record<string, unknown>) => {
      // In cases when the cell's content produces the width with a decimal point, the width
      // needs to be rounded up to make sure that there will be a space for the cell's content.
      // The `.offsetWidth` always returns the rounded number (floored), so it's not suitable for this case.
      const { width } = (column.table as HTMLTableElement).getBoundingClientRect();

      callback(column.col, Math.ceil(width));
    });
  }

  /**
   * Set the Ghost Table settings to the provided object.
   *
   * @param {object} settings New Ghost Table Settings.
   */
  setSettings(settings: Record<string, unknown>) {
    this.settings = settings;
  }

  /**
   * Set a single setting of the Ghost Table.
   *
   * @param {string} name Setting name.
   * @param {*} value Setting value.
   */
  setSetting(name: string, value: unknown) {
    if (!this.settings) {
      this.settings = { useHeaders: true };
    }

    this.settings[name] = value;
  }

  /**
   * Get the Ghost Table settings.
   *
   * @returns {object|null}
   */
  getSettings() {
    return this.settings;
  }

  /**
   * Get a single Ghost Table setting.
   *
   * @param {string} name The setting name to get.
   * @returns {boolean|null}
   */
  getSetting(name: string) {
    if (this.settings) {
      return this.settings[name];
    }

    return null;

  }

  /**
   * Create colgroup col elements.
   *
   * @param {number} row Visual row index.
   * @returns {DocumentFragment}
   */
  createColGroupsCol(row?: number) {
    const fragment = this.hot!.rootDocument.createDocumentFragment();

    if (this.hot!.hasRowHeaders()) {
      fragment.appendChild(this.createColElement(-1, -1));
    }

    this.samples!.forEach((sample: SampleEntry) => {
      arrayEach(sample.strings, (string: SampleString) => {
        fragment.appendChild(this.createColElement(string.col!, row!, string.block?.colspan));
      });
    });

    return fragment;
  }

  /**
   * Create table row element.
   *
   * @param {number} row Visual row index.
   * @returns {DocumentFragment} Returns created table row elements.
   */
  createRow(row: number) {
    const rootDocument = this.hot!.rootDocument;
    const fragment = rootDocument.createDocumentFragment();
    const th = rootDocument.createElement('th');

    if (this.hot!.hasRowHeaders()) {
      this.hot!.view.appendRowHeader(row, th);

      fragment.appendChild(th);
    }

    this.samples!.forEach((sample: SampleEntry) => {
      arrayEach(sample.strings, (string: SampleString) => {
        // The grid paints a block drawn on a covered cell with the top-left cell's own coordinates and meta
        // (`modifyGetCellCoords`), so the ghost cell is rendered the way the grid renders it.
        const source = string.block ?? { row, col: string.col! };
        const cellProperties = this.hot!.getCellMetaTransient<CellProperties>(source.row, source.col);
        const td = rootDocument.createElement('td');

        // Indicate that this element is created and supported by GhostTable. It can be useful to
        // exclude rendering performance costly logic or exclude logic which doesn't work within a hidden table.
        td.setAttribute('ghost-table', '1');
        this.#renderCell(td, source.row, source.col, string.value, cellProperties);
        fragment.appendChild(td);
      });
    });

    return fragment;
  }

  /**
   * Creates DOM elements for headers and appends them to the THEAD element of the table, fills
   * them with the grid's first-level column header renderer, and builds the column group that
   * sizes them.
   */
  appendColumnHeadersRow() {
    const rootDocument = this.hot!.rootDocument;
    // The headers must sit in a real `<tr>` (`table > thead > tr > th`), mirroring the grid's
    // DOM — the cell styling is scoped with child combinators (#4363), so a `<th>` appended
    // straight into `<thead>` would miss it and measure without padding/borders.
    const headersRow = rootDocument.createElement('tr');
    const columnGroup = rootDocument.createDocumentFragment();
    const sampledColumns = new Set<number>();

    this.samples!.forEach((sample: SampleEntry) => {
      arrayEach(sample.strings, (string: SampleString) => {
        sampledColumns.add(string.col!);
      });
    });

    // The row is filled by the renderer the grid draws its first header level with, not by
    // `appendColHeader()` alone: a plugin's renderer can do more than write the label. The
    // NestedHeaders one spans a group header over its columns (`colspan`) and hides the cells the
    // group covers. Filled with the label alone, a group label was measured inside its first column
    // and a label allowed to wrap made the header row several times taller than the drawn label.
    // For a grid without such a plugin the renderer is `appendColHeader()` itself.
    const [firstLevelRenderer] = this.hot!.view._wt.getSetting('columnHeaders') as
      ((renderedColumnIndex: number, TH: HTMLTableCellElement) => void)[];
    const appendHeader = (column: number) => {
      const th = rootDocument.createElement('th');

      headersRow.appendChild(th);
      columnGroup.appendChild(this.createColElement(column, -1));

      return this.#renderColumnHeader(column, th, firstLevelRenderer);
    };

    if (this.hot!.hasRowHeaders()) {
      appendHeader(-1);
    }

    // The samples can hold a few scattered columns only (AutoRowSize samples the header row by value
    // and skips repeated labels), in the order of their buckets, while a spanned header covers the
    // cells and the `<col>`s that follow it. So the columns go in their visual order, and the columns
    // a header spans are added right after it, as the placeholders the grid draws there, so the header
    // is measured over the width it is drawn at.
    const coveredColumns = new Set<number>();

    Array.from(sampledColumns).sort((a, b) => a - b).forEach((column) => {
      if (coveredColumns.has(column)) {
        return;
      }

      appendHeader(column).forEach((spannedColumn) => {
        coveredColumns.add(spannedColumn);
        appendHeader(spannedColumn);
      });
    });

    this.table!.colGroup.appendChild(columnGroup);
    this.table!.tHead.appendChild(headersRow);
  }

  /**
   * Fills one header cell of the ghost header row and returns the visual indexes of the other
   * columns the renderer spanned it over (an empty array for a header of one column).
   *
   * @param {number} column Visual column index, or `-1` for the corner above the row headers.
   * @param {HTMLTableCellElement} th The header cell to fill.
   * @param {Function} [renderer] The grid's first-level column header renderer.
   * @returns {number[]}
   */
  #renderColumnHeader(
    column: number,
    th: HTMLTableCellElement,
    renderer?: (renderedColumnIndex: number, TH: HTMLTableCellElement) => void
  ): number[] {
    const { columnIndexMapper } = this.hot!;
    const renderedColumn = column >= 0 ? columnIndexMapper.getRenderableFromVisualIndex(column) : null;

    if (!renderer || renderedColumn === null) {
      // The corner above the row headers, and a column that is not rendered (hidden).
      this.hot!.view.appendColHeader(column, th);

      return [];
    }

    renderer(renderedColumn, th);

    const spannedColumns: number[] = [];

    for (let offset = 1; offset < th.colSpan; offset++) {
      const spannedColumn = columnIndexMapper.getVisualFromRenderableIndex(renderedColumn + offset);

      if (spannedColumn !== null) {
        spannedColumns.push(spannedColumn);
      }
    }

    return spannedColumns;
  }

  /**
   * Create table column elements.
   *
   * @param {number} column Visual column index.
   * @returns {DocumentFragment} Returns created column table column elements.
   */
  createCol(column: number) {
    const rootDocument = this.hot!.rootDocument;
    const fragment = rootDocument.createDocumentFragment();

    this.samples!.forEach((sample: SampleEntry) => {
      arrayEach(sample.strings, (string: SampleString) => {
        const row = string.row!;
        const cellProperties = this.hot!.getCellMetaTransient<CellProperties>(row, column);
        const td = rootDocument.createElement('td');
        const tr = rootDocument.createElement('tr');

        // Indicate that this element is created and supported by GhostTable. It can be useful to
        // exclude rendering performance costly logic or exclude logic which doesn't work within a hidden table.
        td.setAttribute('ghost-table', '1');
        this.#renderCell(td, row, column, string.value, cellProperties);
        tr.appendChild(td);
        fragment.appendChild(tr);
      });
    });

    return fragment;
  }

  /**
   * Create the table rows holding the row headers to measure.
   *
   * The row header counterpart of {@link GhostTable#createCol}, and shaped like it: one `<tr>` per
   * sampled row, so the column sizes itself to the widest of them.
   *
   * @param {Function} [renderer] The renderer that fills one header cell. Defaults to the grid's
   *                              own first-level row header renderer.
   * @returns {DocumentFragment} Returns created table row elements.
   */
  createRowHeadersCol(renderer?: (visualRow: number, TH: HTMLTableCellElement) => void) {
    const rootDocument = this.hot!.rootDocument;
    const fragment = rootDocument.createDocumentFragment();
    // Using a source renderer so the measured header carries whatever the renderers and the
    // `afterGetRowHeader` hook put there - the width has to cover the real markup, not just the label.
    const fillHeader = renderer ?? ((visualRow: number, th: HTMLTableCellElement) => {
      this.hot!.view.appendRowHeader(visualRow, th);
    });

    this.samples!.forEach((sample: SampleEntry) => {
      arrayEach(sample.strings, (string: SampleString) => {
        const tr = rootDocument.createElement('tr');
        const th = rootDocument.createElement('th');

        // Indicate that this element is created and supported by GhostTable. It can be useful to
        // exclude rendering performance costly logic or exclude logic which doesn't work within a hidden table.
        th.setAttribute('ghost-table', '1');
        fillHeader(string.row!, th);
        tr.appendChild(th);
        fragment.appendChild(tr);
      });
    });

    return fragment;
  }

  /**
   * Remove table from document and reset internal state.
   */
  clean() {
    this.rows.length = 0;
    (this.rows as Record<number, Record<string, unknown> | undefined>)[-1] = undefined;
    this.columns.length = 0;

    if (this.samples) {
      this.samples.clear();
    }
    this.samples = null;
    this.removeTable();
  }

  /**
   * Inject generated table into document.
   *
   * @param {HTMLElement} [parent=null] The element to which the ghost table is injected.
   */
  injectTable(parent: HTMLElement | null = null) {
    if (!this.injected) {
      (parent || this.hot!.rootElement).appendChild(this.container!.fragment);
      this.injected = true;
    }
  }

  /**
   * Remove table from document.
   */
  removeTable() {
    if (this.injected && this.container!.container.parentNode) {
      this.container!.container.parentNode.removeChild(this.container!.container);
      this.container = null;
      this.injected = false;
    }
  }

  /**
   * Create col element.
   *
   * @param {number} column Visual column index.
   * @param {number} row Visual row index.
   * @param {number} [sampledColspan] The number of columns the sampled value spans, when the cell's own
   * meta cannot say it. A merged block drawn from a cell it covers (its first row or column is hidden) is
   * sampled on that cell, which carries no `colspan` of its own.
   * @returns {HTMLElement}
   */
  createColElement(column: number, row: number, sampledColspan?: number) {
    const col = this.hot!.rootDocument.createElement('col');
    let colspan = 0;

    if (sampledColspan !== undefined) {
      colspan = sampledColspan;

    } else if (row >= 0 && column >= 0) {
      colspan = Number(this.hot!.getCellMetaTransient(row, column).colspan);
    }

    let width = this.hot!.getColWidth(column);

    if (colspan > 1) {
      for (let nextColumn = column + 1; nextColumn < column + colspan; nextColumn++) {
        width += this.hot!.getColWidth(nextColumn);
      }
    }

    col.style.width = `${width}px`;

    return col;
  }

  /**
   * Create table element.
   *
   * @param {string} className The CSS classes to add.
   * @returns {object}
   */
  createTable(className = ''): GhostTableStruct {
    const rootDocument = this.hot!.rootDocument;
    const fragment = rootDocument.createDocumentFragment();
    const table = rootDocument.createElement('table');
    const tHead = rootDocument.createElement('thead');
    const tBody = rootDocument.createElement('tbody');
    const colGroup = rootDocument.createElement('colgroup');
    const tr = rootDocument.createElement('tr');
    const th = rootDocument.createElement('th');

    if (this.isVertical()) {
      table.appendChild(colGroup);
    }
    if (this.isHorizontal()) {
      tr.appendChild(th);
      tHead.appendChild(tr);
      table.style.tableLayout = 'auto';
      table.style.width = 'auto';
    }
    table.appendChild(tHead);

    if (this.isVertical()) {
      tBody.appendChild(tr);
    }
    table.appendChild(tBody);
    addClass(table, className);
    fragment.appendChild(table);

    return { fragment, table, tHead, tBody, colGroup, tr, th };
  }

  /**
   * Create container for tables.
   *
   * @param {string} className The CSS classes to add.
   * @returns {object}
   */
  createContainer(className = ''): GhostContainerStruct {
    const rootDocument = this.hot!.rootDocument;
    const fragment = rootDocument.createDocumentFragment();
    const container = rootDocument.createElement('div');
    const containerClassName = `htGhostTable htAutoSize ${className.trim()}`;

    addClass(container, containerClassName);
    fragment.appendChild(container);

    return { fragment, container };
  }

  /**
   * Renders one sampled cell into the TD that will be measured, through the same `renderCell`
   * contract `TableView.cellRenderer` uses: run the cell's own renderer, run the base renderer
   * when that renderer did not chain it itself, then reset the chaining flag. Calling only the
   * cell renderer here would leave the measured TD without `cellProperties.className` and the
   * other base-renderer classes, so AutoRowSize and AutoColumnSize would measure a cell styled
   * differently from the one the user sees.
   *
   * The sampled value must be rendered verbatim — the AutoRowSize and AutoColumnSize samplers
   * already run `formatCellValue` when building samples. Formatting here again would
   * double-format: a date sample already formatted to `1/1/24` fails the ISO-only
   * `parseToLocalDate` and renders as `#bad-value#`, inflating the measured width.
   *
   * @param {HTMLTableCellElement} td The cell element that will be measured.
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {*} value The sampled cell value, already formatted by the sampler.
   * @param {object} cellProperties The cell meta object.
   */
  #renderCell(
    td: HTMLTableCellElement,
    row: number,
    column: number,
    value: unknown,
    cellProperties: CellProperties
  ) {
    const rendererArgs: Parameters<BaseRenderer> = [
      this.hot!,
      td,
      row,
      column,
      // Resolved so a renderer keeps receiving what it did before `colToProp()` began answering
      // `null` for a column it cannot resolve. An unbound column (`{ data: null }`) has always
      // reached renderers as `null`; `BaseRenderer` declares `string | number`, so the cast keeps
      // that long-standing mismatch here instead of widening the renderer contract in this PR.
      colToPropOrIndex(this.hot!, column) as string | number,
      value,
      cellProperties,
    ];

    renderCell(this.hot!.getCellRenderer(cellProperties), rendererArgs);
  }

  /**
   * Checks if table is raised vertically (checking rows).
   *
   * @returns {boolean}
   */
  isVertical() {
    return !!(this.rows.length && !this.columns.length);
  }

  /**
   * Checks if table is raised horizontally (checking columns).
   *
   * @returns {boolean}
   */
  isHorizontal() {
    return !!(this.columns.length && !this.rows.length);
  }
}

export default GhostTable;
