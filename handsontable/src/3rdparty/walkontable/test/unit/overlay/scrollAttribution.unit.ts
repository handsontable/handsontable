import { ScrollAttribution } from '../../../src/overlay/scroll/scrollAttribution';

describe('ScrollAttribution', () => {
  let attribution: ScrollAttribution;

  beforeEach(() => {
    attribution = new ScrollAttribution();
  });

  it('should not attribute a scroll that nothing explains', () => {
    expect(attribution.isScrollAttributedToInput(120)).toBe(false);
    expect(attribution.consumeScroll(120)).toBe(false);
  });

  describe('the ledger of written positions', () => {
    it('should attribute a scroll to the position the engine wrote, however late it is observed', () => {
      attribution.noteEngineWrite(300);

      expect(attribution.consumeScroll(300)).toBe(true);
      expect(attribution.consumeScroll(300)).toBe(true);
    });

    it('should take a difference below one pixel for the written position', () => {
      attribution.noteEngineWrite(300);

      expect(attribution.consumeScroll(300.4)).toBe(true);
      expect(attribution.consumeScroll(299.2)).toBe(true);
    });

    it('should not attribute a scroll to another position', () => {
      attribution.noteEngineWrite(300);

      expect(attribution.consumeScroll(329)).toBe(false);
    });

    it('should spend the entry once a scroll left it, so a return to that position is not the engine\'s', () => {
      attribution.noteEngineWrite(300);
      attribution.consumeScroll(329);

      expect(attribution.consumeScroll(300)).toBe(false);
    });

    it('should follow the last of several writes', () => {
      attribution.noteEngineWrite(300);
      attribution.noteEngineWrite(387);

      expect(attribution.consumeScroll(387)).toBe(true);
    });

    it('should spend the entry when an input state attributes a scroll to another position', () => {
      attribution.noteEngineWrite(300);
      attribution.notePointerDown({ onScroller: true, startsAutoscroll: false });

      expect(attribution.consumeScroll(900)).toBe(true);

      attribution.notePointerUp();
      attribution.noteScrollEnd();

      expect(attribution.consumeScroll(300)).toBe(false);
    });
  });

  describe('a scroll event', () => {
    it('should keep its verdict for a draw that runs after the gesture closed', () => {
      attribution.notePointerDown({ onScroller: true, startsAutoscroll: false });
      attribution.notePointerUp();
      attribution.noteScroll(640);
      attribution.noteScrollEnd();

      expect(attribution.consumeScroll(640)).toBe(true);
      expect(attribution.consumeScroll(669)).toBe(false);
    });

    it('should not carry its verdict to another position', () => {
      attribution.noteTouchStart();
      attribution.noteScroll(640);
      attribution.noteTouchEnd();

      expect(attribution.consumeScroll(700)).toBe(false);
    });

    it('should keep an unattributed verdict when an input starts before the draw', () => {
      attribution.noteScroll(640);
      attribution.noteTouchStart();

      expect(attribution.consumeScroll(640)).toBe(false);
    });
  });

  describe('a pointer', () => {
    it('should attribute every scroll while it is held on the grid', () => {
      attribution.notePointerDown({ onScroller: false, startsAutoscroll: false });

      expect(attribution.consumeScroll(10)).toBe(true);
      expect(attribution.consumeScroll(2000)).toBe(true);
    });

    it('should attribute nothing after a release from the grid\'s content', () => {
      attribution.notePointerDown({ onScroller: false, startsAutoscroll: false });
      attribution.notePointerUp();

      expect(attribution.consumeScroll(10)).toBe(false);
    });

    it('should keep attributing after a released scrollbar, until `scrollend`', () => {
      attribution.notePointerDown({ onScroller: true, startsAutoscroll: false });
      attribution.notePointerUp();

      expect(attribution.consumeScroll(10)).toBe(true);
      expect(attribution.consumeScroll(60)).toBe(true);

      attribution.noteScrollEnd();

      expect(attribution.consumeScroll(90)).toBe(false);
    });

    it('should keep attributing after the browser took the pointer over, until `scrollend`', () => {
      attribution.notePointerDown({ onScroller: false, startsAutoscroll: false });
      attribution.notePointerCancel();

      expect(attribution.consumeScroll(10)).toBe(true);

      attribution.noteScrollEnd();

      expect(attribution.consumeScroll(90)).toBe(false);
    });

    it('should ignore a release with no press before it', () => {
      attribution.notePointerUp();
      attribution.notePointerCancel();

      expect(attribution.consumeScroll(10)).toBe(false);
    });

    it('should attribute the autoscroll a middle press starts, past its release and `scrollend`', () => {
      attribution.notePointerDown({ onScroller: false, startsAutoscroll: true });
      attribution.notePointerUp();
      attribution.noteScrollEnd();

      expect(attribution.consumeScroll(10)).toBe(true);
    });

    it('should end the autoscroll at the next input', () => {
      attribution.notePointerDown({ onScroller: false, startsAutoscroll: true });
      attribution.notePointerUp();
      attribution.notePointerDown({ onScroller: false, startsAutoscroll: false });
      attribution.notePointerUp();

      expect(attribution.consumeScroll(10)).toBe(false);
    });
  });

  describe('a touch', () => {
    it('should attribute every scroll while it is on the grid', () => {
      attribution.noteTouchStart();

      expect(attribution.consumeScroll(10)).toBe(true);
    });

    it('should attribute the momentum of a touch that moved, until `scrollend`', () => {
      attribution.noteTouchStart();
      attribution.noteTouchMove();
      attribution.noteTouchEnd();

      expect(attribution.consumeScroll(10)).toBe(true);
      expect(attribution.consumeScroll(400)).toBe(true);

      attribution.noteScrollEnd();

      expect(attribution.consumeScroll(430)).toBe(false);
    });

    it('should attribute nothing after a tap', () => {
      attribution.noteTouchStart();
      attribution.noteTouchEnd();

      expect(attribution.consumeScroll(10)).toBe(false);
    });

    it('should not count a move with no touch on the grid', () => {
      attribution.noteTouchMove();
      attribution.noteTouchEnd();

      expect(attribution.consumeScroll(10)).toBe(false);
    });
  });

  describe('a key', () => {
    it('should attribute the scroll of a key the browser scrolls with, until `scrollend`', () => {
      attribution.noteKeyDown(true);

      expect(attribution.consumeScroll(40)).toBe(true);

      attribution.noteScrollEnd();

      expect(attribution.consumeScroll(80)).toBe(false);
    });

    it('should attribute nothing to a key the grid handles: its scroll is in the ledger', () => {
      attribution.noteKeyDown(false);

      expect(attribution.consumeScroll(40)).toBe(false);
    });
  });

  describe('a browser without `scrollend`', () => {
    it('should keep a gesture open until the next input starts', () => {
      attribution.noteTouchStart();
      attribution.noteTouchMove();
      attribution.noteTouchEnd();

      expect(attribution.consumeScroll(10)).toBe(true);
      expect(attribution.consumeScroll(5000)).toBe(true);

      attribution.noteKeyDown(false);

      expect(attribution.consumeScroll(5029)).toBe(false);
    });

    it('should close a gesture at the next tap and at the next press', () => {
      attribution.notePointerDown({ onScroller: true, startsAutoscroll: false });
      attribution.notePointerUp();
      attribution.noteTouchStart();
      attribution.noteTouchEnd();

      expect(attribution.consumeScroll(10)).toBe(false);

      attribution.noteKeyDown(true);
      attribution.notePointerDown({ onScroller: false, startsAutoscroll: false });
      attribution.notePointerUp();

      expect(attribution.consumeScroll(40)).toBe(false);
    });
  });
});
