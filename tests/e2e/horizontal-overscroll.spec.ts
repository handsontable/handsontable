import { test, expect, CROSS_BROWSER_TAG, THEMES_TAG } from '../fixtures/test';
import { HorizontalOverscrollPage, PAGE_START, type WheelSpot } from '../fixtures/pages/HorizontalOverscrollPage';

/**
 * A sideways swipe over a grid that is already at its edge must not reach the page, because the browser
 * reads it as Back. The gesture itself cannot be driven from a test, so this pins its two causes: the
 * page does not move sideways, and the wheel event is canceled (Safari goes Back on an event nobody
 * canceled, whatever `overscroll-behavior` says).
 *
 * The scrollbar strip has its own case in `scrollbar-proxies.spec.ts`, which needs classic scrollbars.
 */
test.describe('sideways wheel at the edge of the grid', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  const spots: WheelSpot[] = ['cell', 'rowHeader', 'columnHeader', 'frozenColumn', 'frozenRow', 'corner'];

  spots.forEach((spot) => {
    test(`stays in the grid over the ${spot}, and a vertical one still scrolls the page`, async({
      page, theme, bundle,
    }) => {
      const grid = new HorizontalOverscrollPage(page, theme, bundle);

      await grid.goto('sized');

      expect(await grid.wheelOver(spot, -60, 0)).toBe(true);

      await grid.expectVerticalWheelMovesPage(spot);

      expect((await grid.pageOffset()).x).toBe(PAGE_START.x);
    });
  });

  test('stays in the grid at the far edge', async({ page, theme, bundle }) => {
    const grid = new HorizontalOverscrollPage(page, theme, bundle);

    await grid.goto('sized');
    await grid.scrollGridToEnd();

    expect(await grid.wheelOver('corner', 60, 0)).toBe(true);

    await grid.expectVerticalWheelMovesPage('corner');

    expect((await grid.pageOffset()).x).toBe(PAGE_START.x);
  });

  test('stays in an RTL grid at its start edge', async({ page, theme, bundle }) => {
    const grid = new HorizontalOverscrollPage(page, theme, bundle);

    await grid.goto('sized', 'rtl');

    expect(await grid.wheelOver('cell', 60, 0)).toBe(true);
    expect(await grid.wheelOver('corner', 60, 0)).toBe(true);

    await grid.expectVerticalWheelMovesPage('corner');

    expect((await grid.pageOffset()).x).toBe(PAGE_START.x);
  });

  test('stays in a grid that has only a width', async({ page, theme, bundle }) => {
    const grid = new HorizontalOverscrollPage(page, theme, bundle);

    await grid.goto('width');

    expect(await grid.wheelOver('cell', -60, 0)).toBe(true);
    expect(await grid.wheelOver('corner', -60, 0)).toBe(true);

    await grid.expectVerticalWheelMovesPage('corner');

    expect((await grid.pageOffset()).x).toBe(PAGE_START.x);
  });

  test('stays in the grid over a text that is cut short', async({ page, theme, bundle }) => {
    const grid = new HorizontalOverscrollPage(page, theme, bundle);

    await grid.goto('sized');

    expect(await grid.wheelOver('truncatedText', -60, 0)).toBe(true);
  });

  test('still scrolls an element inside a cell', async({ page, theme, bundle }) => {
    const grid = new HorizontalOverscrollPage(page, theme, bundle);

    await grid.goto('sized');
    await grid.scrollInnerTo(100);

    expect(await grid.wheelOver('innerScroller', -40, 0)).toBe(false);
    await expect.poll(() => grid.innerScrollLeft()).toBeLessThan(100);
  });

  (['cell', 'rowHeader'] as const).forEach((spot) => {
    [-1, -20].forEach((deltaX) => {
      test(`leaves a mostly vertical wheel over the ${spot} to the page (deltaX ${deltaX})`, async({
        page, theme, bundle,
      }) => {
        const grid = new HorizontalOverscrollPage(page, theme, bundle);

        await grid.goto('sized');

        expect(await grid.wheelOver(spot, deltaX, -60)).toBe(false);
        await expect.poll(async() => (await grid.pageOffset()).y).toBe(PAGE_START.y - 60);
      });
    });
  });

  test('keeps an uneven step of a slow swipe, and lets a vertical wheel after it scroll the page', async({
    page, theme, bundle,
  }) => {
    const grid = new HorizontalOverscrollPage(page, theme, bundle);

    await grid.goto('sized');

    expect(await grid.swipeOver('cell', [[-2, 0], [-1, -1]])).toEqual([true, true]);
    expect(await grid.wheelOver('cell', 0, -60)).toBe(false);
    await expect.poll(() => grid.pageOffset()).toEqual({ x: PAGE_START.x, y: PAGE_START.y - 60 });
  });

  test('scrolls the page when the grid has nothing to scroll sideways', async({ page, theme, bundle }) => {
    const grid = new HorizontalOverscrollPage(page, theme, bundle);

    await grid.goto('fits');

    expect(await grid.wheelOver('cell', -60, 0)).toBe(false);
    await expect.poll(async() => (await grid.pageOffset()).x).toBeLessThan(PAGE_START.x);
  });

  test('scrolls the page sideways when all columns fit, also after a step that scrolled the rows', async({
    page, theme, bundle,
  }) => {
    const grid = new HorizontalOverscrollPage(page, theme, bundle);

    await grid.goto('fits');

    expect(await grid.swipeOver('cell', [[-20, 3], [-20, 0], [-20, 0]])).toEqual([true, false, false]);
    await expect.poll(async() => (await grid.pageOffset()).x).toBe(PAGE_START.x - 40);
  });

  test('scrolls the page when the page owns the columns', async({ page, theme, bundle }) => {
    const grid = new HorizontalOverscrollPage(page, theme, bundle);

    await grid.goto('window');

    expect(await grid.wheelOver('frozenColumn', -60, 0)).toBe(false);
    await expect.poll(async() => (await grid.pageOffset()).x).toBeLessThan(PAGE_START.x);
  });
});

test.describe('overscroll-behavior of the holders', { tag: [THEMES_TAG, CROSS_BROWSER_TAG] }, () => {
  test('stays at its default, so a slightly diagonal wheel still scrolls the page', async({ page, theme, bundle }) => {
    const grid = new HorizontalOverscrollPage(page, theme, bundle);

    await grid.goto('sized');
    expect(await grid.holderOverscroll()).toEqual(['auto auto']);

    await grid.goto('width');
    expect(await grid.holderOverscroll()).toEqual(['auto auto']);
  });
});
