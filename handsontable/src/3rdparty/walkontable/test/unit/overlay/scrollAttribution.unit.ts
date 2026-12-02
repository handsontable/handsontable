import {
  ENGINE_WRITE_WINDOW,
  INPUT_ATTRIBUTION_WINDOW,
  SCROLL_CHAIN_WINDOW,
  ScrollAttribution,
} from '../../../src/overlay/scroll/scrollAttribution';

describe('ScrollAttribution', () => {
  let time = 0;
  let attribution: ScrollAttribution;

  beforeEach(() => {
    time = 10000;
    attribution = new ScrollAttribution(() => time);
  });

  it('should not attribute a scroll that follows no input', () => {
    expect(attribution.isScrollAttributedToInput()).toBe(false);
    expect(attribution.consumeScroll()).toBe(false);
  });

  it('should attribute a scroll that follows an input inside the window, and not after it', () => {
    attribution.noteInput();
    time += INPUT_ATTRIBUTION_WINDOW;

    expect(attribution.isScrollAttributedToInput()).toBe(true);

    time += 1;

    expect(attribution.isScrollAttributedToInput()).toBe(false);
  });

  it('should attribute every scroll while a pointer is held, and the one its release leaves', () => {
    attribution.notePointerDown();
    time += 60000;

    expect(attribution.consumeScroll()).toBe(true);

    attribution.notePointerUp();
    attribution.noteScrollEnd();

    expect(attribution.isScrollAttributedToInput()).toBe(true);

    time += INPUT_ATTRIBUTION_WINDOW + 1;

    expect(attribution.isScrollAttributedToInput()).toBe(false);
  });

  it('should attribute every scroll while a touch is held', () => {
    attribution.noteTouchStart();
    time += 60000;

    expect(attribution.consumeScroll()).toBe(true);

    attribution.noteTouchEnd();
    time += INPUT_ATTRIBUTION_WINDOW + SCROLL_CHAIN_WINDOW + 1;

    expect(attribution.consumeScroll()).toBe(false);
  });

  it('should spend an engine write on the first scroll that follows it', () => {
    attribution.noteEngineWrite();

    expect(attribution.consumeScroll()).toBe(true);

    attribution.noteScrollEnd();

    expect(attribution.consumeScroll()).toBe(false);
  });

  it('should drop an engine write no scroll consumed inside its window', () => {
    attribution.noteEngineWrite();
    time += ENGINE_WRITE_WINDOW + 1;

    expect(attribution.consumeScroll()).toBe(false);
  });

  it('should chain the scrolls of one gesture, frame after frame, until the chain window passes', () => {
    attribution.noteInput();

    expect(attribution.consumeScroll()).toBe(true);

    for (let frame = 0; frame < 100; frame++) {
      time += 16;

      expect(attribution.consumeScroll()).toBe(true);
    }

    time += SCROLL_CHAIN_WINDOW + 1;

    expect(attribution.consumeScroll()).toBe(false);
  });

  it('should end the chain at `scrollend`', () => {
    attribution.noteInput();
    attribution.consumeScroll();

    for (let frame = 0; frame < 20; frame++) {
      time += 16;

      expect(attribution.consumeScroll()).toBe(true);
    }

    attribution.noteScrollEnd();
    time += 16;

    expect(attribution.consumeScroll()).toBe(false);
  });

  it('should not let an unattributed scroll open a chain', () => {
    expect(attribution.consumeScroll()).toBe(false);

    time += 16;

    expect(attribution.consumeScroll()).toBe(false);
  });
});
