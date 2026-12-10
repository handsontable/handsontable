import { test, expect, type Page } from '@playwright/test';

/**
 * The Cookiebot consent banner follows the docs color theme.
 *
 * Cookiebot draws its banner in the page DOM (`#CybotCookiebotDialog`) and styles it with a light
 * template it attaches through `document.adoptedStyleSheets`. An adopted sheet comes after every
 * document stylesheet in the cascade, so the docs' dark styles in
 * `src/styles/components/cookiebot.css` win only through higher specificity.
 *
 * The spec replaces `uc.js` with a stub, so the result does not depend on Cookiebot's servers, its
 * banner settings, or the visitor's region. The stub renders the banner's main controls and adopts
 * a copy of the rules the live template uses for them (values measured on the live docs), which
 * keeps the cascade the same as in production.
 *
 * The page has no `CookieConsent` cookie: the banner shows only to a visitor without one.
 */
const PAGE_PATH = '/docs/javascript-data-grid/';
const WHITE = 'rgb(255, 255, 255)';
const TEMPLATE_LINK = 'rgb(42, 78, 239)';
const TEMPLATE_BLUE = 'rgb(16, 50, 207)';

const COOKIEBOT_TEMPLATE_CSS = `
#CybotCookiebotDialog * { background: transparent; color: inherit; outline: 0; }
#CybotCookiebotDialog { background-color: #fff; color: #141414; box-shadow: 0 32px 68px rgba(0,0,0,.3); }
#CybotCookiebotDialog { --cybot-fader-color: #ffffff; }
#CybotCookiebotDialogPoweredbyCybot svg { fill: #141414; }
#CybotCookiebotDialog #CybotCookiebotBannerCloseButtonE2E,
#CybotCookiebotDialog .CybotCookiebotBannerCloseButton { fill: #141414; }
#CybotCookiebotDialog #CybotCookiebotDialogBodyContentText a { color: #2a4eef; text-decoration: none; }
#CybotCookiebotDialog.CybotEdge #CybotCookiebotDialogBodyEdgeMoreDetails a { color: #1032cf; }
#CybotCookiebotDialogFooter .CybotCookiebotDialogBodyButton {
  background-color: transparent; border: 2px solid #1032cf; color: #141414;
}
#CybotCookiebotDialogFooter #CybotCookiebotDialogBodyButtonAccept {
  background-color: #1032cf; border-color: #1032cf; color: #fff;
}
#CybotCookiebotDialog :focus-visible { outline: 2px solid #1032cf; outline-offset: 2px; }
#CybotCookiebotDialogNav .CybotCookiebotDialogNavItemLink { border-bottom: 1px solid #fff; color: #141414; }
#CybotCookiebotDialogNav .CybotCookiebotDialogNavItemLink.CybotCookiebotDialogActive {
  border-bottom-color: #1032cf; color: #1032cf;
}
#CybotCookiebotDialog .CybotCookiebotDialogBodyLevelButtonSlider { background-color: #141414; }
#CybotCookiebotDialog .CybotCookiebotDialogBodyLevelButtonSlider::before { background-color: #fff; content: ""; }
#CybotCookiebotDialog input:checked + .CybotCookiebotDialogBodyLevelButtonSlider { background-color: #1032cf; }
`;

const COOKIEBOT_STUB = `
(function () {
  window.Cookiebot = window.CookieConsent = { hasResponse: false };

  function render() {
    var dialog = document.createElement('div');

    dialog.id = 'CybotCookiebotDialog';
    dialog.className = 'CybotEdge CybotCookiebotDialogActive';
    dialog.setAttribute('role', 'region');
    dialog.innerHTML = [
      '<a id="CybotCookiebotDialogPoweredbyCybot" href="#">',
      '<svg viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10"></rect></svg></a>',
      '<button id="CybotCookiebotBannerCloseButtonE2E" class="CybotCookiebotBannerCloseButton" aria-label="Close">',
      '<svg viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10"></rect></svg></button>',
      '<h2 id="CybotCookiebotDialogBodyContentTitle">Privacy options</h2>',
      '<div id="CybotCookiebotDialogBodyContentText">We use cookies. <a href="#">Privacy policy</a></div>',
      '<div id="CybotCookiebotDialogBodyEdgeMoreDetails">',
      '<a id="CybotCookiebotDialogBodyEdgeMoreDetailsLink" href="#">Show details</a></div>',
      '<div id="CybotCookiebotDialogNav">',
      '<a id="cb-tab-consent" class="CybotCookiebotDialogNavItemLink CybotCookiebotDialogActive" href="#">Consent</a>',
      '<a id="cb-tab-details" class="CybotCookiebotDialogNavItemLink" href="#">Details</a></div>',
      '<div id="CybotCookiebotDialogTabContent">',
      '<input id="cb-toggle-on" type="checkbox" checked aria-label="Statistics">',
      '<span id="cb-slider-on" class="CybotCookiebotDialogBodyLevelButtonSlider"></span>',
      '<input id="cb-toggle-off" type="checkbox" aria-label="Marketing">',
      '<span id="cb-slider-off" class="CybotCookiebotDialogBodyLevelButtonSlider"></span></div>',
      '<div class="CybotCookiebotScrollContainer"><div id="cb-scroll" style="height: 2em; overflow-y: auto">',
      '<p>Necessary</p><p>Preferences</p><p>Statistics</p><p>Marketing</p></div></div>',
      '<div id="CybotCookiebotDialogFooter">',
      '<button id="CybotCookiebotDialogBodyButtonDecline" class="CybotCookiebotDialogBodyButton">',
      'Allow necessary cookies only</button>',
      '<button id="CybotCookiebotDialogBodyButtonAccept" class="CybotCookiebotDialogBodyButton">Allow all</button>',
      '</div>',
    ].join('');
    document.body.appendChild(dialog);

    var sheet = new CSSStyleSheet();

    sheet.replaceSync(${JSON.stringify(COOKIEBOT_TEMPLATE_CSS)});
    document.adoptedStyleSheets = document.adoptedStyleSheets.concat(sheet);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render);
  } else {
    render();
  }
})();
`;

/**
 * Opens the docs page with the Cookiebot stub and no consent cookie, in the given theme.
 *
 * @param page The page.
 * @param theme The docs color theme.
 */
async function openWithBanner(page: Page, theme: 'light' | 'dark') {
  if (process.env.PASS_COOKIE) {
    await page.context().addCookies([
      {
        name: '70d6d6e3-3a3e-4392-a095-5fe2a6b8bd70',
        value: process.env.PASS_COOKIE,
        domain: 'dev.handsontable.com',
        path: '/',
        expires: -1,
        httpOnly: false,
        secure: false,
        sameSite: 'Lax',
      },
    ]);
  }

  await page.route(/consent\.cookiebot\.com\/uc\.js/, route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: COOKIEBOT_STUB,
  }));
  await page.addInitScript(() => {
    localStorage.setItem('hot-docs-chat-open', 'false');
  });
  await page.emulateMedia({ colorScheme: theme });
  await page.goto(PAGE_PATH, { waitUntil: 'load' });
  await page.evaluate((selectedTheme) => {
    document.documentElement.setAttribute('data-theme', selectedTheme);
  }, theme);

  // A missing dialog means the route did not match and the real uc.js ran instead.
  await expect(page.locator('#CybotCookiebotDialog')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.adoptedStyleSheets.length)).toBeGreaterThan(0);
}

interface BannerColors {
  background: string;
  backgroundLuminance: number;
  linkColor: string;
  linkUnderlined: boolean;
  acceptFill: string;
  focusVisible: boolean;
  focusOutlineStyle: string;
  activeTab: number;
  tab: number;
  trackOn: number;
  trackOff: number;
  knobOnTrackOn: number;
  knobOnTrackOff: number;
  scrollbarColor: string;
  scrollbarThumb: number;
  title: number;
  text: number;
  link: number;
  moreDetails: number;
  declineText: number;
  declineBorder: number;
  acceptText: number;
  logo: number;
  close: number;
  focusRing: number;
}

/**
 * Reads the banner's colors and their contrast ratios against the banner background
 * (the Allow all text against the button fill).
 *
 * @param page The page.
 */
async function readBannerColors(page: Page): Promise<BannerColors> {
  // Reach Allow necessary cookies only by keyboard, so `:focus-visible` matches and the ring
  // color read below is the one a keyboard user sees.
  await page.locator('#CybotCookiebotDialogBodyButtonAccept').focus();
  await page.keyboard.press('Shift+Tab');

  return page.evaluate(() => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;

    // Any CSS color (oklch included) to sRGB channels, through the canvas.
    const toRgb = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = '#000';
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);

      return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
    };
    const luminance = (color: string) => {
      const [r, g, b] = toRgb(color).map((channel) => {
        const value = channel / 255;

        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });

      return (0.2126 * r) + (0.7152 * g) + (0.0722 * b);
    };
    const ratio = (a: string, b: string) => {
      const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);

      return (high + 0.05) / (low + 0.05);
    };
    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);

    const background = style('#CybotCookiebotDialog').backgroundColor;
    const declineButton = document.querySelector('#CybotCookiebotDialogBodyButtonDecline')!;
    const decline = getComputedStyle(declineButton);
    const accept = style('#CybotCookiebotDialogBodyButtonAccept');
    const link = style('#CybotCookiebotDialogBodyContentText a');
    const trackOn = style('#cb-slider-on').backgroundColor;
    const trackOff = style('#cb-slider-off').backgroundColor;
    const knob = getComputedStyle(document.querySelector('#cb-slider-on')!, '::before').backgroundColor;
    const asRgb = (color: string) => `rgb(${toRgb(color).join(', ')})`;
    // `scrollbar-color` is `auto` or `<thumb> <track>`; a transparent track shows the banner.
    const scrollbarColor = style('#cb-scroll').scrollbarColor;
    const [thumb, track] = scrollbarColor.match(/[a-z]+\([^)]*\)|#[0-9a-f]+/gi) ?? [];
    const trackOrBackground = !track || /^rgba\(.*,\s*0\)$|^transparent$/.test(track) ? background : track;

    return {
      background: asRgb(background),
      backgroundLuminance: luminance(background),
      linkColor: asRgb(link.color),
      linkUnderlined: link.textDecorationLine.includes('underline'),
      acceptFill: asRgb(accept.backgroundColor),
      focusVisible: declineButton.matches(':focus-visible'),
      focusOutlineStyle: decline.outlineStyle,
      activeTab: ratio(style('#cb-tab-consent').color, background),
      tab: ratio(style('#cb-tab-details').color, background),
      trackOn: ratio(trackOn, background),
      trackOff: ratio(trackOff, background),
      knobOnTrackOn: ratio(knob, trackOn),
      knobOnTrackOff: ratio(knob, trackOff),
      scrollbarColor,
      scrollbarThumb: thumb ? Math.min(ratio(thumb, trackOrBackground), ratio(thumb, background)) : 0,
      title: ratio(style('#CybotCookiebotDialogBodyContentTitle').color, background),
      text: ratio(style('#CybotCookiebotDialogBodyContentText').color, background),
      link: ratio(style('#CybotCookiebotDialogBodyContentText a').color, background),
      moreDetails: ratio(style('#CybotCookiebotDialogBodyEdgeMoreDetailsLink').color, background),
      declineText: ratio(decline.color, background),
      declineBorder: ratio(decline.borderTopColor, background),
      acceptText: ratio(accept.color, accept.backgroundColor),
      logo: ratio(style('#CybotCookiebotDialogPoweredbyCybot svg').fill, background),
      close: ratio(style('#CybotCookiebotBannerCloseButtonE2E').fill, background),
      focusRing: ratio(decline.outlineColor, background),
    };
  });
}

/**
 * Asserts the banner is dark and every part of it meets WCAG 2.2 AA contrast: 4.5:1 for text
 * (1.4.3), 3:1 for control edges, icons, toggle tracks and knobs, the scrollbar thumb, and the
 * focus ring (1.4.11). A
 * link in running text is underlined, because its color stands under 3:1 from the text (1.4.1).
 *
 * @param colors The banner colors.
 */
function expectDarkBanner(colors: BannerColors) {
  expect(colors.backgroundLuminance, `banner background ${colors.background}`).toBeLessThan(0.05);
  expect(colors.title).toBeGreaterThanOrEqual(4.5);
  expect(colors.text).toBeGreaterThanOrEqual(4.5);
  expect(colors.link).toBeGreaterThanOrEqual(4.5);
  expect(colors.linkUnderlined).toBe(true);
  expect(colors.activeTab).toBeGreaterThanOrEqual(4.5);
  expect(colors.tab).toBeGreaterThanOrEqual(4.5);
  expect(colors.moreDetails).toBeGreaterThanOrEqual(4.5);
  expect(colors.declineText).toBeGreaterThanOrEqual(4.5);
  expect(colors.acceptText).toBeGreaterThanOrEqual(4.5);
  expect(colors.declineBorder).toBeGreaterThanOrEqual(3);
  expect(colors.logo).toBeGreaterThanOrEqual(3);
  expect(colors.close).toBeGreaterThanOrEqual(3);
  expect(colors.trackOn).toBeGreaterThanOrEqual(3);
  expect(colors.trackOff).toBeGreaterThanOrEqual(3);
  expect(colors.knobOnTrackOn).toBeGreaterThanOrEqual(3);
  expect(colors.knobOnTrackOff).toBeGreaterThanOrEqual(3);
  expect(colors.scrollbarThumb, `scrollbar-color ${colors.scrollbarColor}`).toBeGreaterThanOrEqual(3);
  expectVisibleFocusRing(colors);
}

/**
 * Asserts that the focused button draws a ring, and that the ring stands 3:1 from the banner.
 * Without the first two checks, a ring that is not drawn reads as the button's text color.
 *
 * @param colors The banner colors.
 */
function expectVisibleFocusRing(colors: BannerColors) {
  expect(colors.focusVisible).toBe(true);
  expect(colors.focusOutlineStyle).not.toBe('none');
  expect(colors.focusRing).toBeGreaterThanOrEqual(3);
}

test.describe('Cookiebot banner theme', () => {
  test('the banner is dark, with readable text and controls, in the dark theme', async ({ page }) => {
    await openWithBanner(page, 'dark');

    expectDarkBanner(await readBannerColors(page));
  });

  test('the banner keeps the Cookiebot template in the light theme', async ({ page }) => {
    await openWithBanner(page, 'light');

    const colors = await readBannerColors(page);

    expect(colors.background).toBe(WHITE);
    expect(colors.linkColor).toBe(TEMPLATE_LINK);
    expect(colors.acceptFill).toBe(TEMPLATE_BLUE);
    expect(colors.linkUnderlined).toBe(false);
  });

  test('an open banner turns dark when the reader switches to the dark theme', async ({ page }) => {
    await openWithBanner(page, 'light');

    expect((await readBannerColors(page)).background).toBe(WHITE);

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });

    expectDarkBanner(await readBannerColors(page));
  });
});
