import { createTwoFilesPatch } from 'diff';
import { isLocationSpec } from './lib/dependency-range.mjs';

/**
 * A `"name": "value"` pair of a JSON text, on one line or among others.
 */
const JSON_PAIR = /("(?:[^"\\]|\\.)*"\s*:\s*)"((?:[^"\\]|\\.)*)"/g;

/**
 * Hide the address of a host in the lines of a `package.json` diff. A dependency spec that is a URL or a repository
 * address can hold a credential anywhere in it, in the path as well as in the query (`https://host/SECRET/x.tgz`),
 * and no pattern can tell that segment from a file name. A context line of the diff is a neighbor of the edit and has
 * nothing to do with it, so the value of every such pair is printed as `***`, a `homepage` or a `repository.url` too. The tool never edits one of
 * them.
 *
 * @param {string} patch The unified diff.
 * @returns {string} The diff with every URL or repository value of a line shown as `***`.
 */
function hideAddresses(patch) {
  return patch.split('\n').map((line) => {
    if (!/^[ +-]/.test(line) || /^(?:\+\+\+|---) /.test(line)) {
      return line;
    }

    return line.replace(JSON_PAIR, (pair, key, value) => {
      let text;

      try {
        text = JSON.parse(`"${value}"`);
      } catch {
        return pair;
      }

      return isLocationSpec(text) ? `${key}"***"` : pair;
    });
  }).join('\n');
}

/**
 * Build a unified diff of one file, for `--dry-run`. The diff of a `package.json` shows no URL or repository address
 * of a dependency (see `hideAddresses()`).
 *
 * @param {string} filePath Project-relative path with forward slashes.
 * @param {string} before Original text.
 * @param {string} after Transformed text.
 * @returns {string} The unified diff with `a/` and `b/` headers.
 */
export function unifiedDiff(filePath, before, after) {
  const patch = createTwoFilesPatch(`a/${filePath}`, `b/${filePath}`, before, after, '', '', { context: 3 });

  return /(?:^|\/)package\.json$/.test(filePath) ? hideAddresses(patch) : patch;
}
