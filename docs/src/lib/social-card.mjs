import { mkdir, writeFile } from 'node:fs/promises';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { create } from 'fontkitten';
import matter from 'gray-matter';
import sharp from 'sharp';
import { SITE_URL } from '../agent-note.mjs';
import { SOCIAL_IMAGE, hasSocialCard, pageSlug, socialCardPath } from './social-image.mjs';

/**
 * Draws the link-preview card of a docs page: the design of the cover (`SOCIAL_IMAGE`), with the
 * page title in place of "Read the docs". The build runs it once per page (`astro.config.mjs`).
 *
 * The title is drawn as glyph outlines, not as SVG text, because `sharp` resolves SVG text through
 * the fonts of the machine and ignores a font file on macOS.
 */

const docsRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * The cover without its headline.
 */
const BACKGROUND = join(docsRoot, 'src/assets/social-card-background.png');
const COVER = join(docsRoot, 'public', SOCIAL_IMAGE.file);

/**
 * The brand fonts, as handsontable.com serves them. They are downloaded at build time so that no
 * font file enters this public repository.
 */
const FONT_URLS = {
  serif: `${SITE_URL}/fonts/exposure/exposure.woff`,
  sans: `${SITE_URL}/fonts/aeonik/aeonik-medium.woff`,
};
const FONT_ATTEMPTS = 3;
const FONT_TIMEOUT = 15000;

/**
 * The title column: its left edge, its width up to the grid artwork, and the last baseline.
 */
const COLUMN = { x: 84, width: 610, baseline: 500 };

/**
 * The font sizes to try, largest first, each with the number of lines it may take.
 */
const SIZES = [
  { size: 80, maxLines: 2 },
  { size: 76, maxLines: 2 },
  { size: 68, maxLines: 3 },
  { size: 60, maxLines: 3 },
  { size: 54, maxLines: 4 },
  { size: 48, maxLines: 4 },
  { size: 42, maxLines: 4 },
  { size: 36, maxLines: 4 },
];

/**
 * Distances measured on the cover, as multiples of the font size.
 */
const LINE_HEIGHT = 1.34;
const BOX = { paddingX: 0.19, top: 0.98, height: 1.36 };
const ACCENT = '#1A42E8';
const HANDLE = 10;

/**
 * How many cards are drawn at the same time.
 */
const CONCURRENCY = 4;

/**
 * @param {object} font
 * @param {string} text
 * @param {number} size
 * @returns {number}
 */
function measure(font, text, size) {
  return font.glyphsForString(text).reduce((sum, glyph) => sum + glyph.advanceWidth, 0) * size / font.unitsPerEm;
}

/**
 * Breaks the words into lines no wider than the column. A word wider than the column gets a line of
 * its own.
 *
 * @param {string[]} words
 * @param {{ serif: object, sans: object }} fonts
 * @param {number} size
 * @returns {Array<{ words: object[], width: number }>}
 */
function wrap(words, fonts, size) {
  const space = measure(fonts.serif, ' ', size);
  const lines = [];

  words.forEach((text, index) => {
    const boxed = index === words.length - 1;
    const font = boxed ? fonts.sans : fonts.serif;
    const width = measure(font, text, size) + (boxed ? 2 * BOX.paddingX * size : 0);
    let line = lines.at(-1);

    if (!line || line.width + space + width > COLUMN.width) {
      line = { words: [], width: -space };
      lines.push(line);
    }

    line.words.push({ text, font, boxed, width, x: line.width + space });
    line.width += space + width;
  });

  return lines;
}

/**
 * Lays the title out at the first size that fits the column. The last word goes into the selection
 * box, like "docs" on the cover.
 *
 * @param {string} title
 * @param {{ serif: object, sans: object }} fonts
 * @returns {{ size: number, lines: Array<{ words: object[], width: number }> }}
 */
export function layoutTitle(title, fonts) {
  const words = title.trim().split(/\s+/);

  words.forEach((word, index) => {
    const font = index === words.length - 1 ? fonts.sans : fonts.serif;
    const missing = [...word].find(character => !font.hasGlyphForCodePoint(character.codePointAt(0)));

    if (missing) {
      throw new Error(`the font has no glyph for "${missing}"`);
    }
  });

  for (const { size, maxLines } of SIZES) {
    const lines = wrap(words, fonts, size);

    if (lines.length <= maxLines && lines.every(line => line.width <= COLUMN.width)) {
      return { size, lines };
    }
  }

  throw new Error('the title does not fit the card');
}

/**
 * @param {object} word
 * @param {number} size
 * @param {number} x
 * @param {number} baseline
 * @returns {string}
 */
function wordSvg({ text, font, boxed, width }, size, x, baseline) {
  const scale = size / font.unitsPerEm;
  let glyphX = x + (boxed ? BOX.paddingX * size : 0);
  let svg = '';

  if (boxed) {
    const top = baseline - (BOX.top * size);
    const height = BOX.height * size;

    svg += `<rect x="${x}" y="${top}" width="${width}" height="${height}" fill="none" stroke="${ACCENT}" stroke-width="2"/>`;

    for (const handleX of [x, x + width]) {
      for (const handleY of [top, top + height]) {
        svg += `<rect x="${handleX - (HANDLE / 2)}" y="${handleY - (HANDLE / 2)}" width="${HANDLE}" height="${HANDLE}"`
          + ` fill="#fff" stroke="${ACCENT}" stroke-width="1.5"/>`;
      }
    }
  }

  for (const glyph of font.glyphsForString(text)) {
    // Font outlines point up and SVG points down, so the vertical scale is negative.
    svg += `<path transform="translate(${glyphX} ${baseline}) scale(${scale} ${-scale})" d="${glyph.path.toSVG()}"/>`;
    glyphX += glyph.advanceWidth * scale;
  }

  return svg;
}

/**
 * @param {ReturnType<typeof layoutTitle>} layout
 * @returns {string}
 */
export function cardSvg({ size, lines }) {
  const body = lines.map(({ words }, index) => {
    const baseline = COLUMN.baseline - ((lines.length - 1 - index) * LINE_HEIGHT * size);

    return words.map(word => wordSvg(word, size, COLUMN.x + word.x, baseline)).join('');
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SOCIAL_IMAGE.width}" height="${SOCIAL_IMAGE.height}">${body}</svg>`;
}

/**
 * @param {string} url
 * @param {typeof fetch} fetchImpl
 * @param {number} retryDelay Milliseconds before the second attempt; it doubles for the third.
 * @param {(data: Buffer) => object} parse
 * @returns {Promise<object>}
 */
async function loadFont(url, fetchImpl, retryDelay, parse) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(FONT_TIMEOUT) });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      return parse(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      if (attempt === FONT_ATTEMPTS) {
        // `fetch` reports every network error as "fetch failed" and keeps the reason in the cause.
        const reason = [error.message, error.cause?.message].filter(Boolean).join(': ');

        throw new Error(`${url}: ${reason}`, { cause: error });
      }

      await new Promise((done) => { setTimeout(done, retryDelay * attempt); });
    }
  }
}

/**
 * Downloads the fonts.
 *
 * @param {object} [options]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {number} [options.retryDelay]
 * @param {Record<string, string>} [options.urls]
 * @param {(data: Buffer) => object} [options.parse]
 * @returns {Promise<Record<string, object>>}
 */
export async function loadFonts({ fetchImpl = fetch, retryDelay = 1000, urls = FONT_URLS, parse = create } = {}) {
  const fonts = await Promise.all(Object.entries(urls)
    .map(async([name, url]) => [name, await loadFont(url, fetchImpl, retryDelay, parse)]));

  return Object.fromEntries(fonts);
}

/**
 * Lists the pages that get a card. It skips the files the content loader skips: the root
 * `index.md`, files that start with `_`, and files with no title or no permalink. All frameworks share one card per page.
 *
 * @param {string} contentDir
 * @returns {Array<{ slug: string, title: string }>}
 */
export function listCardPages(contentDir) {
  const pages = [];

  for (const file of readdirSync(contentDir, { recursive: true }).sort()) {
    if (!file.endsWith('.md') || file === 'index.md' || basename(file).startsWith('_')) {
      continue;
    }

    const { data } = matter(readFileSync(join(contentDir, file), 'utf8'));

    if (!data.title || !data.permalink) {
      continue;
    }

    const slug = pageSlug(data.permalink);

    if (hasSocialCard(data, slug)) {
      pages.push({ slug, title: String(data.title).trim() });
    }
  }

  return pages;
}

/**
 * Writes the card of every page. A page whose card cannot be drawn gets the cover at the same path,
 * so no page points at a missing image, and a font outage never fails a deploy.
 *
 * @param {object} options
 * @param {Array<{ slug: string, title: string }>} options.pages
 * @param {string} options.outDir The build output, served at `/docs/`.
 * @param {() => Promise<object>} [options.getFonts]
 * @param {{ warn: (message: string) => void }} options.logger
 */
export async function renderCards({ pages, outDir, getFonts = loadFonts, logger }) {
  const toJpeg = image => image.flatten({ background: '#fff' }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  // On GitHub Actions the prefix puts the message on the run page. It must start the line, which the
  // Astro logger does not allow.
  const warn = (message) => {
    logger.warn(message);

    if (process.env.GITHUB_ACTIONS) {
      process.stdout.write(`::warning::[social-cards] ${message}\n`);
    }
  };
  const background = await sharp(BACKGROUND).toBuffer();
  const cover = await toJpeg(sharp(COVER));
  let fonts = null;

  try {
    fonts = await getFonts();
  } catch (error) {
    warn(`The fonts could not be loaded, so every page shows the cover in link previews. ${error.message}`);
  }

  const renderCard = async({ slug, title }) => {
    let card = cover;

    if (fonts) {
      try {
        const svg = Buffer.from(cardSvg(layoutTitle(title, fonts)));

        card = await toJpeg(sharp(background).composite([{ input: svg }]));
      } catch (error) {
        warn(`"${slug}" shows the cover in link previews: ${error.message}.`);
      }
    }

    const file = join(outDir, socialCardPath(slug));

    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, card);
  };

  const queue = [...pages];

  await Promise.all(Array.from({ length: CONCURRENCY }, async() => {
    while (queue.length > 0) {
      await renderCard(queue.shift());
    }
  }));
}
