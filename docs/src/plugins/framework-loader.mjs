/**
 * Custom Astro content loader that reads all .md files from docs/content/,
 * creates 3 entries per file (one per framework), applies per-framework
 * only-for content filtering, and applies all other VuePress preprocessing.
 *
 * Entry ID format: {prefix}/{slug}
 * e.g. react-data-grid/guides/getting-started/introduction
 */

import { readdirSync, readFileSync, existsSync, statSync } from 'fs';
import { join, relative, dirname } from 'path';
import matter from 'gray-matter';
import { CURRENT_DOCS_VERSION } from './docs-version.mjs';
import { replaceTemplateVariables } from './template-variables.mjs';
import { convertAsideBodyMarkdown } from './aside-inline-markdown.mjs';
import { internEcTokenStyles } from './ec-token-styles.mjs';
import { writeRenderedHtml } from './rendered-html-store.mjs';
import { loadVersionHighlights } from './version-highlights-loader.mjs';
import { pageSlug, withSocialCard } from '../lib/social-image.mjs';

const VC_SCRIPT_PATTERN = /<script type="application\/json" id="version-comparison-data">[\s\S]*?<\/script>/;
let _vcDataJsonCache = null;

function getVersionComparisonDataJson() {
  if (_vcDataJsonCache === null) {
    _vcDataJsonCache = JSON.stringify(loadVersionHighlights()).replace(/</g, '\\u003c');
  }
  return _vcDataJsonCache;
}

function injectVersionComparisonData(body) {
  if (!VC_SCRIPT_PATTERN.test(body)) return body;
  const json = getVersionComparisonDataJson();
  return body.replace(VC_SCRIPT_PATTERN, `<script type="application/json" id="version-comparison-data">${json}</script>`);
}

// ---------------------------------------------------------------------------
// Example block processing
// ---------------------------------------------------------------------------

const EXT_TO_LANG = {
  js: 'javascript',
  ts: 'typescript',
  jsx: 'jsx',
  tsx: 'tsx',
  html: 'html',
  css: 'css',
  vue: 'vue',
  php: 'php',
  py: 'python',
  rb: 'ruby',
  java: 'java',
  cs: 'csharp',
  properties: 'properties',
};

/** Language tags that may appear as the first token in @[code LANG ...](...) meta. */
const META_LANG = {
  php: 'php',
  java: 'java',
  csharp: 'csharp',
  typescript: 'typescript',
  ts: 'typescript',
  js: 'javascript',
  tsx: 'tsx',
  jsx: 'jsx',
  properties: 'properties',
};

const EXT_TO_LABEL = {
  js: 'JavaScript',
  ts: 'TypeScript',
  jsx: 'JavaScript',
  tsx: 'TypeScript',
  html: 'HTML',
  css: 'CSS',
  vue: 'Vue',
  php: 'PHP',
  py: 'Python',
  rb: 'Ruby',
  java: 'Java',
  cs: 'C#',
  properties: 'Properties',
};

/**
 * Escapes HTML special characters.
 *
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates the HTML for a single example block.
 *
 * The output contains:
 * 1. A live preview container with a loading shimmer shown until the example JS
 *    mounts the Handsontable instance.
 * 2. A toolbar with a "Source code" toggle, an "Edit in sandbox" link,
 *    and a "See on GitHub" link.
 * 3. Shiki-highlighted code tabs (hidden by default, revealed via the toggle).
 *
 * @param {string} id - Example ID, e.g. 'example1'
 * @param {string} directive - 'example' or 'example-without-tabs'
 * @param {string[]} fileRefs - Paths relative to contentDir (after stripping '@/content/')
 * @param {string} contentDir - Absolute path to docs/content/
 * @param {Object<string, string>} [fileMeta] - Optional EC meta attributes keyed by file path
 * @param {string} [extraClasses] - Space-separated CSS classes to add to the container div
 * @returns {string} HTML + markdown fences string
 */
function buildExampleHtml(id, directive, fileRefs, contentDir, fileMeta = {}, extraClasses = '', codeOnly = false) {
  const hideTabs = directive === 'example-without-tabs';

  // Detect framework from the directory path first. JS examples also ship a
  // TypeScript variant (.ts), so extension-based detection alone would
  // misidentify them as Angular examples.
  const isAngularDir = fileRefs.some(r => /\/angular\//i.test(r));
  const isReactDir   = fileRefs.some(r => /\/react\//i.test(r));
  const isVueDir     = fileRefs.some(r => /\/vue(?:3)?\//i.test(r));

  // Find the primary executable file for live rendering.
  // codeOnly suppresses live execution — files are rendered as static code blocks.
  const jsRef  = (!codeOnly && !isAngularDir && !isReactDir && !isVueDir) ? fileRefs.find(r => r.endsWith('.js')) : null;
  // The .jsx, whatever order the example lists its sources in: the runner (src/scripts/example-runner.ts)
  // has modules for `example*.jsx` only, so a React example handed its .tsx renders nothing. The .tsx
  // stays a fallback for an example that ships no .jsx, where the runner logs the missing module.
  const jsxRef = (!codeOnly && isReactDir)
    ? (fileRefs.find(r => r.endsWith('.jsx')) ?? fileRefs.find(r => r.endsWith('.tsx')))
    : null;
  const tsRef  = (!codeOnly && isAngularDir) ? fileRefs.find(r => r.endsWith('.ts')) : null;
  const vueRef = (!codeOnly && isVueDir) ? (fileRefs.find(r => r.endsWith('.vue')) ?? fileRefs.find(r => r.endsWith('.js')) ?? null) : null;

  const files = fileRefs.map((ref) => {
    const absPath = join(contentDir, ref);
    let code = '';

    try {
      code = readFileSync(absPath, 'utf-8').trimEnd();
      // Replace VuePress template variables in example source files
      code = code.replace(/\{\{\s*\$basePath\s*\}\}/g, '/docs');
    } catch {
      code = `// File not found: ${ref}`;
    }

    const ext = ref.split('.').pop().toLowerCase();
    const lang = EXT_TO_LANG[ext] || 'text';
    const label = EXT_TO_LABEL[ext] || ext.toUpperCase();

    return { ref, ext, lang, label, code };
  });

  if (files.length === 0) {
    return `<div class="hot-example hot-example--empty" id="hot-example-${escapeHtml(id)}"><p><em>Example source not found.</em></p></div>`;
  }

  // data-example-* attributes are read by the client-side runner.
  let exampleAttr = '';

  if (jsRef) {
    exampleAttr = ` data-example-js="/content/${escapeHtml(jsRef)}"`;
  } else if (jsxRef) {
    exampleAttr = ` data-example-jsx="/content/${escapeHtml(jsxRef)}" data-example-id="${escapeHtml(id)}"`;
  } else if (vueRef) {
    exampleAttr = ` data-example-vue="/content/${escapeHtml(vueRef)}" data-example-id="${escapeHtml(id)}"`;
    const htmlRef = fileRefs.find((ref) => ref.endsWith('.html'));

    if (htmlRef) {
      exampleAttr += ` data-example-html="/content/${escapeHtml(htmlRef)}"`;
    }
  } else if (tsRef) {
    const htmlRef = fileRefs.find((ref) => ref.endsWith('.html'));

    exampleAttr = ` data-example-angular="/content/${escapeHtml(tsRef)}" data-example-id="${escapeHtml(id)}"`;
    if (htmlRef) {
      exampleAttr += ` data-example-html="/content/${escapeHtml(htmlRef)}"`;
    }
  }

  // Attach CSS file reference so the example runner can inject it at runtime.
  const cssRef = fileRefs.find((ref) => ref.endsWith('.css'));

  if (cssRef) {
    exampleAttr += ` data-example-css="/content/${escapeHtml(cssRef)}"`;
  }

  // ── Server-side code display (no executable file) ─────────────────────────
  // When there is no runnable entry point (PHP, Python, Ruby, etc.) render the
  // code fences directly without the live preview container or toolbar.
  if (!jsRef && !jsxRef && !tsRef && !vueRef) {
    const serverFences = files.map((f) => {
      const meta = fileMeta[f.ref] || '';

      return `\`\`\`\`${f.lang} title="${f.label}"${meta ? ` ${meta}` : ''}\n${f.code}\n\`\`\`\``;
    }).join('\n\n');

    return serverFences;
  }

  // ── HTML preview content for JS examples ───────────────────────────────────
  // Some JS examples ship an .html file with extra DOM elements the script
  // depends on (event log panels, checkbox lists, etc.).  When present, inject
  // its content into the preview area instead of a bare <div id="…"></div>.
  let htmlPreviewContent = '';

  if (jsRef) {
    const htmlFile = files.find(f => f.ext === 'html');

    if (htmlFile) {
      htmlPreviewContent = htmlFile.code;
    }
  }

  // ── GitHub link ────────────────────────────────────────────────────────────
  const primaryRef = jsRef || jsxRef || tsRef || fileRefs[0];
  const exampleDir = primaryRef ? primaryRef.split('/').slice(0, -1).join('/') : '';
  const githubUrl = `https://github.com/handsontable/handsontable/tree/develop/docs/content/${escapeHtml(exampleDir)}`;

  // ── Runner link ────────────────────────────────────────────────────────────
  // The demos.handsontable.com runner ships specific file extensions per
  // framework — pick the one the manifest actually has, not the tab-selection
  // fallbacks used above (jsxRef prefers .jsx, vueRef falls back to .js). A Vue
  // example with no .vue file (display falls back to .js) has no valid runner
  // target at all, so runnerRef stays null and no link is emitted.
  const runnerRef =
    isReactDir ? (fileRefs.find(r => r.endsWith('.tsx')) ?? jsxRef)
    : isAngularDir ? tsRef
    : isVueDir ? (fileRefs.find(r => r.endsWith('.vue')) ?? null)
    : jsRef;
  // Alternate JS/TS variant path, used only to let the client follow the active
  // language tab (vanilla examples ship both variants in the runner manifest).
  const runnerTsRef = jsRef ? (fileRefs.find(r => r.endsWith('.ts')) ?? null) : null;
  const isRunnerEligible = !!runnerRef;
  const runnerUrl = isRunnerEligible
    ? `https://demos.handsontable.com/?docs=${runnerRef}&v=${CURRENT_DOCS_VERSION}`
    : '';

  // ── Code fences (rendered by Expressive Code at build time) ────────────────
  // Scripts (JS+TS or JSX+TSX) are grouped under one "JavaScript" tab with a
  // language dropdown selector. Remaining files (HTML, CSS) become separate tabs.
  const scriptExts = new Set(['js', 'ts', 'jsx', 'tsx']);
  const scriptFiles = files.filter(f => scriptExts.has(f.ext));
  const otherFiles = files.filter(f => !scriptExts.has(f.ext));

  // Build logical tab names: "JavaScript" (once for all script variants) + others.
  // Angular examples with other tabs (HTML/CSS) use "Code" instead of "JavaScript".
  const tabNames = [];

  if (scriptFiles.length > 0) {
    tabNames.push(isAngularDir && otherFiles.length > 0 ? 'Code' : 'JavaScript');
  }

  for (const f of otherFiles) tabNames.push(f.label);

  const showTabs = !hideTabs && (tabNames.length > 1 || scriptFiles.length > 1);
  const tabLabels = showTabs ? tabNames.join(',') : '';
  const scriptLangs = showTabs && scriptFiles.length > 1
    ? scriptFiles.map(f => f.label).join(',')
    : '';

  // Generate fences: script files first, then other files
  const allOrderedFiles = [...scriptFiles, ...otherFiles];
  const fences = allOrderedFiles.map((f) => {
    const meta = fileMeta[f.ref] || '';

    return `\`\`\`\`${f.lang} title="${f.label}"${meta ? ` ${meta}` : ''}\n${f.code}\n\`\`\`\``;
  }).join('\n\n');

  // ── SVG icons (inlined to keep no external dependencies) ──────────────────
  const iconCode = `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`;
  const iconChevron = `<svg class="hot-example-source-chevron" aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6l6 -6"/></svg>`;
  const iconRunner = `<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;
  const iconGitHub = `<svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>`;

  return `<div class="hot-example not-content"${exampleAttr} id="hot-example-${escapeHtml(id)}">
<div class="hot-example-preview hot-example-preview--loading not-content">
  <div class="hot-example-loader" aria-hidden="true">
    <div class="hot-example-loader__row hot-example-loader__row--header"></div>
    <div class="hot-example-loader__row"></div>
    <div class="hot-example-loader__row"></div>
    <div class="hot-example-loader__row"></div>
    <div class="hot-example-loader__row"></div>
  </div>
  ${htmlPreviewContent || `<div id="${escapeHtml(id)}"${extraClasses ? ` class="${escapeHtml(extraClasses)}"` : ''}></div>`}
</div>
<div class="hot-example-toolbar">
  <button class="hot-example-source-btn" type="button" aria-expanded="false" aria-controls="hot-code-${escapeHtml(id)}">
    ${iconCode} Source code ${iconChevron}
  </button>
  <div class="hot-example-actions">
    ${isRunnerEligible ? `<a class="hot-example-runner-btn" href="${escapeHtml(runnerUrl)}" target="_blank" rel="noopener noreferrer" title="Edit in sandbox" aria-label="Edit in sandbox"${runnerTsRef ? ` data-docs-js="${escapeHtml(jsRef)}" data-docs-ts="${escapeHtml(runnerTsRef)}" data-runner-version="${escapeHtml(CURRENT_DOCS_VERSION)}"` : ''}>
      ${iconRunner}
    </a>` : ''}
    <a class="hot-example-github-btn" href="${githubUrl}" target="_blank" rel="noopener noreferrer" title="See on GitHub" aria-label="See on GitHub">
      ${iconGitHub}
    </a>
  </div>
</div>
</div>

<div class="hot-example-code-start" data-example="${escapeHtml(id)}" data-tabs="${escapeHtml(tabLabels)}"${scriptLangs ? ` data-script-langs="${escapeHtml(scriptLangs)}" data-script-count="${scriptFiles.length}"` : ''}></div>

${fences}

<div class="hot-example-code-end"></div>`;
}

/**
 * Converts standalone @[code](@/content/...) directives to markdown fenced code
 * blocks (Expressive Code). Must run after processExampleBlocks so directives
 * inside ::: example containers are not converted twice.
 *
 * @param {string} content - Markdown body (after example block processing)
 * @param {string} contentDir - Absolute path to docs/content/
 * @returns {string}
 */
function processCodeEmbedDirectives(content, contentDir) {
  const lineRe = /^@\[code(?:\s+([^\]]*))?\]\(@\/content\/(.+)\)\s*$/;
  const lines = content.split('\n');
  const result = [];

  for (const line of lines) {
    const m = line.match(lineRe);

    if (!m) {
      result.push(line);
      continue;
    }

    const meta = (m[1] || '').trim();
    const relPath = m[2].trim();
    const absPath = join(contentDir, relPath);
    let code = '';

    try {
      code = readFileSync(absPath, 'utf-8').trimEnd();
      code = code.replace(/\{\{\s*\$basePath\s*\}\}/g, '/docs');
    } catch {
      result.push('```text');
      result.push(`// File not found: ${relPath}`);
      result.push('```');
      continue;
    }

    const ext = relPath.split('.').pop().toLowerCase();
    const metaFirst = meta.split(/\s+/).filter(Boolean)[0];
    let lang = (metaFirst && META_LANG[metaFirst]) || EXT_TO_LANG[ext] || 'text';
    const collapsePart = meta.match(/collapse=\{[^}]+\}/);
    const fenceLang = collapsePart ? `${lang} ${collapsePart[0]}` : lang;

    result.push(`\`\`\`${fenceLang}`);
    result.push(code);
    result.push('```');
  }

  return result.join('\n');
}

/**
 * Processes ::: example and ::: example-without-tabs blocks in the markdown body.
 * Replaces them with HTML + markdown code fences (rendered by Expressive Code).
 * Must be called AFTER filterOnlyFor so only the current framework's blocks remain.
 *
 * @param {string} content - Filtered markdown body
 * @param {string} contentDir - Absolute path to docs/content/
 * @returns {string} Modified markdown body
 */
function processExampleBlocks(content, contentDir) {
  const lines = content.split('\n');
  const result = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    // Matches "::: example" and ":::example" and ":::example-without-tabs"
    const openMatch = line.match(/^:::\s*(example(?:-without-tabs)?)\s*(.*)/);

    if (openMatch) {
      const directive = openMatch[1];
      const header = openMatch[2].trim();

      // Extract the example ID from the header (e.g. '#example1')
      const idMatch = header.match(/#(\S+)/);
      const id = idMatch ? idMatch[1] : 'unknown';

      // --code-only flag: render files as static code blocks, no live demo
      const codeOnly = /--code-only/.test(header);

      // Extract CSS classes from the header (e.g. '.disable-auto-theme')
      const classMatches = [...header.matchAll(/\.([a-zA-Z][a-zA-Z0-9_-]*)/g)];
      const extraClasses = classMatches.map(m => m[1]).join(' ');

      // Collect all lines inside this block until the matching closing :::
      const blockLines = [];
      let depth = 1;
      i++;

      while (i < lines.length && depth > 0) {
        const l = lines[i];

        if (/^:::\s+\S/.test(l)) {
          depth++;
          blockLines.push(l);
        } else if (/^:::\s*$/.test(l)) {
          depth--;
          if (depth > 0) blockLines.push(l);
        } else {
          blockLines.push(l);
        }

        i++;
      }

      // Extract @[code](@/content/...) file references with optional meta
      // e.g. @[code collapse={9-108}](@/content/path/to/file.js)
      const fileRefs = [];
      const fileMeta = {};

      for (const bl of blockLines) {
        const m = bl.match(/@\[code(?:\s+([^\]]*))?\]\(@\/content\/(.+)\)/);

        if (m) {
          const path = m[2].trim();

          fileRefs.push(path);

          if (m[1]) {
            fileMeta[path] = m[1].trim();
          }
        }
      }

      result.push(buildExampleHtml(id, directive, fileRefs, contentDir, fileMeta, extraClasses, codeOnly));
      // i is already incremented past the closing ::: by the inner loop
    } else {
      result.push(line);
      i++;
    }
  }

  return result.join('\n');
}

const FRAMEWORKS = ['javascript', 'react', 'angular', 'vue'];

const PREFIXES = {
  javascript: 'javascript-data-grid',
  react: 'react-data-grid',
  angular: 'angular-data-grid',
  vue: 'vue-data-grid',
};

// Bump this when the loader logic changes to force Astro's data store to
// re-process all entries (the store skips entries whose digest hasn't changed).
const LOADER_VERSION = 'v48';

// ---------------------------------------------------------------------------
// File listing (recursive, no external glob)
// ---------------------------------------------------------------------------

/**
 * Recursively lists all .md files under a directory.
 *
 * @param {string} dir - Absolute path to directory.
 * @returns {string[]} Absolute file paths.
 */
function listMdFiles(dir) {
  const results = [];

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      results.push(...listMdFiles(join(dir, entry.name)));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(join(dir, entry.name));
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Slug generation
// ---------------------------------------------------------------------------

/**
 * Derives a slug from a file path relative to the content directory.
 * Strips the .md extension and removes a duplicate terminal segment that
 * arises from VuePress naming convention (foo/bar/bar.md → foo/bar).
 *
 * @param {string} relPath - Relative path like "guides/foo/foo.md"
 * @returns {string} Slug like "guides/foo"
 */
function slugFromRelPath(relPath) {
  const withoutExt = relPath.replace(/\.(md|mdx)$/, '');
  const parts = withoutExt.split('/');

  // Remove duplicate terminal segment: foo/bar/bar → foo/bar
  if (parts.length >= 2 && parts[parts.length - 1] === parts[parts.length - 2]) {
    parts.pop();
  }

  return parts.join('/');
}

// ---------------------------------------------------------------------------
// VuePress preprocessing (mirrored from vuepress-preprocessor.mjs)
// ---------------------------------------------------------------------------

/**
 * The name each framework variant's `<title>` gives its framework.
 */
const FRAMEWORK_TITLE_NAMES = {
  javascript: 'JavaScript',
  react: 'React',
  angular: 'Angular',
  vue: 'Vue',
};

/**
 * Returns the page's frontmatter with a `<title>` that names its framework:
 * `<title> | Handsontable DataGrid for <Framework>`. Starlight titles a page
 * `<title> | <site title>`, so the four framework variants of a page would
 * share one title, and a tab or a history list could not tell them apart
 * (WCAG 2.4.2). The framework's own `metaTitle` (the top-level one for
 * JavaScript, `<framework>.metaTitle` for the others) is used when it already
 * ends with that suffix, because it tells apart pages that share a `title`
 * (the guides' and the API reference's "Introduction"). Otherwise the title is
 * built from `title`: the changelog and migration pages keep an older
 * `metaTitle` shape on purpose.
 *
 * @param {Record<string, any>} frontmatter The page's frontmatter.
 * @param {string} framework One of `FRAMEWORKS`.
 * @returns {Record<string, any>}
 */
export function withFrameworkTitle(frontmatter, framework) {
  const title = typeof frontmatter.title === 'string' ? frontmatter.title.trim() : '';

  if (title === '' || !FRAMEWORK_TITLE_NAMES[framework]) {
    return frontmatter;
  }

  const suffix = ` | Handsontable DataGrid for ${FRAMEWORK_TITLE_NAMES[framework]}`;
  const rawMetaTitle = framework === 'javascript' ? frontmatter.metaTitle : frontmatter[framework]?.metaTitle;
  const metaTitle = typeof rawMetaTitle === 'string' ? rawMetaTitle.trim() : '';
  const content = metaTitle.endsWith(suffix) && metaTitle.length > suffix.length ? metaTitle : `${title}${suffix}`;
  const head = (frontmatter.head ?? []).filter(entry => entry?.tag !== 'title');

  return {
    ...frontmatter,
    head: [...head, { tag: 'title', content }],
  };
}

/**
 * Filters :::: only-for [framework1 framework2] ... :::: blocks.
 * Blocks matching the current framework are kept (markers stripped).
 * Blocks for other frameworks are removed entirely.
 *
 * @param {string} content
 * @param {string} framework
 * @returns {string}
 */
export function filterOnlyFor(content, framework) {
  const lines = content.split('\n');
  const result = [];
  // Stack of { keep: boolean, innerDepth: number } — one entry per open only-for block.
  // innerDepth tracks how many non-only-for ::: blocks are open inside this frame.
  const stack = [];

  for (const line of lines) {
    const openMatch = line.match(/^:{3,}\s+only-for\s+(.+)$/);

    if (openMatch) {
      const frameworks = openMatch[1].trim().split(/\s+/);
      const keep = frameworks.includes(framework);
      stack.push({ keep, innerDepth: 0 });
      continue; // never emit the only-for marker line
    }

    if (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const emitting = stack.every(f => f.keep);

      // Any ::: opener that is not an only-for block (e.g. ::: example, ::: tip)
      if (/^:{3,}\s+\S/.test(line)) {
        frame.innerDepth++;
        if (emitting) result.push(line);
        continue;
      }

      // Bare ::: closer
      if (/^:{3,}\s*$/.test(line)) {
        if (frame.innerDepth > 0) {
          // Closes an inner block, not the only-for frame
          frame.innerDepth--;
          if (emitting) result.push(line);
        } else {
          // Closes the only-for block itself — never emit
          stack.pop();
        }
        continue;
      }

      // Regular content inside block
      if (emitting) result.push(line);
    } else {
      result.push(line);
    }
  }

  return result.join('\n');
}

/**
 * Removes :::example and :::example-without-tabs opening/closing markers.
 * The code blocks inside are left intact.
 *
 * @param {string} content
 * @returns {string}
 */
function stripExampleContainers(content) {
  const lines = content.split('\n');
  const result = [];
  let exampleDepth = 0;

  for (const line of lines) {
    if (/^:::\s*(example|example-without-tabs)(\s|$)/.test(line)) {
      exampleDepth++;
      continue;
    }

    if (exampleDepth > 0 && /^:::\s*$/.test(line)) {
      exampleDepth--;
      continue;
    }

    result.push(line);
  }

  return result.join('\n');
}

/**
 * Converts ::: details Title → <details><summary>Title</summary>…</details>.
 *
 * @param {string} content
 * @returns {string}
 */
function convertDetailsContainers(content) {
  const lines = content.split('\n');
  const result = [];
  let depth = 0;

  for (const line of lines) {
    const openMatch = line.match(/^:{3,}\s+details\s+(.+)$/);

    if (openMatch) {
      depth++;
      result.push('<details>');
      result.push(`<summary>${openMatch[1].trim()}</summary>`);
      result.push('');
      continue;
    }

    if (depth > 0 && /^:{3,}\s*$/.test(line)) {
      depth--;
      result.push('');
      result.push('</details>');
      continue;
    }

    result.push(line);
  }

  return result.join('\n');
}

/**
 * Converts ::: ask-about-api name|memberof ::: blocks to Ask AI button elements.
 *
 * @param {string} content
 * @returns {string}
 */
function convertAskAboutApiButtons(content) {
  const lines = content.split('\n');
  const result = [];
  let inBlock = false;
  let optionData = '';

  for (const line of lines) {
    const openMatch = line.match(/^:::\s+ask-about-api\s+(\S+)\s*$/);

    if (openMatch) {
      inBlock = true;
      optionData = openMatch[1];
      continue;
    }

    if (inBlock && /^:::\s*$/.test(line)) {
      inBlock = false;
      const pipeIdx = optionData.indexOf('|');
      const optionName = pipeIdx >= 0 ? optionData.slice(0, pipeIdx) : optionData;
      // Strip namespace prefix (e.g. "module:Core" -> "Core")
      const rawPlugin = pipeIdx >= 0 ? optionData.slice(pipeIdx + 1) : '';
      const pluginName = rawPlugin.split(':').pop()?.split('~')[0]?.split('#')[0] || 'Handsontable';

      if (optionName) {
        result.push(
          `<button type="button" class="ask-about-api-btn" data-option="${optionName}" data-plugin="${pluginName}" aria-label="Ask AI about ${optionName}">Ask AI</button>`
        );
      }
      optionData = '';
      continue;
    }

    if (!inBlock) {
      result.push(line);
    }
  }

  return result.join('\n');
}

/**
 * Converts ::: source-code-link URL ::: blocks to plain HTML anchor tags.
 *
 * @param {string} content
 * @returns {string}
 */
function convertSourceCodeLinks(content) {
  const lines = content.split('\n');
  const result = [];
  let inSourceLink = false;
  let linkUrl = '';

  for (const line of lines) {
    const openMatch = line.match(/^:::\s+source-code-link\s+(\S+)\s*$/);

    if (openMatch) {
      inSourceLink = true;
      linkUrl = openMatch[1];
      continue;
    }

    if (inSourceLink && /^:::\s*$/.test(line)) {
      inSourceLink = false;
      // Emit as a standalone HTML line. The CSS uses :has(+ p > .source-code-link)
      // on the preceding heading to create the visual row layout.
      result.push(
        `<a href="${linkUrl}" target="_blank" rel="noopener noreferrer" class="source-code-link">Source code</a>`
      );
      linkUrl = '';
      continue;
    }

    if (!inSourceLink) {
      result.push(line);
    }
  }

  return result.join('\n');
}

/**
 * Replaces emoji check/cross characters with inline SVG icons in rendered HTML.
 * Mutates the `rendered` object returned by `renderMarkdown()`.
 *
 * @param {{ html: string }} rendered
 */
function postProcessRenderedHtml(rendered) {
  if (!rendered?.html) return;

  const checkSvg = '<svg style="display:inline;vertical-align:middle" width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="10" fill="#1565c0"/><path d="M6 10l3 3 5-6" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const crossSvg = '<svg style="display:inline;vertical-align:middle" width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="10" fill="#9ca3af"/><path d="M7 7l6 6M13 7l-6 6" stroke="#000" stroke-width="2" stroke-linecap="round"/></svg>';

  rendered.html = rendered.html
    .replace(/\u2705/g, checkSvg)   // ✅
    .replace(/\u274C/g, crossSvg);  // ❌

  // Replace per-token inline styles emitted by Expressive Code with short
  // classes (see ec-token-styles.mjs). Cuts roughly a quarter off the
  // rendered HTML — smaller pages to serve and smaller
  // `.astro/rendered-html/` files (DEV-1991).
  rendered.html = internEcTokenStyles(rendered.html, (styleValue) => {
    console.warn(
      `[framework-loader] Unknown Expressive Code token style "${styleValue}" left inline — extend EC_TOKEN_STYLE_CLASSES in src/plugins/ec-token-styles.mjs.`
    );
  });

  // Wrap consecutive step headings ("Step N:" or "N. Title") into
  // <ol class="sl-steps"> to match Starlight's Steps component output.
  rendered.html = wrapStepHeadingsInHtml(rendered.html);
}

// ---------------------------------------------------------------------------
// Step heading wrapping (HTML-level, runs after renderMarkdown)
// ---------------------------------------------------------------------------

/** Matches "1. Title" or "Step 1: Title" prefixes in plain text. */
const STEP_PREFIX_RE = /^(?:\d+\.\s+|Step\s+\d+[.:]\s*)/;

/**
 * Wraps consecutive step headings and their content sections in
 * `<ol class="sl-steps" role="list"><li>…</li></ol>`.
 * Processes h4, h3, h2 (deepest first) so nested steps are handled.
 *
 * @param {string} html
 * @returns {string}
 */
function wrapStepHeadingsInHtml(html) {
  for (const level of [4, 3, 2]) {
    html = _wrapStepsForLevel(html, level);
  }
  return html;
}

/**
 * For one heading level, find groups of consecutive step headings and wrap them.
 *
 * @param {string} html
 * @param {number} level  – heading level (2, 3, or 4)
 * @returns {string}
 */
function _wrapStepsForLevel(html, level) {
  const tag = `h${level}`;

  // Locate every heading at this level.
  const headingRe = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
  const headings = [];
  let m;

  while ((m = headingRe.exec(html)) !== null) {
    // Strip HTML tags in a loop to handle residual fragments (e.g. nested or
    // partial tags like "<scr" + "ipt>") that a single pass may leave behind.
    let text = m[0];
    let prev;

    do {
      prev = text;
      text = text.replace(/<[^>]+>/g, '');
    } while (text !== prev);

    text = text.trim();

    headings.push({
      index: m.index,
      end: m.index + m[0].length,
      isStep: STEP_PREFIX_RE.test(text),
    });
  }

  if (!headings.some((h) => h.isStep)) return html;

  // For each heading, find where its content section ends: at the next heading
  // of the same or higher level (lower number), or at end-of-string.
  const boundaryRe = new RegExp(`<h[1-${level}]\\b`, 'gi');

  for (const h of headings) {
    boundaryRe.lastIndex = h.end;
    const next = boundaryRe.exec(html);

    h.sectionEnd = next ? next.index : html.length;
  }

  // Group consecutive step headings. A non-step heading at the same level or
  // a higher-level heading between two steps breaks the group.
  const groups = [];
  let current = null;

  for (const h of headings) {
    if (h.isStep) {
      if (current && current.length > 0) {
        const prev = current[current.length - 1];

        // If a higher-level heading sits between prev and h, break the group.
        if (prev.sectionEnd < h.index) {
          groups.push(current);
          current = [];
        }
      }
      if (!current) current = [];
      current.push(h);
    } else {
      if (current && current.length > 0) groups.push(current);
      current = null;
    }
  }
  if (current && current.length > 0) groups.push(current);

  // Process groups in reverse so earlier indices stay valid.
  for (let g = groups.length - 1; g >= 0; g--) {
    const group = groups[g];
    const groupStart = group[0].index;
    const groupEnd = group[group.length - 1].sectionEnd;

    // Build <li> items, stripping the step prefix from each heading.
    const items = [];

    for (const h of group) {
      let itemHtml = html.slice(h.index, h.sectionEnd).trimEnd();

      // Strip "Step N: " or "N. " prefix from the heading text.
      itemHtml = itemHtml.replace(
        new RegExp(`(<${tag}\\b[^>]*>\\s*)(?:\\d+\\.\\s+|Step\\s+\\d+[.:]\\s*)`),
        '$1'
      );
      items.push(`<li>${itemHtml}</li>`);
    }

    const olHtml = `<ol class="sl-steps" role="list">\n${items.join('\n')}\n</ol>`;

    html = html.slice(0, groupStart) + olHtml + html.slice(groupEnd);
  }

  return html;
}

/**
 * Splits an aside body into text paragraphs and fenced code blocks.
 * A fence opens on a line that starts with three or more backticks (or tildes),
 * indented by up to three spaces, and closes on a line of the same kind that holds the
 * same character at least as many times.
 * A backtick fence cannot hold a backtick in its info string, as in CommonMark.
 * An unclosed fence is closed at the end of the body, so it cannot swallow the
 * markup that closes the aside, or the rest of the page.
 *
 * @param {string[]} bodyLines
 * @returns {{ type: 'text' | 'fence', lines: string[] }[]}
 */
function splitAsideBody(bodyLines) {
  const segments = [];
  let current = { type: 'text', lines: [] };
  let marker = null;

  for (const line of bodyLines) {
    if (marker) {
      current.lines.push(line);

      const closing = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/);

      if (closing && closing[1][0] === marker[0] && closing[1].length >= marker.length) {
        segments.push(current);
        current = { type: 'text', lines: [] };
        marker = null;
      }
    } else {
      const opening = line.match(/^ {0,3}(`{3,})[^`]*$/) || line.match(/^ {0,3}(~{3,})/);

      if (opening) {
        segments.push(current);
        current = { type: 'fence', lines: [line] };
        marker = opening[1];
      } else {
        current.lines.push(line);
      }
    }
  }

  if (marker) {
    current.lines.push(marker);
  }

  segments.push(current);

  return segments.filter(segment => segment.lines.join('').trim() !== '');
}

/**
 * Builds the aside content element. A body without a fenced code block becomes one
 * `<p>`. A body with a fence keeps the fence as plain markdown lines, with a blank
 * line on each side. The aside is raw HTML, so only markdown that sits outside
 * an HTML block gets highlighted by the markdown renderer.
 *
 * @param {string[]} bodyLines
 * @returns {string[]}
 */
function buildAsideContent(bodyLines) {
  const segments = splitAsideBody(bodyLines);

  if (!segments.some(segment => segment.type === 'fence')) {
    const body = convertAsideBodyMarkdown(bodyLines.join('\n').trim());

    return [`<div class="starlight-aside__content"><p>${body}</p></div>`];
  }

  const result = ['<div class="starlight-aside__content">'];

  for (const segment of segments) {
    result.push('');

    if (segment.type === 'fence') {
      result.push(...segment.lines);
    } else {
      const paragraphs = segment.lines.join('\n').trim().split(/\n\s*\n/);

      paragraphs.forEach((paragraph, index) => {
        if (index > 0) {
          result.push('');
        }

        result.push(`<p>${convertAsideBodyMarkdown(paragraph.trim())}</p>`);
      });
    }
  }

  result.push('', '</div>');

  return result;
}

/**
 * Converts `::: tip|warning|danger|note` containers into callouts styled as
 * Starlight asides. A callout is a `role="note"` element named by its title,
 * never an `<aside>`: an `<aside>` is a complementary landmark, so a page with
 * several callouts would list "Tip" in its landmarks once per callout.
 *
 * @param {string} content
 * @returns {string}
 */
function convertAsideBlocks(content) {
  const typeMap = { tip: 'tip', warning: 'caution', danger: 'danger', note: 'note' };
  const defaultTitles = { tip: 'Tip', caution: 'Caution', danger: 'Danger', note: 'Note' };

  const lines = content.split('\n');
  const result = [];
  let asideType = null;
  let asideTitle = null;
  let asideBody = [];

  for (const line of lines) {
    if (!asideType) {
      const m = line.match(/^:::\s+(tip|warning|danger|note)(?:\s+(.+))?$/);

      if (m) {
        asideType = typeMap[m[1]];
        asideTitle = m[2] || defaultTitles[asideType];
        asideBody = [];
        continue;
      }
      result.push(line);
    } else if (/^:::\s*$/.test(line)) {
      // Convert markdown syntax to HTML since the body is injected as raw
      // HTML and won't be processed by remark. Fenced code blocks stay markdown.
      result.push(`<div role="note" class="starlight-aside starlight-aside--${asideType}" aria-label="${asideTitle}">`);
      result.push(`<p class="starlight-aside__title" aria-hidden="true">${asideTitle}</p>`);
      result.push(...buildAsideContent(asideBody));
      result.push('</div>');
      asideType = null;
      asideTitle = null;
      asideBody = [];
    } else {
      asideBody.push(line);
    }
  }

  return result.join('\n');
}

/**
 * @param {string} content
 * @returns {string}
 */
function convertBoxesListToCardGrid(content) {
  return content.replace(
    /<div\s+class="boxes-list[^"]*">\s*\n([\s\S]*?)\n\s*<\/div>/g,
    (_, inner) => {
      const cards = [];
      const lines = inner.split('\n');
      let i = 0;

      while (i < lines.length) {
        const line = lines[i].trim();

        // Match a list item that contains a markdown link (optionally preceded by an icon tag).
        const directLink = line.match(/^-\s+(?:<i\s+class="([^"]*)">\s*<\/i>\s*)?(?:<[^>]+>\s*)*\[([^\]]+)\]\(([^)]+)\)/);

        if (directLink) {
          cards.push({ icon: directLink[1] || null, title: directLink[2], href: directLink[3] });
          i++;
          continue;
        }

        // Match a list item with icon on one line and link on the next.
        const iconLine = line.match(/^-\s+<i\s+class="([^"]*)">\s*<\/i>/);

        if (iconLine) {
          let j = i + 1;

          while (j < lines.length && lines[j].trim() === '') j++;

          if (j < lines.length) {
            const nextLink = lines[j].trim().match(/^\[([^\]]+)\]\(([^)]+)\)/);

            if (nextLink) {
              cards.push({ icon: iconLine[1], title: nextLink[1], href: nextLink[2] });
              i = j + 1;
              continue;
            }
          }
        }

        // List item without icon
        const plainLink = line.match(/^-\s+<[^>]+>/);

        if (plainLink) {
          let j = i + 1;

          while (j < lines.length && lines[j].trim() === '') j++;

          if (j < lines.length) {
            const nextLink = lines[j].trim().match(/^\[([^\]]+)\]\(([^)]+)\)/);

            if (nextLink) {
              cards.push({ icon: null, title: nextLink[1], href: nextLink[2] });
              i = j + 1;
              continue;
            }
          }
        }

        i++;
      }

      if (cards.length === 0) return '';

      const cardHtml = cards.map(({ icon, title, href }) => {
        // Convert backtick-wrapped text to <code> tags
        const processed = title.replace(/`([^`]+)`/g, '<code>$1</code>');
        // Split "Prefix: `code`" into code as title + prefix as subtitle
        const prefixMatch = processed.match(/^([^<]+?):\s*(<code>[^<]+<\/code>)$/);
        // Split "Label (version)" into main title + subtitle
        const parenMatch = !prefixMatch && processed.match(/^(.+?)\s*\(([^)]+)\)$/);
        let titleHtml;

        if (prefixMatch) {
          titleHtml = `<span class="title">${prefixMatch[2]}</span><span class="subtitle">${prefixMatch[1]}</span>`;
        } else if (parenMatch) {
          titleHtml = `<span class="title">${parenMatch[1]}</span><span class="subtitle">${parenMatch[2]}</span>`;
        } else {
          titleHtml = `<span class="title">${processed}</span>`;
        }
        const iconHtml = icon ? `<i class="${icon}"></i>` : '';

        const isExternal = /^https?:\/\//.test(href);
        const targetAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';

        return `<div class="ht-link-card"><a href="${href}"${targetAttr}>${iconHtml}${titleHtml}</a><span class="arrow" aria-hidden="true">\u2192</span></div>`;
      }).join('\n');

      const gridClass = cards.length >= 3 ? 'ht-card-grid ht-card-grid--cols-3' : 'ht-card-grid';

      return `<div class="${gridClass}">\n${cardHtml}\n</div>`;
    }
  );
}

const FRAMEWORK_PREFIX_MAP = {
  javascript: 'javascript-data-grid',
  react: 'react-data-grid',
  angular: 'angular-data-grid',
  vue: 'vue-data-grid',
};

/**
 * Resolves a VuePress @/framework/path.md link to an absolute Starlight URL.
 *
 * Handles two patterns:
 *   @/react/guides/foo/foo.md     → /docs/react-data-grid/permalink/
 *   @/guides/foo/foo.md           → /docs/{currentPrefix}/permalink/
 *
 * Falls back to a path-based URL if the file or its permalink cannot be found.
 *
 * @param {string} rawLink - The part after @/, e.g. "react/guides/foo/foo.md"
 * @param {string} prefix - Current framework URL prefix, e.g. "javascript-data-grid"
 * @param {string} contentDir - Absolute path to docs/content/
 * @returns {string} Resolved absolute URL
 */
function resolveAtLink(rawLink, prefix, contentDir) {
  let targetPrefix = prefix;
  let filePath = rawLink;

  const frameworkMatch = rawLink.match(/^(javascript|react|angular|vue)\/(.+)/);

  if (frameworkMatch) {
    targetPrefix = FRAMEWORK_PREFIX_MAP[frameworkMatch[1]];
    filePath = frameworkMatch[2];
  }

  // Strip .md extension
  const pathWithoutExt = filePath.replace(/\.md$/, '');

  // Look up permalink from target file's frontmatter
  const absPath = join(contentDir, `${pathWithoutExt}.md`);

  if (existsSync(absPath)) {
    try {
      const { data } = matter(readFileSync(absPath, 'utf-8'));

      if (data.permalink) {
        const perm = data.permalink.replace(/\/$/, '');

        return perm === '' ? `/docs/${targetPrefix}/` : `/docs/${targetPrefix}${perm}/`;
      }
    } catch {
      // Fall through to path-based fallback
    }
  }

  // Fallback: strip duplicate trailing segment (VuePress naming convention)
  const parts = pathWithoutExt.split('/');

  if (parts.length >= 2 && parts[parts.length - 1] === parts[parts.length - 2]) {
    parts.pop();
  }

  return `/docs/${targetPrefix}/${parts.join('/')}/`;
}

/**
 * Converts VuePress `<code-group>/<code-block>` patterns into titled code
 * fences wrapped with marker elements. At runtime, client-side JS finds the
 * markers and groups the Expressive Code blocks into a tabbed interface.
 *
 * Output structure (in markdown):
 *   <div class="code-group-start" data-tabs="npm,Yarn,pnpm"></div>
 *
 *   ```bash title="npm"
 *   npm install handsontable
 *   ```
 *
 *   ```bash title="Yarn"
 *   yarn add handsontable
 *   ```
 *
 *   <div class="code-group-end"></div>
 *
 * The blank line after the marker div ends the HTML block mode so the code
 * fences are processed normally by Expressive Code.
 *
 * @param {string} content - Markdown body
 * @returns {string}
 */
function convertCodeGroupToTabs(content) {
  return content.replace(
    /<code-group>\s*([\s\S]*?)\s*<\/code-group>/g,
    (_, inner) => {
      const blocks = [];
      const blockRegex = /<code-block\s+title="([^"]+)"(?:\s+active)?>\s*([\s\S]*?)\s*<\/code-block>/g;
      let match;

      while ((match = blockRegex.exec(inner)) !== null) {
        blocks.push({ title: match[1], code: match[2].trim() });
      }

      if (blocks.length === 0) return inner;

      const titles = blocks.map((b) => b.title).join(',');
      const fences = blocks.map((b) => {
        const fenceMatch = b.code.match(/^```(\w*)\s*\n([\s\S]*?)\n\s*```$/);

        if (fenceMatch) {
          const lang = fenceMatch[1] || '';
          const code = fenceMatch[2].trim();

          return `\`\`\`${lang} title="${b.title}"\n${code}\n\`\`\``;
        }

        return b.code;
      }).join('\n\n');

      return `<div class="code-group-start" data-tabs="${escapeHtml(titles)}"></div>\n\n${fences}\n\n<div class="code-group-end"></div>`;
    }
  );
}

/**
 * Runs `transform` over everything except code: fenced blocks (``` or ~~~),
 * inline `` `code` `` spans, and `<code>` elements (aside bodies already hold
 * their inline code as HTML). Code is swapped for `@@HT_CODE_n@@` placeholders,
 * as in aside-inline-markdown.mjs, and restored verbatim afterwards.
 *
 * @param {string} content
 * @param {(text: string) => string} transform
 * @returns {string}
 */
function replaceOutsideCode(content, transform) {
  const chunks = [];
  const placeholder = /@@HT_CODE_(\d+)@@/g;
  const mask = (code) => {
    chunks.push(code);

    return `@@HT_CODE_${chunks.length - 1}@@`;
  };
  // A chunk can hold an earlier chunk's placeholder (inline code inside a
  // <code> element), so restoring recurses.
  const restore = text => text.replace(placeholder, (_, id) => restore(chunks[Number(id)]));
  const masked = content
    // A fence closes on a line with the same character, at least as long; an
    // unclosed fence runs to the end of the document (CommonMark).
    .replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[`~]*[ \t]*$|(?![\s\S]))/gm, mask)
    .replace(/`[^`\n]+`/g, mask)
    .replace(/<code\b[^>]*>[\s\S]*?<\/code>/g, mask);

  return restore(transform(masked));
}

/**
 * Applies all VuePress preprocessing steps EXCEPT only-for filtering
 * (which is done per-framework before calling this).
 *
 * @param {string} content
 * @param {string} [prefix] - Framework URL prefix, e.g. "javascript-data-grid"
 * @param {string} [contentDir] - Absolute path to docs/content/
 * @returns {string}
 */
function applyVuepressPreprocessing(content, prefix, contentDir) {
  let result = content;

  // Remove [[toc]] (Starlight renders ToC automatically)
  result = result.replace(/^\s*\[\[\s*toc\s*\]\]\s*$/gm, '');

  // Convert VuePress tip/warning/danger/note containers to HTML asides.
  // renderMarkdown() lacks Starlight's remark-directive plugin, so we emit
  // raw HTML that matches the Starlight aside structure.
  result = convertAsideBlocks(result);

  // Convert <code-group>/<code-block> VuePress tabs to HTML tabs
  result = convertCodeGroupToTabs(result);

  // Convert ::: details Title → <details><summary>…</summary>…</details>
  result = convertDetailsContainers(result);

  // Strip :::example / :::example-without-tabs container markers
  result = stripExampleContainers(result);

  // Convert ::: ask-about-api name|memberof to a button element
  result = convertAskAboutApiButtons(result);

  // Convert ::: source-code-link URL to an HTML anchor
  result = convertSourceCodeLinks(result);

  // Fix $withBase('/path') → /path
  result = result.replace(/\$withBase\s*\(\s*['"]?([^'")\s]+)['"]?\s*\)/g, '$1');

  // Resolve every template variable ({{$basePath}}, {{$currentVersion}},
  // {{$currentMinorVersion}}, {{$examplesBranch}}, {{$latestChangelogVersion}}).
  // See template-variables.mjs for what each one resolves to and why. This must
  // stay above the @/...md link resolution below - {{$latestChangelogVersion}} is
  // used inside such a link, which cannot resolve while it is still a placeholder.
  result = replaceTemplateVariables(result);

  // Transform @/framework/path.md links to absolute Starlight URLs using permalinks.
  // When prefix/contentDir are available (framework pages), do full permalink resolution.
  // The simple regex fallback handles any remaining @/framework/ patterns (e.g. images).
  if (prefix && contentDir) {
    result = result.replace(/@\/([^\s)'"]+\.md)/g, (_, rawLink) =>
      resolveAtLink(rawLink, prefix, contentDir)
    );
  }

  // Strip any remaining @/framework/ prefixes (non-.md links such as images).
  // Code is masked first: `@/` in code is a project path alias (e.g.
  // `import x from "@/lib/theme/x"`), not a docs link. The .md resolution above
  // stays unmasked on purpose - a fenced JSDoc comment in custom-plugins.md
  // relies on [`BasePlugin`](@/api/basePlugin.md) resolving.
  result = replaceOutsideCode(result, text => text.replace(/@\/[a-z0-9-]+\//g, '/'));

  // Transform <div class="boxes-list"> into Starlight-styled card grid HTML
  result = convertBoxesListToCardGrid(result);

  // Prepend /docs base path to markdown image srcs starting with /img/
  // (renderMarkdown does not apply Astro's base-path rewriting)
  result = result.replace(/!\[([^\]]*)\]\((\/img\/)/g, '![$1](/docs$2');

  // Also fix raw HTML <img src="/img/..."> inside markdown
  result = result.replace(/(<img\s[^>]*src=["'])(\/img\/)/g, '$1/docs$2');

  return result;
}

// ---------------------------------------------------------------------------
// Loader factory
// ---------------------------------------------------------------------------

/**
 * Resolves on the next turn of the event loop, so pending timers and I/O run.
 *
 * Rendering a page awaits microtasks and sync file reads only, so the full
 * content load would otherwise hold the event loop for its whole run (over a
 * minute). `astro dev` compiles its server app through a Vite module-runner
 * call with a 60-second timeout while the load runs. A load that never yields
 * makes that call time out, and every page request then hangs.
 *
 * @returns {Promise<void>}
 */
function yieldToEventLoop() {
  return new Promise(resolve => setImmediate(resolve));
}

/**
 * Creates a custom Astro content loader that generates 3 framework-specific
 * entries for every .md file in the content directory.
 *
 * @param {{ contentDir: string }} options
 * @returns {import('astro').Loader}
 */
export function frameworkLoader({ contentDir }) {
  return {
    name: 'framework-loader',

    async load({ store, parseData, generateDigest, renderMarkdown, logger, watcher }) {
      // Site root is the parent of contentDir (docs/content/ → docs/).
      // Used to compute filePaths relative to site root, as required by Astro.
      const siteRoot = dirname(contentDir.replace(/[/\\]$/, ''));

      // Reverse indexes kept across the dev session so the file watcher can
      // reload the minimum set of entries on each change:
      //   pathToIds    — md file → store entry ids it produced (cleanup on unlink)
      //   pathToRefs   — md file → embed source refs it references
      //   embedToPages — embed source ref → md files that embed it (reverse lookup)
      const pathToIds = new Map();
      const pathToRefs = new Map();
      const embedToPages = new Map();

      /**
       * Extracts @/content/... embed references (example sources, CSS, HTML,
       * etc.) from a markdown body. Returns paths relative to contentDir.
       *
       * @param {string} body
       * @returns {string[]}
       */
      const extractEmbedRefs = (body) => {
        const refs = [];

        for (const m of body.matchAll(/@\/content\/([^\s)'"]+)/g)) {
          refs.push(m[1]);
        }

        return refs;
      };

      /**
       * Builds a signature from the mtimes of a page's embed sources. Folding it
       * into the digest makes an embed-file edit change the digest of every page
       * that references it, so the watcher can trigger a reload. Without it,
       * `store.set` skips entries whose digest is unchanged.
       *
       * @param {string[]} refs
       * @returns {string}
       */
      const embedSignature = (refs) => {
        let sig = '';

        for (const ref of refs) {
          try {
            sig += `${ref}:${statSync(join(contentDir, ref)).mtimeMs};`;
          } catch {
            // Referenced file is missing — ignore. buildExampleHtml emits a
            // "File not found" placeholder for it.
          }
        }

        return sig;
      };

      /**
       * Refreshes the embed reverse index for a single md file.
       *
       * @param {string} absPath
       * @param {string[]} refs
       */
      const indexEmbedRefs = (absPath, refs) => {
        for (const ref of pathToRefs.get(absPath) ?? []) {
          embedToPages.get(ref)?.delete(absPath);
        }

        const refSet = new Set(refs);

        for (const ref of refSet) {
          let pages = embedToPages.get(ref);

          if (!pages) {
            pages = new Set();
            embedToPages.set(ref, pages);
          }

          pages.add(absPath);
        }

        pathToRefs.set(absPath, refSet);
      };

      /**
       * Reads one md file, (re)creates its store entries, and refreshes the
       * embed reverse index. Returns the entry ids it set.
       *
       * @param {string} absPath
       * @returns {Promise<string[]>}
       */
      const syncContentFile = async (absPath) => {
        const filename = absPath.split('/').pop();

        // Skip sidebars.js (not a content file) and partials (start with _).
        if (filename === 'sidebars.js' || filename.startsWith('_')) return [];

        let raw;

        try {
          raw = readFileSync(absPath, 'utf-8');
        } catch (err) {
          logger.warn(`framework-loader: could not read ${absPath}: ${err.message}`);

          return [];
        }

        const { data: frontmatter, content: body } = matter(raw);

        const previousIds = pathToIds.get(absPath) ?? [];

        /**
         * Records the page's new entry ids and removes any it no longer
         * produces — e.g. after a permalink change or a page losing its title,
         * which would otherwise leave a stale entry at the old URL.
         *
         * @param {string[]} newIds
         * @returns {string[]}
         */
        const commit = (newIds) => {
          for (const id of previousIds) {
            if (!newIds.includes(id)) store.delete(id);
          }

          pathToIds.set(absPath, newIds);

          return newIds;
        };

        // Skip files without a title (they are not standalone pages).
        if (!frontmatter.title) return commit([]);

        const refs = extractEmbedRefs(body);
        // Embed mtimes only matter to the dev watcher; keep production digests
        // purely content-based.
        const embedSig = watcher ? embedSignature(refs) : '';

        indexEmbedRefs(absPath, refs);

        const relPath = relative(contentDir, absPath);

        // Root content/index.md: framework-agnostic splash — emit once as bare "index".
        if (relPath === 'index.md') {
          const exampleProcessedBody = await processExampleBlocks(body, contentDir);
          const processedBody = applyVuepressPreprocessing(
            processCodeEmbedDirectives(exampleProcessedBody, contentDir)
          );
          const digest = generateDigest(raw + LOADER_VERSION + embedSig);
          let data;

          try {
            data = await parseData({ id: 'index', data: frontmatter });
          } catch (err) {
            // Astro 6 / Zod 4 schema validation may fail during migration;
            // fall back to raw frontmatter with Starlight-required defaults.
            data = {
              ...frontmatter,
              head: frontmatter.head || [],
              sidebar: frontmatter.sidebar || { hidden: false, attrs: {} },
              template: frontmatter.template || 'doc',
              editUrl: frontmatter.editUrl ?? true,
              pagefind: frontmatter.pagefind ?? true,
              draft: frontmatter.draft ?? false,
            };
          }

          const rendered = await renderMarkdown(processedBody);
          postProcessRenderedHtml(rendered);

          // Store only a marker in the data store; the real HTML lives in
          // `.astro/rendered-html/` and is injected by src/middleware.ts.
          // Keeping ~120 MB of page HTML out of the store is what lets the
          // dev server run within the default Node heap (DEV-1991).
          rendered.html = writeRenderedHtml('index', rendered.html);

          store.set({
            id: 'index',
            data,
            // `body` is intentionally not stored: nothing reads it (Starlight
            // renders `rendered.html`), and omitting it keeps ~30 MB of
            // processed markdown out of the data store, which Astro's dev
            // server loads fully into memory.
            rendered,
            filePath: relative(siteRoot, absPath),
            digest,
          });

          return commit(['index']);
        }

        // All other pages: URL is derived from the `permalink` frontmatter field,
        // which VuePress used to define flat, canonical URLs (e.g. /installation).
        // Pages without a permalink are not standalone routable pages — skip them.
        const permalink = frontmatter.permalink;

        if (!permalink) return commit([]);

        // Convert permalink to slug: '/' → 'index', '/installation' → 'installation',
        // '/api/' → 'api', '/api/hidden-columns' → 'api/hidden-columns'.
        const permalinkSlug = pageSlug(permalink);

        const ids = [];

        for (const framework of FRAMEWORKS) {
          const prefix = PREFIXES[framework];
          const id = `${prefix}/${permalinkSlug}`;

          // 1. Apply only-for filtering for this framework
          const filteredBody = filterOnlyFor(body, framework);

          // 2. Process ::: example blocks into Shiki-highlighted HTML tabs
          const exampleProcessedBody = await processExampleBlocks(filteredBody, contentDir);

          // 3. Convert remaining standalone @[code] embeds to fenced code blocks
          const codeEmbeddedBody = processCodeEmbedDirectives(exampleProcessedBody, contentDir);

          // 4. Apply remaining VuePress preprocessing
          const vuepressBody = applyVuepressPreprocessing(codeEmbeddedBody, prefix, contentDir);

          // 5. Inject version-comparison data into the empty JSON script tag
          //    (only fires on the version-comparison page; cheap regex check).
          const processedBody = injectVersionComparisonData(vuepressBody);

          // Make each framework entry unique; include LOADER_VERSION to bust
          // Astro's data store cache when the loader logic changes, and embedSig
          // so editing an embedded example source busts every page using it.
          const digest = generateDigest(raw + framework + LOADER_VERSION + embedSig);

          let data;
          const pageFrontmatter = withSocialCard(withFrameworkTitle(frontmatter, framework), permalinkSlug);

          try {
            data = await parseData({ id, data: pageFrontmatter });
          } catch (err) {
            // Astro 6 / Zod 4 schema validation may fail during migration;
            // fall back to raw frontmatter with Starlight-required defaults.
            data = {
              ...pageFrontmatter,
              head: pageFrontmatter.head || [],
              sidebar: frontmatter.sidebar || { hidden: false, attrs: {} },
              template: frontmatter.template || 'doc',
              editUrl: frontmatter.editUrl ?? true,
              pagefind: frontmatter.pagefind ?? true,
              draft: frontmatter.draft ?? false,
            };
          }

          // Astro 5 content layer reads from entry.rendered.html, not entry.body.
          // Pre-render the processed markdown here so Starlight's page template
          // gets actual HTML content.
          const rendered = await renderMarkdown(processedBody);
          postProcessRenderedHtml(rendered);

          // See the `index` entry above — HTML lives in `.astro/rendered-html/`.
          rendered.html = writeRenderedHtml(id, rendered.html);

          store.set({
            id,
            data,
            // `body` is intentionally not stored — see the `index` entry above.
            rendered,
            filePath: relative(siteRoot, absPath),
            digest,
          });

          ids.push(id);
        }

        return commit(ids);
      };

      /**
       * Removes a deleted md file's entries from the store and reverse index.
       *
       * @param {string} absPath
       */
      const removeContentFile = (absPath) => {
        for (const id of pathToIds.get(absPath) ?? []) store.delete(id);

        pathToIds.delete(absPath);

        for (const ref of pathToRefs.get(absPath) ?? []) {
          embedToPages.get(ref)?.delete(absPath);
        }

        pathToRefs.delete(absPath);
      };

      // ── 404 page ────────────────────────────────────────────────────────
      // Starlight looks for getEntry('docs', '404'). Emit a custom entry so
      // the 404 page renders our branded content instead of the generic fallback.
      {
        const notFoundHtml = `<div class="not-found">`
          + `<div class="not-found__info">`
            + `<span class="not-found__code">404</span>`
            + `<h1 class="not-found__heading">Page not found</h1>`
            + `<p class="not-found__text">This page doesn't exist or has been moved to a new location.</p>`
            + `<p class="not-found__cta">While you're here, sweep some mines -- powered by a real Handsontable grid.</p>`
            + `<a href="/docs/javascript-data-grid/" class="not-found__link">Back to documentation</a>`
          + `</div>`
          + `<div class="minesweeper">`
            + `<div class="minesweeper-status">`
              + `<span class="minesweeper-mines">010</span>`
              + `<button class="minesweeper-reset" type="button" aria-label="Reset game">\u{1F642}</button>`
              + `<span class="minesweeper-timer">000</span>`
            + `</div>`
            + `<div class="minesweeper-grid not-content"></div>`
            + `<div class="minesweeper-mobile-controls">`
              + `<button class="minesweeper-flag-toggle" type="button" aria-label="Toggle flag mode">`
                + `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5a5 5 0 0 1 7 0a5 5 0 0 0 7 0v9a5 5 0 0 1 -7 0a5 5 0 0 0 -7 0v-9"/><path d="M5 21v-7"/></svg>`
                + ` Flag mode`
              + `</button>`
              + `<span class="minesweeper-mobile-hint">Tap to reveal, toggle to flag</span>`
            + `</div>`
            + `<div class="minesweeper-footer">Minesweeper powered by Handsontable</div>`
          + `</div>`
          + `</div>`;

        const notFoundData = await parseData({
          id: '404',
          data: {
            title: 'Page not found',
            template: 'splash',
            editUrl: false,
            pagefind: false,
            sidebar: { hidden: true },
            draft: false,
          },
        });

        store.set({
          id: '404',
          data: notFoundData,
          body: '',
          rendered: { html: notFoundHtml, metadata: { headings: [], imagePaths: [], frontmatter: {} } },
          filePath: 'content/404.md',
          digest: generateDigest('404-page' + LOADER_VERSION),
        });
      }

      let initialLoadDone = false;
      let flushChangesQueuedDuringLoad = null;

      // ── Dev hot reload ──────────────────────────────────────────────────
      // In `astro dev`, Astro provides a filesystem watcher. This loader reads
      // every file once at startup with `fs`, so Astro has no idea the content
      // files are inputs to this collection — they never hot reload on their
      // own. Subscribe to the watcher and re-sync the affected entries on each
      // change, matching how Astro's built-in `file` loader behaves.
      //
      // `store.set` skips entries whose digest is unchanged, so the digest of
      // every entry folds in the source content (md raw + embed mtimes); see
      // syncContentFile. Production builds get no watcher and skip this block.
      if (watcher) {
        // Only react to events under content/. The watcher is project-wide, so
        // editing components, config, or scripts must not trigger a content
        // reload. (Those changes already hot reload through Vite.)
        const watchRoot = contentDir.replace(/[/\\]$/, '');

        watcher.add(contentDir);

        // Editors fire several events per save, so batch them: collect changed
        // paths, then process the batch sequentially to avoid racing on the
        // shared indexes.
        const pending = new Map();
        let flushTimer = null;
        let flushing = false;

        const handleChange = async (absPath, type) => {
          // Markdown pages map 1:1 to a source file — re-sync (or drop) directly.
          if (absPath.endsWith('.md')) {
            if (type === 'unlink') {
              removeContentFile(absPath);
            } else {
              await syncContentFile(absPath);
            }

            return;
          }

          // Otherwise it is an embedded example source (.js/.ts/.vue/.css/...).
          // Re-sync only the pages that embed it. Snapshot the set first:
          // syncContentFile re-indexes each page, mutating this same set.
          const ref = relative(contentDir, absPath);

          for (const mdPath of [...(embedToPages.get(ref) ?? [])]) {
            await syncContentFile(mdPath);
          }
        };

        const flush = async () => {
          flushTimer = null;

          // A previous batch is still running — retry shortly so we never run
          // two passes concurrently.
          if (flushing) {
            flushTimer = setTimeout(flush, 50);

            return;
          }

          flushing = true;

          const batch = [...pending.entries()];

          pending.clear();

          for (const [absPath, type] of batch) {
            try {
              await handleChange(absPath, type);
            } catch (err) {
              logger.warn(`framework-loader: failed to reload ${absPath}: ${err.message}`);
            }
          }

          flushing = false;

          if (pending.size > 0) {
            flushTimer = setTimeout(flush, 50);
          }
        };

        const queueChange = type => (changedPath) => {
          if (!changedPath.startsWith(watchRoot)) return;

          // Latest event for a path wins (e.g. change-then-unlink → unlink).
          pending.set(changedPath, type);

          if (initialLoadDone && !flushTimer) {
            flushTimer = setTimeout(flush, 100);
          }
        };

        flushChangesQueuedDuringLoad = () => {
          if (pending.size > 0 && !flushTimer) {
            flushTimer = setTimeout(flush, 100);
          }
        };

        watcher.on('add', queueChange('add'));
        watcher.on('change', queueChange('change'));
        watcher.on('unlink', queueChange('unlink'));
      }

      // Initial full load of every content file.
      for (const absPath of listMdFiles(contentDir)) {
        await syncContentFile(absPath);
        await yieldToEventLoop();
      }

      initialLoadDone = true;
      flushChangesQueuedDuringLoad?.();
    },
  };
}
