import { flip, flipByKey, restingRect } from '../flip';
import { mountDragEnv, placeRect, rectOf, stubReducedMotion } from './helpers/dragEnv';
import type { MountedDragEnv } from './helpers/dragEnv';

/**
 * Makes an element report a 100 x 20 rect at the given place: jsdom has no layout.
 *
 * @param {HTMLElement} el The element.
 * @param {number} left The left edge.
 * @param {number} top The top edge.
 */
function place(el: HTMLElement, left: number, top: number): void {
  placeRect(el, left, top, 100, 20);
}

let env: MountedDragEnv;
let stage: HTMLElement;

/**
 * Builds two elements side by side.
 *
 * @returns {{a: HTMLElement, b: HTMLElement}}
 */
function setup() {
  const a = document.createElement('span');
  const b = document.createElement('span');

  stage.append(a, b);
  place(a, 0, 0);
  place(b, 100, 0);

  return { a, b };
}

beforeAll(() => {
  env = mountDragEnv();
});

afterAll(() => {
  env.destroy();
});

beforeEach(() => {
  stage = document.createElement('div');
  document.body.appendChild(stage);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  // @ts-expect-error jsdom has no matchMedia; remove the stub.
  delete window.matchMedia;
  stage.remove();
});

describe('flip', () => {
  it('should slide moved elements from their old place and clear the transform on transitionend', () => {
    const { a, b } = setup();
    const mutate = jest.fn(() => {
      b.after(a);
      place(a, 100, 0);
      place(b, 0, 0);
    });

    flip(env, [a, b], mutate);
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(b.nextElementSibling).toBe(a);
    // a moved right by 100: it starts 100 px to the left of its new place and slides to 0.
    expect(a.style.transform).toBe('translate(0px, 0px)');
    expect(a.style.transition).toContain('150ms');
    expect(a.style.transition).toContain('ease-out');
    expect(b.style.transform).toBe('translate(0px, 0px)');

    a.dispatchEvent(new Event('transitionend'));
    expect(a.style.transform).toBe('');
    expect(a.style.transition).toBe('');
    // b waits for its own transitionend.
    expect(b.style.transform).not.toBe('');
    b.dispatchEvent(new Event('transitionend'));
  });

  it('should start from the inverted offset before it releases the slide', () => {
    const { a, b } = setup();
    const seen: string[] = [];

    flip(env, [a, b], () => {
      b.after(a);
      place(a, 100, 0);
      place(b, 0, 0);

      const after = a.getBoundingClientRect;

      // The reflow read after the inverted transform records the starting offset.
      a.getBoundingClientRect = () => {
        seen.push(a.style.transform);

        return after();
      };
    });
    expect(seen).toContain('translate(-100px, 0px)');
  });

  it('should clear the transform after a timeout when no transitionend comes', () => {
    jest.useFakeTimers();

    const { a, b } = setup();

    flip(env, [a, b], () => {
      place(a, 0, 30);
    });
    expect(a.style.transform).toBe('translate(0px, 0px)');
    // b did not move: untouched.
    expect(b.style.transform).toBe('');
    jest.advanceTimersByTime(500);
    expect(a.style.transform).toBe('');
    expect(a.style.transition).toBe('');
  });

  it('should keep a newer slide when the timeout of an older one fires', () => {
    jest.useFakeTimers();

    const { a } = setup();

    flip(env, [a], () => place(a, 0, 30));
    jest.advanceTimersByTime(150);
    flip(env, [a], () => place(a, 0, 60));
    // The first slide's fallback fires here; the second slide still runs.
    jest.advanceTimersByTime(100);
    expect(a.style.transform).toBe('translate(0px, 0px)');
    jest.advanceTimersByTime(150);
    expect(a.style.transform).toBe('');
  });

  it('should remove its transitionend listeners once the slides end', () => {
    jest.useFakeTimers();

    const { a, b } = setup();
    const before = env.countListeners();

    flip(env, [a, b], () => {
      place(a, 100, 0);
      place(b, 0, 0);
    });
    expect(env.countListeners()).toBe(before + 2);
    a.dispatchEvent(new Event('transitionend'));
    jest.advanceTimersByTime(500);
    expect(env.countListeners()).toBe(before);
  });

  it('should only mutate under prefers-reduced-motion: reduce', () => {
    stubReducedMotion(true);

    const { a, b } = setup();
    const mutate = jest.fn(() => {
      place(a, 100, 0);
      place(b, 0, 0);
    });

    flip(env, [a, b], mutate);
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(a.style.transform).toBe('');
    expect(a.style.transition).toBe('');
    expect(b.style.transform).toBe('');
  });

  it('should animate when reduced motion is not requested', () => {
    stubReducedMotion(false);

    const { a, b } = setup();

    flip(env, [a, b], () => place(a, 100, 0));
    expect(a.style.transform).toBe('translate(0px, 0px)');
    a.dispatchEvent(new Event('transitionend'));
  });
});

describe('flipByKey', () => {
  /**
   * Builds a pill of a re-render: the old pills are replaced by new elements, matched by `data-key`.
   *
   * @param {string} key The pill's key.
   * @param {number} left The left edge.
   * @param {number} top The top edge.
   * @returns {HTMLElement}
   */
  function pill(key: string, left: number, top: number): HTMLElement {
    const el = document.createElement('span');

    el.dataset.key = key;
    place(el, left, top);

    return el;
  }

  it('should slide the new element of each key from where the old one was', () => {
    const seen: string[] = [];

    stage.append(pill('region', 0, 0), pill('year', 0, 40));

    flipByKey(env, stage, '[data-key]', el => el.dataset.key, () => {
      const region = pill('region', 0, 40);
      const year = pill('year', 0, 0);
      const read = year.getBoundingClientRect;

      // The flush reads the first moved element (year, first in the new order).
      year.getBoundingClientRect = () => {
        seen.push(year.style.transform);

        return read();
      };
      stage.replaceChildren(year, region);
    });

    const region = stage.querySelector<HTMLElement>('[data-key="region"]') as HTMLElement;
    const year = stage.querySelector<HTMLElement>('[data-key="year"]') as HTMLElement;

    expect(seen).toContain('translate(0px, 40px)');
    expect(region.style.transform).toBe('translate(0px, 0px)');
    expect(region.style.transition).toContain('150ms');
    expect(year.style.transform).toBe('translate(0px, 0px)');
    region.dispatchEvent(new Event('transitionend'));
    expect(region.style.transform).toBe('');
    year.dispatchEvent(new Event('transitionend'));
  });

  it('should leave new keys, unmoved elements, and elements without a key alone', () => {
    stage.append(pill('region', 0, 0));

    flipByKey(env, stage, '[data-key]', el => (el.dataset.key === 'skip' ? undefined : el.dataset.key), () => {
      stage.replaceChildren(pill('region', 0, 0), pill('year', 50, 0), pill('skip', 90, 0));
    });

    stage.querySelectorAll<HTMLElement>('[data-key]').forEach(el => expect(el.style.transform).toBe(''));
  });

  it('should only mutate under prefers-reduced-motion: reduce', () => {
    stubReducedMotion(true);

    const mutate = jest.fn(() => stage.replaceChildren(pill('region', 0, 40)));

    stage.append(pill('region', 0, 0));
    flipByKey(env, stage, '[data-key]', el => el.dataset.key, mutate);

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(stage.querySelector<HTMLElement>('[data-key]')?.style.transform).toBe('');
  });
});

describe('restingRect', () => {
  it('should subtract an in-flight translate', () => {
    const el = document.createElement('div');

    stage.appendChild(el);
    el.style.transform = 'translate(10px, 5px)';
    jest.spyOn(el, 'getBoundingClientRect').mockReturnValue(rectOf(110, 25, 50, 20));
    jest.spyOn(window, 'getComputedStyle')
      .mockReturnValue({ transform: 'matrix(1, 0, 0, 1, 10, 5)' } as CSSStyleDeclaration);
    expect(restingRect(el)).toEqual({ left: 100, top: 20, right: 150, bottom: 40 });
  });
});
