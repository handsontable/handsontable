/**
 * Credentials in a dependency spec or a URL. A project can write `git+https://user:TOKEN@host/repo.git` in a
 * `package.json`, and the report is meant to be read, pasted into a ticket, or committed, so the user information of a
 * URL never reaches a message, a note, a report file, or a line on stderr.
 *
 * @module lib/redact
 */

/**
 * The user information of a URL: everything between `//` and the last `@` of the authority, after a scheme (`https:`,
 * `git+ssh:`). The scheme is required, so a comment such as `//@ts-ignore` or `//@flow`, which has no scheme and an
 * empty user, stays as it is. The authority ends at the first `/`, `?`, `#`, white space, or quote, so the path of a CDN
 * address (`//cdn.example.com/npm/@scope/pkg`) is never matched. npm and git split at the last `@`, so a password that
 * holds one (`user:p@ssword@host`) is hidden whole. A URL with no scheme (`//user:TOKEN@host`) is not read.
 */
const USERINFO = /(?<=[a-z][a-z0-9+.-]*:)\/\/[^/?#\s"'`]*@/gi;

/**
 * A credential in the query or the fragment of a URL: `?token=VALUE`, `&npm_token=VALUE`, `#accesskey=VALUE`. A name
 * that holds `token`, `key`, `secret`, `pass`, `auth`, `sig`, or `pwd` anywhere is read as a secret, case-insensitively,
 * right after `?`, `&`, or `#`. That hides some harmless values (`?monkey=1`, `?tokens=1`) and never a credential that
 * a longer name carries (`npm_token`, `accesskey`, `X-Amz-Signature`). The value ends at `&`, `#`, white space, or a
 * quote.
 */
const SECRET_PARAMETER = /([?&#][^=&#\s"'`]*(?:token|key|secret|pass|auth|sig|pwd)[^=&#\s"'`]*=)[^&#\s"'`]+/gi;

/**
 * Replace the credentials of every URL in a text with `***`: the user information (`//user:TOKEN@`), and the value of
 * a query or fragment parameter named like a secret (`?token=TOKEN`). The name of the parameter stays.
 *
 * @param {string} text A message, a spec, or a URL.
 * @returns {string} The text with `//user:TOKEN@` turned into `//***@` and `?token=TOKEN` into `?token=***`.
 */
export function redact(text) {
  return typeof text === 'string' ? text.replace(USERINFO, '//***@').replace(SECRET_PARAMETER, '$1***') : text;
}
