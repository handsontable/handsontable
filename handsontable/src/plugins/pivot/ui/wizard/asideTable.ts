/**
 * One header cell of the aside's table. An empty label in the top left corner renders as an empty `td`.
 */
export interface AsideHeaderCell {
  label: string;
  colspan: number;
  rowspan?: number;
}

/**
 * The table the aside shows: the sketch (steps 1–2, empty value cells) and the small preview (steps 3–4,
 * numbers) share it, so moving from step 2 to step 3 only fills the cells.
 */
export interface AsideTable {
  /**
   * The table's own class (`ht-pivot-wizard__sketch`, `ht-pivot-wizard__small-preview`); the scroll wrapper gets
   * `<className>-scroll` and the "…" row `<className>-more`.
   */
  className: string;
  headers: AsideHeaderCell[][];
  /**
   * Body rows: the row label first, then the value cells (empty in the sketch).
   */
  rows: { cells: string[]; level: number; kind?: string }[];
  /**
   * Adds a "…" row under the body (rows were cut).
   */
  moreRows?: boolean;
}

const MORE = '…';

/**
 * The aside's table shows at most this many data columns (sketch and small preview alike), with no
 * marker for the columns left out.
 */
export const ASIDE_COLUMNS = 3;

/**
 * Cuts header rows to their first `keep` columns by position (a cell spanning header rows takes its
 * slots below it), so a group header over the cut keeps only its visible span. The corner (position 0)
 * becomes one empty cell spanning every header row.
 */
export function cutHeaders(headers: AsideHeaderCell[][], keep: number): AsideHeaderCell[][] {
  const occupied = headers.map(() => new Set<number>());

  return headers.map((level, depth) => {
    const cells: AsideHeaderCell[] = [];
    let position = 0;

    for (const cell of level) {
      while (occupied[depth]?.has(position)) {
        position += 1;
      }

      const start = position;
      const end = start + cell.colspan;

      for (let below = 1; below < (cell.rowspan ?? 1); below += 1) {
        for (let p = start; p < end; p += 1) {
          occupied[depth + below]?.add(p);
        }
      }

      position = end;

      if (start === 0) {
        if (depth === 0) {
          cells.push({ label: '', colspan: 1, ...(headers.length > 1 ? { rowspan: headers.length } : {}) });
        }
      } else if (start < keep) {
        cells.push({ ...cell, colspan: Math.min(end, keep) - start });
      }
    }

    return cells;
  });
}

/**
 * Builds one header cell; the corner is an empty `td`.
 *
 * @param {Document} doc The document.
 * @param {AsideHeaderCell} cell The cell.
 * @param {boolean} corner Whether the cell is the empty top left corner.
 * @returns {HTMLTableCellElement}
 */
function headerCell(doc: Document, cell: AsideHeaderCell, corner: boolean): HTMLTableCellElement {
  const th = doc.createElement(corner ? 'td' : 'th');

  if (!corner) {
    th.scope = 'col';
  }

  th.textContent = cell.label;
  th.colSpan = cell.colspan;

  if (cell.rowspan && cell.rowspan > 1) {
    th.rowSpan = cell.rowspan;
  }

  return th;
}

/**
 * Builds one body row: the row label (`th`, with its level) and the value cells.
 *
 * @param {Document} doc The document.
 * @param {object} row The row.
 * @returns {HTMLTableRowElement}
 */
function bodyRow(doc: Document, row: AsideTable['rows'][number]): HTMLTableRowElement {
  const tr = doc.createElement('tr');

  if (row.kind) {
    tr.dataset.kind = row.kind;
  }

  row.cells.forEach((value, index) => {
    const cell = doc.createElement(index === 0 ? 'th' : 'td');

    cell.textContent = value;

    if (index === 0) {
      cell.scope = 'row';
      cell.style.setProperty('--ht-pivot-wizard-level', String(row.level));
    }

    tr.appendChild(cell);
  });

  return tr;
}

/**
 * Renders the aside's table into `root`, inside a wrapper that scrolls sideways only as a last resort.
 * Row labels carry `--ht-pivot-wizard-level` for the indent.
 *
 * @param {HTMLElement} root The element to fill.
 * @param {AsideTable} spec The table.
 */
export function renderAsideTable(root: HTMLElement, spec: AsideTable): void {
  const doc = root.ownerDocument;
  const scroll = doc.createElement('div');
  const table = doc.createElement('table');
  const thead = doc.createElement('thead');
  const tbody = doc.createElement('tbody');

  scroll.className = `ht-pivot-wizard__table-scroll ${spec.className}-scroll`;
  table.className = `ht-pivot-wizard__table ${spec.className}`;

  spec.headers.forEach((level, depth) => {
    const tr = doc.createElement('tr');

    level.forEach((cell, index) => {
      tr.appendChild(headerCell(doc, cell, depth === 0 && index === 0 && cell.label === ''));
    });

    thead.appendChild(tr);
  });

  spec.rows.forEach(row => tbody.appendChild(bodyRow(doc, row)));

  if (spec.moreRows) {
    const tr = doc.createElement('tr');
    const cell = doc.createElement('td');

    tr.className = `ht-pivot-wizard__table-more ${spec.className}-more`;
    cell.colSpan = spec.rows[0]?.cells.length ?? 1;
    cell.textContent = MORE;
    tr.appendChild(cell);
    tbody.appendChild(tr);
  }

  if (spec.headers.length > 0) {
    table.appendChild(thead);
  }

  table.appendChild(tbody);
  scroll.appendChild(table);
  root.replaceChildren(scroll);
}

/**
 * Renders `hint` into `root` in place of a table.
 */
export function renderAsideHint(root: HTMLElement, hint: string): void {
  const text = root.ownerDocument.createElement('p');

  text.className = 'ht-pivot-wizard__hint';
  text.textContent = hint;
  root.replaceChildren(text);
}
