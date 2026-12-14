import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import matter from 'gray-matter';
import { menuTagError } from '../src/lib/menu-tag.mjs';

/**
 * Validates the sidebar chip fields (`menuTag`, `menuTagVersion`) on every
 * content page. The content loader falls back to the raw frontmatter when the
 * schema rejects a page, so a typo would build silently. This script is the
 * gate: it runs in `npm run build` before `astro build`.
 */

/**
 * @param {string} contentDir Absolute path to `docs/content`.
 * @returns {string[]} One message per invalid page; empty when all pass.
 */
export function validateMenuTags(contentDir) {
  const errors = [];

  function scan(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);

      if (entry.isDirectory()) {
        scan(full);
      } else if (entry.name.endsWith('.md')) {
        const error = menuTagError(matter(readFileSync(full, 'utf8')).data);

        if (error) {
          errors.push(`${relative(contentDir, full).split(sep).join('/')}: ${error}`);
        }
      }
    }
  }

  scan(contentDir);

  return errors.sort();
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const errors = validateMenuTags(resolve(process.cwd(), 'content'));

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(error);
    }
    process.exit(1);
  }

  console.log('All menuTag and menuTagVersion values are valid.');
}
