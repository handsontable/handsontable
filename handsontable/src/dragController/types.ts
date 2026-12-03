/**
 * Why a drag ended without a release.
 */
export type CancelReason =
  'escape' | 'contextmenu' | 'pointercancel' | 'lostcapture' | 'blur' | 'api' | 'dataReplace' | 'replaced' | 'destroy';

/**
 * An event that can start, move or end a drag.
 */
export type DragEvent = MouseEvent | PointerEvent | TouchEvent;

/**
 * The kind of input that started a drag. The move and release events of a session are of the same kind.
 */
export type DragInputKind = 'mouse' | 'pointer' | 'touch';

/**
 * What the owner of a drag passes to `DragController#press()`.
 */
export interface DragOptions {
  /**
   * The object the drag belongs to (a plugin instance, the `TableView`). `isDragging(owner)`,
   * `isPressed(owner)` and `cancelOwner(owner)` compare against it.
   */
  owner: object;
  /**
   * When the press becomes a drag. A number is the distance in pixels (`Math.hypot` from the press point)
   * the pointer must move; with `0` (the default), the first move starts the drag. A function gets the
   * distance from the press point on each axis (`dx`, `dy`, in client pixels) and returns `true` once the
   * press is a drag. It runs for every move while the press has not become a drag yet, and may cancel the
   * session.
   */
  threshold?: number | ((dx: number, dy: number) => boolean);
  /**
   * Captures the pointer on the pressed element when the drag starts. Pointer presses only.
   */
  capture?: boolean;
  /**
   * `true` (the default): the controller listens for the moves and the release. `false`: the owner
   * calls `session.move()` and `session.release()` itself.
   */
  trackMove?: boolean;
  /**
   * `true`: Escape also cancels the session before the threshold. For an owner that shows its drag UI at
   * press time (MoveCells, the freeze bar). `false` (the default): Escape cancels only a session past the
   * threshold.
   */
  escapeCancelsPress?: boolean;
  /**
   * `true`: the Escape that cancels the session is also stopped in the capture phase of the window, so no
   * document or element listener sees it. `false` (the default): it is only prevented.
   */
  stopEscapePropagation?: boolean;
  /**
   * Runs for every move while the press has not passed the threshold yet, after the threshold check. It
   * never runs once the drag started, nor after a cancel (a cancelled press reports nothing).
   */
  onPressMove?(event: DragEvent): void;
  /**
   * Runs once when the pointer passes the threshold, right before the first `onMove`.
   */
  onStart?(event: DragEvent): void;
  /**
   * Runs for every move after the threshold.
   */
  onMove?(event: DragEvent): void;
  /**
   * Runs once for a release after the threshold.
   */
  onRelease(event: DragEvent): void;
  /**
   * Runs once for a release before the threshold.
   */
  onClick?(event: DragEvent): void;
  /**
   * Runs once when the drag ends without a release.
   */
  onCancel(reason: CancelReason): void;
}

/**
 * One press, from `press()` to its settle.
 */
export interface DragSession {
  /**
   * Feeds a move to the session. Used by owners that pass `trackMove: false`.
   */
  move(event: DragEvent): void;
  /**
   * Feeds the release to the session. Used by owners that pass `trackMove: false`.
   */
  release(event: DragEvent): void;
  /**
   * `true` once the pointer has passed the threshold.
   */
  readonly started: boolean;
}
