import { expect, test, type Page } from '@playwright/test';
import { settled } from './website-site';

/**
 * The wait every state that opens something ends on (`settled()` in `website-site.ts`; `tests/AGENTS.md`, "A11y: the
 * website scan"), on pages of its own. The scan runs the wait on production every run, where it meets only the popups
 * the site has today. This proves what those cannot show: that an element the site keeps below full opacity holds
 * still like any other, and that a popup which is still for now, because its fade or its content has yet to come, is
 * waited for.
 *
 * Nothing here reaches a network: each page is a document the test writes, with no request of its own. No test waits
 * on a clock either. The page counts the reads `settled()` makes of it, and a test changes the page right after the
 * read it names, so every case meets the wait at the same read on every run.
 */

interface Popup {
  /**
   * How many times `settled()` has read the page.
   */
  reads: number;
  /**
   * What the page does right after a read, by the read's number, from 1.
   */
  afterRead?: (read: number) => void;
  /**
   * The late item as every read before its fade found it.
   */
  beforeFade?: { opacity: string; animations: number };
  /**
   * Whether the late item's fade ran to its end.
   */
  fadeEnded?: boolean;
}

/**
 * Writes a popup into the page. The page counts the reads of `settled()`, which asks `document.getAnimations()` once
 * a read, and calls `afterRead()` when a read is over: after it, so the read reports the page as it was.
 *
 * @param page The page.
 * @param content The popup's content.
 */
async function popup(page: Page, content: string): Promise<void> {
  await page.setContent(`<!doctype html><html lang="en"><title>Popup</title><nav aria-label="Popup">${content}</nav><script>
    const animations = document.getAnimations.bind(document);

    window.reads = 0;
    document.getAnimations = () => {
      const read = window.reads += 1;

      queueMicrotask(() => window.afterRead?.(read));

      return animations();
    };
  </script></html>`);
}

/**
 * Reads each link of the popup: whether it has a box, and its opacity times its ancestors'.
 *
 * @param page The page.
 * @returns The links, in document order.
 */
async function links(page: Page) {
  return page.getByRole('link').evaluateAll(elements => elements.map((element) => {
    let opacity = 1;

    for (let node: Element | null = element; node; node = node.parentElement) {
      opacity *= Number(getComputedStyle(node).opacity);
    }

    return { link: element.textContent, box: element.getClientRects().length > 0, opacity };
  }));
}

test.describe('website settled', () => {
  test('an element the site keeps below full opacity holds still like any other', async({ page }) => {
    await popup(page, `<a href="#one">One</a><a href="#muted" style="opacity: 0.8">Muted</a>
      <ul style="opacity: 0; max-height: 0; overflow: hidden"><li><a href="#folded">Folded</a></li></ul>`);

    const still = [{ link: 'One', box: true, opacity: 1 }, { link: 'Muted', box: true, opacity: 0.8 }, { link: 'Folded', box: true, opacity: 0 }];

    // The role locator names all three: an item of a submenu folded this way keeps its box and its place in the
    // accessibility tree.
    expect(await links(page)).toEqual(still);
    await settled(page.getByRole('link'), 'the popup\'s links');
    expect(await links(page), 'the wait changed nothing and waited for no change').toEqual(still);
  });

  // The fade is made in the gap the wait exists for: after a read that found the popup still, with nothing running.
  // The first read is where the site makes its own fades. The third is the last one a wait of four still reads can
  // answer: a fade that starts there is what the size of the wait is for, so a shorter wait fails this test. The delay
  // is the site's stagger: an item whose turn comes later keeps the opacity its fade starts from, for longer here than
  // the whole wait, and only its animation says that it has yet to move.
  for (const [start, delay, when] of [[1, 0, 'after the first read'], [3, 0, 'after three still reads'],
    [1, 500, 'after the first read with a delay longer than the wait']] as const) {
    test(`a fade made ${when} is waited out`, async({ page }) => {
      await popup(page, '<a href="#one">One</a><a href="#late" style="opacity: 0">Late</a>');
      await page.evaluate(([at, wait]) => {
        const state = window as unknown as Popup;
        const late = document.querySelector<HTMLElement>('[href="#late"]')!;

        state.afterRead = (read) => {
          if (read === at) {
            state.beforeFade = { opacity: getComputedStyle(late).opacity, animations: late.getAnimations().length };
            late.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: wait, fill: 'both' }).finished.then(() => {
              state.fadeEnded = true;
            });
          }
        };
      }, [start, delay] as const);
      await settled(page.getByRole('link'), 'the popup\'s links');

      const state = await page.evaluate(() => {
        const { reads, beforeFade, fadeEnded } = window as unknown as Popup;

        return { reads, beforeFade, fadeEnded: fadeEnded === true };
      });

      expect(state.beforeFade, 'every read before the fade found the item still, at the opacity its fade starts from')
        .toEqual({ opacity: '0', animations: 0 });
      expect(state.reads, 'the fade started inside the wait').toBeGreaterThan(start);
      expect(state.fadeEnded, 'the wait returned after the fade ended').toBe(true);
      expect(await links(page)).toEqual([{ link: 'One', box: true, opacity: 1 }, { link: 'Late', box: true, opacity: 1 }]);
    });
  }

  test('a fade a script steps, with no animation, is waited out', async({ page }) => {
    await popup(page, '<a href="#one">One</a><a href="#late" style="opacity: 0">Late</a>');
    await page.evaluate(() => {
      const late = document.querySelector<HTMLElement>('[href="#late"]')!;

      // A step after every read: 0.2, 0.4, and so on to 1. No two reads in a row agree before the last step, and
      // nothing ever runs, so only the comparison of one read with the next can tell that the item moves.
      (window as unknown as Popup).afterRead = (read) => {
        late.style.opacity = String(Math.min(1, read / 5));
      };
    });
    await settled(page.getByRole('link'), 'the popup\'s links');

    expect(await page.evaluate(() => document.querySelector('[href="#late"]')!.getAnimations().length), 'no animation was made').toBe(0);
    expect(await links(page)).toEqual([{ link: 'One', box: true, opacity: 1 }, { link: 'Late', box: true, opacity: 1 }]);
  });

  test('a popup whose content has yet to arrive is waited for', async({ page }) => {
    await popup(page, '<p>One line of text at first.</p>');
    await page.evaluate(() => {
      // After the fifth read: later than a wait that took an empty popup for a still one would return.
      (window as unknown as Popup).afterRead = (read) => {
        if (read === 5) {
          document.querySelector('nav')!.insertAdjacentHTML('beforeend', '<a href="#late">Late</a>');
        }
      };
    });
    await settled(page.getByRole('link'), 'the popup\'s links');

    expect(await links(page)).toEqual([{ link: 'Late', box: true, opacity: 1 }]);
  });
});
