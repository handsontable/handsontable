import { isObject } from '../../helpers/object';
import { isRightClick } from '../../helpers/dom/event';
import { eventTargetEl, isBottomMostColumnHeader } from '../../helpers/dom/element';
import { isEmpty } from '../../helpers/mixed';
import { parseToLocalDate, parseToLocalTime, parseToLocalDateTime } from '../../helpers/dateTime';
import { DO_NOT_SWAP, FIRST_BEFORE_SECOND, FIRST_AFTER_SECOND } from './sortService';
import { warn, warnAboutGridLevelOptionInColumns } from '../../helpers/console';
import { toSingleLine } from '../../helpers/templateLiteralTag';

export const ASC_SORT_STATE = 'asc';
export const DESC_SORT_STATE = 'desc';
export const HEADER_SPAN_CLASS = 'colHeader';

/**
 * Get if column state is valid.
 *
 * @param {number} columnState Particular column state.
 * @returns {boolean}
 */
function isValidColumnState(columnState: unknown): columnState is { column: number; sortOrder: string } {
  if (isObject(columnState) === false) {
    return false;
  }

  const { column, sortOrder } = columnState as { column: unknown; sortOrder: unknown };

  return Number.isInteger(column) && [ASC_SORT_STATE, DESC_SORT_STATE].includes(sortOrder as string);
}

/**
 * Get if all sorted columns states are valid.
 *
 * @param {Array} sortStates The sort state collection.
 * @returns {boolean}
 */
export function areValidSortStates(sortStates: unknown[]) {
  if (sortStates.some((columnState: unknown) => isValidColumnState(columnState) === false)) {
    return false;
  }

  const validStates = sortStates.filter(isValidColumnState);
  const sortedColumns = validStates.map(state => state.column);

  // Indexes occurs only once.
  return new Set(sortedColumns).size === sortedColumns.length;
}

/**
 * Get next sort order for particular column. The order sequence looks as follows: 'asc' -> 'desc' -> undefined -> 'asc'.
 *
 * @param {string|undefined} sortOrder Sort order (`asc` for ascending, `desc` for descending and undefined for not sorted).
 * @returns {string|undefined} Next sort order (`asc` for ascending, `desc` for descending and undefined for not sorted).
 */
export function getNextSortOrder(sortOrder?: string) {
  if (sortOrder === DESC_SORT_STATE) {
    return;

  } else if (sortOrder === ASC_SORT_STATE) {
    return DESC_SORT_STATE;
  }

  return ASC_SORT_STATE;
}

/**
 * Get `span` DOM element inside `th` DOM element.
 *
 * @param {Element} TH Th HTML element.
 * @returns {Element | null}
 */
export function getHeaderSpanElement(TH: HTMLTableCellElement): HTMLElement | null {
  const headerSpanElement = TH.querySelector<HTMLElement>(`.${HEADER_SPAN_CLASS}`);

  return headerSpanElement;
}

/**
 *
 * Get if handled header is first level column header.
 *
 * @param {number} column Visual column index.
 * @param {Element} TH Th HTML element.
 * @returns {boolean}
 */
export function isFirstLevelColumnHeader(column: number, TH: HTMLTableCellElement) {
  if (column < 0) {
    return false;
  }

  return isBottomMostColumnHeader(TH);
}

/**
 *  Get if header was clicked properly. Click on column header and NOT done by right click return `true`.
 *
 * @param {number} row Visual row index.
 * @param {number} column Visual column index.
 * @param {Event} clickEvent Click event.
 * @returns {boolean}
 */
export function wasHeaderClickedProperly(row: number, column: number, clickEvent: Event) {
  if (column < 0 || row >= 0 || isRightClick(clickEvent)) {
    return false;
  }

  if (row === -1) {
    return true;
  }

  const targetHeader = typeof eventTargetEl(clickEvent)?.closest === 'function'
    ? eventTargetEl(clickEvent)!.closest('th')
    : null;

  return targetHeader !== null && isBottomMostColumnHeader(targetHeader);
}

/**
 * Creates a date/time sorting compare function around the given parse function.
 *
 * Parse results are memoized per sort run as epoch milliseconds (or `null` for unparsable input).
 * The compare function is created once per sort run, so each distinct cell value pays the
 * regex-and-`Date` parsing once instead of on every comparison (~2*log(n) times per row in a sort).
 *
 * @param {Function} parseValue Converts a raw cell value to a `Date` or `null` when unparsable.
 * @param {string} sortOrder Sort order (`asc` for ascending, `desc` for descending).
 * @param {object} columnPluginSettings Plugin settings for the column.
 * @returns {Function} The compare function.
 */
function createParsingCompareFunction(
  parseValue: (value: unknown) => Date | null,
  sortOrder: string,
  columnPluginSettings: Record<string, unknown>
): (value: unknown, nextValue: unknown) => number {
  const parseCache = new Map<unknown, number | null>();

  const getParsedTime = (value: unknown): number | null => {
    let parsedTime = parseCache.get(value);

    if (parsedTime === undefined) {
      parsedTime = parseValue(value)?.getTime() ?? null;
      parseCache.set(value, parsedTime);
    }

    return parsedTime;
  };

  return function(value: unknown, nextValue: unknown) {
    const { sortEmptyCells } = columnPluginSettings;

    if (value === nextValue) {
      return DO_NOT_SWAP;
    }

    if (isEmpty(value)) {
      if (isEmpty(nextValue)) {
        return DO_NOT_SWAP;
      }

      // Just fist value is empty and `sortEmptyCells` option was set
      if (sortEmptyCells) {
        return sortOrder === 'asc' ? FIRST_BEFORE_SECOND : FIRST_AFTER_SECOND;
      }

      return FIRST_AFTER_SECOND;
    }

    if (isEmpty(nextValue)) {
      // Just second value is empty and `sortEmptyCells` option was set
      if (sortEmptyCells) {
        return sortOrder === 'asc' ? FIRST_AFTER_SECOND : FIRST_BEFORE_SECOND;
      }

      return FIRST_BEFORE_SECOND;
    }

    const firstTime = getParsedTime(value);
    const nextTime = getParsedTime(nextValue);

    if (firstTime === null) {
      return FIRST_AFTER_SECOND;
    }

    if (nextTime === null) {
      return FIRST_BEFORE_SECOND;
    }

    if (nextTime > firstTime) {
      return sortOrder === 'asc' ? FIRST_BEFORE_SECOND : FIRST_AFTER_SECOND;
    }

    if (nextTime < firstTime) {
      return sortOrder === 'asc' ? FIRST_AFTER_SECOND : FIRST_BEFORE_SECOND;
    }

    return DO_NOT_SWAP;
  };
}

/**
 * Creates intl-date sorting compare function.
 *
 * @param {string} sortOrder Sort order (`asc` for ascending, `desc` for descending).
 * @param {object} columnPluginSettings Plugin settings for the column.
 * @returns {Function} The compare function.
 */
export function createIntlDateCompareFunction(
  sortOrder: string,
  columnPluginSettings: Record<string, unknown>
): (value: unknown, nextValue: unknown) => number {
  return createParsingCompareFunction(parseToLocalDate, sortOrder, columnPluginSettings);
}

/**
 * Creates intl-time sorting compare function.
 *
 * @param {string} sortOrder Sort order (`asc` for ascending, `desc` for descending).
 * @param {object} columnPluginSettings Plugin settings for the column.
 * @returns {Function} The compare function.
 */
export function createIntlTimeCompareFunction(
  sortOrder: string,
  columnPluginSettings: Record<string, unknown>
): (value: unknown, nextValue: unknown) => number {
  return createParsingCompareFunction(parseToLocalTime, sortOrder, columnPluginSettings);
}

/**
 * Creates a date-time sorting compare function.
 *
 * @param {string} sortOrder Sort order (`asc` for ascending, `desc` for descending).
 * @param {object} columnPluginSettings Plugin settings for the column.
 * @returns {Function} The compare function.
 */
export function createDateTimeCompareFunction(
  sortOrder: string,
  columnPluginSettings: Record<string, unknown>
): (value: unknown, nextValue: unknown) => number {
  return createParsingCompareFunction(parseToLocalDateTime, sortOrder, columnPluginSettings);
}

/**
 * Warn users about problems when using `columnSorting` and `multiColumnSorting` plugins simultaneously.
 *
 * @param {string} workingPlugin The plugin that will work.
 * @param {string} disabledPlugin The plugin that will remain disabled.
 */
export function warnAboutPluginsConflict(workingPlugin: string, disabledPlugin: string) {
  warn(toSingleLine`Plugins \`columnSorting\` and \`multiColumnSorting\` should not be enabled simultaneously.\x20
    Only \`${workingPlugin}\` will work. The \`${disabledPlugin}\` plugin will remain disabled.`);
}

/**
 * Warn that `sortFixedRows` was set inside `columns` and has no effect there.
 *
 * The plugin's other sub-options do resolve per column, so a user who has learned that is likely to
 * try this one the same way and get no feedback at all. Printed once per grid: the column config is
 * resolved again on every column meta cache rebuild.
 *
 * @param {object} scope The per-instance object the "warn once" state is bound to.
 * @param {string} pluginKey The plugin the option was written under.
 */
export function warnAboutPerColumnSortFixedRows(scope: object, pluginKey: string) {
  warnAboutGridLevelOptionInColumns(scope, `${pluginKey}.sortFixedRows`, toSingleLine`It is a grid-level\x20
    option, because \`fixedRowsTop\` and \`fixedRowsBottom\` pin rows for the whole table. Move it to\x20
    the grid-level \`${pluginKey}\` settings.`);
}

/**
 * Puts the kept rows back at the positions they hold on screen, with the other rows in sorted order around
 * them. A sort never moves a row a value overlay keeps in place (the rows inserted during a PendingChanges
 * session, `Core#_getRowsKeptInPlace()`). One pass over each sequence, whatever the number of kept rows.
 *
 * @param {number[]} sorted The new row sequence, kept rows included somewhere.
 * @param {number[]} onScreen The sequence before this sort.
 * @param {Set<number>} kept The physical rows to keep.
 * @returns {number[]} A new sequence, or `sorted` itself when no kept row is on screen.
 */
export function keepRowsInPlace(sorted: number[], onScreen: number[], kept: ReadonlySet<number>): number[] {
  const result: number[] = [];
  const placed = new Set<number>();

  // The kept rows take their slots first.
  for (let position = 0; position < onScreen.length && position < sorted.length; position++) {
    const physicalRow = onScreen[position];

    if (kept.has(physicalRow)) {
      result[position] = physicalRow;
      placed.add(physicalRow);
    }
  }

  if (placed.size === 0) {
    return sorted;
  }

  let position = 0;

  // The other rows fill the free slots in sorted order.
  for (let i = 0; i < sorted.length; i++) {
    const physicalRow = sorted[i];

    if (!placed.has(physicalRow)) {
      while (result[position] !== undefined) {
        position += 1;
      }

      result[position] = physicalRow;
      position += 1;
    }
  }

  return result;
}
