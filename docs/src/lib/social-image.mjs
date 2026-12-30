import { SITE_URL } from '../agent-note.mjs';

/**
 * The cover: the image that link previews (LinkedIn, Slack, X) show for the landing pages and the
 * 404 page, and for any page whose own card could not be drawn (`social-card.mjs`).
 * The file lives in `docs/public/`, and `width` and `height` must match it:
 * `__tests__/social-image.test.mjs` reads the PNG header to check.
 *
 * The URL is absolute because crawlers don't resolve a relative `og:image`.
 * So a pull request preview serves the production copy of the file, and a
 * changed image shows only after the production deploy.
 */
export const SOCIAL_IMAGE = {
  file: 'handsontable-docs-cover.png',
  url: `${SITE_URL}/docs/handsontable-docs-cover.png`,
  width: 1160,
  height: 600,
  alt: 'Handsontable DataGrid: read the docs',
};

/**
 * Returns the meta entries of one preview image. `og:image` comes first, because Open Graph reads a
 * size or an alt text as part of the `og:image` above it.
 *
 * @param {{ url: string, width: number, height: number, alt: string }} image
 * @returns {Array<{ tag: 'meta', attrs: Record<string, string> }>}
 */
function imageHead({ url, width, height, alt }) {
  return [
    { tag: 'meta', attrs: { property: 'og:image', content: url } },
    { tag: 'meta', attrs: { property: 'og:image:width', content: String(width) } },
    { tag: 'meta', attrs: { property: 'og:image:height', content: String(height) } },
    { tag: 'meta', attrs: { property: 'og:image:alt', content: alt } },
    { tag: 'meta', attrs: { name: 'twitter:image', content: url } },
    { tag: 'meta', attrs: { name: 'twitter:image:alt', content: alt } },
  ];
}

/**
 * Returns the Starlight `head` entries of the cover, for the whole site. Starlight emits `og:title`,
 * `og:description`, and `twitter:card=summary_large_image` by itself, but no image.
 *
 * @returns {Array<{ tag: 'meta', attrs: Record<string, string> }>}
 */
export function socialImageHead() {
  return imageHead(SOCIAL_IMAGE);
}

/**
 * Converts a permalink to the slug of the page: `/` to `index`, `/installation` to `installation`,
 * `/api/` to `api`, `/api/hidden-columns` to `api/hidden-columns`.
 *
 * @param {string} permalink
 * @returns {string}
 */
export function pageSlug(permalink) {
  return permalink.replace(/^\//, '').replace(/\/$/, '') || 'index';
}

/**
 * Returns the path of the page's card under `/docs/`, or `null` for the landing page, which keeps
 * the cover.
 *
 * @param {string} slug
 * @returns {string | null}
 */
export function socialCardPath(slug) {
  return slug === 'index' ? null : `social/${slug}.jpg`;
}

/**
 * Returns the `head` entries of the page's card. The group is complete, size included, because
 * Starlight drops the config's entry with the same key and appends the page's entries at the end: a
 * partial group would leave the config's size entries above `og:image`.
 *
 * @param {string} slug
 * @param {string} title
 * @returns {Array<{ tag: 'meta', attrs: Record<string, string> }>}
 */
export function socialCardHead(slug, title) {
  return imageHead({
    ...SOCIAL_IMAGE,
    url: `${SITE_URL}/docs/${socialCardPath(slug)}`,
    alt: `Handsontable DataGrid docs: ${title}`,
  });
}

/**
 * Tells whether the page gets a card: not the landing page, and not a page that sets an `og:image`
 * of its own. The loader (the tag) and the build (the file) both ask here, so they cannot disagree.
 *
 * @param {Record<string, any>} frontmatter The page's frontmatter.
 * @param {string} slug
 * @returns {boolean}
 */
export function hasSocialCard(frontmatter, slug) {
  return socialCardPath(slug) !== null
    && !(frontmatter.head ?? []).some(entry => entry?.attrs?.property === 'og:image');
}

/**
 * Returns the page's frontmatter with the entries of its card in the `head`.
 *
 * @param {Record<string, any>} frontmatter The page's frontmatter.
 * @param {string} slug
 * @returns {Record<string, any>}
 */
export function withSocialCard(frontmatter, slug) {
  if (!hasSocialCard(frontmatter, slug)) {
    return frontmatter;
  }

  return {
    ...frontmatter,
    head: [...(frontmatter.head ?? []), ...socialCardHead(slug, String(frontmatter.title).trim())],
  };
}
