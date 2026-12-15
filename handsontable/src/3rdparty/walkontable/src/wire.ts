/**
 * Composition root for the Walkontable rendering engine.
 *
 * `buildContext()` assembles the single `EngineContext` — the stable references (settings, DOM
 * window, geometry-read port) plus every late-bound and cyclic dependency, each defined ONCE as a
 * lazy thunk. Modules never receive this object directly; their narrow dependency sets are assembled
 * from it at their construction sites (today inline in `core/_base.ts` and `core/core.ts`; later via
 * per-slice `createXxxDeps(ctx)` factories). Centralizing the thunks here removes the duplication
 * where `getWtTable`/`getWtViewport`/`getTopOverlay`/`isDrawn` were re-declared in `ScrollDeps`,
 * `ViewportDeps`, and `TableDeps` separately.
 *
 * Behavior note: the thunks resolve `wtTable`/`wtViewport`/`wtOverlays` at call time, exactly when
 * the former DAO getters resolved them — so construction order and freshness are unchanged. Per the
 * refactor rules, the context exposes the STABLE owners (`getWtViewport()`), never the volatile
 * per-draw calculators; the row/column range-query mixins read the current calculator off the owner.
 */
import type { WalkontableInstance } from './types';
import type { default as Settings } from './settings';
import type { default as Table } from './table/baseTable';
import type { default as Viewport } from './viewport/viewport';
import type { default as Overlays } from './overlay/overlays';
import type { SelectionManager } from './selection/manager';
import type { Overlay } from './overlay/regions/_base';
import type { TopOverlay } from './overlay/regions/topOverlay';
import type { InlineEndOverlay } from './overlay/regions/inlineEndOverlay';
import type { GeometryReader } from './domMeasure/geometryReader';
import { RowScrollScale } from './overlay/scroll/rowScrollScale';
import type { RowSizeSource, ColumnSizeSource } from './axisSizing/axisSizeSource';
import { DefaultRowSizeSource, DefaultColumnSizeSource } from './axisSizing/defaultSizeSource';
import type { default as EventManager } from '../../../eventManager';

/**
 * The engine composition context — the single source of truth for the engine's stable references and
 * its late-bound dependency thunks. Consumed only by the composition root and the per-module
 * dependency assembly; it is not passed to modules as-is.
 */
export interface EngineContext {
  wot: WalkontableInstance;
  wtSettings: Settings;
  // The DOM roots, flattened (there is no `domBindings` bag). `rootElement` is intentionally omitted:
  // it is assigned later by TableView and is never read inside the engine.
  rootDocument: Document;
  rootWindow: Window & typeof globalThis;
  rootTable: HTMLTableElement;
  geometryReader: GeometryReader;
  // The sizing ports — the seam between the engine and whoever supplies row heights / column widths.
  // Stateless pass-through wrappers over `wtSettings`, so master and each clone get their own; no
  // shared instance is required (unlike `geometryReader`, which is shared for its future per-draw cache).
  rowSizeSource: RowSizeSource;
  columnSizeSource: ColumnSizeSource;
  // Maps the vertical scroll offset onto the rows once they are taller than one element can be. The
  // master's is the one in use: the hider writer sets it and the overlays read it, so they share it.
  rowScrollScale: RowScrollScale;
  /**
   * Creates a fresh `EventManager` bound to the instance. Each module gets its own manager (matching
   * the previous `this.eventManager` getter), so the factory calls this once and stores the result —
   * it must not store the function and call it repeatedly.
   */
  makeEventManager: () => EventManager;
  /**
   * Resolves the facade for this instance. Per-instance (master and each clone differ), so it is a
   * thunk resolved at call time, never computed once and shared.
   */
  getFacade: () => Function;
  isDrawn: () => boolean;
  setDrawn: (value: boolean) => void;
  getWtTable: () => Table;
  getWtViewport: () => Viewport;
  getWtOverlays: () => Overlays;
  getWtEvent: () => WalkontableInstance['wtEvent'];
  getSelectionManager: () => SelectionManager;
  getCloneSource: () => WalkontableInstance;
  getParentTableOffset: () => { top: number; left: number } | number;
  getColumnHeaders: () => Function[];
  getRowHeaders: () => Function[];
  getTopOverlay: () => TopOverlay;
  getInlineStartOverlay: () => Overlay;
  getInlineEndOverlay: () => InlineEndOverlay;
  getBottomOverlay: () => Overlay;
}

/**
 * Builds the engine composition context for a Walkontable instance (master or clone).
 *
 * Stable references (settings, window, geometry reader) are read once, up front. Everything the
 * engine creates later — the table, viewport, overlays, selection manager, and (for clones) the
 * clone source — is exposed as a thunk resolved at call time, so it stays fresh and the construction
 * order is unchanged.
 *
 * @param {WalkontableInstance} wot The Walkontable instance the context belongs to.
 * @returns {EngineContext}
 */
export function buildContext(wot: WalkontableInstance): EngineContext {
  return {
    wot,
    wtSettings: wot.wtSettings,
    rootDocument: wot.domBindings.rootDocument,
    rootWindow: wot.domBindings.rootWindow,
    rootTable: wot.domBindings.rootTable,
    geometryReader: wot.domBindings.geometryReader,
    rowSizeSource: new DefaultRowSizeSource(wot.wtSettings),
    columnSizeSource: new DefaultColumnSizeSource(wot.wtSettings),
    rowScrollScale: new RowScrollScale(),
    makeEventManager: () => wot.eventManager,
    getFacade: () => wot.wtSettings.getSetting<Function>('facade', wot),
    isDrawn: () => wot.drawn,
    setDrawn: (value: boolean) => {
      wot.drawn = value;
    },
    getWtTable: () => wot.wtTable,
    getWtViewport: () => wot.wtViewport,
    getWtOverlays: () => wot.wtOverlays,
    getWtEvent: () => wot.wtEvent,
    getSelectionManager: () => wot.selectionManager,
    getCloneSource: () => wot.cloneSource,
    getParentTableOffset: () => wot.cloneSource.wtTable.tableOffset,
    getColumnHeaders: () => wot.wtSettings.getSetting<Function[]>('columnHeaders'),
    getRowHeaders: () => wot.wtSettings.getSetting<Function[]>('rowHeaders'),
    getTopOverlay: () => wot.wtOverlays.topOverlay,
    getInlineStartOverlay: () => wot.wtOverlays.inlineStartOverlay,
    getInlineEndOverlay: () => wot.wtOverlays.inlineEndOverlay,
    getBottomOverlay: () => wot.wtOverlays.bottomOverlay,
  };
}
