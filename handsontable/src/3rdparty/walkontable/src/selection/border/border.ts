
import type { WalkontableInstance } from '../../types';
import type EventManager from '../../../../../eventManager';
import type { BorderInstanceSettings, CornerDefaultStyle, SelectionHandles, AdjustHandles, MoveZone } from './types';
import {
  addClass,
  hasClass,
  removeClass,
  getTrimmingContainer,
  isHTMLElement,
  standsBehindRowHeader,
  isStartGapCovered,
  isTopGapCovered,
} from '../../../../../helpers/dom/element';
import { stopImmediatePropagation, isRightClick } from '../../../../../helpers/dom/event';
import { isMobileBrowser, isMobileOrIpadOS } from '../../../../../helpers/browser';
import {
  getBorderSettingsProperty,
  getCornerStyle,
  getEdgesInsideBlock,
  lookupSelectionHeader,
  resolveBlockExtent,
  measureHeaderSelectionBox,
  resolveHeaderLevel,
  standsBelowColumnHeader,
} from './utils';
import type { InteriorEdges, RenderedBand } from './utils';
import type { Overlay } from '../../overlay/regions/_base';
import { CUSTOM_SELECTION_TYPE } from '../constants';
import { INLINE_END_CLONE_TYPES } from '../../overlay/constants';
import { getSpreaderOffset } from '../../overlay/spreaderOffset';
import { axisScrollbarClearance, holderOwnsAxisScrollbar } from '../../overlay/scrollbarClearance';
import { getFreezeLineOverlap } from '../../settings/fixedColumnsEnd';
import { getHiderHeightCompensation, heightsCarryFirstRowPixel } from '../../axisSizing/hiderCompensation';
import {
  ADJUST_HANDLE_EDGES,
  getAxisSegment,
  getHandleOwnership,
  getHandlesSpan,
  getMoveZoneOwnership,
  getOverlaySegment,
  isTrackEdgeVisible,
  ownsCornerCell,
} from './adjustHandlesOwnership';
import type {
  AdjustHandleEdge,
  AdjustHandlesAxisLayout,
  AdjustHandlesLayout,
  AxisVisibleRange,
  CornerCellLayout,
} from './adjustHandlesOwnership';

const BORDER_STYLE_CLASS_PREFIX = 'ht-border-style-';
const MOVE_ZONE_THICKNESS = 6;
const BORDER_STYLE_VERTICAL_SUFFIX = '-vertical';
const BORDER_STYLE_HORIZONTAL_SUFFIX = '-horizontal';

/**
 * A selection box in container-relative pixels, as `measure()` computes it for the border edges.
 */
interface SelectionBox {
  top: number;
  inlineStart: number;
  width: number;
  height: number;
}

/**
 * What `measure()` resolved about the edge-adjustment handles before it wrote any style: which edges
 * this overlay draws, and the box they are centered on.
 */
interface AdjustHandlesPlan {
  owned: Record<AdjustHandleEdge, boolean>;
  box: SelectionBox;
}

/**
 * Everything `Border#paint()` needs, read by `Border#measure()` before any border writes a style.
 */
interface BorderMeasurement {
  fromRow: number;
  fromColumn: number;
  toRow: number;
  toColumn: number;
  toTDEl: HTMLElement;
  toOffset: { top: number, left: number };
  isMultiple: boolean;
  isRtl: boolean;
  top: number;
  inlineStartPos: number;
  width: number;
  height: number;
  adjustHandlesPlan: AdjustHandlesPlan | null;
  firstRenderedRow: number;
  lastRenderedRow: number;
  firstRenderedColumn: number;
  lastRenderedColumn: number;
  tableSize: { width: number, height: number } | null;
  mergedBlockEdges: { checkRow: number, checkCol: number, interiorEdges: InteriorEdges | null };
  handlesOwnership: MultipleSelectionHandlesOwnership;
}

/**
 * Which of the two mobile selection handles an overlay draws (DEV-749).
 */
interface MultipleSelectionHandlesOwnership {
  top: boolean;
  bottom: boolean;
}

/**
 * A cell's document position and outer size.
 */
interface DOMRectLike {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 *
 */
class Border {
  /**
   * @type {EventManager}
   */
  declare eventManager: EventManager;
  /**
   * @type {WalkontableInstance}
   */
  declare wot: WalkontableInstance;
  /**
   * @type {BorderInstanceSettings}
   */
  declare settings: BorderInstanceSettings;
  /**
   * @type {boolean}
   */
  declare mouseDown: boolean;
  /**
   * @type {HTMLDivElement | null}
   */
  declare main: HTMLDivElement | null;
  /**
   * @type {HTMLElement | null}
   */
  declare top: HTMLElement | null;
  /**
   * @type {HTMLElement | null}
   */
  declare bottom: HTMLElement | null;
  /**
   * @type {HTMLElement | null}
   */
  declare start: HTMLElement | null;
  /**
   * @type {HTMLElement | null}
   */
  declare end: HTMLElement | null;
  /**
   * @type {CSSStyleDeclaration | null}
   */
  declare topStyle: CSSStyleDeclaration | null;
  /**
   * @type {CSSStyleDeclaration | null}
   */
  declare bottomStyle: CSSStyleDeclaration | null;
  /**
   * @type {CSSStyleDeclaration | null}
   */
  declare startStyle: CSSStyleDeclaration | null;
  /**
   * @type {CSSStyleDeclaration | null}
   */
  declare endStyle: CSSStyleDeclaration | null;
  /**
   * @type {CornerDefaultStyle}
   */
  declare cornerDefaultStyle: CornerDefaultStyle;
  /**
   * @type {number}
   */
  declare cornerCenterPointOffset: number;
  /**
   * @type {HTMLElement | null}
   */
  declare corner: HTMLElement | null;
  /**
   * @type {CSSStyleDeclaration | null}
   */
  declare cornerStyle: CSSStyleDeclaration | null;
  /**
   * Where the fill handle was drawn when {@link Border#getCornerScrollbarShift} moved it, in the
   * coordinates of the handle's own style (`inlineStart` in the inline position property, `top`), or
   * `null` on an axis it did not move. The resize pills read it so they do not sit on the moved handle.
   */
  declare cornerScrollbarAvoidance: { inlineStart: number | null, top: number | null };
  /**
   * Created in the constructor only when `isMobileOrIpadOS()` is true. Guard every use —
   * `isIpadOS()` reads `navigator.maxTouchPoints` live, so Chrome device toolbar can flip
   * it after construction and leave this undefined.
   *
   * @type {SelectionHandles | undefined}
   */
  declare selectionHandles: SelectionHandles | undefined;
  /**
   * Created lazily on the first `appear()` whose visibility predicate resolves truthy, so it stays
   * `undefined` while the `selectionHandles` option is off.
   *
   * @type {AdjustHandles | undefined}
   */
  declare adjustHandles: AdjustHandles | undefined;
  /**
   * Created lazily on the first `appear()` whose visibility predicate resolves truthy, so it stays
   * `undefined` while the `moveCells` option is off.
   *
   * @type {MoveZone | undefined}
   */
  declare moveZone: MoveZone | undefined;
  /**
   * @type {boolean}
   */
  declare disabled: boolean;

  // TODO As this is an internal class, should be designed for using {Walkontable}. It uses the facade,
  // TODO Con. Because the class is created on place where the instance reference comes from external origin.
  // TODO Imho, the discrimination for handling both, facade and non-facade should be handled.
  /**
   * @param {WalkontableFacade} wotInstance The Walkontable instance.
   * @param {object} settings The border settings.
   */
  constructor(wotInstance: WalkontableInstance, settings: BorderInstanceSettings) {
    if (!settings) {
      return;
    }
    this.eventManager = wotInstance.eventManager;
    this.wot = wotInstance;
    this.settings = settings;
    this.mouseDown = false;
    this.main = null;

    this.top = null;
    this.bottom = null;
    this.start = null;
    this.end = null;

    this.topStyle = null;
    this.bottomStyle = null;
    this.startStyle = null;
    this.endStyle = null;

    this.cornerDefaultStyle = getCornerStyle(this.wot);
    // Offset to moving the corner to be centered relative to the grid.
    this.cornerCenterPointOffset = -Math.ceil((parseInt(String(this.cornerDefaultStyle.width), 10) / 2));
    this.corner = null;
    this.cornerStyle = null;

    this.createBorders(settings);
    this.registerListeners();
  }

  /**
   * Register all necessary events.
   */
  registerListeners() {
    const documentBody = this.wot.rootDocument.body;

    this.eventManager.addEventListener(documentBody, 'mousedown', () => this.onMouseDown());
    this.eventManager.addEventListener(documentBody, 'mouseup', () => this.onMouseUp());

    // Only the five border divs created by `createBorders` are present at this point, which is
    // exactly the set that wants the fragment-selection hide-on-enter behavior. The lazily created
    // `selectionHandles`/`moveCells` elements must NOT get it — `onMouseEnter` restores with an
    // unconditional `display = 'block'`, which would un-hide a handle the visibility predicate
    // wants hidden. Their own listeners are attached in their `create*` methods instead.
    if (this.main) {
      for (let c = 0, len = this.main.childNodes.length; c < len; c++) {
        const mainNode = this.main;
        const element = mainNode.childNodes[c];

        this.eventManager
          .addEventListener(element as Element, 'mouseenter',
            (event: MouseEvent) => this.onMouseEnter(event, mainNode.childNodes[c] as HTMLElement));
      }
    }
  }

  /**
   * Mouse down listener.
   *
   * @private
   */
  onMouseDown() {
    this.mouseDown = true;
  }

  /**
   * Mouse up listener.
   *
   * @private
   */
  onMouseUp() {
    this.mouseDown = false;
  }

  /**
   * Mouse enter listener for fragment selection functionality.
   *
   * @private
   * @param {Event} event Dom event.
   * @param {HTMLElement} parentElement Part of border element.
   */
  onMouseEnter(event: MouseEvent, parentElement: HTMLElement) {
    if (!this.mouseDown || !this.wot.getSetting('hideBorderOnMouseDownOver')) {
      return;
    }
    event.preventDefault();
    stopImmediatePropagation(event);

    const documentBody = this.wot.rootDocument.body;
    const bounds = this.wot.domBindings.geometryReader.getBoundingClientRect(parentElement);

    // Hide border to prevents selection jumping when fragmentSelection is enabled.
    parentElement.style.display = 'none';

    /**
     * @param {Event} mouseEvent The mouse event object.
     * @returns {boolean}
     */
    function isOutside(mouseEvent: MouseEvent) {
      if (mouseEvent.clientY < Math.floor(bounds.top)) {
        return true;
      }
      if (mouseEvent.clientY > Math.ceil(bounds.top + bounds.height)) {
        return true;
      }
      if (mouseEvent.clientX < Math.floor(bounds.left)) {
        return true;
      }
      if (mouseEvent.clientX > Math.ceil(bounds.left + bounds.width)) {
        return true;
      }
    }

    /**
     * @param {Event} handlerEvent The mouse event object.
     */
    const handler = (handlerEvent: MouseEvent) => {
      if (isOutside(handlerEvent)) {
        this.eventManager.removeEventListener(documentBody, 'mousemove', handler as (event: Event) => void);
        parentElement.style.display = 'block';
      }
    };

    this.eventManager.addEventListener(documentBody, 'mousemove', handler);
  }

  /**
   * Create border elements.
   *
   * @param {object} settings The border settings.
   */
  createBorders(settings: BorderInstanceSettings) {
    const { rootDocument } = this.wot;

    this.main = rootDocument.createElement('div');

    const borderDivs = ['top', 'start', 'bottom', 'end', 'corner'] as const;
    let style = this.main.style;

    style.position = 'absolute';
    style.top = '0';
    style.left = '0';

    // Custom borders can overlap (e.g. two configured ranges sharing a cell). Each EDGE is stacked by
    // its own width so overlapping ranges paint deterministically - the thicker (more emphasized) edge
    // consistently sits on top. Stacking per edge, not per whole border, keeps a single visual line
    // uniform where it crosses a shared cell (that cell's merged border mixes a thin and a thick side).
    // The `main` wrapper must NOT carry a z-index, or it would create a stacking context and trap each
    // edge's z-index inside its own border instead of ordering edges across overlapping borders.
    const isCustomBorder = settings.selectionType === CUSTOM_SELECTION_TYPE;

    const createdDivs: HTMLDivElement[] = [];

    for (let i = 0; i < 5; i++) {
      const position = borderDivs[i];
      const div = rootDocument.createElement('div');
      const getSettingsProperty = (property: string) => getBorderSettingsProperty(
        this.settings[position],
        property,
        settings.border,
      );

      div.className = `wtBorder ${this.settings.className || ''}`; // + borderDivs[i];

      if (this.settings[position]?.hide) {
        div.className += ' hidden';
      }

      style = div.style;

      const borderStyle = getSettingsProperty('style');

      if (borderStyle) {
        if (['start', 'end'].includes(position)) {
          div.className += ` ${BORDER_STYLE_CLASS_PREFIX}${borderStyle}${BORDER_STYLE_VERTICAL_SUFFIX}`;
        } else {
          div.className += ` ${BORDER_STYLE_CLASS_PREFIX}${borderStyle}${BORDER_STYLE_HORIZONTAL_SUFFIX}`;
        }

        style.setProperty('--ht-custom-border-size', `${getSettingsProperty('width')}px`);
        style.setProperty('--ht-custom-border-color', String(getSettingsProperty('color') ?? ''));

      } else {
        style.backgroundColor = String(getSettingsProperty('color') ?? '');
      }

      style.height = `${getSettingsProperty('width')}px`;
      style.width = `${getSettingsProperty('width')}px`;

      if (isCustomBorder) {
        style.zIndex = `${getSettingsProperty('width') ?? 1}`;
      }

      createdDivs.push(div);
      this.main.appendChild(div);
    }
    this.top = createdDivs[0];
    this.start = createdDivs[1];
    this.bottom = createdDivs[2];
    this.end = createdDivs[3];

    this.topStyle = this.top.style;
    this.startStyle = this.start.style;
    this.bottomStyle = this.bottom.style;
    this.endStyle = this.end.style;

    this.corner = createdDivs[4];
    this.corner.className += ' corner';
    this.cornerStyle = this.corner.style;
    this.cornerStyle!.width = `${this.cornerDefaultStyle.width}px`;
    this.cornerStyle!.height = `${this.cornerDefaultStyle.height}px`;
    this.cornerStyle!.border = [
      `${this.cornerDefaultStyle.borderWidth}px`,
      this.cornerDefaultStyle.borderStyle,
      this.cornerDefaultStyle.borderColor
    ].join(' ');

    if (isMobileOrIpadOS() && this.wot.getSetting('isDataViewInstance')) {
      this.createMultipleSelectorHandles();
    }
    // The `selectionHandles` and `moveCells` elements are created lazily, on the first `appear()`
    // whose visibility predicate resolves truthy. Creating them here would add 8 divs and their
    // listeners to every border of every highlight in every overlay, for every instance — including
    // the majority that leave both options off. See `appear()`.
    this.disappear();

    const { wtTable } = this.wot;
    let bordersHolder = wtTable.bordersHolder;

    if (!bordersHolder) {
      bordersHolder = rootDocument.createElement('div');
      bordersHolder.className = 'htBorders';
      wtTable.bordersHolder = bordersHolder;
      wtTable.spreader.appendChild(bordersHolder);
    }
    bordersHolder.appendChild(this.main);
  }

  /**
   * Create multiple selector handler for mobile devices.
   */
  createMultipleSelectorHandles() {
    const { rootDocument, wtSettings } = this.wot;
    const stylesHandler = wtSettings.getSetting('stylesHandler');
    const cellMobileHandleSize = stylesHandler.getCSSVariableValue('cell-mobile-handle-size');
    const cellMobileHandleBorderRadius = stylesHandler.getCSSVariableValue('cell-mobile-handle-border-radius');
    const cellMobileHandleBackgroundColor = stylesHandler.getCSSVariableValue('cell-mobile-handle-background-color');
    const cellMobileHandleBackgroundOpacity =
      stylesHandler.getCSSVariableValue('cell-mobile-handle-background-opacity');
    const cellMobileHandleBorderWidth = stylesHandler.getCSSVariableValue('cell-mobile-handle-border-width');
    const cellMobileHandleBorderColor = stylesHandler.getCSSVariableValue('cell-mobile-handle-border-color');

    this.selectionHandles = {
      top: rootDocument.createElement('div'),
      topHitArea: rootDocument.createElement('div'),
      bottom: rootDocument.createElement('div'),
      bottomHitArea: rootDocument.createElement('div'),
      styles: {} as SelectionHandles['styles'],
    };
    const hitAreaWidth = 40;

    this.selectionHandles.top.className = 'topSelectionHandle topLeftSelectionHandle';
    this.selectionHandles.topHitArea.className = 'topSelectionHandle-HitArea topLeftSelectionHandle-HitArea';
    this.selectionHandles.bottom.className = 'bottomSelectionHandle bottomRightSelectionHandle';
    this.selectionHandles.bottomHitArea.className = 'bottomSelectionHandle-HitArea bottomRightSelectionHandle-HitArea';

    this.selectionHandles.styles = {
      top: this.selectionHandles.top.style,
      topHitArea: this.selectionHandles.topHitArea.style,
      bottom: this.selectionHandles.bottom.style,
      bottomHitArea: this.selectionHandles.bottomHitArea.style
    };

    const hitAreaTargets = [this.selectionHandles.styles.bottomHitArea, this.selectionHandles.styles.topHitArea];

    for (const hitAreaStyleTarget of hitAreaTargets) {
      hitAreaStyleTarget.position = 'absolute';
      hitAreaStyleTarget.height = `${hitAreaWidth}px`;
      hitAreaStyleTarget.width = `${hitAreaWidth}px`;
      hitAreaStyleTarget.borderRadius = `${parseInt(String(hitAreaWidth / 1.5), 10)}px`;
    }

    for (const handleStyleTarget of [this.selectionHandles.styles.bottom, this.selectionHandles.styles.top]) {
      handleStyleTarget.position = 'absolute';
      handleStyleTarget.height = `${cellMobileHandleSize}px`;
      handleStyleTarget.width = `${cellMobileHandleSize}px`;
      handleStyleTarget.borderRadius = `${cellMobileHandleBorderRadius}px`;
      // eslint-disable-next-line max-len
      handleStyleTarget.background = `color-mix(in srgb, ${cellMobileHandleBackgroundColor} ${cellMobileHandleBackgroundOpacity}%, transparent)`;
      handleStyleTarget.border = `${cellMobileHandleBorderWidth}px solid ${cellMobileHandleBorderColor}`;
    }

    this.main!.appendChild(this.selectionHandles.top);
    this.main!.appendChild(this.selectionHandles.bottom);
    this.main!.appendChild(this.selectionHandles.topHitArea);
    this.main!.appendChild(this.selectionHandles.bottomHitArea);
  }

  /**
   * Creates the four edge-adjustment handle elements used by the `selectionHandles` feature.
   * Visual styling (size, background, border, border-radius, cursor, z-index) is driven entirely
   * by CSS via the `--ht-cell-selection-handle-*` tokens defined in the theme stylesheets.
   * JS sets only `display:none` (initial hidden state) and the positioning `top`/`left` values
   * during `positionAdjustHandles`. Class names (`wtSelectionHandle--<edge>`) carry orientation.
   *
   * Called lazily from `appear()` on the first draw whose `adjustHandlesVisible` predicate resolves
   * truthy, so the elements never exist for instances that leave `selectionHandles` off. Because
   * `registerListeners` has already run by then, each handle attaches its own `mousedown` listener
   * here.
   *
   * @returns {AdjustHandles} The created handle set, so the caller can use it without a null check.
   */
  createAdjustHandles(): AdjustHandles {
    const { rootDocument } = this.wot;

    const make = (edge: string) => {
      const el = rootDocument.createElement('div');

      el.className = `wtSelectionHandle wtSelectionHandle--${edge}`;
      el.style.display = 'none';
      this.main!.appendChild(el);

      this.eventManager.addEventListener(el, 'mousedown', (event: MouseEvent) => {
        // A right-press must fall through to the context menu without starting a resize drag.
        if (isRightClick(event)) {
          return;
        }

        stopImmediatePropagation(event);
        event.preventDefault();
        this.wot.getSetting('onSelectionHandleMouseDown', event, edge);
      });

      return el;
    };

    const top = make('top');
    const bottom = make('bottom');
    const start = make('start');
    const end = make('end');

    this.adjustHandles = {
      top,
      bottom,
      start,
      end,
      styles: { top: top.style, bottom: bottom.style, start: start.style, end: end.style },
    };

    return this.adjustHandles;
  }

  /**
   * Creates the four edge move-zone band elements. Each band is a thin overlay div positioned along
   * one selection edge. Hovering a band shows a `grab` cursor; a `mousedown` on a band calls the
   * `onSelectionEdgeMouseDown` Walkontable setting so the core can initiate a move drag.
   *
   * Bands sit at z-index 100 — below the resize pills (z-index 115) and below the autofill fill
   * handle (`.wtBorder.corner`, z-index 110), so both keep winning their own pixels in the corner
   * regions where the bands overlap them. All four bands are created hidden; `positionMoveZone`
   * + `appear` control their visibility.
   *
   * Called lazily from `appear()` on the first draw whose `moveEnabled` predicate resolves truthy,
   * so the bands never exist for instances that leave `moveCells` off.
   *
   * @private
   */
  createMoveZone() {
    const { rootDocument } = this.wot;

    const make = (edge: string) => {
      const el = rootDocument.createElement('div');

      el.className = 'wtMoveZone';
      el.style.position = 'absolute';
      el.style.display = 'none';
      el.style.zIndex = '100';
      el.style.pointerEvents = 'auto';
      el.style.cursor = 'grab';
      this.main!.appendChild(el);

      this.eventManager.addEventListener(el, 'mousedown', (event: MouseEvent) => {
        // A right-press must fall through to the context menu without starting a move drag.
        if (isRightClick(event)) {
          return;
        }

        stopImmediatePropagation(event);
        event.preventDefault();
        this.wot.getSetting('onSelectionEdgeMouseDown', event, edge);
      });

      return el;
    };

    const top = make('top');
    const bottom = make('bottom');
    const start = make('start');
    const end = make('end');

    this.moveZone = {
      top,
      bottom,
      start,
      end,
      styles: { top: top.style, bottom: bottom.style, start: start.style, end: end.style },
    };
  }

  /**
   * Positions the four move-zone bands along the selection edges. Each band is `MOVE_ZONE_THICKNESS`
   * pixels tall (or wide for the vertical bands) and centered on its respective edge line. RTL layout
   * is handled by using `right` instead of `left` for the inline axis, mirroring `positionAdjustHandles`.
   *
   * Only the bands in `owned` are shown. A selection that crosses a freeze line is drawn once per
   * overlay, each slice clamped to what that overlay renders, and a band on a clamped edge would sit
   * on the freeze line inside the selection (see `getMoveZoneOwnership`).
   *
   * @private
   * @param {number} top The selection border top (px, container-relative).
   * @param {number} inlineStart The selection border inline-start (px, container-relative).
   * @param {number} width The selection border width (px).
   * @param {number} height The selection border height (px).
   * @param {object} owned One flag per edge (`top`, `bottom`, `start`, `end`), `true` for a band this
   * overlay draws.
   */
  positionMoveZone(
    top: number, inlineStart: number, width: number, height: number, owned: Record<AdjustHandleEdge, boolean>,
  ) {
    const isRtl = this.wot.wtSettings.getSetting('rtlMode');
    const inlineProp = isRtl ? 'right' : 'left';
    // Only ever called from `appear()` after the bands have been created.
    const s = this.moveZone!.styles;
    const half = Math.floor(MOVE_ZONE_THICKNESS / 2);

    // Top band — full width, centered on the top edge.
    s.top[inlineProp] = `${inlineStart}px`;
    s.top.top = `${top - half}px`;
    s.top.width = `${width}px`;
    s.top.height = `${MOVE_ZONE_THICKNESS}px`;
    s.top.display = owned.top ? 'block' : 'none';

    // Bottom band — full width, centered on the bottom edge.
    s.bottom[inlineProp] = `${inlineStart}px`;
    s.bottom.top = `${top + height - half}px`;
    s.bottom.width = `${width}px`;
    s.bottom.height = `${MOVE_ZONE_THICKNESS}px`;
    s.bottom.display = owned.bottom ? 'block' : 'none';

    // Start band — full height, centered on the inline-start edge.
    s.start[inlineProp] = `${inlineStart - half}px`;
    s.start.top = `${top}px`;
    s.start.width = `${MOVE_ZONE_THICKNESS}px`;
    s.start.height = `${height}px`;
    s.start.display = owned.start ? 'block' : 'none';

    // End band — full height, centered on the inline-end edge.
    s.end[inlineProp] = `${inlineStart + width - half}px`;
    s.end.top = `${top}px`;
    s.end.width = `${MOVE_ZONE_THICKNESS}px`;
    s.end.height = `${height}px`;
    s.end.display = owned.end ? 'block' : 'none';
  }

  /**
   * Checks if the given coordinates are south-east of the area selection. If `true` then
   * the fill handler should be visible.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {boolean}
   */
  isSouthEastOfAreaSelection(row: number, col: number) {
    const areaSelection = this.wot.selectionManager.getAreaSelection();

    if (!areaSelection) {
      return false;
    }

    // If the area selection is empty, that means only one cell is selected.
    // In this case, the fill handler should be visible.
    if (!areaSelection.cellRange) {
      return true;
    }

    const bottomEndCorner = areaSelection.cellRange.getBottomEndCorner();

    return bottomEndCorner.row === row && bottomEndCorner.col === col;
  }

  /**
   * @param {number} fromRow The renderable row index of the selection's top-left corner.
   * @param {number} fromCol The renderable column index of the selection's top-left corner.
   * @param {number} toRow The renderable row index of the selection's bottom-right corner.
   * @param {number} toCol The renderable column index of the selection's bottom-right corner.
   * @param {number} top The top position of the handler.
   * @param {number} left The left position of the handler.
   * @param {number} width The width of the handler.
   * @param {number} height The height of the handler.
   * @param {boolean} [rendersBottomEnd=true] Whether this overlay renders the selection's bottom-end
   *   corner. `false` for an overlay that renders only part of a merged block, whose own box ends on a
   *   freeze line inside the block (DEV-143); the bottom handle belongs to the overlay that renders
   *   the block's real corner.
   * @param {{width: number, height: number}|null} [tableSize] The table size `measure()` read, so the
   *   handles are positioned without a geometry read between style writes.
   * @param {{top: boolean, bottom: boolean}} [ownership] Which handles this overlay owns, by the pane
   *   that holds each handle's corner cell (DEV-749, {@link Border#getMultipleSelectionHandlesOwnership}).
   *   The bottom handle is drawn only when this overlay also renders the bottom-end corner
   *   (`rendersBottomEnd`).
   * @param {boolean} [isSingleCell] Whether the border's unclamped box is one coordinate (a merged cell), so the
   *   bottom handle sits on the block's corner.
   */
  updateMultipleSelectionHandlesPosition(
    fromRow: number,
    fromCol: number,
    toRow: number,
    toCol: number,
    top: number,
    left: number,
    width: number,
    height: number,
    rendersBottomEnd = true,
    tableSize: { width: number, height: number } | null = null,
    ownership: MultipleSelectionHandlesOwnership = { top: true, bottom: true },
    isSingleCell = fromRow === toRow && fromCol === toCol,
  ) {
    const handles = this.selectionHandles;

    if (!handles) {
      return;
    }

    const isRtl = this.wot.wtSettings.getSetting('rtlMode');
    const inlinePosProperty = isRtl ? 'right' : 'left';
    const {
      top: topStyles,
      topHitArea: topHitAreaStyles,
      bottom: bottomStyles,
      bottomHitArea: bottomHitAreaStyles,
    } = handles.styles;

    const handleBorderSize = parseInt(topStyles.borderWidth, 10);
    const handleSize = parseInt(topStyles.width, 10);
    const hitAreaSize = parseInt(topHitAreaStyles.width, 10);
    const totalTableWidth = tableSize?.width ?? this.wot.wtTable.getWidth();
    const totalTableHeight = tableSize?.height ?? this.wot.wtTable.getHeight();
    // The trigger is the clone, not the freeze count: a rendered `top`/`inline_start` clone owns the
    // band the handle would hang into, whether it holds a frozen pane or only the headers.
    const isTopHandleUnderTopClone = this.isTopHandleOccludedByClone('row', fromRow);
    const isTopHandleUnderInlineStartClone = this.isTopHandleOccludedByClone('column', fromCol);

    const handleTop = parseInt(String(isTopHandleUnderTopClone ? top + 1 : top - handleSize - 1), 10);
    const handleInline = parseInt(String(isTopHandleUnderInlineStartClone ? left + 1 : left - handleSize - 1), 10);
    // The handle hangs past the selection's top-start corner. When no clone covers that edge, a range that
    // starts at the first rendered row or column pushes it off the table and the grid edge clips it. Move
    // the handle back onto the table, and its hit area by the same distance so the two stay centered. An
    // axis whose real start is scrolled out of the rendered band is left alone: `top` and `left` then
    // measure the first rendered track, and a moved handle would sit on it, inside the range.
    const { wtTable } = this.wot;
    const isRowStartRendered = fromRow >= wtTable.getFirstRenderedRow();
    const isColumnStartRendered = fromCol >= wtTable.getFirstRenderedColumn();
    const topShift = isRowStartRendered ? Math.max(0, -handleTop) : 0;
    const inlineShift = isColumnStartRendered ? Math.max(0, -handleInline) : 0;
    // A negative index is a header-anchored corner, which always renders. A start that is scrolled out of
    // the rendered band gets no handle at all, as `top` and `left` would put it on the first rendered track.
    const isCornerScrolledOut = (fromRow >= 0 && !isRowStartRendered) || (fromCol >= 0 && !isColumnStartRendered);

    topStyles.top = `${handleTop + topShift}px`;
    topStyles[inlinePosProperty] = `${handleInline + inlineShift}px`;

    topHitAreaStyles.top = `${
      parseInt(String(isTopHandleUnderTopClone ? top : top - ((hitAreaSize / 4) * 3)), 10) + topShift
    }px`;
    topHitAreaStyles[inlinePosProperty] = `${
      parseInt(String(isTopHandleUnderInlineStartClone ? left : left - ((hitAreaSize / 4) * 3)), 10) + inlineShift
    }px`;

    // Mirror of the row lift below on the inline axis: the `inline_end` clone owns the band past the
    // `fixedColumnsEnd` line that the handle would otherwise hang into, so pull it inside the cell.
    // The bottom handle sits on a merged block's corner, so both tests read its last rendered row and column.
    const [handleRow, handleColumn] = this.getRenderedBlockEndCorner(isSingleCell, toRow, toCol);
    const isBottomHandleUnderInlineEndClone = this.isBottomHandleOccludedByInlineEndClone(handleColumn);
    const bottomHandlerInline = Math.min(
      parseInt(String(isBottomHandleUnderInlineEndClone ? left + width - handleSize - 1 : left + width), 10),
      totalTableWidth - handleSize - (handleBorderSize * 2),
    );
    const bottomHandlerAreaInline = Math.min(
      parseInt(String(
        isBottomHandleUnderInlineEndClone ? left + width - hitAreaSize : left + width - (hitAreaSize / 4)
      ), 10),
      totalTableWidth - hitAreaSize - (handleBorderSize * 2),
    );

    bottomStyles[inlinePosProperty] = `${bottomHandlerInline}px`;
    bottomHitAreaStyles[inlinePosProperty] = `${bottomHandlerAreaInline}px`;

    // Mirror of the top handle: the `bottom` clone owns the band below the `fixedRowsBottom` line
    // that the handle would otherwise hang into, so pull it fully inside the scrollable pane.
    const isBottomHandleUnderBottomClone = this.isBottomHandleOccludedByClone(handleRow);

    const bottomHandlerTop = Math.min(
      parseInt(String(isBottomHandleUnderBottomClone ? top + height - handleSize - 1 : top + height), 10),
      totalTableHeight - handleSize - (handleBorderSize * 2),
    );
    const bottomHandlerAreaTop = Math.min(
      parseInt(String(
        isBottomHandleUnderBottomClone ? top + height - hitAreaSize : top + height - (hitAreaSize / 4)
      ), 10),
      totalTableHeight - hitAreaSize - (handleBorderSize * 2),
    );

    bottomStyles.top = `${bottomHandlerTop}px`;
    bottomHitAreaStyles.top = `${bottomHandlerAreaTop}px`;

    const cornerVisible = this.settings.border?.cornerVisible;

    if (cornerVisible && typeof cornerVisible === 'function' && cornerVisible()) {
      const topDisplay = ownership.top && !isCornerScrolledOut ? 'block' : 'none';

      topStyles.display = topDisplay;
      topHitAreaStyles.display = topDisplay;

      if (rendersBottomEnd && ownership.bottom && this.isSouthEastOfAreaSelection(toRow, toCol)) {
        bottomStyles.display = 'block';
        bottomHitAreaStyles.display = 'block';
      } else {
        bottomStyles.display = 'none';
        bottomHitAreaStyles.display = 'none';
      }
    } else {
      topStyles.display = 'none';
      bottomStyles.display = 'none';
      topHitAreaStyles.display = 'none';
      bottomHitAreaStyles.display = 'none';
    }

    // Deliberately still the raw, unguarded comparison from #9850, unlike the positioning above.
    // Inside the master this value cannot clear a clone any more, so it only orders the handle
    // against its siblings; narrowing it would be a behavior change with nothing to gain.
    if (fromRow === this.wot.wtSettings.getSetting('fixedRowsTop') ||
        fromCol === this.wot.wtSettings.getSetting('fixedColumnsStart')) {
      topStyles.zIndex = '9999';
      topHitAreaStyles.zIndex = '9999';
    } else {
      topStyles.zIndex = '';
      topHitAreaStyles.zIndex = '';
    }
  }

  /**
   * Tells which of the two mobile selection handles this overlay draws. Each handle is drawn only by
   * the overlay that owns its corner cell: the top handle by the owner of the selection's top-start
   * cell, the bottom handle by the owner of its bottom-end cell. The master also renders the frozen
   * panes' cells under the clones, and its copy would hang out past the freeze line into its own
   * visible area, next to the clone's copy (DEV-749).
   *
   * Resolved once per draw in {@link Border#measure}, from the fixed-pane settings alone: the segments
   * need no visible range and no geometry read. A border without mobile handles owns none.
   *
   * @private
   * @param {number[]} corners The raw `[fromRow, fromColumn, toRow, toColumn]` corners.
   * @param {number} checkRow The row of the selection's real bottom-end corner (a merged block's own).
   * @param {number} checkCol The column of the selection's real bottom-end corner.
   * @returns {{top: boolean, bottom: boolean}}
   */
  getMultipleSelectionHandlesOwnership(
    corners: number[],
    checkRow: number,
    checkCol: number,
  ): MultipleSelectionHandlesOwnership {
    if (!this.selectionHandles) {
      return { top: false, bottom: false };
    }

    const layout: CornerCellLayout = {
      row: this.getCornerCellAxisLayout('row'),
      column: this.getCornerCellAxisLayout('column'),
    };

    return {
      top: ownsCornerCell(layout, corners[0], corners[1]),
      bottom: ownsCornerCell(layout, checkRow, checkCol),
    };
  }

  /**
   * Returns the segments of one axis and the one this overlay renders, without the visible range
   * {@link Border#getAdjustHandlesAxisLayout} also reads.
   *
   * @private
   * @param {'row'|'column'} axis The axis to resolve.
   * @returns {{main: number[], overlaySegment: string}}
   */
  getCornerCellAxisLayout(axis: 'row' | 'column'): CornerCellLayout['row'] {
    const isRow = axis === 'row';
    const total = this.wot.getSetting(isRow ? 'totalRows' : 'totalColumns') as number;
    const fixedStart = this.wot.getSetting(isRow ? 'fixedRowsTop' : 'fixedColumnsStart') as number;
    const fixedEnd = this.wot.getSetting(isRow ? 'fixedRowsBottom' : 'fixedColumnsEnd') as number;

    return {
      main: [fixedStart, total - fixedEnd - 1],
      overlaySegment: getOverlaySegment(this.wot.wtTable.name, axis),
    };
  }

  /**
   * Tells whether this overlay's top mobile selection handle, drawn hanging outside the selection's
   * top-start corner, would land under an overlay clone.
   *
   * The question is which clone renders, not how many rows or columns are frozen, and the two are
   * not the same: with `fixedRowsTop: 0` and column headers on, the `top` clone still renders and
   * row 0's top edge sits flush against it, exactly where row `fixedRowsTop` sits with a frozen
   * pane. {@link Border#isFrozenBoundaryEdge} answers the narrower freeze-line question and is
   * therefore wrong here. The test applies to every overlay that is on the scrollable side of the
   * axis, not only to the master: the `inline_start` clone owns the handles of its frozen cells
   * (DEV-749), and the `top_inline_start_corner` clone covers the top handle of its row
   * `fixedRowsTop` just as the `top` clone does for the master's.
   *
   * An overlay on the END side of an axis (the `bottom` clone, the `inline_end` clone, and their
   * corners) owns the handles of its first track too, and its `.wtHolder` clips a handle hanging out
   * past that track's start edge. So the handle is pulled inside there as well
   * ({@link Border#isFirstTrackOfEndPane}). Before DEV-749 the master's copy reached past the freeze
   * line into the master's visible area once the grid was scrolled to the end.
   *
   * @private
   * @param {'row'|'column'} axis The clone axis to test (`row` for `top`, `column` for `inline_start`).
   * @param {number} fromIndex The selection's top (`row`) or inline-start (`column`) corner index.
   * @returns {boolean}
   */
  isTopHandleOccludedByClone(axis: 'row' | 'column', fromIndex: number): boolean {
    const overlaySegment = getOverlaySegment(this.wot.wtTable.name, axis);

    if (overlaySegment === 'end') {
      return this.isFirstTrackOfEndPane(axis, fromIndex);
    }

    if (overlaySegment !== 'main') {
      return false;
    }

    if (axis === 'row') {
      return (this.wot.getSetting('shouldRenderTopOverlay') as boolean)
        && fromIndex === (this.wot.getSetting('fixedRowsTop') as number);
    }

    return (this.wot.getSetting('shouldRenderInlineStartOverlay') as boolean)
      && fromIndex === (this.wot.getSetting('fixedColumnsStart') as number);
  }

  /**
   * Mirror of {@link Border#isBottomHandleOccludedByClone} on the inline axis: whether the bottom
   * handle of a cell in the last scrollable column would hang into the `inline_end` clone, which
   * paints over every overlay on the scrollable side of the column axis.
   *
   * @private
   * @param {number} toColumn The selection's end corner column index, as drawn by this table.
   * @returns {boolean}
   */
  isBottomHandleOccludedByInlineEndClone(toColumn: number): boolean {
    if (getOverlaySegment(this.wot.wtTable.name, 'column') !== 'main') {
      return false;
    }

    const fixedColumnsEnd = this.wot.getSetting('fixedColumnsEnd') as number;
    const totalColumns = this.wot.getSetting('totalColumns') as number;

    return fixedColumnsEnd > 0 && toColumn === totalColumns - fixedColumnsEnd - 1;
  }

  /**
   * Tells whether an index is the first track of the frozen end pane on one axis: the first
   * `fixedRowsBottom` row or the first `fixedColumnsEnd` column.
   *
   * @private
   * @param {'row'|'column'} axis The axis to test.
   * @param {number} index The renderable index.
   * @returns {boolean}
   */
  isFirstTrackOfEndPane(axis: 'row' | 'column', index: number): boolean {
    const isRow = axis === 'row';
    const fixedEnd = this.wot.getSetting(isRow ? 'fixedRowsBottom' : 'fixedColumnsEnd') as number;
    const total = this.wot.getSetting(isRow ? 'totalRows' : 'totalColumns') as number;

    return fixedEnd > 0 && index === total - fixedEnd;
  }

  /**
   * Mirror of {@link Border#isTopHandleOccludedByClone} for the bottom mobile selection handle,
   * which hangs past the selection's bottom-end corner and so meets the `bottom` clone rather than
   * the `top` one. No headers case here: the `bottom` clone renders only for `fixedRowsBottom`.
   *
   * @private
   * @param {number} toRow The selection's bottom corner row index, as drawn by this table.
   * @returns {boolean}
   */
  isBottomHandleOccludedByClone(toRow: number): boolean {
    return getOverlaySegment(this.wot.wtTable.name, 'row') === 'main' && this.isEdgeOnBottomFreezeLine(toRow);
  }

  /**
   * Tells whether a selection edge lands exactly on a frozen-pane boundary and is therefore owned by
   * the frozen overlay. Depends only on the fixed-pane settings and the raw corner, so every overlay
   * evaluates it on identical inputs.
   *
   * @private
   * @param {'row'|'column'} axis The freeze axis to test (`row` → `fixedRowsTop`, `column` → `fixedColumnsStart`).
   * @param {number} fromIndex The selection's top (`row`) or inline-start (`column`) corner index.
   * @returns {boolean}
   */
  isFrozenBoundaryEdge(axis: 'row' | 'column', fromIndex: number): boolean {
    if (axis === 'row') {
      const fixedRowsTop = this.wot.getSetting('fixedRowsTop') as number;

      return fixedRowsTop > 0 && fromIndex === fixedRowsTop;
    }

    const fixedColumnsStart = this.wot.getSetting('fixedColumnsStart') as number;

    return fixedColumnsStart > 0 && fromIndex === fixedColumnsStart;
  }

  /**
   * Tells whether a selection's bottom or end edge lands immediately before a top or start frozen pane.
   *
   * @private
   * @param {'row'|'column'} axis The freeze axis to test.
   * @param {number} toIndex The selection's bottom (`row`) or inline-end (`column`) corner index.
   * @returns {boolean}
   */
  isFrozenStartBoundaryOppositeEdge(axis: 'row' | 'column', toIndex: number): boolean {
    if (axis === 'row') {
      const fixedRowsTop = this.wot.getSetting('fixedRowsTop') as number;

      return fixedRowsTop > 0 && toIndex === fixedRowsTop - 1;
    }

    const fixedColumnsStart = this.wot.getSetting('fixedColumnsStart') as number;

    return fixedColumnsStart > 0 && toIndex === fixedColumnsStart - 1;
  }

  /**
   * Tells whether the selection's boundary corner (the cell flush with a frozen-pane line) has
   * scrolled behind the frozen pane in the master viewport. The frozen overlay can't detect this
   * itself (its rendered range is sticky), so we consult the scroll-aware master and stop drawing the
   * edge once the cell is occluded by the pane.
   *
   * @private
   * @param {'row'|'column'} axis The freeze axis to test (`row` → vertical, `column` → horizontal).
   * @param {number} fromIndex The selection's boundary corner index on that axis.
   * @returns {boolean} `true` when the boundary corner is scrolled out (edge must not be drawn).
   */
  isBoundaryCornerScrolledOut(axis: 'row' | 'column', fromIndex: number): boolean {
    const masterTable = this.wot.cloneSource?.wtTable;

    if (!masterTable) {
      return false;
    }

    const firstVisible = axis === 'row'
      ? masterTable.getFirstVisibleRow()
      : masterTable.getFirstVisibleColumn();

    return firstVisible >= 0 && fromIndex < firstVisible;
  }

  /**
   * Mirror of {@link Border#isFrozenBoundaryEdge} for the bottom freeze line: tells whether the
   * selection's bottom edge lands exactly on the `fixedRowsBottom` boundary (the line between the last
   * non-frozen row and the first bottom-frozen row), and is therefore owned by the bottom overlay.
   *
   * @private
   * @param {number} toIndex The selection's bottom corner row index.
   * @returns {boolean}
   */
  isFrozenBottomBoundaryEdge(toIndex: number): boolean {
    const fixedRowsBottom = this.wot.getSetting('fixedRowsBottom') as number;
    const totalRows = this.wot.getSetting('totalRows') as number;

    return fixedRowsBottom > 0 && toIndex === totalRows - fixedRowsBottom - 1;
  }

  /**
   * Mirror of {@link Border#isFrozenStartBoundaryOppositeEdge} for the bottom freeze line: tells
   * whether the selection's top edge lands exactly on the `fixedRowsBottom` boundary (the selection
   * starts at the first bottom-frozen row), so the top handle sits on the freeze line and must be
   * suppressed there like every other frozen-seam edge.
   *
   * @private
   * @param {number} fromIndex The selection's top corner row index.
   * @returns {boolean}
   */
  isFrozenBottomBoundaryOppositeEdge(fromIndex: number): boolean {
    const fixedRowsBottom = this.wot.getSetting('fixedRowsBottom') as number;
    const totalRows = this.wot.getSetting('totalRows') as number;

    return fixedRowsBottom > 0 && fromIndex === totalRows - fixedRowsBottom;
  }

  /**
   * Inline-end mirror of {@link Border#isFrozenBottomBoundaryEdge}: tells whether the selection's
   * inline-end edge lands exactly on the `fixedColumnsEnd` boundary (the line between the last
   * scrollable column and the first end column), and is therefore owned by the end overlay.
   *
   * @private
   * @param {number} toIndex The selection's inline-end corner column index.
   * @returns {boolean}
   */
  isFrozenEndBoundaryEdge(toIndex: number): boolean {
    const fixedColumnsEnd = this.wot.getSetting('fixedColumnsEnd') as number;

    // The column count is read only when there is an end band: most grids have none.
    return fixedColumnsEnd > 0 &&
      toIndex === (this.wot.getSetting('totalColumns') as number) - fixedColumnsEnd - 1;
  }

  /**
   * Inline-end mirror of {@link Border#isFrozenBottomBoundaryOppositeEdge}: tells whether the
   * selection's inline-start edge lands exactly on the `fixedColumnsEnd` boundary (the selection starts
   * at the first end column), so the start handle sits on the freeze line and must be suppressed there
   * like every other frozen-seam edge.
   *
   * @private
   * @param {number} fromIndex The selection's inline-start corner column index.
   * @returns {boolean}
   */
  isFrozenEndBoundaryOppositeEdge(fromIndex: number): boolean {
    const fixedColumnsEnd = this.wot.getSetting('fixedColumnsEnd') as number;

    // The column count is read only when there is an end band: most grids have none.
    return fixedColumnsEnd > 0 &&
      fromIndex === (this.wot.getSetting('totalColumns') as number) - fixedColumnsEnd;
  }

  /**
   * Tells whether scrolling lined a track up with a freeze line on this draw: the master shows it whole on that
   * side of its viewport and no other track is partly hidden there, so the track's edge touches the frozen area.
   * Read from the visible ranges the draw snapshots before any overlay draws its selection
   * (`Overlays#selectionVisibleRange`), so every overlay decides on the same scroll state and no geometry is read.
   *
   * @private
   * @param {'row'|'column'} axis The axis of the track.
   * @param {0|1} side `0` for the top or inline-start side of the viewport, `1` for the bottom or inline-end side.
   * @param {number} index The track's index.
   * @returns {boolean}
   */
  isTrackLinedUpWithFreezeLine(axis: 'row' | 'column', side: 0 | 1, index: number): boolean {
    const range = (this.wot.cloneSource ?? this.wot).wtOverlays.selectionVisibleRange?.[axis];

    return range !== undefined && range.full[side] === index && range.partial[side] === index;
  }

  /**
   * Tells whether the selection's top (`row`) or inline-start (`column`) edge lies on the `fixedRowsTop` or
   * `fixedColumnsStart` freeze line: the selection starts at the first track after the frozen ones
   * ({@link Border#isFrozenBoundaryEdge}), or at a later track that scrolling lined up with the frozen area.
   * The master and the frozen overlay then draw the edge's two halves around the line, as for the first track.
   * Never true for a custom border: the frozen overlays draw no copy of it, so its edge is not on the line.
   *
   * @private
   * @param {'row'|'column'} axis The freeze axis to test.
   * @param {number} fromIndex The selection's top (`row`) or inline-start (`column`) corner index.
   * @returns {boolean}
   */
  isEdgeOnStartFreezeLine(axis: 'row' | 'column', fromIndex: number): boolean {
    const fixedCount = this.wot.getSetting(axis === 'row' ? 'fixedRowsTop' : 'fixedColumnsStart') as number;

    // A custom border has no copy in the frozen overlays (the selection manager draws it only where its cell is
    // rendered), so nothing would draw its half on the line: it keeps the shift onto its cell.
    if (fixedCount <= 0 || this.isCustomBorder()) {
      return false;
    }

    return fromIndex === fixedCount ||
      (fromIndex > fixedCount && this.isTrackLinedUpWithFreezeLine(axis, 0, fromIndex));
  }

  /**
   * Tells whether the selection's inline-end edge lies on the `fixedColumnsEnd` freeze line: its column is a
   * scrollable one lined up with the end band. The end clones' first column reaches one pixel over the line
   * (`TableRenderer#getFreezeLineOverlap`), so that column's own border is the line, and the end clones draw the
   * edge's pixels there (see {@link Border#drawFrozenBoundaryEdge}).
   *
   * @private
   * @param {number} toColumn The selection's inline-end column index.
   * @returns {boolean}
   */
  isEdgeOnEndFreezeLine(toColumn: number): boolean {
    const fixedColumnsEnd = this.wot.getSetting('fixedColumnsEnd') as number;

    return fixedColumnsEnd > 0 &&
      toColumn < (this.wot.getSetting('totalColumns') as number) - fixedColumnsEnd &&
      this.isTrackLinedUpWithFreezeLine('column', 1, toColumn);
  }

  /**
   * Tells whether scrolling lined a scrollable row up with the `fixedRowsBottom` freeze line: the row ends where
   * the bottom clone starts. The bottom clone's first row draws its own top border one pixel above the height the
   * row calculators count, over the lined-up row's bottom border, so that border's pixel is the freeze line.
   *
   * That holds whenever the clone is taller than counted, which is every grid with border-box cells. With
   * content-box cells and a first row that has a height of its own, the clone is as tall as counted and the
   * lined-up row keeps its own border in view above the clone, so the row is treated as any other
   * (`Overlays#bottomCloneCoversLinedUpRow` says which, once per draw).
   *
   * @private
   * @param {number} toRow The row index.
   * @returns {boolean}
   */
  isRowLinedUpWithBottomFreezeLine(toRow: number): boolean {
    const fixedRowsBottom = this.wot.getSetting('fixedRowsBottom') as number;

    return fixedRowsBottom > 0 &&
      toRow < (this.wot.getSetting('totalRows') as number) - fixedRowsBottom - 1 &&
      this.isTrackLinedUpWithFreezeLine('row', 1, toRow) &&
      (this.wot.cloneSource ?? this.wot).wtOverlays.bottomCloneCoversLinedUpRow();
  }

  /**
   * Block-axis mirror of {@link Border#isEdgeOnEndFreezeLine}: tells whether the selection's bottom edge lies on
   * the `fixedRowsBottom` freeze line. Its row is the last scrollable one ({@link Border#isFrozenBottomBoundaryEdge}),
   * or an earlier one that scrolling lined up with the bottom rows. The master and the bottom overlay then draw
   * the edge's two halves around the line.
   *
   * @private
   * @param {number} toRow The selection's bottom row index.
   * @returns {boolean}
   */
  isEdgeOnBottomFreezeLine(toRow: number): boolean {
    // A custom border has no copy in the frozen overlays, so nothing would draw its half on the line.
    return this.isFrozenBottomBoundaryEdge(toRow) ||
      (!this.isCustomBorder() && this.isRowLinedUpWithBottomFreezeLine(toRow));
  }

  /**
   * The row and column a custom border's bottom and inline-end edges lie on: the block's last ones for a merged
   * cell, which arrives as its first cell, the box's own otherwise. Unlike {@link Border#getBlockEndCorner} it
   * follows the block's rows too. The block is looked up only while a bottom or end freeze line exists, so a grid
   * without one pays no hook call.
   *
   * @private
   * @param {number[]} corners The box corners `[fromRow, fromColumn, toRow, toColumn]`.
   * @returns {number[]} The edge row and column.
   */
  getCustomBorderEdgeCorner(corners: number[]): [number, number] {
    const [fromRow, fromColumn, toRow, toColumn] = corners;

    if (!this.isCustomBorder() || fromRow !== toRow || fromColumn !== toColumn ||
        ((this.wot.getSetting('fixedRowsBottom') as number) <= 0 &&
          (this.wot.getSetting('fixedColumnsEnd') as number) <= 0)) {
      return [toRow, toColumn];
    }

    const blockExtent = resolveBlockExtent(
      this.wot.getSetting('onModifyGetCellCoords', toRow, toColumn, false, 'meta'),
    );

    return blockExtent ?
      [Math.max(toRow, blockExtent[2]), Math.max(toColumn, blockExtent[3])] :
      [toRow, toColumn];
  }

  /**
   * Tells whether a custom border's inline-end edge on the given column would run under the inline-end clones.
   * Their first column reaches over the inline-end gridline of the column before the `fixedColumnsEnd` band, and
   * no frozen overlay draws a copy of a custom border, so the edge has to move off that line to show whole. That
   * column is the last scrollable one ({@link Border#isFrozenEndBoundaryEdge}), or one that scrolling lined up
   * with the band ({@link Border#isEdgeOnEndFreezeLine}). A band that covers every column draws no freeze line.
   *
   * @private
   * @param {number} toColumn The custom border's inline-end column index.
   * @returns {boolean}
   */
  isCustomEndEdgeUnderInlineEndClone(toColumn: number): boolean {
    return this.isCustomBorder() &&
      getFreezeLineOverlap(
        this.wot.getSetting('fixedColumnsEnd') as number,
        this.wot.getSetting('totalColumns') as number,
      ) > 0 &&
      (this.isFrozenEndBoundaryEdge(toColumn) || this.isEdgeOnEndFreezeLine(toColumn));
  }

  /**
   * Tells whether a custom border's bottom edge on the given row would run under the bottom clone. The clone's
   * first pixel row covers the bottom gridline of the row that ends at the `fixedRowsBottom` freeze line, and no
   * frozen overlay draws a copy of a custom border, so the edge has to move off that line to show whole. That row
   * is the last scrollable one ({@link Border#isFrozenBottomBoundaryEdge}), or one that scrolling lined up with
   * the bottom rows. A lined-up row is also caught where the row calculators count the next row as shown by no
   * more than the grid's first-row pixel (no column header): that pixel lies under the
   * clone, so the row's gridline does too, while {@link Border#isRowLinedUpWithBottomFreezeLine} reads the row
   * as not lined up. A selection keeps that rule (see "Border ownership" in the Walkontable `AGENTS.md`).
   *
   * @private
   * @param {number} toRow The custom border's bottom row index.
   * @returns {boolean}
   */
  isCustomBottomEdgeUnderBottomClone(toRow: number): boolean {
    const fixedRowsBottom = this.wot.getSetting('fixedRowsBottom') as number;

    // A row of the frozen top band is drawn by the top overlays, above the bottom clone, so its edge is not under
    // it, even where the two bands meet (`fixedRowsTop + fixedRowsBottom` covers every row).
    if (!this.isCustomBorder() || fixedRowsBottom <= 0 || toRow < (this.wot.getSetting('fixedRowsTop') as number)) {
      return false;
    }

    if (this.isFrozenBottomBoundaryEdge(toRow) || this.isRowLinedUpWithBottomFreezeLine(toRow)) {
      return true;
    }

    const master = this.wot.cloneSource ?? this.wot;
    const snapshot = master.wtOverlays.selectionVisibleRange;

    // Only a scrollable row before the last one: a row of the bottom band is drawn by the bottom clone itself.
    if (toRow >= (this.wot.getSetting('totalRows') as number) - fixedRowsBottom - 1 ||
        !snapshot || snapshot.lastPartialRowVisibleHeight === null ||
        snapshot.row.full[1] !== toRow || snapshot.row.partial[1] !== toRow + 1) {
      return false;
    }

    // The first-row pixel is in the hider compensation, or, under AutoRowSize, in the measured row heights
    // themselves. Half a pixel of slack: below 100% zoom the compensation carries the border's sub-pixel
    // inflation, and the calculators' share of the next row is that amount to within rounding.
    const firstRowPixel = heightsCarryFirstRowPixel(master.wtSettings) ?
      1 : getHiderHeightCompensation(master.wtSettings);

    return snapshot.lastPartialRowVisibleHeight <= firstRowPixel + 0.5 &&
      master.wtOverlays.bottomCloneCoversLinedUpRow();
  }

  /**
   * Tells whether this border draws a `customBorders` range rather than a selection.
   *
   * @private
   * @returns {boolean}
   */
  isCustomBorder(): boolean {
    return this.settings.selectionType === CUSTOM_SELECTION_TYPE;
  }

  /**
   * Resolves the last row and the last column of the selection's bottom-end cell, past a merged block. A selected
   * merged cell reaches the border as its first cell only, so the edges on a freeze line have to span the block's
   * own extent, not that cell's. The `'meta'` source gives the whole block: the `'render'` one is clamped to the
   * overlay being drawn, which inside a frozen clone ends on the freeze line. A custom border keeps its own row:
   * no frozen overlay draws a copy of it, so a bottom freeze-line rule read for the block's last row would hide
   * an edge nothing else draws. Its column was always read from the block, for the end line.
   *
   * The corner is extended only for a box of one coordinate, which is how a merged cell arrives. A cell range is
   * already grown over whole merges, and a header selection is never grown (it can cut a merge, also one rooted
   * on its first cell), so extending its corner would move a bottom-end that lies inside a block past the freeze
   * line.
   *
   * @private
   * @param {boolean} isSingleCell Whether the border's unclamped box is one coordinate.
   * @param {number} toRow The selection's bottom row index.
   * @param {number} toColumn The selection's inline-end column index.
   * @returns {number[]} The bottom row and the inline-end column, `[toRow, toColumn]`.
   */
  getBlockEndCorner(isSingleCell: boolean, toRow: number, toColumn: number): [number, number] {
    const blockExtent = isSingleCell ? resolveBlockExtent(
      this.wot.getSetting('onModifyGetCellCoords', toRow, toColumn, false, 'meta'),
    ) : null;

    return blockExtent ?
      [this.isCustomBorder() ? toRow : Math.max(toRow, blockExtent[2]), Math.max(toColumn, blockExtent[3])] :
      [toRow, toColumn];
  }

  /**
   * The bottom-end corner a handle is drawn on: {@link Border#getBlockEndCorner}, kept to the part of the block
   * this overlay shows. The handle sits on the corner cell's box, and a block whose end is scrolled out ends off
   * screen, so the lift tests must read the last track shown, not the block's last one: read as the grid's last
   * row, it pulled the handle of an off-screen corner to the viewport's edge. On an axis this overlay scrolls, the
   * track is capped by the master's last visible one too, because MergeCells (without `virtualized`) renders the
   * whole block; a frozen pane shows every track it renders.
   *
   * @private
   * @param {boolean} isSingleCell Whether the border's unclamped box is one coordinate.
   * @param {number} toRow The selection's bottom row index.
   * @param {number} toColumn The selection's inline-end column index.
   * @returns {number[]} The bottom row and the inline-end column, `[toRow, toColumn]`.
   */
  getRenderedBlockEndCorner(isSingleCell: boolean, toRow: number, toColumn: number): [number, number] {
    const [blockRow, blockColumn] = this.getBlockEndCorner(isSingleCell, toRow, toColumn);
    const { wtTable } = this.wot;

    return [
      blockRow === toRow ? toRow :
        Math.max(toRow, Math.min(blockRow, wtTable.getLastRenderedRow(), this.getLastShownTrack('row'))),
      blockColumn === toColumn ? toColumn :
        Math.max(toColumn, Math.min(blockColumn, wtTable.getLastRenderedColumn(), this.getLastShownTrack('column'))),
    ];
  }

  /**
   * The last track this overlay shows on one axis: on the scrollable segment, the master's last partially visible
   * track (from the draw's snapshot, read live before the first one); on a frozen segment, no limit.
   *
   * @private
   * @param {'row'|'column'} axis The axis to read.
   * @returns {number}
   */
  getLastShownTrack(axis: 'row' | 'column'): number {
    if (getOverlaySegment(this.wot.wtTable.name, axis) !== 'main') {
      return Infinity;
    }

    const snapshot = (this.wot.cloneSource ?? this.wot).wtOverlays.selectionVisibleRange;
    const lastShown = (snapshot ? snapshot[axis] : this.readMasterVisibleRange(axis)).partial[1];

    return Number.isInteger(lastShown) ? lastShown as number : Infinity;
  }

  /**
   * Mirror of {@link Border#isBoundaryCornerScrolledOut} for the bottom freeze line: tells whether the
   * selection's bottom boundary cell has scrolled behind the bottom frozen pane in the master viewport
   * (it then drops below the last visible master row), so the edge must not be drawn.
   *
   * @private
   * @param {number} toIndex The selection's bottom boundary corner row index.
   * @returns {boolean} `true` when the boundary corner is scrolled out (edge must not be drawn).
   */
  isBottomBoundaryCornerScrolledOut(toIndex: number): boolean {
    const masterTable = this.wot.cloneSource?.wtTable;

    if (!masterTable) {
      return false;
    }

    const lastVisible = masterTable.getLastVisibleRow();

    return lastVisible >= 0 && toIndex > lastVisible;
  }

  /**
   * Draws the selection-border edge(s) that lie exactly on a frozen-pane boundary, where the master
   * renders them on the freeze line under the occluding frozen overlay. Re-draws each such edge
   * inside the frozen overlay(s) that own it (clamped to each overlay's rendered range), while
   * `appear` hides the matching master edge so exactly one line is drawn per segment. The bottom-end corner is
   * resolved past a merged block first ({@link Border#getBlockEndCorner}), so an edge of a selected merged cell
   * spans the whole block and the bottom and end freeze lines are tested against the block's last track.
   *
   * @param {number[]} corners The selection corners `[fromRow, fromColumn, toRow, toColumn]`.
   * @returns {boolean} `true` when a boundary edge was drawn (regular drawing should be skipped).
   */
  drawFrozenBoundaryEdge(corners: number[]): boolean {
    const { wtTable } = this.wot;
    // An overlay draws the edges of the freeze lines it sits on: a row-segment `start` overlay (`top` and
    // both top corners) the `fixedRowsTop` line, `end` (`bottom` and both bottom corners) the
    // `fixedRowsBottom` line, and a column-segment `start` overlay the `fixedColumnsStart` line. The end
    // corners paint over the `top`/`bottom` overlays' slice on the `fixedColumnsEnd` columns, so they draw
    // that slice themselves. A column-segment `end` overlay draws the `fixedColumnsEnd` line.
    const rowSegment = getOverlaySegment(wtTable.name, 'row');
    const columnSegment = getOverlaySegment(wtTable.name, 'column');

    if (rowSegment === 'main' && columnSegment === 'main') {
      return false;
    }

    // In RTL the horizontal axis is mirrored: edges are anchored with `right`, like the regular flow
    // in `appear`. Row-freeze (vertical) geometry is direction-agnostic.
    const isRtl = this.wot.wtSettings.getSetting('rtlMode');
    const [fromRow, fromColumn] = corners;

    // `rowEdgeOwned`/`columnEdgeOwned` are true when the selection's top/start edge lands on the
    // freeze line AND its boundary cell is still visible. Resolved once and reused by every branch
    // below, and only on an overlay that draws that line: each check reads settings and the master's
    // visible range on every draw.
    const rowEdgeOwned = rowSegment === 'start' && this.isEdgeOnStartFreezeLine('row', fromRow) &&
      !this.isBoundaryCornerScrolledOut('row', fromRow);
    const columnEdgeOwned = columnSegment === 'start' && this.isEdgeOnStartFreezeLine('column', fromColumn) &&
      !this.isBoundaryCornerScrolledOut('column', fromColumn);

    // Every branch below needs a start edge on a line, or an overlay on the bottom or end line. Return before
    // the merged-block lookup otherwise: the header clones paint every border on every draw.
    if (!rowEdgeOwned && !columnEdgeOwned && rowSegment !== 'end' && columnSegment !== 'end') {
      return false;
    }

    const [toRow, toColumn] = this.getBlockEndCorner(
      fromRow === corners[2] && fromColumn === corners[3], corners[2], corners[3],
    );
    const borderWidth = this.settings.border?.width ?? 0;
    // Along-axis length extension mirroring `appear`'s `ceil(borderWidth / 2)`, so corners meet.
    // Without it the line falls short of the master's side edges for borders thicker than 1px.
    const delta = Math.ceil(borderWidth / 2);

    // The bottom-freeze counterpart of `rowEdgeOwned`: the selection's bottom edge lands on the
    // `fixedRowsBottom` line and its boundary cell is still visible in the master.
    const bottomRowEdgeOwned = rowSegment === 'end' && this.isEdgeOnBottomFreezeLine(toRow) &&
      !this.isBottomBoundaryCornerScrolledOut(toRow);

    // The row-freeze edge straddles the freeze line: the master draws its lower half (below the seam)
    // and the frozen overlay its upper half (above the seam, on top of the opaque pane), so together
    // they show the full thickness in both selection and edit modes. Split between the `top` overlay
    // (non-frozen columns) and the corner overlays (frozen start and end columns), each clamped to its
    // rendered range.
    if (rowEdgeOwned) {
      const firstColumn = Math.max(fromColumn, wtTable.getFirstRenderedColumn());
      const lastColumn = Math.min(toColumn, wtTable.getLastRenderedColumn());

      if (this.drawRowFreezeEdge(firstColumn, lastColumn, isRtl, delta)) {
        return true;
      }
    }

    // The column-freeze edge is split between the `inline_start` overlay (non-frozen rows) and the
    // top/bottom corner overlays (top-frozen / bottom-frozen rows), each clamped to its own rendered
    // row range so together they cover the edge without overlap. Mirror of the row-freeze branch on
    // the column axis. Without the bottom corner the slice that reaches down into the bottom-frozen
    // rows would be occluded by that overlay and left undrawn.
    if (columnEdgeOwned) {
      const firstRow = Math.max(fromRow, wtTable.getFirstRenderedRow());
      const lastRow = Math.min(toRow, wtTable.getLastRenderedRow());

      if (this.drawColumnFreezeEdge(firstRow, lastRow, isRtl, delta)) {
        return true;
      }
    }

    // The end freeze line is the inline-end border of the column lined up with the end band, and the end clones'
    // first column covers it. The master still draws the edge there, under the clones; they draw the same edge
    // over themselves, clamped to their rows, so the line pixel is the selection's color.
    if (columnSegment === 'end' && this.isEdgeOnEndFreezeLine(toColumn)) {
      const firstRow = Math.max(fromRow, wtTable.getFirstRenderedRow());
      const lastRow = Math.min(toRow, wtTable.getLastRenderedRow());

      if (this.drawColumnFreezeEndEdge(firstRow, lastRow, isRtl, delta)) {
        return true;
      }
    }

    // The bottom-freeze edge is split between the `bottom` overlay (non-frozen columns) and the bottom
    // corner overlays (frozen start and end columns), mirroring the row-freeze branch on the bottom
    // axis. The bottom overlay occludes the master's edge on the freeze line, so re-draw it here.
    if (bottomRowEdgeOwned) {
      const firstColumn = Math.max(fromColumn, wtTable.getFirstRenderedColumn());
      const lastColumn = Math.min(toColumn, wtTable.getLastRenderedColumn());

      if (this.drawRowFreezeBottomEdge(firstColumn, lastColumn, isRtl, delta)) {
        return true;
      }
    }

    // When the corner lands on BOTH freeze lines, the top and start edges meet in the frozen×frozen
    // square owned by the corner overlay, which occludes both their tips and leaves a gap. Draw that
    // connecting square here to close it.
    if (rowEdgeOwned && columnEdgeOwned) {
      if (this.drawFrozenBoundaryCorner(isRtl, borderWidth)) {
        return true;
      }
    }

    // Bottom mirror of the branch above: when the corner lands on BOTH the bottom and column freeze
    // lines, the bottom and start edges meet in the bottom corner overlay's frozen×frozen square,
    // which occludes their tips. Draw that connecting square here to close the gap.
    if (bottomRowEdgeOwned && columnEdgeOwned) {
      if (this.drawFrozenBottomBoundaryCorner(isRtl, borderWidth)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Shared inline-axis writer for the row/bottom freeze edges. Given the boundary cells and an
   * already-resolved vertical position, writes the horizontal anchor + width (RTL-aware) on the
   * supplied border element and reveals it. The top and bottom freeze edges differ only in which
   * gridline they sit on and which element they reuse, so they delegate the identical inline math
   * here. Cheap range/cell-lookup guards run before any reflow-forcing `geometryReader.offset()`, so non-drawing
   * calls leave the styles untouched.
   *
   * @private
   * @param {number} boundaryRow The row whose edge carries the freeze line.
   * @param {CSSStyleDeclaration} style The border element to position (`topStyle` or `bottomStyle`).
   * @param {number} firstColumn The first column index to span (clamped to the overlay).
   * @param {number} lastColumn The last column index to span (clamped to the overlay).
   * @param {boolean} isRtl Whether the grid is rendered right-to-left.
   * @param {number} delta The along-axis length extension (`ceil(borderWidth / 2)`).
   * @param {Function} resolveTop Resolves the edge's `top` (px) from the boundary cell and offsets.
   * @returns {boolean} `true` when the edge was drawn.
   */
  drawHorizontalFreezeEdge(
    boundaryRow: number,
    style: CSSStyleDeclaration,
    firstColumn: number,
    lastColumn: number,
    isRtl: boolean,
    delta: number,
    resolveTop: (
      boundaryTD: HTMLElement, boundaryOffset: { top: number, left: number }, containerTop: number
    ) => number
  ): boolean {
    const { geometryReader } = this.wot.domBindings;

    if (lastColumn < firstColumn) {
      return false;
    }

    const { wtTable } = this.wot;
    const boundaryTD = wtTable.getCell(this.wot.createCellCoords(boundaryRow, firstColumn));
    const boundaryEndTD = wtTable.getCell(this.wot.createCellCoords(boundaryRow, lastColumn));

    if (!isHTMLElement(boundaryTD) || !isHTMLElement(boundaryEndTD)) {
      return false;
    }

    const containerOffset = geometryReader.offset(wtTable.TABLE);
    const boundaryOffset = geometryReader.offset(boundaryTD);
    const endOffset = geometryReader.offset(boundaryEndTD);

    const startShift = this.getFreezeEdgeStartShift(firstColumn);

    this.disappear();
    style.top = `${resolveTop(boundaryTD, boundaryOffset, containerOffset.top)}px`;

    if (isRtl) {
      // `firstColumn` (lowest index) is the visual-right cell, `lastColumn` the visual-left one.
      const spanRightX = boundaryOffset.left + geometryReader.outerWidth(boundaryTD);
      const tableRightX = containerOffset.left + geometryReader.outerWidth(wtTable.TABLE);

      style.right = `${tableRightX - spanRightX - startShift}px`;
      style.width = `${spanRightX - endOffset.left + delta - (1 - startShift)}px`;
    } else {
      style.left = `${boundaryOffset.left - containerOffset.left - startShift}px`;
      const edgeWidth = endOffset.left + geometryReader.outerWidth(boundaryEndTD)
        - boundaryOffset.left + delta - (1 - startShift);

      style.width = `${edgeWidth}px`;
    }

    style.display = 'block';

    return true;
  }

  /**
   * Resolves how far a row freeze edge starts before its first cell: `1` overlaps the border shared with
   * the previous column, mirroring `appear`, and `0` starts on the cell itself. Column 0 has no previous
   * column. In the end corners the band's first cell draws the end freeze line itself at every scroll offset
   * (`TableRenderer#getFreezeLineOverlap`), and a shift would stick out one pixel past that line, outside the
   * selection. An edge that starts on a later column of the band keeps the shift, onto the gridline the column
   * before it draws. Decided by index, not read from the cell's border: an RTL numeric or time cell
   * (`dir="ltr"`) has that border on the other side.
   *
   * @private
   * @param {number} firstColumn The first column index the edge spans.
   * @returns {number}
   */
  getFreezeEdgeStartShift(firstColumn: number): number {
    if (firstColumn === 0) {
      return 0;
    }

    return getOverlaySegment(this.wot.wtTable.name, 'column') === 'end' &&
      this.isFrozenEndBoundaryOppositeEdge(firstColumn) ? 0 : 1;
  }

  /**
   * Draws the selection's top edge on the row freeze line across the given (clamped) column span,
   * anchored one pixel inside the freeze line by a constant so borders of different widths line up.
   *
   * @private
   * @param {number} firstColumn The first column index to span (clamped to the overlay).
   * @param {number} lastColumn The last column index to span (clamped to the overlay).
   * @param {boolean} isRtl Whether the grid is rendered right-to-left.
   * @param {number} delta The along-axis length extension (`ceil(borderWidth / 2)`).
   * @returns {boolean} `true` when the edge was drawn.
   */
  drawRowFreezeEdge(
    firstColumn: number, lastColumn: number, isRtl: boolean, delta: number): boolean {
    const boundaryRow = (this.wot.getSetting('fixedRowsTop') as number) - 1;

    // The seam sits on the boundary cell's BOTTOM edge, one pixel up to overlap the shared gridline.
    return this.drawHorizontalFreezeEdge(
      boundaryRow, this.topStyle!, firstColumn, lastColumn, isRtl, delta,
      (boundaryTD, boundaryOffset, containerTop) =>
        boundaryOffset.top + this.wot.domBindings.geometryReader.outerHeight(boundaryTD) - containerTop - 1
    );
  }

  /**
   * Mirror of {@link Border#drawRowFreezeEdge} for the bottom freeze line: draws the selection's
   * bottom edge on the `fixedRowsBottom` line across the given (clamped) column span. The boundary
   * cell is the FIRST bottom-frozen row, and the freeze line is its TOP edge (= bottom of the last
   * non-frozen row). Uses the `bottom` border element.
   *
   * @private
   * @param {number} firstColumn The first column index to span (clamped to the overlay).
   * @param {number} lastColumn The last column index to span (clamped to the overlay).
   * @param {boolean} isRtl Whether the grid is rendered right-to-left.
   * @param {number} delta The along-axis length extension (`ceil(borderWidth / 2)`).
   * @returns {boolean} `true` when the edge was drawn.
   */
  drawRowFreezeBottomEdge(
    firstColumn: number, lastColumn: number, isRtl: boolean, delta: number): boolean {
    const fixedRowsBottom = this.wot.getSetting('fixedRowsBottom') as number;
    const totalRows = this.wot.getSetting('totalRows') as number;
    const boundaryRow = totalRows - fixedRowsBottom;

    // The freeze line is the boundary cell's TOP edge; position like `appear`'s bottom border
    // (`cellBottom - thickness + delta`, where `cellBottom` is the freeze line) so borders of
    // different widths stay aligned on the gridline.
    return this.drawHorizontalFreezeEdge(
      boundaryRow, this.bottomStyle!, firstColumn, lastColumn, isRtl, delta,
      (_boundaryTD, boundaryOffset, containerTop) =>
        boundaryOffset.top - containerTop - parseInt(this.bottomStyle!.height, 10) + delta
    );
  }

  /**
   * Draws the selection's inline-start edge on the column freeze line across the given (clamped) row
   * span, anchored one pixel inside the freeze line by a constant so borders of different widths line
   * up. Guard/reflow behavior mirrors `drawRowFreezeEdge`.
   *
   * @private
   * @param {number} firstRow The first row index to span (clamped to the overlay).
   * @param {number} lastRow The last row index to span (clamped to the overlay).
   * @param {boolean} isRtl Whether the grid is rendered right-to-left.
   * @param {number} delta The along-axis length extension (`ceil(borderWidth / 2)`).
   * @returns {boolean} `true` when the edge was drawn.
   */
  drawColumnFreezeEdge(
    firstRow: number, lastRow: number, isRtl: boolean, delta: number): boolean {
    const boundaryColumn = (this.wot.getSetting('fixedColumnsStart') as number) - 1;

    return this.drawVerticalFreezeEdge(
      boundaryColumn, this.startStyle!, firstRow, lastRow, delta,
      (boundaryTD, boundaryOffset, containerOffset) => {
        const { geometryReader } = this.wot.domBindings;

        // RTL: the frozen pane sits on the right, so the freeze line is the boundary cell's LEFT edge,
        // and the edge is drawn one pixel inside it (to the right) via the `right` anchor.
        if (isRtl) {
          const tableRightX = containerOffset.left + geometryReader.outerWidth(this.wot.wtTable.TABLE);

          return ['right', tableRightX - boundaryOffset.left - 1];
        }

        const freezeLineX = boundaryOffset.left + geometryReader.outerWidth(boundaryTD);

        return ['left', freezeLineX - containerOffset.left - 1];
      },
    );
  }

  /**
   * Draws the selection's inline-end edge on the `fixedColumnsEnd` freeze line across the given (clamped) row
   * span, in an end clone. The edge lands where the master draws it: on the inline-end border of the column
   * lined up with the band, which the clone's first column covers (`TableRenderer#getFreezeLineOverlap`). The
   * pixels past the clone's start are the master's, so the clone's holder may clip them.
   *
   * @private
   * @param {number} firstRow The first row index to span (clamped to the overlay).
   * @param {number} lastRow The last row index to span (clamped to the overlay).
   * @param {boolean} isRtl Whether the grid is rendered right-to-left.
   * @param {number} delta The along-axis length extension (`ceil(borderWidth / 2)`).
   * @returns {boolean} `true` when the edge was drawn.
   */
  drawColumnFreezeEndEdge(
    firstRow: number, lastRow: number, isRtl: boolean, delta: number): boolean {
    const fixedColumnsEnd = this.wot.getSetting('fixedColumnsEnd') as number;
    const totalColumns = this.wot.getSetting('totalColumns') as number;
    const overlap = getFreezeLineOverlap(fixedColumnsEnd, totalColumns);
    const endThickness = parseInt(this.endStyle!.width, 10);
    const endDelta = Math.ceil(endThickness / 2);

    return this.drawVerticalFreezeEdge(
      totalColumns - fixedColumnsEnd, this.endStyle!, firstRow, lastRow, delta,
      (boundaryTD, boundaryOffset, containerOffset) => {
        const { geometryReader } = this.wot.domBindings;

        // The master places this edge at `cellEnd - 1 - thickness + delta` from the lined-up column's
        // inline-end, and that column ends `overlap` pixels into the band's first cell.
        if (isRtl) {
          const tableRightX = containerOffset.left + geometryReader.outerWidth(this.wot.wtTable.TABLE);
          const columnEndX = boundaryOffset.left + geometryReader.outerWidth(boundaryTD) - overlap;

          return ['right', tableRightX - columnEndX - 1 - endThickness + endDelta];
        }

        const columnEndX = boundaryOffset.left + overlap;

        return ['left', columnEndX - containerOffset.left - 1 - endThickness + endDelta];
      },
    );
  }

  /**
   * Shared block-axis writer for the column freeze edges: spans the boundary column's cells from `firstRow` to
   * `lastRow`, like `appear` spans a selection's start and end edges, and takes the inline position from the
   * caller. Cheap range and cell-lookup guards run before any reflow-forcing `geometryReader.offset()`.
   *
   * @private
   * @param {number} boundaryColumn The column whose cells the edge runs along.
   * @param {CSSStyleDeclaration} style The border element to position (`startStyle` or `endStyle`).
   * @param {number} firstRow The first row index to span (clamped to the overlay).
   * @param {number} lastRow The last row index to span (clamped to the overlay).
   * @param {number} delta The along-axis length extension (`ceil(borderWidth / 2)`).
   * @param {Function} resolveInline Resolves the inline anchor property and its value (px).
   * @returns {boolean} `true` when the edge was drawn.
   */
  drawVerticalFreezeEdge(
    boundaryColumn: number,
    style: CSSStyleDeclaration,
    firstRow: number,
    lastRow: number,
    delta: number,
    resolveInline: (
      boundaryTD: HTMLElement,
      boundaryOffset: { top: number, left: number },
      containerOffset: { top: number, left: number },
    ) => ['left' | 'right', number],
  ): boolean {
    if (lastRow < firstRow) {
      return false;
    }

    const { geometryReader } = this.wot.domBindings;
    const { wtTable } = this.wot;
    const boundaryTD = wtTable.getCell(this.wot.createCellCoords(firstRow, boundaryColumn));
    const boundaryEndTD = wtTable.getCell(this.wot.createCellCoords(lastRow, boundaryColumn));

    if (!isHTMLElement(boundaryTD) || !isHTMLElement(boundaryEndTD)) {
      return false;
    }

    const containerOffset = geometryReader.offset(wtTable.TABLE);
    const boundaryOffset = geometryReader.offset(boundaryTD);
    const endOffset = geometryReader.offset(boundaryEndTD);

    // The `-1` overlaps the border shared with the row above, like `appear`. At row 0 there is no row
    // above, so drop the shift and shorten the line to avoid protruding past the pane top.
    const atFirstRow = firstRow === 0;
    let edgeTop = boundaryOffset.top - containerOffset.top - 1;
    let edgeHeight = endOffset.top + geometryReader.outerHeight(boundaryEndTD) - boundaryOffset.top + delta;

    if (atFirstRow) {
      edgeTop += 1;
      edgeHeight = Math.max(edgeHeight - 1, 0);
    }

    const [inlineProperty, inlinePosition] = resolveInline(boundaryTD, boundaryOffset, containerOffset);

    this.disappear();
    style.top = `${edgeTop}px`;
    style[inlineProperty] = `${inlinePosition}px`;
    style.height = `${edgeHeight}px`;
    style.display = 'block';

    return true;
  }

  /**
   * Shared writer for the freeze-corner squares. Draws the `borderWidth`-sized square bridging a
   * row/bottom edge and the inline-start edge where a selection corner lands on both freeze lines,
   * since that square sits in the corner overlay's frozen×frozen region that occludes both edges'
   * tips. Anchored one pixel inside the freeze column; the caller resolves the vertical position and
   * the border element to reuse. Reflow/guard behavior mirrors the freeze-edge helpers.
   *
   * @private
   * @param {number} boundaryRow The row whose edge carries the freeze line.
   * @param {CSSStyleDeclaration} style The border element to position (`topStyle` or `bottomStyle`).
   * @param {boolean} isRtl Whether the grid is rendered right-to-left.
   * @param {number} borderWidth The configured border width in pixels.
   * @param {Function} resolveTop Resolves the square's `top` (px) from the boundary cell and offsets.
   * @returns {boolean} `true` when the corner square was drawn.
   */
  drawFreezeCorner(
    boundaryRow: number,
    style: CSSStyleDeclaration,
    isRtl: boolean,
    borderWidth: number,
    resolveTop: (
      boundaryTD: HTMLElement, boundaryOffset: { top: number, left: number }, containerTop: number
    ) => number
  ): boolean {
    const { geometryReader } = this.wot.domBindings;
    const { wtTable } = this.wot;
    const boundaryColumn = (this.wot.getSetting('fixedColumnsStart') as number) - 1;
    const boundaryTD = wtTable.getCell(this.wot.createCellCoords(boundaryRow, boundaryColumn));

    if (!isHTMLElement(boundaryTD)) {
      return false;
    }

    const containerOffset = geometryReader.offset(wtTable.TABLE);
    const boundaryOffset = geometryReader.offset(boundaryTD);

    this.disappear();
    style.top = `${resolveTop(boundaryTD, boundaryOffset, containerOffset.top)}px`;
    style.height = `${borderWidth}px`;
    style.width = `${borderWidth}px`;

    if (isRtl) {
      // RTL: the frozen pane is on the right, so the freeze line is the boundary cell's LEFT edge;
      // the square sits one pixel inside it (to the right) via the `right` anchor.
      const tableRightX = containerOffset.left + geometryReader.outerWidth(wtTable.TABLE);

      style.right = `${tableRightX - boundaryOffset.left - 1}px`;
    } else {
      const freezeLineX = boundaryOffset.left + geometryReader.outerWidth(boundaryTD);

      style.left = `${freezeLineX - containerOffset.left - 1}px`;
    }

    style.display = 'block';

    return true;
  }

  /**
   * Draws the corner square bridging the top and inline-start edges where a selection corner lands on
   * both the `fixedRowsTop` and `fixedColumnsStart` freeze lines. Reuses the `top` border element.
   *
   * @private
   * @param {boolean} isRtl Whether the grid is rendered right-to-left.
   * @param {number} borderWidth The configured border width in pixels.
   * @returns {boolean} `true` when the corner square was drawn.
   */
  drawFrozenBoundaryCorner(isRtl: boolean, borderWidth: number): boolean {
    const boundaryRow = (this.wot.getSetting('fixedRowsTop') as number) - 1;

    // The square sits on the boundary cell's BOTTOM edge (the top freeze line), one pixel up.
    return this.drawFreezeCorner(
      boundaryRow, this.topStyle!, isRtl, borderWidth,
      (boundaryTD, boundaryOffset, containerTop) =>
        boundaryOffset.top + this.wot.domBindings.geometryReader.outerHeight(boundaryTD) - containerTop - 1
    );
  }

  /**
   * Bottom mirror of {@link Border#drawFrozenBoundaryCorner}: draws the corner square bridging the
   * bottom and inline-start edges where a selection corner lands on both the `fixedRowsBottom` and
   * `fixedColumnsStart` freeze lines. The boundary cell is the FIRST bottom-frozen row and the bottom
   * freeze line is its TOP edge. Reuses the `bottom` border element.
   *
   * @private
   * @param {boolean} isRtl Whether the grid is rendered right-to-left.
   * @param {number} borderWidth The configured border width in pixels.
   * @returns {boolean} `true` when the corner square was drawn.
   */
  drawFrozenBottomBoundaryCorner(isRtl: boolean, borderWidth: number): boolean {
    const fixedRowsBottom = this.wot.getSetting('fixedRowsBottom') as number;
    const totalRows = this.wot.getSetting('totalRows') as number;
    const boundaryRow = totalRows - fixedRowsBottom;
    const delta = Math.ceil(borderWidth / 2);

    // Align with the bottom edge's vertical position (`cellBottom - thickness + delta`, where
    // `cellBottom` is the freeze line = the boundary cell's TOP edge) so it joins seamlessly.
    return this.drawFreezeCorner(
      boundaryRow, this.bottomStyle!, isRtl, borderWidth,
      (_boundaryTD, boundaryOffset, containerTop) =>
        boundaryOffset.top - containerTop - borderWidth + delta
    );
  }

  /**
   * Resolves the position the fill handle's overflow checks measure from, in the same space as the
   * trimming container they compare against: viewport coordinates when the window trims the grid,
   * otherwise the offset inside the scrollable content.
   *
   * A cell's own `offsetLeft`/`offsetTop` are relative to the `<table>`, and the master shifts that
   * table through the spreader by the frozen-pane size and by the first rendered column/row offset.
   * That shift is missing from the cell offsets, so the handle could measure as "inside" while it
   * protruded past the content edge and forced a spurious scrollbar. The hider spans the whole
   * scrollable content, so measuring from it puts the shift back.
   *
   * @private
   * @param {HTMLElement} TD The cell that carries the fill handle (the selection's bottom-end cell).
   * @param {{ top: number, left: number }} TDOffset The cell's already-measured document offset.
   * @param {boolean} trimToWindow Whether the grid is trimmed by the window rather than an element.
   * @returns {{ top: number, left: number }}
   */
  getFillHandleAnchor(
    TD: HTMLElement, TDOffset: { top: number, left: number }, trimToWindow: boolean
  ): { top: number, left: number } {
    const { geometryReader } = this.wot.domBindings;

    if (trimToWindow) {
      const { top, left } = geometryReader.getBoundingClientRect(TD);

      return { top, left };
    }

    const hiderOffset = geometryReader.offset(this.wot.wtTable.hider);
    // `TDOffset` comes from the offset chain, which does not see the transform that places the
    // spreader (`overlay/spreaderOffset.ts`); add it back so the anchor lands on the cell.
    const spreaderOffset = getSpreaderOffset(this.wot.wtTable.spreader);

    return {
      top: TDOffset.top - hiderOffset.top + spreaderOffset.y,
      left: TDOffset.left - hiderOffset.left + spreaderOffset.x,
    };
  }

  /**
   * Tells whether the fill handle must be pulled back inside the selection's inline-end edge instead
   * of straddling it. Two columns need that: the grid's last column, where the overhang would spill out
   * of the trimming container and force a scrollbar, and the last scrollable column before the
   * `fixedColumnsEnd` columns, where the end overlay is painted above the master and would cover the
   * overhang. A selection ending on the last frozen-start column
   * does not: the frozen overlay draws that handle itself and already lands it flush against its own
   * edge, which `border.spec.js` pins to the pixel — lifting it there moves it off that line.
   *
   * @private
   * @param {number} toColumn The selection's inline-end column index.
   * @param {number} anchorInlineStart The fill handle anchor's inline-start offset.
   * @param {HTMLElement} TD The cell that carries the fill handle.
   * @param {HTMLElement | Window} trimmingContainer The container that clips the grid.
   * @param {boolean} isRtl Whether the grid renders right-to-left.
   * @returns {boolean}
   */
  isCornerLiftedAtInlineEnd(
    toColumn: number,
    anchorInlineStart: number,
    TD: HTMLElement,
    trimmingContainer: HTMLElement | Window,
    isRtl: boolean,
  ): boolean {
    // The end overlay is painted above the master, so it would cover the half of the handle that hangs
    // past a selection ending on the line before the `fixedColumnsEnd` columns, by index or because
    // scrolling lined its column up with the line.
    if (this.isFrozenEndBoundaryEdge(toColumn) || this.isEdgeOnEndFreezeLine(toColumn)) {
      return true;
    }

    if (toColumn !== (this.wot.getSetting('totalColumns') as number) - 1) {
      return false;
    }

    const { geometryReader } = this.wot.domBindings;
    const cornerHalfWidth = parseInt(String(this.cornerDefaultStyle.width), 10) / 2;

    if (isRtl) {
      return anchorInlineStart - cornerHalfWidth < 0;
    }

    return anchorInlineStart + geometryReader.outerWidth(TD) + cornerHalfWidth
      >= geometryReader.innerWidth(trimmingContainer);
  }

  /**
   * The strip the master holder's overlay ("floating") scrollbar is painted over, on the edge the
   * fill handle of the grid's last column (`'vertical'`) or last row (`'horizontal'`) has to keep
   * clear of. An overlay scrollbar takes no layout space and is painted over the content at the
   * holder's edge, so the scrollbar takes the hover and the press there, and the handle cannot be
   * dragged (Firefox and Chrome on Windows 11, macOS with "Show scroll bars" set to "Automatically"
   * or "When scrolling"). It is the strip the frozen overlays keep clear for that scrollbar
   * (`axisScrollbarClearance`), so it is 0 for a space-taking scrollbar, for an axis the holder does
   * not scroll or the window owns, and on a touch-only device.
   *
   * Only the master's handle on the grid's last track is covered. With `fixedColumnsEnd` or
   * `fixedRowsBottom` the last track is drawn by an end clone, and a frozen row's or column's handle
   * by the `top` or `inline_start` clone; those clones are clipped out of the strip while its band is
   * open, and their handles are out of scope here.
   *
   * @private
   * @param {number} toIndex The selection's inline-end column (`'vertical'`) or bottom row (`'horizontal'`).
   * @param {'vertical' | 'horizontal'} axis The scrollbar whose strip to clear.
   * @returns {number} The strip, in pixels, or 0 when nothing covers the handle.
   */
  getCornerScrollbarClearance(toIndex: number, axis: 'vertical' | 'horizontal'): number {
    const isVertical = axis === 'vertical';
    const totalSetting = isVertical ? 'totalColumns' : 'totalRows';
    const fixedEndSetting = isVertical ? 'fixedColumnsEnd' : 'fixedRowsBottom';

    if (
      !this.wot.wtTable.isMaster ||
      toIndex !== (this.wot.getSetting(totalSetting) as number) - 1 ||
      (this.wot.getSetting(fixedEndSetting) as number) > 0
    ) {
      return 0;
    }

    const { wtTable, wtViewport, rootDocument, rootWindow } = this.wot;
    const { geometryReader } = this.wot.domBindings;
    const axisOwnedByWindow = isVertical
      ? wtViewport.isVerticallyScrollableByWindow()
      : wtViewport.isHorizontallyScrollableByWindow();
    // The ownership first: on a window-owned axis the scroll checks take the measuring path.
    const clearanceApplies = holderOwnsAxisScrollbar(axisOwnedByWindow, rootWindow) &&
      (isVertical ? wtViewport.hasVerticalScroll() : wtViewport.hasHorizontalScroll());

    return axisScrollbarClearance(
      geometryReader,
      wtTable.holder,
      geometryReader.getScrollbarWidth(rootDocument),
      clearanceApplies,
      axis
    );
  }

  /**
   * How far the fill handle of the grid's last column (`'vertical'`) or last row (`'horizontal'`)
   * moves past the flush lift so it stays out of the overlay scrollbar's strip
   * ({@link Border#getCornerScrollbarClearance}), or `null` when the strip does not reach it.
   *
   * The answer comes from the cell's distance to the holder's visible edge on that axis (the
   * inline-end edge, which is the left one in RTL, or the bottom edge), not from whether the handle
   * is already lifted. A last column that ends a few pixels short of that edge is not lifted and
   * still sits under the scrollbar, and an RTL grid narrower than its holder is lifted against its
   * own edge, far from the scrollbar. A non-`null` answer means the caller lifts the handle (and its
   * hit area, through `wtCornerInlineEndEdge` / `wtCornerBlockEndEdge`) and moves it that much more.
   * The shift never moves the handle out of its own cell, so a track narrower than the strip keeps
   * the handle at the cell's start rather than on the previous track (1px inside it, past the cell's
   * start border).
   *
   * @private
   * @param {number} toIndex The selection's inline-end column (`'vertical'`) or bottom row (`'horizontal'`).
   * @param {'vertical' | 'horizontal'} axis The scrollbar whose strip to clear.
   * @param {HTMLElement} TD The cell that carries the fill handle.
   * @param {boolean} isRtl Whether the grid renders right-to-left.
   * @returns {number | null} The extra shift past the flush lift, in pixels, or `null`.
   */
  getCornerScrollbarShift(
    toIndex: number,
    axis: 'vertical' | 'horizontal',
    TD: HTMLElement,
    isRtl: boolean,
  ): number | null {
    const clearance = this.getCornerScrollbarClearance(toIndex, axis);

    if (clearance === 0) {
      return null;
    }

    const { geometryReader } = this.wot.domBindings;
    const { holder } = this.wot.wtTable;
    const holderRect = geometryReader.getBoundingClientRect(holder);
    const cellRect = geometryReader.getBoundingClientRect(TD);
    const isVertical = axis === 'vertical';
    const handleSize = parseInt(
      String(isVertical ? this.cornerDefaultStyle.width : this.cornerDefaultStyle.height), 10
    );
    let distance;
    let cellSize;

    if (isVertical) {
      cellSize = cellRect.width;
      distance = isRtl
        ? cellRect.left - (holderRect.right - geometryReader.clientWidth(holder))
        : holderRect.left + geometryReader.clientWidth(holder) - cellRect.right;
    } else {
      cellSize = cellRect.height;
      distance = holderRect.top + geometryReader.clientHeight(holder) - cellRect.bottom;
    }

    // An unlifted handle hangs half its size past the cell's end.
    if (distance - Math.ceil(handleSize / 2) >= clearance) {
      return null;
    }

    return Math.min(Math.max(0, Math.ceil(clearance - distance)), Math.max(0, Math.floor(cellSize) - handleSize - 2));
  }

  /**
   * Block-axis mirror of {@link Border#isCornerLiftedAtInlineEnd}. Two rows pull the fill handle back
   * inside the selection's bottom edge: the grid's last row, where the overhang would spill out of
   * the trimming container, and the last scrollable row above the `fixedRowsBottom` line, where the
   * bottom overlay is painted above the master and would cover the overhang. The last frozen-top row
   * is not one of them — like the frozen-start column, that handle is drawn by the overlay itself and
   * already sits flush against its edge.
   *
   * @private
   * @param {number} toRow The selection's bottom row index.
   * @param {number} anchorTop The fill handle anchor's top offset.
   * @param {HTMLElement} TD The cell that carries the fill handle.
   * @param {HTMLElement | Window} trimmingContainer The container that clips the grid.
   * @returns {boolean}
   */
  isCornerLiftedAtBlockEnd(
    toRow: number,
    anchorTop: number,
    TD: HTMLElement,
    trimmingContainer: HTMLElement | Window,
  ): boolean {
    if (this.isEdgeOnBottomFreezeLine(toRow)) {
      return true;
    }

    if (toRow !== (this.wot.getSetting('totalRows') as number) - 1) {
      return false;
    }

    const { geometryReader } = this.wot.domBindings;
    const cornerHalfHeight = parseInt(String(this.cornerDefaultStyle.height), 10) / 2;

    return anchorTop + geometryReader.outerHeight(TD) + cornerHalfHeight
      >= geometryReader.innerHeight(trimmingContainer);
  }

  /**
   * Tells whether this overlay may draw the fill handle (and the mobile bottom handle) of a selection
   * whose bottom-end corner is on the given cell. Only the `top` overlay is restricted. Its holder
   * reaches a few pixels below the frozen rows so the handle can hang past them (#6937), and that
   * strip paints above both inline frozen panes, which the corner overlays cover down to the frozen
   * rows' bottom edge only. The `top` overlay renders the same column band as the master, frozen and
   * off-screen columns included, so a handle it drew for a column the viewport does not show landed
   * in that strip over the row headers or a frozen column.
   *
   * So the `top` overlay draws the handle only for a scrollable column whose inline-end edge, where
   * the handle is centered, is on screen. A frozen column's handle is drawn by its corner overlay, and
   * a column whose inline-end edge is past the holder's edge gets no handle (it was clipped there
   * anyway). The test is by column, like the adjust handles': when the edge is on screen but closer
   * than half a handle to a pane, the handle can still overlap the pane by that much. The grid's last
   * column is the exception to "fully visible": the visible range reports it only when it is whole,
   * and a column wider than the viewport never is, so there the edge is read off the cell itself.
   *
   * @private
   * @param {number} row The renderable row of the selection's bottom-end corner.
   * @param {number} column The renderable column of the selection's bottom-end corner.
   * @returns {boolean}
   */
  canOverlayDrawFillCorner(row: number, column: number): boolean {
    if (this.wot.wtTable.name !== 'top') {
      return true;
    }

    const layout = this.getAdjustHandlesAxisLayout('column');

    if (getAxisSegment(layout, column) !== 'main') {
      return false;
    }

    return isTrackEdgeVisible(layout.visible, column, 'end') ||
      column === layout.total - 1 && this.isCellEndWithinHolder(row, column);
  }

  /**
   * Tells whether the inline-end edge of a cell lies within a pixel of this overlay's holder edge or
   * inside it. A fractional position (browser zoom) at the end of the scroll range reads as arrived.
   *
   * @private
   * @param {number} row The renderable row of the cell.
   * @param {number} column The renderable column of the cell.
   * @returns {boolean}
   */
  isCellEndWithinHolder(row: number, column: number): boolean {
    const { wtTable, wtSettings } = this.wot;
    const cell = wtTable.getCell(this.wot.createCellCoords(row, column));

    if (!isHTMLElement(cell)) {
      return false;
    }

    const { geometryReader } = this.wot.domBindings;
    const cellRect = geometryReader.getBoundingClientRect(cell);
    const holderRect = geometryReader.getBoundingClientRect(wtTable.holder);

    return wtSettings.getSetting('rtlMode') ?
      cellRect.left >= holderRect.left - 1 : cellRect.right <= holderRect.right + 1;
  }

  /**
   * Resolves which corner the fill handle is drawn for and which edges of the box lie inside a
   * merged block (DEV-143).
   *
   * A merged focus cell reaches `appear()` as one coordinate, so the box is measured from the
   * block's root cell, and each overlay renders that cell over its own band only. An overlay that
   * renders part of the block therefore measures a box ending on the freeze line. The
   * `onModifyGetCellCoords` setting reports the block's extent, and every edge the block reaches past
   * this overlay's band is interior: the overlay that renders the block's outline there draws it.
   * The same answer moves the fill-handle check onto the block's bottom-end corner. Not a layout
   * read, so `appear()` may ask it before its style writes. On an end overlay a second `'meta'`-sourced
   * hook call supplies the block's own first column, because the `'render'` answer of a virtualized
   * merge clamps it to the overlay's band. See {@link resolveBlockExtent} for what
   * counts as a usable extent - a plain cell must not lose its handle to an unrelated hook.
   *
   * @param {number} toRow The box's bottom row, clamped to this overlay's band.
   * @param {number} toColumn The box's end column, clamped to this overlay's band.
   * @param {boolean} isMultiple Whether the box spans more than one coordinate. A multi-cell range
   *   keeps all its edges; only the single-coordinate path measures a merged block from its root.
   * @param {RenderedBand} band This overlay's rendered band.
   * @returns {{ checkRow: number, checkCol: number, interiorEdges: InteriorEdges | null }}
   */
  resolveMergedBlockEdges(toRow: number, toColumn: number, isMultiple: boolean, band: RenderedBand) {
    const hookResult = this.wot.getSetting('onModifyGetCellCoords', toRow, toColumn, false, 'render');
    let blockExtent = resolveBlockExtent(hookResult);

    if (!blockExtent) {
      return { checkRow: toRow, checkCol: toColumn, interiorEdges: null };
    }

    const { wtTable } = this.wot;

    // With `mergeCells.virtualized` the `'render'` answer clamps the block's first column to the overlay's first
    // rendered one, which hides that the block starts before an end overlay's band. The block's own first column
    // tells it, so the start edge on the freeze line is seen as interior.
    if (INLINE_END_CLONE_TYPES.includes(wtTable.name)) {
      const ownExtent = resolveBlockExtent(
        this.wot.getSetting('onModifyGetCellCoords', toRow, toColumn, false, 'meta')
      );

      if (ownExtent) {
        blockExtent = [blockExtent[0], Math.min(blockExtent[1], ownExtent[1]), blockExtent[2], blockExtent[3]];
      }
    }

    return {
      checkRow: blockExtent[2],
      checkCol: blockExtent[3],
      interiorEdges: isMultiple ? null : getEdgesInsideBlock(blockExtent, band),
    };
  }

  /**
   * Hides the edges of a merged block's box that lie inside the block (see `getEdgesInsideBlock` in
   * `utils.ts`).
   *
   * @param {InteriorEdges} interiorEdges The edges to hide.
   */
  hideInteriorEdges(interiorEdges: InteriorEdges) {
    if (interiorEdges.top) {
      this.topStyle!.display = 'none';
    }
    if (interiorEdges.bottom) {
      this.bottomStyle!.display = 'none';
    }
    if (interiorEdges.start) {
      this.startStyle!.display = 'none';
    }
    if (interiorEdges.end) {
      this.endStyle!.display = 'none';
    }
  }

  /**
   * Show border around one or many cells: {@link Border#measure} first, then {@link Border#paint}.
   * A pass over many borders measures all of them before painting any (see `SelectionManager#render`).
   *
   * @param {Array} corners The corner coordinates.
   */
  appear(corners: number[]) {
    if (this.disabled) {
      return;
    }

    this.paint(corners, this.measure(corners));
  }

  /**
   * Reads every piece of geometry {@link Border#paint} needs. It must not write to the DOM: a write
   * between two geometry reads forces the browser to lay the table out again, and a pass over
   * thousands of borders then costs one layout per border.
   *
   * @param {Array} corners The corner coordinates.
   * @returns {BorderMeasurement|null} The measurement, or `null` when nothing is to be drawn.
   */
  measure(corners: number[]): BorderMeasurement | null {
    if (this.disabled) {
      return null;
    }

    let [fromRow, fromColumn, toRow, toColumn] = corners;

    // Capture the top-start corner before the clamping below mutates it — used to suppress the
    // master's boundary edge (so it isn't doubled by the frozen overlay's edge).
    const originalFromRow = fromRow;
    const originalFromColumn = fromColumn;

    // borders can not be rendered on headers so hide them
    if (fromRow < 0 && toRow < 0 || fromColumn < 0 && toColumn < 0) {
      return null;
    }

    const { wtTable, rootWindow } = this.wot;
    const { geometryReader } = this.wot.domBindings;
    const isMultiple = (fromRow !== toRow || fromColumn !== toColumn);
    const firstRenderedRow = wtTable.getFirstRenderedRow();
    const lastRenderedRow = wtTable.getLastRenderedRow();
    const firstRenderedColumn = wtTable.getFirstRenderedColumn();
    const lastRenderedColumn = wtTable.getLastRenderedColumn();

    if (
      firstRenderedColumn < 0 && lastRenderedColumn < 0 ||
      firstRenderedRow < 0 && lastRenderedRow < 0
    ) {
      // ...also when overlays have rendered only headers skip it
      return null;
    }

    let fromTD: HTMLElement | number;

    if (isMultiple) {
      fromColumn = Math.max(fromColumn, firstRenderedColumn);
      toColumn = Math.min(toColumn, lastRenderedColumn);
      fromRow = Math.max(fromRow, firstRenderedRow);
      toRow = Math.min(toRow, lastRenderedRow);

      if (toColumn < fromColumn || toRow < fromRow) {
        return null;
      }

      fromTD = wtTable.getCell(this.wot.createCellCoords(fromRow, fromColumn));

      if (!isHTMLElement(fromTD)) {
        return null;
      }
    } else {

      fromTD = wtTable.getCell(this.wot.createCellCoords(fromRow, fromColumn));

      if (!isHTMLElement(fromTD)) {
        return null;
      }
    }

    const toTD = isMultiple ? wtTable.getCell(this.wot.createCellCoords(toRow, toColumn)) : fromTD;
    const fromTDEl = fromTD;
    const toTDEl = isHTMLElement(toTD) ? toTD : fromTDEl;
    const fromOffset = geometryReader.offset(fromTDEl);
    const toOffset = isMultiple ? geometryReader.offset(toTDEl) : fromOffset;
    const containerOffset = geometryReader.offset(wtTable.TABLE);
    const minTop = fromOffset.top;
    const minLeft = fromOffset.left;
    const isRtl = this.wot.wtSettings.getSetting('rtlMode');

    let inlineStartPos = 0;
    let width = 0;

    if (isRtl) {
      const containerWidth = geometryReader.outerWidth(wtTable.TABLE);
      const fromWidth = geometryReader.outerWidth(fromTDEl);
      const gridRightPos = rootWindow.innerWidth - containerOffset.left - containerWidth;

      width = minLeft + fromWidth - toOffset.left;
      inlineStartPos = rootWindow.innerWidth - minLeft - fromWidth - gridRightPos - 1;

    } else {
      width = toOffset.left + geometryReader.outerWidth(toTDEl) - minLeft;
      inlineStartPos = minLeft - containerOffset.left - 1;
    }

    if (this.isEntireColumnSelected(fromRow, toRow)) {
      const modifiedValues = this.getDimensionsFromHeader(
        'columns', fromColumn, toColumn, originalFromRow, containerOffset
      );
      let fromTH = null;

      if (modifiedValues) {
        [fromTH, inlineStartPos, width] = modifiedValues;
      }

      if (fromTH) {
        fromTD = fromTH;
      }
    }

    let top = minTop - containerOffset.top - 1;
    let height = toOffset.top + geometryReader.outerHeight(toTDEl) - minTop;

    if (this.isEntireRowSelected(fromColumn, toColumn)) {
      const modifiedValues = this.getDimensionsFromHeader(
        'rows', fromRow, toRow, originalFromColumn, containerOffset
      );
      let fromTH = null;

      if (modifiedValues) {
        [fromTH, top, height] = modifiedValues;
      }

      if (fromTH) {
        fromTD = fromTH;
      }
    }

    const style = geometryReader.getComputedStyle(fromTDEl);

    // The top gridline sits INSIDE the cell when the cell draws its own top border, so the edge has
    // to move onto it. A cell in the first body row of a table that renders a head row draws no top
    // border - the column header owns that gridline (DEV-2786) - and the shared pixel is then the
    // last pixel of the top overlay, which paints at z-index 160 against this layer's 10. An edge
    // left centered on it loses half its thickness behind the column header, so both cases put the
    // visible edge at the cell's own top boundary. The row axis's twin of the inline-start case
    // below; `standsBelowColumnHeader` explains why it is read from the DOM.
    //
    // The column header test is not enough for the master table's own cells either. With the default
    // overscan the first visible row is not the first row of the body, and the first row after
    // `fixedRowsTop` is not either, yet the top overlay ends where such a cell starts. The rectangles
    // are asked, as they are for the inline-start edge below. An edge that lands exactly on a freeze line
    // is left alone, whether by index or because scrolling lined its row up: the master and the frozen
    // overlay draw its two halves around the line (see `drawFrozenBoundaryEdge`), and a shift would take
    // the master's half off it.
    if (parseFloat(style.borderTopWidth) > 0 || standsBelowColumnHeader(fromTDEl) ||
        (!this.isEdgeOnStartFreezeLine('row', originalFromRow) && this.isTopGridlineCoveredByOverlay(fromTDEl))) {
      top += 1;
      height = height > 0 ? height - 1 : 0;
    }
    // The inline-start gridline sits INSIDE the cell when the cell draws its own start border, so the
    // edge has to move onto it. A cell standing behind a row header draws no start border - the row
    // header owns that gridline (#6673) - and the shared pixel is then the last pixel of the
    // inline-start overlay, which paints at z-index 120 against this layer's 10. An edge left centered
    // on it would be hidden behind the row header, so both cases put the visible edge at the cell's
    // own inline-start boundary. Read from the DOM, not from a column index: with row headers no cell
    // owns that border, and `htFirstDatasetColumnNotRendered` takes it off the first rendered column
    // too.
    const ownsInlineStartBorder = parseFloat(style[isRtl ? 'borderRightWidth' : 'borderLeftWidth']) > 0;

    // The row header test is not enough for the master table's own cells. With the default overscan
    // the cell after the row header is a hidden column, so the first visible column of a scrolled grid
    // has a data cell as its previous sibling, and the first column past `fixedColumnsStart` has
    // another one, and the same holds for the top and bottom clones under the start corners. The overlay
    // that ends where such a cell starts covers its gridline all the same, so the rectangles are asked,
    // except for an edge on the freeze line itself, which the frozen overlay draws.
    if (ownsInlineStartBorder || standsBehindRowHeader(fromTDEl) ||
        (!this.isEdgeOnStartFreezeLine('column', originalFromColumn) &&
          this.isStartGridlineCoveredByOverlay(fromTDEl, isRtl))) {
      inlineStartPos += 1;
      width = width > 0 ? width - 1 : 0;
    }

    // A custom border's end or bottom edge on a freeze line runs under the frozen clone's first pixel column or
    // row, and no frozen overlay draws a copy of it. The edge is centered on its gridline (`paint()` places it
    // `ceil(width / 2)` past it), so the box shrinks by that much and the edge ends before the clone, whole. The
    // start and end edges then still meet the bottom edge, and the top and bottom edges the end edge, because
    // `paint()` extends them by the same amount. Only for an edge that is drawn: a cell whose edge on that side
    // is hidden (an interior cell of a range that runs into the frozen tracks) keeps its box, or its other edges
    // would stop short of the clone and leave a gap.
    // A merged cell arrives as its first cell, while its box (and so its bottom and end edges) is the whole
    // block's, so the lines are tested against the block's last row and column. An overlay that renders only
    // part of the block (one side of a freeze line it crosses) hides the edges inside the block, and keeps its
    // box, or its start and end (top and bottom) edges would stop short of the seam.
    const mergedBlockEdges = this.resolveMergedBlockEdges(toRow, toColumn, isMultiple, {
      firstRow: firstRenderedRow,
      lastRow: lastRenderedRow,
      firstColumn: firstRenderedColumn,
      lastColumn: lastRenderedColumn,
    });
    const [edgeRow, edgeColumn] = this.getCustomBorderEdgeCorner(corners);

    if (!this.settings.end?.hide && !mergedBlockEdges.interiorEdges?.end &&
        this.isCustomEndEdgeUnderInlineEndClone(edgeColumn)) {
      width = Math.max(width - Math.ceil(parseInt(this.endStyle!.width, 10) / 2), 0);
    }

    if (!this.settings.bottom?.hide && !mergedBlockEdges.interiorEdges?.bottom &&
        this.isCustomBottomEdgeUnderBottomClone(edgeRow)) {
      height = Math.max(height - Math.ceil(parseInt(this.bottomStyle!.height, 10) / 2), 0);
    }

    // Resolved before the first style write below: narrowing the handle box reads cell geometry, and
    // a read after the writes would force a second synchronous layout on every draw.
    const adjustHandlesPlan = this.planAdjustHandles(
      { top, inlineStart: inlineStartPos, width, height },
      corners,
      [fromRow, fromColumn, toRow, toColumn],
      fromTDEl,
      toTDEl,
    );

    return {
      fromRow,
      fromColumn,
      toRow,
      toColumn,
      toTDEl,
      toOffset,
      isMultiple,
      isRtl,
      top,
      inlineStartPos,
      width,
      height,
      adjustHandlesPlan,
      firstRenderedRow,
      lastRenderedRow,
      firstRenderedColumn,
      lastRenderedColumn,
      // The mobile handles are clamped to the table size, which paint() must not read between writes.
      tableSize: this.selectionHandles ?
        { width: wtTable.getWidth(), height: wtTable.getHeight() } : null,
      mergedBlockEdges,
      handlesOwnership: this.getMultipleSelectionHandlesOwnership(
        corners, mergedBlockEdges.checkRow, mergedBlockEdges.checkCol,
      ),
    };
  }

  /**
   * Whether an inline-start overlay is painted over the gridline in front of a cell of this table,
   * because its table ends where the cell starts. The master table's cells sit under the inline-start
   * clone, those of the top and bottom clones under the start corners. A cell of the inline-start
   * clone and of the corners is in the overlay's own layer, which draws the edge itself.
   *
   * @param {HTMLElement} cell The cell the border starts on.
   * @param {boolean} isRtl `true` when the grid is laid out right to left.
   * @returns {boolean}
   */
  isStartGridlineCoveredByOverlay(cell: HTMLElement, isRtl: boolean): boolean {
    const { wtOverlays } = this.wot.cloneSource ?? this.wot;
    const overlayRect = this.getCoveringOverlayRect({
      master: wtOverlays.inlineStartOverlay,
      top: wtOverlays.topInlineStartCornerOverlay,
      bottom: wtOverlays.bottomInlineStartCornerOverlay,
    });

    return overlayRect !== null &&
      isStartGapCovered(this.wot.domBindings.geometryReader.getBoundingClientRect(cell), overlayRect, isRtl);
  }

  /**
   * Whether the top overlay is painted over the gridline above a cell of this table, because its table
   * ends where the cell starts. The master table's cells sit under the top clone, those of the
   * inline-start and inline-end clones under the top corners. A cell of the top clone and of the corners
   * is in the overlay's own layer, which draws the edge itself.
   *
   * @param {HTMLElement} cell The cell the border starts on.
   * @returns {boolean}
   */
  isTopGridlineCoveredByOverlay(cell: HTMLElement): boolean {
    const { wtOverlays } = this.wot.cloneSource ?? this.wot;
    const overlayRect = this.getCoveringOverlayRect({
      master: wtOverlays.topOverlay,
      inline_start: wtOverlays.topInlineStartCornerOverlay,
      inline_end: wtOverlays.topInlineEndCornerOverlay,
    });

    return overlayRect !== null &&
      isTopGapCovered(this.wot.domBindings.geometryReader.getBoundingClientRect(cell), overlayRect);
  }

  /**
   * Reads the rectangle of the table of the overlay that covers this table, when that overlay renders.
   * A grid with nothing frozen on that side has no overlay there to paint over anything.
   *
   * @param {object} overlaysByTable The covering overlay by the name of the table it covers.
   * @returns {DOMRect|null}
   */
  getCoveringOverlayRect(overlaysByTable: Record<string, Overlay | undefined>): DOMRect | null {
    const { wtTable } = this.wot;
    const coveringOverlay = overlaysByTable[wtTable.isMaster ? 'master' : wtTable.name];

    if (!coveringOverlay?.needFullRender || !coveringOverlay.clone) {
      return null;
    }

    return this.wot.domBindings.geometryReader.getBoundingClientRect(coveringOverlay.clone.wtTable.TABLE);
  }

  /**
   * Writes the border from the measurement {@link Border#measure} took.
   *
   * The fill handle is normally centered on the selection's bottom-end corner, so half of it hangs
   * past that corner. Where that overhang cannot survive — a container edge, or a frozen pane that
   * clips or covers it — the handle is pulled back inside instead, and `wtCornerInlineEndEdge` /
   * `wtCornerBlockEndEdge` pull its hit area along. See {@link Border#isCornerLiftedAtInlineEnd} and
   * {@link Border#isCornerLiftedAtBlockEnd} for which edges those are.
   *
   * @param {Array} corners The corner coordinates.
   * @param {BorderMeasurement|null} measurement The measurement, or `null` to hide the border.
   */
  paint(corners: number[], measurement: BorderMeasurement | null) {
    if (this.disabled) {
      return;
    }

    // A selection flush against a frozen-pane boundary has its top/inline-start edge rendered by the
    // master on the freeze line, where the frozen overlay occludes it. Re-draw it inside the frozen
    // overlay so it stays visible; no-op without frozen rows or columns.
    //
    // When it draws, we return early and intentionally skip the rest: in these overlays the
    // selection's cell isn't rendered here, only the seam edge slice is.
    if (this.drawFrozenBoundaryEdge(corners)) {
      return;
    }

    if (!measurement) {
      this.disappear();

      return;
    }

    const { rootDocument, rootWindow, wtTable } = this.wot;
    const {
      fromRow, fromColumn, toRow, toColumn, toTDEl, toOffset, isMultiple, isRtl,
      top, inlineStartPos, width, height, adjustHandlesPlan,
      firstRenderedRow, lastRenderedRow, firstRenderedColumn, lastRenderedColumn, tableSize,
      mergedBlockEdges, handlesOwnership,
    } = measurement;
    const [originalFromRow, originalFromColumn, originalToRow, originalToColumn] = corners;
    const inlinePosProperty = isRtl ? 'right' : 'left';

    // Resolved in measure() (it asks a setting, never the DOM). Read before the long corner-geometry
    // comment below because the extensions it describes depend on it: an edge inside a merged block is
    // not drawn, so nothing extends toward it.
    const { checkRow, checkCol, interiorEdges } = mergedBlockEdges;

    // Corner geometry is resolved per edge rather than from a single `settings.border.width` delta,
    // which misaligns edges whose own width differs from the border-object default - e.g. a cell
    // shared by two overlapping custom-border ranges of different widths. Two distinct roles:
    //   - POSITION offset (bottom `top`, end inline-start) uses the edge's OWN half-thickness, so a
    //     straight run of same-width edges stays level across a shared cell.
    //   - LENGTH extension (so a corner is filled) uses the PERPENDICULAR edge's half-thickness - the
    //     edge it meets at that corner - so the horizontal line reaches, but does not overshoot, the
    //     vertical one. Using its own half-thickness would make a thick edge stick out past a thinner
    //     perpendicular edge.
    // For uniform-width borders every per-edge delta equals the old shared delta, so regular
    // selections are unaffected.
    // A corner is only filled when the perpendicular edge is actually drawn there. A horizontal edge
    // extends toward the end corner only if this cell has a visible end edge, and toward the bottom
    // only if it has a visible bottom edge. Without this, a per-cell custom border whose end/bottom
    // side is hidden (an interior or split-range edge) would still extend into the empty neighbor and
    // stick out. For regular selections the side settings are absent, so `!undefined?.hide` is `true`
    // and the extension behaves exactly as before. An edge inside a merged block is not drawn either,
    // so the same rule applies to it.
    const extendToEnd = !this.settings.end?.hide && !interiorEdges?.end;
    const extendToBottom = !this.settings.bottom?.hide && !interiorEdges?.bottom;
    const bottomThickness = parseInt(this.bottomStyle!.height, 10);
    const endThickness = parseInt(this.endStyle!.width, 10);
    const bottomDelta = Math.ceil(bottomThickness / 2);
    const endDelta = Math.ceil(endThickness / 2);
    const horizontalExtension = extendToEnd ? endDelta : 0;
    const verticalExtension = extendToBottom ? bottomDelta : 0;

    this.topStyle!.top = `${top}px`;
    this.topStyle![inlinePosProperty] = `${inlineStartPos}px`;
    this.topStyle!.width = `${width + horizontalExtension}px`;
    this.topStyle!.display = 'block';

    this.startStyle!.top = `${top}px`;
    this.startStyle![inlinePosProperty] = `${inlineStartPos}px`;
    this.startStyle!.height = `${height + verticalExtension}px`;
    this.startStyle!.display = 'block';

    this.bottomStyle!.top = `${top + height - bottomThickness + bottomDelta}px`;
    this.bottomStyle![inlinePosProperty] = `${inlineStartPos}px`;
    this.bottomStyle!.width = `${width + horizontalExtension}px`;
    this.bottomStyle!.display = 'block';

    this.endStyle!.top = `${top}px`;
    this.endStyle![inlinePosProperty] = `${inlineStartPos + width - endThickness + endDelta}px`;
    this.endStyle!.height = `${height + verticalExtension}px`;
    this.endStyle!.display = 'block';

    // A boundary edge owned by the frozen overlay must be hidden on every other overlay that would
    // redraw it in its regular flow, so the lines don't stack into a doubled border. The row-freeze
    // edge is hidden on the master and `inline_start`; the column-freeze edge on the master and `top`.
    // The `inline_end` clone keeps its copy of a row-freeze edge: the end corners (z-index 150 and 180,
    // against its 120) draw the end-column slice over it, which the hit test on the freeze line in
    // `tests/e2e/frozen-seam-edge-end-corners.spec.ts` pins.
    const overlayName = wtTable.name;

    // The master keeps drawing the seam top edge (its straddling lower half stays visible below the
    // frozen pane / editor); the frozen overlay adds the upper half on top of the pane. Only hide the
    // master when the whole selection is in frozen columns (then the inline-start pane occludes it and
    // the corner overlay owns the edge). `inline_start` always hides its row-edge duplicate.
    // A selected merged cell reaches the border as its first cell only, so "the whole selection" and its
    // bottom edge are read from the block's own extent. Only the master and the inline-start overlay ask:
    // for the top edge once that edge lies on the line, for the bottom edge whenever `fixedRowsBottom` is set.
    let blockEnd: [number, number] | null = null;
    const getBlockEnd = () => {
      blockEnd ??= this.getBlockEndCorner(
        originalFromRow === originalToRow && originalFromColumn === originalToColumn, originalToRow, originalToColumn,
      );

      return blockEnd;
    };
    const isSeamAllFrozenCols = () => getBlockEnd()[1] < (this.wot.getSetting('fixedColumnsStart') as number);

    if (this.isEdgeOnStartFreezeLine('row', originalFromRow) &&
        (overlayName === 'inline_start' || (wtTable.isMaster && isSeamAllFrozenCols()))) {
      this.topStyle!.display = 'none';
    }
    // Only by index: for a column that scrolling lined up, the frozen overlay's holder clips the edge at the line,
    // so the master keeps the half inside it. Not for a custom border (see `isEdgeOnStartFreezeLine`): the frozen
    // overlays do not draw it, so the master's copy is the only one.
    if (this.isFrozenBoundaryEdge('column', originalFromColumn) && !this.isCustomBorder() &&
        (wtTable.isMaster || overlayName === 'top' || overlayName === 'bottom')) {
      this.startStyle!.display = 'none';
    }
    // The inline-end mirror of the rule above: a selection starting at the first `fixedColumnsEnd` column has
    // its start edge drawn by the end overlay (and its corners). The master and the top/bottom overlays render
    // that column too, under the end overlay, but their copy sits one pixel off the freeze line and shows
    // beside the end overlay's, thickening the edge.
    if (this.isFrozenEndBoundaryOppositeEdge(originalFromColumn) &&
        (wtTable.isMaster || overlayName === 'top' || overlayName === 'bottom')) {
      this.startStyle!.display = 'none';
    }
    // The bottom-freeze edge straddles its seam: the master draws the half above the freeze line and
    // the `bottom` overlay the half below it (on top of the opaque bottom pane), so together they show
    // the full thickness in both selection and edit modes. Hide the master only when the whole
    // selection is in frozen columns (then the inline-start pane occludes it and the bottom corner owns
    // the edge); `inline_start` always hides its duplicate.
    // Not for a custom border: no frozen overlay draws a copy of it, so the copy here is the only one (the
    // `inline_start` clone's covers the frozen columns).
    const hidesBottomCopy = (overlayName === 'inline_start' || wtTable.isMaster) && !this.isCustomBorder();

    if (hidesBottomCopy && (this.wot.getSetting('fixedRowsBottom') as number) > 0 &&
        this.isEdgeOnBottomFreezeLine(getBlockEnd()[0]) && (overlayName === 'inline_start' || isSeamAllFrozenCols())) {
      this.bottomStyle!.display = 'none';
    }

    if (interiorEdges) {
      this.hideInteriorEdges(interiorEdges);
    }

    let cornerVisibleSetting = this.settings.border?.cornerVisible;

    cornerVisibleSetting = typeof cornerVisibleSetting === 'function' ?
      cornerVisibleSetting(this.settings.layerLevel) : cornerVisibleSetting;

    // The hook can move the corner onto a merged block's bottom-end, which an overlay rendering only
    // part of the block does not render. Only the overlay that does draws the handle; the others
    // would put one on the freeze line inside the block (DEV-143).
    // The `top` overlay also skips a corner on a column the viewport does not show. That check is
    // asked last, and only when this border draws a corner handle at all.
    const rendersFillCorner = checkRow <= lastRenderedRow && checkCol <= lastRenderedColumn &&
      Boolean(cornerVisibleSetting || this.selectionHandles) && this.canOverlayDrawFillCorner(checkRow, checkCol);

    this.cornerScrollbarAvoidance = { inlineStart: null, top: null };

    if (
      isMobileOrIpadOS() ||
      !cornerVisibleSetting ||
      !rendersFillCorner ||
      !this.isSouthEastOfAreaSelection(checkRow, checkCol)
    ) {
      this.cornerStyle!.display = 'none';

    } else {
      const cornerBorderWidth = Number(this.cornerDefaultStyle.borderWidth); // eslint-disable-line no-lonely-if

      this.cornerStyle!.top = `${top + height + this.cornerCenterPointOffset - cornerBorderWidth}px`;
      this.cornerStyle![inlinePosProperty] = `${
        inlineStartPos + width + this.cornerCenterPointOffset - (Number(this.cornerDefaultStyle.borderWidth))
      }px`;
      this.cornerStyle!.borderRightWidth = `${this.cornerDefaultStyle.borderWidth}px`;
      this.cornerStyle!.borderLeftWidth = `${this.cornerDefaultStyle.borderWidth}px`;
      this.cornerStyle!.borderBottomWidth = `${this.cornerDefaultStyle.borderWidth}px`;
      this.cornerStyle!.width = String(this.cornerDefaultStyle.width);

      // Hide the fill handle, so the possible further adjustments won't force unneeded scrollbars.
      this.cornerStyle!.display = 'none';

      let trimmingContainer: HTMLElement | Window = getTrimmingContainer(wtTable.TABLE);
      const trimToWindow = Object.is(trimmingContainer, rootWindow);

      if (trimToWindow) {
        trimmingContainer = rootDocument.documentElement;
      }

      // -1 was initially removed from the base position to compensate for the table border. We need to exclude it from
      // the corner width.
      const cornerBorderCompensation = parseInt(String(this.cornerDefaultStyle.borderWidth), 10) - 1;
      const cornerHalfWidth = Math.ceil(parseInt(String(this.cornerDefaultStyle.width), 10) / 2);
      const cornerHalfHeight = Math.ceil(parseInt(String(this.cornerDefaultStyle.height), 10) / 2);
      const fillHandleAnchor = this.getFillHandleAnchor(toTDEl, toOffset, trimToWindow);
      // A selected merged cell arrives as its first cell, while the handle sits on the block's corner: the
      // freeze-line and last-track tests below read the block's last rendered row and column.
      const [cornerRow, cornerColumn] = this.getRenderedBlockEndCorner(!isMultiple, toRow, toColumn);

      const inlineEndShift = this.getCornerScrollbarShift(cornerColumn, 'vertical', toTDEl, isRtl);
      const liftsAtInlineEnd = inlineEndShift !== null || this.isCornerLiftedAtInlineEnd(
        cornerColumn, fillHandleAnchor.left, toTDEl, trimmingContainer, isRtl
      );

      if (liftsAtInlineEnd) {
        const inlineStartPosition = Math.floor(
          inlineStartPos + width + this.cornerCenterPointOffset - cornerHalfWidth - cornerBorderCompensation
        ) - (inlineEndShift ?? 0);

        addClass(this.corner!, 'wtCornerInlineEndEdge');

        this.cornerStyle![inlinePosProperty] = `${inlineStartPosition - 1}px`;

        if (inlineEndShift !== null) {
          this.cornerScrollbarAvoidance.inlineStart = inlineStartPosition - 1;
        }
      } else {
        removeClass(this.corner!, 'wtCornerInlineEndEdge');
      }

      const blockEndShift = this.getCornerScrollbarShift(cornerRow, 'horizontal', toTDEl, isRtl);
      const liftsAtBlockEnd = blockEndShift !== null || this.isCornerLiftedAtBlockEnd(
        cornerRow, fillHandleAnchor.top, toTDEl, trimmingContainer
      );

      if (liftsAtBlockEnd) {
        const cornerTopPosition = Math.floor(
          top + height + this.cornerCenterPointOffset - cornerHalfHeight - cornerBorderCompensation
        ) - (blockEndShift ?? 0);

        addClass(this.corner!, 'wtCornerBlockEndEdge');

        this.cornerStyle!.top = `${cornerTopPosition - 1}px`;

        if (blockEndShift !== null) {
          this.cornerScrollbarAvoidance.top = cornerTopPosition - 1;
        }
      } else {
        removeClass(this.corner!, 'wtCornerBlockEndEdge');
      }

      // A moved handle can land on a resize pill (z-index 115) that cannot slide clear of it, such as
      // the end pill of a one-row range. The handle is the press the user aims at there, so it goes
      // just above the pills, still below every overlay clone (120 and up).
      this.cornerStyle!.zIndex = inlineEndShift !== null || blockEndShift !== null ? '116' : '';
      this.cornerStyle!.display = 'block';
    }

    if (this.selectionHandles) {
      this.updateMultipleSelectionHandlesPosition(
        corners[0],
        corners[1],
        toRow,
        toColumn,
        top,
        inlineStartPos,
        width,
        height,
        rendersFillCorner,
        tableSize,
        handlesOwnership,
        !isMultiple,
      );
    }

    this.applyAdjustHandles(adjustHandlesPlan, corners);

    let moveEnabled = this.settings.border?.moveEnabled;

    moveEnabled = typeof moveEnabled === 'function'
      ? moveEnabled(this.settings.layerLevel) : moveEnabled;

    // iPad reports a desktop UA (`isMobileBrowser()` is false) and kept this band
    // before DEV-1081. Gate it with `isMobileBrowser()` only — `isMobileOrIpadOS()`
    // would hide the band on iPad. Mobile range-handle UI stays on
    // `isMobileOrIpadOS()` (constructor / `adjustHandles` above).
    const ownedMoveZone = !isMobileBrowser() && moveEnabled && this.wot.getSetting('isDataViewInstance')
      ? this.getMoveZoneOwnership(corners, [fromRow, fromColumn, toRow, toColumn])
      : null;

    if (ownedMoveZone && ADJUST_HANDLE_EDGES.some(edge => ownedMoveZone[edge])) {
      if (!this.moveZone) {
        this.createMoveZone();
      }

      this.positionMoveZone(top, inlineStartPos, width, height, ownedMoveZone);
    } else if (this.moveZone) {
      this.moveZone.styles.top.display = 'none';
      this.moveZone.styles.bottom.display = 'none';
      this.moveZone.styles.start.display = 'none';
      this.moveZone.styles.end.display = 'none';
    }
  }

  /**
   * Check whether an entire column of cells is selected.
   *
   * @private
   * @param {number} startRowIndex Start row index.
   * @param {number} endRowIndex End row index.
   * @returns {boolean}
   */
  isEntireColumnSelected(startRowIndex: number, endRowIndex: number) {
    return startRowIndex === this.wot.wtTable.getFirstRenderedRow() &&
      endRowIndex === this.wot.wtTable.getLastRenderedRow();
  }

  /**
   * Check whether an entire row of cells is selected.
   *
   * @private
   * @param {number} startColumnIndex Start column index.
   * @param {number} endColumnIndex End column index.
   * @returns {boolean}
   */
  isEntireRowSelected(startColumnIndex: number, endColumnIndex: number) {
    return startColumnIndex === this.wot.wtTable.getFirstRenderedColumn() &&
      endColumnIndex === this.wot.wtTable.getLastRenderedColumn();
  }

  /**
   * Get left/top index and width/height depending on the `direction` provided.
   *
   * @private
   * @param {string} direction `rows` or `columns`, defines if an entire column or row is selected.
   * @param {number} fromIndex Start index of the selection.
   * @param {number} toIndex End index of the selection.
   * @param {number} headerIndex The unclamped selection corner on the perpendicular axis. A
   *   negative value is a header coordinate (`-1` is closest to the cells). A non-negative value is
   *   a body index and resolves to the closest header.
   * @param {number} containerOffset Offset of the container.
   * @returns {Array|boolean} Returns an array of [headerElement, inlineOrBlockStart, size] —
   *   `[th, left, width]` in LTR columns, `[th, right, width]` in RTL columns, `[th, top, height]`
   *   for rows — or `false` when the headers cannot be resolved.
   */
  getDimensionsFromHeader(
    direction: string, fromIndex: number, toIndex: number, headerIndex: number,
    containerOffset: { top: number; left: number }): false | [HTMLElement, number, number] {
    const { geometryReader } = this.wot.domBindings;
    const { wtTable } = this.wot;
    // Read off the master: a pinned clone's parent is its rail, not the grid root (DEV-127).
    const masterTable = this.wot.cloneSource?.wtTable ?? wtTable;
    const rootHotElement = masterTable.wtRootElement.parentNode as HTMLElement;
    let getHeaderFn: ((...args: unknown[]) => HTMLElement | undefined) | null = null;
    let dimensionFn: ((el: HTMLElement) => number) | null = null;
    let entireSelectionClassname: string | null = null;
    let dimensionProperty: 'top' | 'left' | null = null;
    let startHeader: HTMLElement | undefined | null = null;
    let endHeader: HTMLElement | undefined | null = null;

    switch (direction) {
      case 'rows':
        getHeaderFn = (...args: unknown[]) => wtTable.getRowHeader(args[0] as number, args[1] as number);
        dimensionFn = (el: HTMLElement) => geometryReader.outerHeight(el);
        entireSelectionClassname = 'ht__selection--rows';
        dimensionProperty = 'top';

        break;

      case 'columns':
        getHeaderFn = (...args: unknown[]) => wtTable.getColumnHeader(args[0] as number, args[1] as number);
        dimensionFn = (el: HTMLElement) => geometryReader.outerWidth(el);
        entireSelectionClassname = 'ht__selection--columns';
        dimensionProperty = 'left';
        break;
      default:
    }

    if (entireSelectionClassname && rootHotElement.classList.contains(entireSelectionClassname)) {
      const headerCount = direction === 'rows'
        ? wtTable.getRowHeadersCount()
        : wtTable.getColumnHeadersCount();

      if (!getHeaderFn || !dimensionFn) {
        return false;
      }

      const headerLevel = resolveHeaderLevel(headerCount, headerIndex);
      const closestLevel = headerCount - 1;
      const getHeader = (index: number, level: number) => getHeaderFn(index, level);
      const sizeFn = dimensionFn;

      startHeader = lookupSelectionHeader(getHeader, fromIndex, headerLevel, closestLevel, sizeFn);
      endHeader = lookupSelectionHeader(getHeader, toIndex, headerLevel, closestLevel, sizeFn);

      if (!startHeader || !endHeader) {
        return false;
      }

      const isRtl = this.wot.wtSettings.getSetting('rtlMode');
      const startHeaderOffset = geometryReader.offset(startHeader);
      const endOffset = geometryReader.offset(endHeader);
      const startOff = startHeaderOffset[dimensionProperty!];
      const endOff = endOffset[dimensionProperty!];
      const contOff = containerOffset[dimensionProperty!];
      const startSize = sizeFn(startHeader);
      const endSize = sizeFn(endHeader);
      const containerWidth = direction === 'columns' && isRtl
        ? geometryReader.outerWidth(wtTable.TABLE)
        : 0;
      const [index, dimension] = measureHeaderSelectionBox(
        direction === 'rows' ? 'rows' : 'columns',
        startOff,
        endOff,
        startSize,
        endSize,
        contOff,
        isRtl,
        containerWidth,
      );

      return [startHeader, index, dimension];
    }

    return false;
  }

  /**
   * Resolves the edge-adjustment handles (`selectionHandles`) for this overlay's slice of the
   * selection: which of them this overlay draws, and the box they are centered on. Reads only, so
   * `appear()` calls it before it writes any style (see {@link Border#applyAdjustHandles}).
   *
   * A selection that crosses a frozen-pane line is drawn once per overlay, each slice clamped to what
   * that overlay renders. The rules in `adjustHandlesOwnership.ts` give every handle exactly one
   * owning overlay and center it on the owner's visible segment. Without them each slice would carry
   * a full handle set, with handles on the freeze line in the middle of the selection.
   *
   * @private
   * @param {SelectionBox} box The selection box as drawn by this overlay.
   * @param {number[]} corners The raw `[fromRow, fromColumn, toRow, toColumn]` renderable corners.
   * @param {number[]} clampedCorners The corners clamped to the range this overlay renders.
   * @param {HTMLElement} fromTD The cell at the clamped top-start corner.
   * @param {HTMLElement} toTD The cell at the clamped bottom-end corner.
   * @returns {AdjustHandlesPlan|null} `null` when this overlay draws no handle.
   */
  planAdjustHandles(
    box: SelectionBox,
    corners: number[],
    clampedCorners: number[],
    fromTD: HTMLElement,
    toTD: HTMLElement,
  ): AdjustHandlesPlan | null {
    let adjustVisible = this.settings.border?.adjustHandlesVisible;

    adjustVisible = typeof adjustVisible === 'function'
      ? adjustVisible(this.settings.layerLevel) : adjustVisible;

    if (isMobileOrIpadOS() || !adjustVisible || !this.wot.getSetting('isDataViewInstance')) {
      return null;
    }

    const layout: AdjustHandlesLayout = {
      row: this.getAdjustHandlesAxisLayout('row'),
      column: this.getAdjustHandlesAxisLayout('column'),
    };
    const owned = getHandleOwnership(layout, corners, clampedCorners);

    if (!ADJUST_HANDLE_EDGES.some(edge => owned[edge])) {
      return null;
    }

    return {
      owned,
      box: this.getAdjustHandlesBox(layout, box, clampedCorners, fromTD, toTD),
    };
  }

  /**
   * Shows, positions, or hides the edge-adjustment handles as {@link Border#planAdjustHandles}
   * resolved them. Writes only.
   *
   * @private
   * @param {AdjustHandlesPlan|null} plan The resolved plan, or `null` to hide every handle.
   * @param {number[]} corners The raw `[fromRow, fromColumn, toRow, toColumn]` renderable corners.
   */
  applyAdjustHandles(plan: AdjustHandlesPlan | null, corners: number[]) {
    if (!plan) {
      this.hideAdjustHandles();

      return;
    }

    const adjustHandles = this.adjustHandles ?? this.createAdjustHandles();
    const { owned, box } = plan;

    this.positionAdjustHandles(box.top, box.inlineStart, box.width, box.height, corners);

    // Hide handles on an edge that lands on a frozen-pane line. This boundary rule is
    // intentionally Walkontable-local: Walkontable cannot import core helpers, so the
    // matching core-side check was removed as dead code — this is the single
    // authoritative enforcement point.
    const [fromRow, fromColumn, toRow, toColumn] = corners;
    const onSeam = {
      top: this.isFrozenBoundaryEdge('row', fromRow) || this.isFrozenBottomBoundaryOppositeEdge(fromRow),
      start: this.isFrozenBoundaryEdge('column', fromColumn) || this.isFrozenEndBoundaryOppositeEdge(fromColumn),
      bottom: this.isFrozenStartBoundaryOppositeEdge('row', toRow) || this.isFrozenBottomBoundaryEdge(toRow),
      end: this.isFrozenStartBoundaryOppositeEdge('column', toColumn) || this.isFrozenEndBoundaryEdge(toColumn),
    };

    ADJUST_HANDLE_EDGES.forEach((edge) => {
      if (!owned[edge] || onSeam[edge]) {
        adjustHandles.styles[edge].display = 'none';
      }
    });
  }

  /**
   * Hides the four edge-adjustment handles, if they have been created.
   *
   * @private
   */
  hideAdjustHandles() {
    if (!this.adjustHandles) {
      return;
    }

    ADJUST_HANDLE_EDGES.forEach((edge) => {
      this.adjustHandles!.styles[edge].display = 'none';
    });
  }

  /**
   * Tells which of the four `moveCells` bands this overlay draws for its slice of the selection. Reads
   * settings only, no DOM, so it is safe after `appear()` has written its styles (the shared axis
   * layout also carries the visible range, which the band rule does not use). Resolved independently
   * of {@link Border#planAdjustHandles}, which gives up when the adjust handles are off.
   *
   * @private
   * @param {number[]} corners The raw `[fromRow, fromColumn, toRow, toColumn]` renderable corners.
   * @param {number[]} clampedCorners The corners clamped to the range this overlay renders.
   * @returns {object} One flag per edge (`top`, `bottom`, `start`, `end`).
   */
  getMoveZoneOwnership(corners: number[], clampedCorners: number[]): Record<AdjustHandleEdge, boolean> {
    const layout: AdjustHandlesLayout = {
      row: this.getAdjustHandlesAxisLayout('row'),
      column: this.getAdjustHandlesAxisLayout('column'),
    };

    return getMoveZoneOwnership(layout, corners, clampedCorners);
  }

  /**
   * Resolves what the handle-ownership rules need to know about one axis: the frozen-pane segments,
   * which segment this overlay renders, and the master's visible range.
   *
   * The visible range, not the rendered one, is what decides. The master renders more tracks than it
   * shows (the rendering offset, the directional overscan, `renderAllRows`/`renderAllColumns`), and
   * those extra tracks sit behind a frozen pane or outside the holder. The range comes from the
   * snapshot the master draw cycle takes before the overlays render
   * (`Overlays#selectionVisibleRange`), so every overlay decides on the same one; before the first
   * snapshot it is read live.
   *
   * @private
   * @param {'row'|'column'} axis The axis to resolve.
   * @returns {AdjustHandlesAxisLayout}
   */
  getAdjustHandlesAxisLayout(axis: 'row' | 'column'): AdjustHandlesAxisLayout {
    const isRow = axis === 'row';
    const total = this.wot.getSetting(isRow ? 'totalRows' : 'totalColumns') as number;
    const fixedStart = this.wot.getSetting(isRow ? 'fixedRowsTop' : 'fixedColumnsStart') as number;
    const fixedEnd = this.wot.getSetting(isRow ? 'fixedRowsBottom' : 'fixedColumnsEnd') as number;
    const master = this.wot.cloneSource ?? this.wot;
    const snapshot = master.wtOverlays.selectionVisibleRange;

    return {
      total,
      main: [fixedStart, total - fixedEnd - 1],
      overlaySegment: getOverlaySegment(this.wot.wtTable.name, axis),
      visible: snapshot ? snapshot[axis] : this.readMasterVisibleRange(axis),
    };
  }

  /**
   * Reads the master's visible range on one axis directly, for a draw that has no snapshot yet.
   *
   * @private
   * @param {'row'|'column'} axis The axis to read.
   * @returns {AxisVisibleRange}
   */
  readMasterVisibleRange(axis: 'row' | 'column'): AxisVisibleRange {
    const masterTable = (this.wot.cloneSource ?? this.wot).wtTable;

    if (axis === 'row') {
      return {
        partial: [masterTable.getFirstPartiallyVisibleRow(), masterTable.getLastPartiallyVisibleRow()],
        full: [masterTable.getFirstVisibleRow(), masterTable.getLastVisibleRow()],
      };
    }

    return {
      partial: [masterTable.getFirstPartiallyVisibleColumn(), masterTable.getLastPartiallyVisibleColumn()],
      full: [masterTable.getFirstVisibleColumn(), masterTable.getLastVisibleColumn()],
    };
  }

  /**
   * Narrows this overlay's selection box to the part the handles are centered on: the selection
   * inside this overlay's own segment and, in the scrollable segment, inside the master's visible
   * range (`getHandlesSpan`). The master and the scroll-synced clones also render tracks nobody can see (the frozen
   * rows or columns at the start of their band while scrolled to it, and the rendering overscan), so
   * a handle centered on the whole box can land on the freeze line, behind a frozen pane, or outside
   * the holder. Reads cell geometry only for an edge it actually narrows.
   *
   * @private
   * @param {object} layout The per-axis layout (`row`, `column`).
   * @param {SelectionBox} box The selection box as drawn by this overlay.
   * @param {number[]} clampedCorners The corners clamped to the range this overlay renders.
   * @param {HTMLElement} fromTD The cell at the clamped top-start corner.
   * @param {HTMLElement} toTD The cell at the clamped bottom-end corner.
   * @returns {SelectionBox}
   */
  getAdjustHandlesBox(
    layout: AdjustHandlesLayout,
    box: SelectionBox,
    clampedCorners: number[],
    fromTD: HTMLElement,
    toTD: HTMLElement,
  ): SelectionBox {
    const [fromRow, fromColumn, toRow, toColumn] = clampedCorners;
    const [handlesFromRow, handlesToRow] = getHandlesSpan(layout.row, fromRow, toRow);
    const [handlesFromColumn, handlesToColumn] = getHandlesSpan(layout.column, fromColumn, toColumn);

    if (handlesFromRow > handlesToRow || handlesFromColumn > handlesToColumn) {
      return box;
    }

    const isRtl = this.wot.wtSettings.getSetting('rtlMode');
    const result = { ...box };
    const startEdge = (rect: DOMRectLike) => (isRtl ? rect.left + rect.width : rect.left);
    const endEdge = (rect: DOMRectLike) => (isRtl ? rect.left : rect.left + rect.width);

    const rows: [number, number] = [fromRow, toRow];
    const columns: [number, number] = [fromColumn, toColumn];

    if (handlesFromColumn !== fromColumn) {
      const delta = this.measureTrackEdgeDelta(fromTD, 'column', handlesFromColumn, 'start', rows, startEdge);

      result.inlineStart += delta;
      result.width -= delta;
    }
    if (handlesToColumn !== toColumn) {
      result.width -= this.measureTrackEdgeDelta(toTD, 'column', handlesToColumn, 'end', rows, endEdge);
    }
    if (handlesFromRow !== fromRow) {
      const delta = this.measureTrackEdgeDelta(fromTD, 'row', handlesFromRow, 'start', columns, rect => rect.top);

      result.top += delta;
      result.height -= delta;
    }
    if (handlesToRow !== toRow) {
      result.height -= this.measureTrackEdgeDelta(
        toTD, 'row', handlesToRow, 'end', columns, rect => rect.top + rect.height,
      );
    }

    return result;
  }

  /**
   * Measures how far a track's edge (the start or end edge of a row or column) lies from the same
   * edge of a reference cell, in pixels. Used to narrow a selection box by whole tracks without
   * re-deriving its border compensations.
   *
   * The edge is read from a rendered cell in that track whose own block starts (or ends) on it. A
   * merged cell stands for its whole block, and `getCell` resolves a covered coordinate to the
   * block's root, so the first cell tried may belong to a merge that reaches across the track's
   * edge; the next rows (or columns) of the selection are tried until one does not. The reference
   * cell needs no such care: the selection box was measured from it, so its edge is the box's edge
   * even when it is merged.
   *
   * @private
   * @param {HTMLElement} referenceTD The cell the box edge was computed from.
   * @param {'row'|'column'} axis The axis of the track.
   * @param {number} index The renderable index of the track.
   * @param {'start'|'end'} side Which edge of the track to measure.
   * @param {number[]} crossRange The `[from, to]` range to search on the other axis.
   * @param {Function} edge Picks the edge coordinate from a cell's document rect.
   * @returns {number} The absolute distance, or `0` when no rendered cell has its edge on the track.
   */
  measureTrackEdgeDelta(
    referenceTD: HTMLElement,
    axis: 'row' | 'column',
    index: number,
    side: 'start' | 'end',
    [crossFrom, crossTo]: [number, number],
    edge: (rect: DOMRectLike) => number,
  ): number {
    const { wtTable } = this.wot;
    const isColumn = axis === 'column';

    for (let cross = crossFrom; cross <= crossTo; cross++) {
      const cell = wtTable.getCell(this.wot.createCellCoords(isColumn ? cross : index, isColumn ? index : cross));
      const ownCoords = isHTMLElement(cell) ? wtTable.getCoords(cell) : null;

      if (ownCoords) {
        const ownIndex = (isColumn ? ownCoords.col : ownCoords.row) ?? -1;
        const span = isColumn ? (cell as HTMLTableCellElement).colSpan : (cell as HTMLTableCellElement).rowSpan;
        const edgeIndex = side === 'start' ? ownIndex : ownIndex + Math.max(span, 1) - 1;

        if (edgeIndex === index) {
          return Math.abs(edge(this.readCellRect(cell as HTMLElement)) - edge(this.readCellRect(referenceTD)));
        }
      }
    }

    return this.measureTrackEdgeDeltaFromSizes(referenceTD, axis, index, side);
  }

  /**
   * The fallback of {@link Border#measureTrackEdgeDelta} for a track on which no rendered cell has its
   * own edge: every cell there belongs to a merge reaching across it, as when the selection is itself
   * one merged block crossing a freeze line. The distance is then summed from the engine's own track
   * sizes (the size caches the viewport lays the grid out with), between the reference cell's edge and
   * the track's. It skips the border compensations the DOM path keeps, which costs at most a pixel of
   * centering on this rare path.
   *
   * @private
   * @param {HTMLElement} referenceTD The cell the box edge was computed from.
   * @param {'row'|'column'} axis The axis of the track.
   * @param {number} index The renderable index of the track.
   * @param {'start'|'end'} side Which edge of the track to measure.
   * @returns {number} The absolute distance, or `0` when the reference cell cannot be located or the
   * size cache is not built.
   */
  measureTrackEdgeDeltaFromSizes(
    referenceTD: HTMLElement,
    axis: 'row' | 'column',
    index: number,
    side: 'start' | 'end',
  ): number {
    const referenceCoords = this.wot.wtTable.getCoords(referenceTD);

    if (!referenceCoords) {
      return 0;
    }

    const isColumn = axis === 'column';
    const referenceIndex = (isColumn ? referenceCoords.col : referenceCoords.row) ?? -1;
    const span = Math.max(
      isColumn ? (referenceTD as HTMLTableCellElement).colSpan : (referenceTD as HTMLTableCellElement).rowSpan,
      1,
    );
    // An end edge lies where the next track starts.
    const referenceEdge = side === 'start' ? referenceIndex : referenceIndex + span;
    const trackEdge = side === 'start' ? index : index + 1;
    // Read the master's caches without building them: a build here, mid-draw, would skip a
    // recalculation the draw cycle still owes (see `table/drawCycle.ts`). An unbuilt cache reads 0.
    const { wtViewport } = this.wot.cloneSource ?? this.wot;
    const cache = isColumn ? wtViewport.columnWidthCache : wtViewport.rowHeightCache;

    return Math.abs(cache.getOffset(trackEdge) - cache.getOffset(referenceEdge));
  }

  /**
   * Reads a cell's document position and outer size through the geometry reader.
   *
   * @private
   * @param {HTMLElement} cell The cell element.
   * @returns {DOMRectLike}
   */
  readCellRect(cell: HTMLElement): DOMRectLike {
    const { geometryReader } = this.wot.domBindings;

    return {
      ...geometryReader.offset(cell),
      width: geometryReader.outerWidth(cell),
      height: geometryReader.outerHeight(cell),
    };
  }

  /**
   * Positions the four edge-adjustment handles at the midpoint of each edge, hiding any handle
   * whose edge is flush with the grid boundary. Called at the end of `appear()` when the
   * `selectionHandles` feature is enabled for this highlight.
   *
   * Handle dimensions are sourced from the `--ht-cell-selection-handle-size` and
   * `--ht-cell-selection-handle-length` CSS tokens via a cached stylesHandler read
   * (no layout-forcing DOM access). Top/bottom handles are horizontal pills
   * (width = length, height = size); start/end handles are vertical pills (width = size, height = length).
   *
   * @private
   * @param {number} top The selection border top (px, container-relative).
   * @param {number} inlineStart The selection border inline-start (px, container-relative).
   * @param {number} width The selection border width (px).
   * @param {number} height The selection border height (px).
   * @param {number[]} corners The raw `[fromRow, fromColumn, toRow, toColumn]` visual corners.
   */
  positionAdjustHandles(
    top: number, inlineStart: number, width: number, height: number, corners: number[]) {
    const isRtl = this.wot.wtSettings.getSetting('rtlMode');
    const inlineProp = isRtl ? 'right' : 'left';
    const [fromRow, fromColumn, toRow, toColumn] = corners;
    const lastRow = (this.wot.getSetting('totalRows') as number) - 1;
    const lastColumn = (this.wot.getSetting('totalColumns') as number) - 1;
    // Handle dimensions are read from the CSS token cache (not computed style — that would be a
    // layout-forcing read). Visual sizing lives in the stylesheet; JS reads the resolved token values.
    const stylesHandler = this.wot.wtSettings.getSetting('stylesHandler');
    const sizeRaw = stylesHandler.getCSSVariableValue('cell-selection-handle-size');
    const lengthRaw = stylesHandler.getCSSVariableValue('cell-selection-handle-length');
    const size = parseInt(sizeRaw !== null && sizeRaw !== undefined ? String(sizeRaw) : '8', 10);
    const length = parseInt(lengthRaw !== null && lengthRaw !== undefined ? String(lengthRaw) : '24', 10);

    // top/bottom handles are horizontal pills: width = length, height = size.
    const topW = length;
    const topH = size;
    const bottomW = length;
    const bottomH = size;

    // start/end handles are vertical pills: width = size, height = length.
    const startW = size;
    const startH = length;
    const endW = size;
    const endH = length;
    // Only ever called from `appear()` after the handles have been created.
    const s = this.adjustHandles!.styles;

    s.top.display = 'none';
    s.bottom.display = 'none';
    s.start.display = 'none';
    s.end.display = 'none';

    if (fromRow > 0) {
      s.top[inlineProp] = `${inlineStart + Math.round(width / 2) - Math.round(topW / 2)}px`;
      s.top.top = `${top - Math.round(topH / 2)}px`;
      s.top.display = 'block';
    }
    // A fill handle moved off an overlay scrollbar (DEV-982) can land where the bottom pill (a
    // last-column handle) or the end pill (a last-row handle) is centered. The pill is above the
    // handle, so a press there would resize instead of fill: slide that pill toward the selection's
    // start until it clears the handle and its hit area, but not past the selection's start.
    const avoidance = this.cornerScrollbarAvoidance ?? { inlineStart: null, top: null };
    const readToken = (name: string) => parseInt(String(stylesHandler.getCSSVariableValue(name) ?? '0'), 10) || 0;
    const autofillSize = readToken('cell-autofill-size');
    const autofillHit = readToken('cell-autofill-hit-area-size');
    const handleGap = Math.max(2, Math.ceil((autofillHit - autofillSize) / 2) + 1);

    if (toRow < lastRow) {
      let bottomStart = inlineStart + Math.round(width / 2) - Math.round(bottomW / 2);

      if (avoidance.inlineStart !== null && bottomStart + bottomW > avoidance.inlineStart - handleGap) {
        bottomStart = Math.max(inlineStart, avoidance.inlineStart - handleGap - bottomW);
      }

      s.bottom[inlineProp] = `${bottomStart}px`;
      s.bottom.top = `${top + height - Math.round(bottomH / 2)}px`;
      s.bottom.display = 'block';
    }

    if (fromColumn > 0) {
      s.start[inlineProp] = `${inlineStart - Math.round(startW / 2)}px`;
      s.start.top = `${top + Math.round(height / 2) - Math.round(startH / 2)}px`;
      s.start.display = 'block';
    }
    if (toColumn < lastColumn) {
      let endTop = top + Math.round(height / 2) - Math.round(endH / 2);

      if (avoidance.top !== null && endTop + endH > avoidance.top - handleGap) {
        endTop = Math.max(top, avoidance.top - handleGap - endH);
      }

      s.end[inlineProp] = `${inlineStart + width - Math.round(endW / 2)}px`;
      s.end.top = `${endTop}px`;
      s.end.display = 'block';
    }
  }

  /**
   * Change border style.
   *
   * @private
   * @param {string} borderElement Coordinate where add/remove border: top, bottom, start, end.
   * @param {object} border The border object descriptor.
   */
  changeBorderStyle(borderElement: 'top' | 'bottom' | 'start' | 'end', border: Record<string, unknown>) {
    const element = this[borderElement]!;
    const style = element.style;
    const borderStyle = border[borderElement] as Record<string, unknown>;

    if (!borderStyle || borderStyle.hide) {
      addClass(element, 'hidden');

    } else {
      if (hasClass(element, 'hidden')) {
        removeClass(element, 'hidden');
      }

      style.backgroundColor = String(borderStyle.color ?? '');

      if (borderElement === 'top' || borderElement === 'bottom') {
        style.height = `${borderStyle.width}px`;
      }

      if (borderElement === 'start' || borderElement === 'end') {
        style.width = `${borderStyle.width}px`;
      }
    }
  }

  /**
   * Change border style to default.
   *
   * @private
   * @param {string} position The position type ("top", "bottom", "start", "end") to change.
   */
  changeBorderToDefaultStyle(position: 'top' | 'bottom' | 'start' | 'end') {
    const defaultBorder = {
      width: 1,
      color: '#000',
    };
    const style = this[position]!.style;

    style.backgroundColor = defaultBorder.color;
    style.width = `${defaultBorder.width}px`;
    style.height = `${defaultBorder.width}px`;
  }

  /**
   * Toggle class 'hidden' to element.
   *
   * @private
   * @param {string} borderElement Coordinate where add/remove border: top, bottom, start, end.
   * @param {boolean} [remove] Defines type of the action to perform.
   */
  toggleHiddenClass(borderElement: 'top' | 'bottom' | 'start' | 'end', remove: boolean) {
    this.changeBorderToDefaultStyle(borderElement);

    const element = this[borderElement]!;

    if (remove) {
      addClass(element, 'hidden');
    } else {
      removeClass(element, 'hidden');
    }
  }

  /**
   * Hide border.
   */
  disappear() {
    this.topStyle!.display = 'none';
    this.bottomStyle!.display = 'none';
    this.startStyle!.display = 'none';
    this.endStyle!.display = 'none';
    this.cornerStyle!.display = 'none';

    if (this.selectionHandles) {
      this.selectionHandles.styles.top.display = 'none';
      this.selectionHandles.styles.topHitArea.display = 'none';
      this.selectionHandles.styles.bottom.display = 'none';
      this.selectionHandles.styles.bottomHitArea.display = 'none';
    }

    this.hideAdjustHandles();

    if (this.moveZone) {
      this.moveZone.styles.top.display = 'none';
      this.moveZone.styles.bottom.display = 'none';
      this.moveZone.styles.start.display = 'none';
      this.moveZone.styles.end.display = 'none';
    }
  }

  /**
   * Cleans up all the DOM state related to a Border instance. Call this prior to deleting a Border instance.
   */
  destroy() {
    this.eventManager.destroyWithOwnEventsOnly();
    this.main?.parentNode?.removeChild(this.main);
  }
}

export default Border;
