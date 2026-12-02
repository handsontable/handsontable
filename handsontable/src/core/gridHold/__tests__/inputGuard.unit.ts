import { InputGuard, shouldPreventDefault } from '../inputGuard';

/**
 * Builds the part of an event the guard reads. A real event cannot be marked as trusted from a script.
 *
 * @param {string} type The event type.
 * @param {number} timeStamp The time the event was created at.
 * @param {boolean} isTrusted Whether the user agent made the event.
 * @returns {Event}
 */
function input(type: string, timeStamp: number, isTrusted = true): Event {
  return { type, timeStamp, isTrusted } as Event;
}

describe('InputGuard', () => {
  let now: number;
  let guard: InputGuard;

  beforeEach(() => {
    now = 100;
    guard = new InputGuard(() => now);
  });

  it('should block nothing before the first activation', () => {
    expect(guard.blocks(input('mousedown', 50))).toBe(false);
    expect(guard.blocks(input('click', 50))).toBe(false);
  });

  it('should block every event while it is active', () => {
    guard.activate([]);

    expect(guard.blocks(input('mousedown', 100))).toBe(true);
    expect(guard.blocks(input('keydown', 100, false))).toBe(true);
    expect(guard.blocks(input('paste', 100))).toBe(true);
  });

  it('should block an event created before the release and let through one created after it', () => {
    guard.activate([]);
    now = 500;
    guard.release();

    expect(guard.blocks(input('mousedown', 499))).toBe(true);
    expect(guard.blocks(input('keydown', 500))).toBe(true);
    expect(guard.blocks(input('mousedown', 501))).toBe(false);
  });

  it('should block the end of a press that began before the release, until a new press begins', () => {
    guard.activate([]);
    now = 500;
    guard.release();

    expect(guard.blocks(input('mouseup', 510))).toBe(true);
    expect(guard.blocks(input('click', 511))).toBe(true);
    expect(guard.blocks(input('mousedown', 600))).toBe(false);
    expect(guard.blocks(input('mouseup', 610))).toBe(false);
    expect(guard.blocks(input('click', 611))).toBe(false);
  });

  it('should not apply the wait for a press to an event made by a script', () => {
    guard.activate([]);
    now = 500;
    guard.release();

    expect(guard.blocks(input('click', 510, false))).toBe(false);
  });

  it('should keep the answer for an event it judged as blocked', () => {
    const queued = input('keydown', 400);

    guard.activate([]);
    now = 500;
    guard.release();

    expect(guard.blocks(queued)).toBe(true);
    expect(guard.wasBlocked(queued)).toBe(true);
    expect(guard.wasBlocked(input('keydown', 600))).toBe(false);
  });

  it('should stop a blocked event on a guarded element and prevent its default action', () => {
    const element = document.createElement('div');
    const child = document.createElement('button');
    const listener = jest.fn();

    element.appendChild(child);
    document.body.appendChild(element);
    child.addEventListener('click', listener);
    guard.activate([element]);

    const blocked = new MouseEvent('click', { bubbles: true, cancelable: true });

    child.dispatchEvent(blocked);

    expect(listener).not.toHaveBeenCalled();
    expect(blocked.defaultPrevented).toBe(true);

    now = -1;
    guard.release();
    child.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    expect(listener).toHaveBeenCalledTimes(1);

    guard.destroy();
    element.remove();
  });

  it('should remove its listeners on destroy', () => {
    const element = document.createElement('div');
    const listener = jest.fn();

    element.addEventListener('mousedown', listener);
    guard.activate([element]);
    guard.destroy();
    guard.activate([]);
    element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('shouldPreventDefault', () => {
  it('should never prevent a touch event, so a touch scroll keeps working', () => {
    expect(shouldPreventDefault(new Event('touchstart', { cancelable: true }))).toBe(false);
    expect(shouldPreventDefault(new Event('touchend', { cancelable: true }))).toBe(false);
  });

  it('should leave Tab alone, so the focus can leave the grid', () => {
    expect(shouldPreventDefault(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))).toBe(false);
    expect(shouldPreventDefault(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true })
    )).toBe(false);
  });

  it('should leave a key pressed with Ctrl, Meta or Alt to the browser', () => {
    const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { cancelable: true, ...init });

    expect(shouldPreventDefault(key({ key: 'r', ctrlKey: true }))).toBe(false);
    expect(shouldPreventDefault(key({ key: 'w', metaKey: true }))).toBe(false);
    expect(shouldPreventDefault(key({ key: 'F4', altKey: true }))).toBe(false);
  });

  it('should prevent a plain key, a press and a paste', () => {
    expect(shouldPreventDefault(new KeyboardEvent('keydown', { key: 'a', cancelable: true }))).toBe(true);
    expect(shouldPreventDefault(new MouseEvent('mousedown', { cancelable: true }))).toBe(true);
    expect(shouldPreventDefault(new Event('paste', { cancelable: true }))).toBe(true);
  });

  it('should not prevent an event that cannot be canceled', () => {
    expect(shouldPreventDefault(new MouseEvent('mousedown', { cancelable: false }))).toBe(false);
  });
});
