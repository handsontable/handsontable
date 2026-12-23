import React, { Component, ComponentType, ReactNode, ReactPortal, Suspense } from 'react';
import { createPortal, flushSync } from 'react-dom';
import Handsontable from 'handsontable/base';
import { HotRendererProps } from './types';
import { areEquivalentSettingsValue, copySettingsValue } from './helpers';
import { RenderersPortalManagerRef } from './renderersPortalManager';

/**
 * How many measured cells keep a copy of their content. A grid that measures more cells than this in one render
 * mounts the components over the limit again in the next one, so it is well above the cells a large screen shows.
 */
const SNAPSHOTS_LIMIT = 10000;

/**
 * The part of the core `GhostCells` object the wrapper uses.
 */
interface CoreGhostCells {
  setFiller(filler: { hasRequests(): boolean, commit(): boolean, discard(): void, invalidate(): void }): void;
  remeasureAll(): void;
}

interface GhostCellRequest {
  key: string;
  Renderer: ComponentType<HotRendererProps>;
  props: HotRendererProps;
  container: HTMLElement;
}

interface GhostCellSnapshot {
  Renderer: ComponentType<HotRendererProps>;
  value: unknown;
  container: HTMLElement;
}

interface CommittedContent {
  Renderer: ComponentType<HotRendererProps>;
  value: unknown;
  html: string;
}

interface MeasuredContentProps {
  onMount: () => void;
  onIncomplete: () => void;
  children: ReactNode;
}

/**
 * Reports that React rendered a measured component, and keeps its error away from the application. The cell on
 * screen, if there is one, still reports its own error.
 */
class MeasuredContent extends Component<MeasuredContentProps, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidMount() {
    this.props.onMount();
  }

  componentDidCatch() {
    this.props.onIncomplete();
  }

  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

/**
 * The fallback of a measured component that suspends. It reports that the content is not the final one.
 */
class IncompleteContent extends Component<{ onIncomplete: () => void }> {
  componentDidMount() {
    this.props.onIncomplete();
  }

  render(): ReactNode {
    return null;
  }
}

/**
 * Puts the content of component-based renderers into the cells that `AutoColumnSize` and `AutoRowSize` measure.
 *
 * Core calls a renderer synchronously, mostly while React runs an effect of the wrapper, and React commits nothing
 * then. So a measured cell gets a copy of what its component rendered the last time, or, without one, the plain
 * value and a request. Core calls `commit()` when React can render the requests, and measures the cells after.
 */
export class GhostCells {
  private readonly snapshots = new Map<string, GhostCellSnapshot>();
  private requests: GhostCellRequest[] = [];
  private readonly committedContent = new WeakMap<HTMLElement, CommittedContent>();
  private nextPortalKey = 0;

  constructor(
    private hot: Handsontable,
    private coreGhostCells: CoreGhostCells,
    private setPortals: RenderersPortalManagerRef
  ) {
    coreGhostCells.setFiller(this);
  }

  /**
   * Fills a measured cell from the last known content, and requests the content when there is none.
   *
   * @param {HTMLTableCellElement} TD The measured cell.
   * @param {ComponentType} Renderer The renderer component.
   * @param {object} props The props of the component.
   */
  render(TD: HTMLTableCellElement, Renderer: ComponentType<HotRendererProps>, props: HotRendererProps): void {
    const { row, col, value } = props;
    const key = `${this.hot.toPhysicalRow(row)}-${this.hot.toPhysicalColumn(col)}`;
    const snapshot = this.snapshots.get(key);
    const isSameRenderer = !!snapshot && snapshot.Renderer === Renderer;

    while (TD.firstChild) {
      TD.firstChild.remove();
    }

    if (snapshot && isSameRenderer && areEquivalentSettingsValue(snapshot.value, value)) {
      this.storeSnapshot(key, snapshot);
      TD.appendChild(snapshot.container.cloneNode(true));

      return;
    }

    let container: HTMLElement;

    if (snapshot && isSameRenderer) {
      // The content of the previous value is closer to the final size than the plain value.
      container = snapshot.container.cloneNode(true) as HTMLElement;
    } else {
      container = TD.ownerDocument.createElement('div');
      container.textContent = ['string', 'number'].includes(typeof value) ? String(value) : '';
    }

    TD.appendChild(container);
    this.requests.push({ key, Renderer, props, container });
  }

  /**
   * Tells whether a measured cell waits for its content.
   *
   * @returns {boolean}
   */
  hasRequests(): boolean {
    return this.requests.length > 0;
  }

  /**
   * Forgets the requests. The cells keep their provisional content.
   */
  discard(): void {
    this.requests = [];
  }

  /**
   * Renders the requested components into their cells, and keeps a copy of what they rendered. The components
   * unmount in a microtask, after core has read the sizes and before the browser paints.
   *
   * @returns {boolean} `false` when React rendered nothing, which it does while it runs an effect.
   */
  commit(): boolean {
    const requests = this.requests;
    const provisionalContents = requests.map(({ container }) => Array.from(container.childNodes));
    const incomplete = new Set<GhostCellRequest>();

    let isCommitted = false;

    this.requests = [];

    if (requests.length === 0) {
      return true;
    }

    const form = this.wrapInForm(requests[0].container);

    // Scheduled first, so it also runs when another component of the application throws below.
    queueMicrotask(() => {
      flushSync(() => this.setPortals([]));
      form?.remove();
    });

    requests.forEach(({ container }) => {
      container.textContent = '';
    });

    flushSync(() => this.setPortals(requests.map(request => this.createPortal(request, incomplete, () => {
      isCommitted = true;
    }))));

    if (!isCommitted) {
      requests.forEach(({ container }, index) => {
        provisionalContents[index].forEach(node => container.appendChild(node));
      });

      return false;
    }

    requests.forEach((request, index) => {
      const { key, Renderer, props, container } = request;

      if (incomplete.has(request)) {
        // React owns the container until the component unmounts, so the plain value goes next to it.
        const provisionalContent = container.ownerDocument.createElement('div');

        provisionalContents[index].forEach(node => provisionalContent.appendChild(node));
        container.parentNode?.appendChild(provisionalContent);
      } else {
        this.storeSnapshot(key, {
          Renderer,
          // A copy, so an object the application changed in place is not taken for the same value.
          value: copySettingsValue(props.value),
          container: this.copyContent(container),
        });
      }
    });

    return true;
  }

  /**
   * Drops every copy, so that the next measurement renders the components again.
   */
  invalidate(): void {
    this.snapshots.clear();
  }

  /**
   * Compares the content of a cell on screen with the content it had after the previous commit. A component can
   * render the same value in another way after a change of its context or of the cell meta.
   *
   * A component mounted again is not compared: `useId()` gives it other ids.
   *
   * @param {HTMLElement} container The container of the cell's component.
   * @param {ComponentType} Renderer The renderer component.
   * @param {*} value The value of the cell.
   * @returns {boolean} `true` when the content changed.
   */
  trackContent(container: HTMLElement, Renderer: ComponentType<HotRendererProps>, value: unknown): boolean {
    const previous = this.committedContent.get(container);
    const html = container.innerHTML;

    this.committedContent.set(container, { Renderer, value, html });

    return !!previous && previous.Renderer === Renderer && Object.is(previous.value, value) && previous.html !== html;
  }

  /**
   * Tells whether a plugin that measures cells is enabled.
   *
   * @returns {boolean}
   */
  isMeasuring(): boolean {
    return !this.hot.isDestroyed && ['autoColumnSize', 'autoRowSize'].some(
      name => this.hot.getPlugin(name as 'autoColumnSize')?.enabled
    );
  }

  /**
   * Drops every copy and measures the grid again.
   */
  remeasure(): void {
    this.invalidate();
    this.coreGhostCells.remeasureAll();
  }

  private createPortal(
    request: GhostCellRequest,
    incomplete: Set<GhostCellRequest>,
    onMount: () => void
  ): ReactPortal {
    const { Renderer, props, container } = request;
    const onIncomplete = () => {
      incomplete.add(request);
    };

    this.nextPortalKey += 1;

    return createPortal(
      <MeasuredContent onMount={onMount} onIncomplete={onIncomplete}>
        <Suspense fallback={<IncompleteContent onIncomplete={onIncomplete}/>}>
          <Renderer {...props}/>
        </Suspense>
      </MeasuredContent>,
      container,
      `ghost-${this.nextPortalKey}`
    );
  }

  /**
   * Puts the table of the measured cells in a form of its own until the components unmount. A radio button is in one
   * group with the buttons of its form that share its name, so without it the measured ones clear the choice of the
   * cell on screen. One form holds all the cells: a form in each cell made the browser spend seconds on inserting them.
   *
   * @param {HTMLElement} container The container of a measured cell.
   * @returns {HTMLFormElement | null}
   */
  private wrapInForm(container: HTMLElement): HTMLFormElement | null {
    const ghostTable = container.closest('.htGhostTable');

    if (!ghostTable?.parentNode) {
      return null;
    }

    const form = container.ownerDocument.createElement('form');

    form.style.display = 'contents';
    ghostTable.parentNode.insertBefore(form, ghostTable);
    form.appendChild(ghostTable);

    return form;
  }

  /**
   * Copies the content of a container without the attributes that have to be unique in the document.
   *
   * @param {HTMLElement} container The container to copy.
   * @returns {HTMLElement}
   */
  private copyContent(container: HTMLElement): HTMLElement {
    const copy = container.cloneNode(true) as HTMLElement;

    copy.querySelectorAll('[id], [name]').forEach((element) => {
      element.removeAttribute('id');
      element.removeAttribute('name');
    });

    return copy;
  }

  /**
   * Keeps a copy as the most recently used one, and drops the oldest one over the limit.
   *
   * @param {string} key The key of the cell.
   * @param {object} snapshot The copy.
   */
  private storeSnapshot(key: string, snapshot: GhostCellSnapshot): void {
    this.snapshots.delete(key);
    this.snapshots.set(key, snapshot);

    if (this.snapshots.size > SNAPSHOTS_LIMIT) {
      this.snapshots.delete(this.snapshots.keys().next().value as string);
    }
  }
}

/**
 * Creates the object that fills the measured cells of a grid.
 *
 * @param {Handsontable} hot The grid.
 * @param {Function} setPortals Renders portals inside the `HotTable` component.
 * @returns {GhostCells | null} `null` for a core version that cannot measure components.
 */
export function createGhostCells(hot: Handsontable, setPortals: RenderersPortalManagerRef): GhostCells | null {
  const coreGhostCells = (hot as unknown as { _getGhostCells?: () => CoreGhostCells })._getGhostCells?.();

  return coreGhostCells ? new GhostCells(hot, coreGhostCells, setPortals) : null;
}
