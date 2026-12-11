import type { HotInstance } from '../../core/types';
import {
  normalizeCoordsIfNeeded,
  getMostTopStartPosition,
  getMostBottomEndPosition,
} from '../utils/utils';
import { GRID_SCOPE, GRID_GROUP, GRID_TAB_NAVIGATION_GROUP } from '../../shortcuts/contexts';
import { hasRenderedCells } from '../../shortcuts/guards';
import { getTabReentryCoords, setTabReentryCoords, setLeftByTab } from '../tabReentry';
import { FOCUS_OWNER_SELECTOR, isInsideFocusOwnerOf } from '../../utils/ui/popup/marker';
import { createTabWrapState } from '../../shortcuts/contexts/commands/tabWrapState';
import { stopImmediatePropagation } from '../../helpers/dom/event';
import { getDeepActiveElement } from '../../helpers/dom/element';
import { getGridTreeElement } from '../../utils/gridTreeElement';
import { FOCUS_SOURCES } from '../constants';
import { refreshFocusCatchers } from '../scopeManager';

/**
 * The keys that take the keyboard from the focused grid root into the grid, at the cell a Tab from above
 * enters on.
 */
const ROOT_ENTRY_KEYS: ReadonlySet<string> = new Set([
  'Tab', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

/**
 * Tells whether an element belongs to the grid's focus scope: the grid's own content and its
 * portal, without the elements that manage their focus themselves.
 *
 * @param {HTMLElement} container The container of the grid's scope.
 * @param {HTMLElement} portal The grid's portal element.
 * @param {HTMLElement} target The element to place.
 * @returns {boolean}
 */
export function isInGridScope(container: HTMLElement, portal: HTMLElement, target: HTMLElement): boolean {
  // First: a popup with its own focus scope may render inside the grid's element.
  if (isInsideFocusOwnerOf(container, target)) {
    return false;
  }

  if (container === target || container.contains(target)) {
    return true;
  }

  if (target.closest(FOCUS_OWNER_SELECTOR) !== null) {
    // A menu of the menu library manages its focus by hand, and a popup with a focus layer has a
    // focus scope of its own: neither is part of the grid's scope, though both render into the
    // portal.
    return false;
  }

  return portal.contains(target);
}

/**
 * @param {Handsontable} hot The Handsontable instance.
 */
export function focusGridScope(hot: HotInstance) {
  const clampCoordsIfNeeded = normalizeCoordsIfNeeded(hot);

  const wrapState = createTabWrapState(hot);
  let isSavingCoordsEnabled = true;
  let isEmptyDataStateActive = false;
  let isTabPressed = false;

  hot.addHook('afterSelection', () => {
    setLeftByTab(hot, false);

    if (isSavingCoordsEnabled) {
      setTabReentryCoords(
        hot,
        hot.getSelectedRangeActive()?.highlight as unknown as Record<string, number> | undefined,
      );
    }
  });
  hot.addHook('afterDeselect', () => {
    setLeftByTab(hot, isTabPressed);
  });
  hot.addHook('afterDocumentKeyDown', () => {
    isTabPressed = false;
  });
  hot.addHook('afterLoadData', () => {
    setTabReentryCoords(hot, undefined);
    setLeftByTab(hot, false);
  });
  hot.addHook('beforeEmptyDataStateShow', () => {
    isEmptyDataStateActive = true;
  });
  hot.addHook('beforeEmptyDataStateHide', () => {
    isEmptyDataStateActive = false;
  });

  const context = hot.getShortcutManager().getContext(GRID_SCOPE);

  context?.addShortcuts([{
    keys: [['Tab'], ['Shift', 'Tab']],
    preventDefault: false,
    stopPropagation: false,
    relativeToGroup: GRID_GROUP,
    group: GRID_TAB_NAVIGATION_GROUP,
    position: 'before',
    callback() {
      const { tabNavigation } = hot.getSettings();

      isTabPressed = true;
      wrapState.start();

      if (hot.getSelectedRangeActive() && !tabNavigation) {
        isSavingCoordsEnabled = false;
      }
    },
  }, {
    keys: [['Tab'], ['Shift', 'Tab']],
    preventDefault: false,
    stopPropagation: false,
    relativeToGroup: GRID_GROUP,
    group: GRID_TAB_NAVIGATION_GROUP,
    callback(event: KeyboardEvent) {
      const { tabNavigation } = hot.getSettings();

      isSavingCoordsEnabled = true;

      if (
        !tabNavigation ||
        !hot.selection.isSelected() ||
        wrapState.leavesGrid()
      ) {
        if (wrapState.isFlippedOffGrid()) {
          const newCoords = event.shiftKey
            ? getMostTopStartPosition(hot) : getMostBottomEndPosition(hot);

          setTabReentryCoords(hot, newCoords as unknown as Record<string, number> | undefined);
        }

        wrapState.reset();
      }
    },
    position: 'after',
  }]);

  const container = hot.rootGridContentElement ?? hot.rootElement;

  /**
   * Whether the grid scope takes the focus: the grid has cells, or headers the keyboard can reach.
   *
   * @returns {boolean}
   */
  const isScopeEnabled = () => {
    const { navigableHeaders } = hot.getSettings();

    if (
      (isEmptyDataStateActive || !navigableHeaders) &&
      // Deliberately NOT `!hasRenderedCells()`: this asks whether BOTH counts are exactly zero, which
      // is narrower - the negation would also be true with one axis drawn and the other empty.
      hot.countRenderedRows() === 0 && hot.countRenderedCols() === 0 &&
      hot.countRowHeaders() > 0 && hot.countColHeaders() > 0
    ) {
      // When the corner is only rendered, and the EmptyDataState is active, deactivate the scope.
      return false;
    }

    return !!(
      (!navigableHeaders && hasRenderedCells(hot)) ||
      (navigableHeaders && (hot.countRowHeaders() > 0 || hot.countColHeaders() > 0))
    );
  };

  const entryElement = getGridTreeElement(hot);

  /**
   * Takes the keyboard from the grid's `treegrid` element (the tables' wrapper inside the root element,
   * the Tab entry from above) into the grid. That element holds the focus, with no
   * cell selected, after a focus that no Tab key press brought (assistive technology that moves the
   * keyboard focus with its own cursor, a script calling `focus()`). Tab, Enter and the arrow keys then
   * enter the grid the way a Tab from above does; Shift+Tab is left to the browser and goes to the
   * control before the grid. A key is taken only when the entry moved the focus to a cell: when it did
   * not (`modifyFocusOnTabNavigation` returned `false`), the key keeps its default, so Tab goes on to the
   * next control and the element never holds the keyboard.
   *
   * @param {KeyboardEvent} event The `keydown` event.
   */
  const onRootKeyDown = (event: KeyboardEvent) => {
    if (
      event.target !== entryElement ||
      !ROOT_ENTRY_KEYS.has(event.key) ||
      event.shiftKey || event.ctrlKey || event.altKey || event.metaKey ||
      event.isComposing ||
      !isScopeEnabled()
    ) {
      return;
    }

    hot.getFocusScopeManager().activateScope(GRID_SCOPE, FOCUS_SOURCES.TAB_FROM_ABOVE);

    if (getDeepActiveElement(hot.rootDocument) === entryElement) {
      return;
    }

    event.preventDefault();
    stopImmediatePropagation(event);
    refreshFocusCatchers(hot);
  };

  entryElement.addEventListener('keydown', onRootKeyDown);
  hot.addHookOnce('afterDestroy', () => {
    entryElement.removeEventListener('keydown', onRootKeyDown);
  });

  hot.getFocusScopeManager().registerScope('grid', container, {
    contains: (target: HTMLElement) => isInGridScope(container, hot.rootPortalElement, target),
    runOnlyIf: isScopeEnabled,
    onActivate: (focusSource: string) => {
      if (focusSource === 'tab_from_above') {
        const mostTopStartCoords = clampCoordsIfNeeded(getTabReentryCoords(hot))
          ?? getMostTopStartPosition(hot);

        if (mostTopStartCoords) {
          const result = hot.runHooks('modifyFocusOnTabNavigation', 'from_above', mostTopStartCoords);
          const { row: topRow, col: topCol } = mostTopStartCoords;

          if (result !== false && topRow !== null && topCol !== null) {
            hot.selectCell(topRow, topCol);
            hot.getFocusManager().focusOnHighlightedCell();
          }
        }
      } else if (focusSource === 'tab_from_below') {
        const mostBottomEndCoords = clampCoordsIfNeeded(getTabReentryCoords(hot))
          ?? getMostBottomEndPosition(hot);

        if (mostBottomEndCoords) {
          const result = hot.runHooks('modifyFocusOnTabNavigation', 'from_below', mostBottomEndCoords);
          const { row: bottomRow, col: bottomCol } = mostBottomEndCoords;

          if (result !== false && bottomRow !== null && bottomCol !== null) {
            hot.selectCell(bottomRow, bottomCol);
          }
        }
      }
    },
  });
}
