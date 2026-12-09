import { createButton } from '../../../../utils/ui/controls/button';
import type { ButtonHandle } from '../../../../utils/ui/controls/types';
import { createIconButton } from '../common/controls';
import { openPivotMenu } from '../common/menu';
import type { PivotMenuItem } from '../common/menus';
import { createPivotSwitch } from '../common/switch';
import type { PivotSwitch } from '../common/switch';
import type { PivotUiContext } from '../context';

const BLOCK = 'ht-pivot-field-pane';

/**
 * The attribute of the pane while it is collapsed to its strip.
 */
export const COLLAPSED_ATTRIBUTE = 'data-ht-collapsed';

/**
 * The attribute of the pane in the start state.
 */
export const START_ATTRIBUTE = 'data-ht-start';

/**
 * Options of `createFieldPane`. Every header control is optional.
 */
export interface FieldPaneOptions {
  /**
   * The pane's accessible name, and the header text when there is no switch.
   */
  title: string;
  /**
   * Adds the Pivot switch.
   */
  switch?: { onToggle(): void };
  /**
   * Adds a Reset text button after the switch or title. The owner does the reset, normally
   * `resetLayout(controller)`.
   */
  reset?: { onReset(): void };
  /**
   * Adds the More icon button after Reset. Activating it opens `items()` (built on each opening;
   * normally `moreItems`) in a menu, and the focus returns to the button when the menu closes.
   */
  more?: { items(): PivotMenuItem[] };
  /**
   * Adds the collapse and expand button.
   */
  collapse?: { onCollapse(): void };
  /**
   * A header title shown only in the start state (`update({ start: true })`), where the switch,
   * Reset, and More are hidden, so the header is not left empty next to collapse.
   */
  startTitle?: string;
}

/**
 * What `FieldPane#update` changes. An omitted key keeps its current value.
 */
export interface FieldPaneState {
  /**
   * The pane's accessible name, and the header text when there is no switch.
   */
  title?: string;
  /**
   * Whether the pivot view is shown (the state of the switch).
   */
  on?: boolean;
  /**
   * Whether the pane is collapsed to its strip.
   */
  collapsed?: boolean;
  /**
   * The start state (an empty layout that offers the start prompt): the header keeps only collapse,
   * and the owner puts its start prompt in `body` (the styles hide the field list there).
   */
  start?: boolean;
}

/**
 * The field pane: an `aside` with a header and a body. The owner mounts `root` and renders into `body`.
 */
export interface FieldPane {
  /**
   * The pane element.
   */
  root: HTMLElement;
  /**
   * The element the owner fills (the field list).
   */
  body: HTMLElement;
  /**
   * The Pivot switch, or `null` for a pane without one.
   */
  switch: HTMLButtonElement | null;
  /**
   * Changes the keys it gets.
   */
  update(state: FieldPaneState): void;
  /**
   * Closes the More menu, removes the listeners of the header controls, and removes the pane.
   */
  destroy(): void;
}

/**
 * The header controls of a pane.
 */
interface HeaderControls {
  toggle: PivotSwitch | null;
  title: HTMLElement | null;
  collapse: ButtonHandle | null;
  /**
   * Removes the controls and their listeners.
   */
  destroy(): void;
}

/**
 * Builds the controls of the pane's header, in their order: the start title, the switch or the
 * title, Reset, More, collapse.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {HTMLElement} header The header element.
 * @param {FieldPaneOptions} options The pane options.
 * @returns {HeaderControls}
 */
function buildHeader(ctx: PivotUiContext, header: HTMLElement, options: FieldPaneOptions): HeaderControls {
  const { rootDocument, ariaTags } = ctx.ui;
  const { labels } = ctx;
  const destroyers: (() => void)[] = [];
  let toggle: PivotSwitch | null = null;
  let title: HTMLElement | null = null;
  let collapse: ButtonHandle | null = null;

  if (options.startTitle) {
    const startTitle = rootDocument.createElement('span');

    startTitle.className = `${BLOCK}__start-title`;
    startTitle.textContent = options.startTitle;
    header.appendChild(startTitle);
  }

  if (options.switch) {
    const { onToggle } = options.switch;

    toggle = createPivotSwitch(ctx, { on: false, onToggle: () => onToggle(), className: `${BLOCK}__switch` });
    // The collapsed strip hides the switch's text, so the name must not depend on it.
    toggle.element.setAttribute('aria-label', labels.pivot);
    header.appendChild(toggle.element);
    destroyers.push(toggle.destroy);
  } else {
    title = rootDocument.createElement('span');
    title.className = `${BLOCK}__title`;
    title.textContent = options.title;
    header.appendChild(title);
  }

  if (options.reset) {
    const { onReset } = options.reset;
    const reset = createButton({ ...ctx.ui, label: labels.reset, className: `${BLOCK}__reset` });

    reset.onActivate(() => onReset());
    header.appendChild(reset.element);
    destroyers.push(() => reset.destroy());
  }

  if (options.more) {
    const { items } = options.more;
    const more = createIconButton(ctx, {
      icon: 'more', label: labels.moreOptions, tooltip: true, className: `${BLOCK}__more`,
    });
    let close: (() => void) | null = null;

    if (ariaTags) {
      more.control.setAttribute('aria-haspopup', 'menu');
    }

    more.onActivate((event) => {
      const handle = openPivotMenu(ctx, more.control, items(), {
        ariaLabel: labels.moreOptions,
        selectFirstItem: (event as MouseEvent).detail === 0,
      });

      close = () => handle.close();
    });
    header.appendChild(more.element);
    destroyers.push(() => {
      close?.();
      more.destroy();
    });
  }

  if (options.collapse) {
    const { onCollapse } = options.collapse;
    const button = createIconButton(ctx, {
      icon: 'arrowRightWithBar',
      label: labels.collapsePanel,
      tooltip: true,
      flipInRtl: true,
      className: `${BLOCK}__collapse`,
    });

    button.onActivate(() => onCollapse());
    header.appendChild(button.element);
    destroyers.push(() => button.destroy());
    collapse = button;
  }

  return { toggle, title, collapse, destroy: () => destroyers.forEach(destroy => destroy()) };
}

/**
 * Builds the field pane: an `aside` named by its title, a header (the Pivot switch or the title,
 * Reset, More, collapse), and a body the owner fills. The header controls keep their elements across
 * updates, so the focus stays put.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {FieldPaneOptions} options The title and the header controls.
 * @returns {FieldPane}
 */
export function createFieldPane(ctx: PivotUiContext, options: FieldPaneOptions): FieldPane {
  const { rootDocument } = ctx.ui;
  const { labels } = ctx;
  const root = rootDocument.createElement('aside');
  const header = rootDocument.createElement('div');
  const body = rootDocument.createElement('div');

  root.className = BLOCK;
  root.setAttribute('aria-label', options.title);
  header.className = `${BLOCK}__header`;
  body.className = `${BLOCK}__body`;

  const controls = buildHeader(ctx, header, options);

  root.append(header, body);

  /**
   * Shows the collapsed or the expanded state on the pane and on its collapse button.
   *
   * @param {boolean} collapsed Whether the pane is collapsed.
   */
  const setCollapsed = (collapsed: boolean): void => {
    const label = collapsed ? labels.expandPanel : labels.collapsePanel;

    root.toggleAttribute(COLLAPSED_ATTRIBUTE, collapsed);
    body.hidden = collapsed;

    if (controls.collapse) {
      // The arrow points where the pane goes: to the grid's edge to collapse, back to expand.
      controls.collapse.setIcon(collapsed ? 'arrowLeftWithBar' : 'arrowRightWithBar');
      controls.collapse.setLabel(label);
      controls.collapse.setExpanded(!collapsed);
      controls.collapse.control.title = label;
    }
  };

  return {
    root,
    body,
    switch: controls.toggle ? controls.toggle.element : null,
    update(state) {
      if (state.title !== undefined) {
        root.setAttribute('aria-label', state.title);

        if (controls.title) {
          controls.title.textContent = state.title;
        }
      }

      if (state.on !== undefined) {
        controls.toggle?.setOn(state.on);
      }

      if (state.start !== undefined) {
        root.toggleAttribute(START_ATTRIBUTE, state.start);
      }

      if (state.collapsed !== undefined) {
        setCollapsed(state.collapsed);
      }
    },
    destroy() {
      controls.destroy();
      root.remove();
    },
  };
}
