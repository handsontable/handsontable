# 0147. Add an AI assistant widget to the docs site, and route it through a same-origin proxy

- Status: Accepted (reconstructed from history)
- Date: 2026-04-17
- Evidence:
  - 584be5b137 "feat(SU-145): add docs assistant chat widget" (2026-04-17)
  - af6fce6d30 "SU-546: Thread docs assistant conversations via X-Thread-Id header" (2026-04-20)
  - 0278a4eb13 "DEV-1475: Add "Ask AI" button next to source code link on API reference pages" (2026-04-20)
  - c3e6e35f59 "SU-633: Point dev docs assistant at Cloudflare Worker + CSP" (2026-07-07)
  - 4be5062ed2 "docs: route docs-assistant widget via same-origin proxy (SU-664)" (2026-07-17)
  - f50f3f9a05 "DEV-2145: Add an error boundary around the DocsAssistant renderers" (2026-07-29)
  - #12351, #12421, #12407, #12975, #13095, #13136

## Context

The docs site (Astro Starlight, see the record on the move from VuePress) had no self-service support channel. #12351 names the ticket "Self-service support using an AI bot".

## Decision

Show a persistent chat widget on every docs page. Stream answers from an existing backend over server-sent events. Prefix each user message with the current page's title, URL and generated markdown, so answers stay grounded in the page. In July, move the backend from a Netlify function to a Cloudflare Worker, and have the widget call a same-origin path on the canonical hosts.

## How it works (as built then)

- The widget is a React 18 island mounted from `Head.astro`. It has no iframe and inherits Starlight's `--sl-*` tokens. A small in-house runtime (`useReducer` plus `localStorage`, SSE via `fetch` and `TextDecoder`) was chosen over `@assistant-ui/react` to avoid a dependency tree (#12351). It uses `react-markdown`, `remark-gfm` and `shiki` with six languages.
- The page markdown reuses the `/docs/_md/*.md` source behind the "Copy as Markdown" button.
- `PUBLIC_CHAT_API_URL` is set at build time. #12975 makes the default depend on the build mode: non-production builds use a development Worker, production kept the Netlify host until a separate cutover. The API contract (`POST /api/chat` with SSE and `X-Thread-Id`, `POST /api/feedback`) did not change.
- #13095: on `handsontable.com` and `dev.handsontable.com` the widget calls `/docs-assistant/*`, which the marketing site's Worker proxies to the backend. Deploy previews and localhost keep the absolute URL. The PR says this makes a backend change a one-variable edit on the Worker, without a docs change, CSP change or CORS change.
- The docs Content-Security-Policy `connect-src` lists the allowed backend hosts (`docs/cloudflare/_worker.js`).

## Alternatives considered

- `@assistant-ui/react` was dropped for the in-house runtime (#12351). An iframe was avoided. Other options: Not recorded in the history.

## Consequences

- The widget depends on a service outside this repository; the docs build is coupled to it only by URL.
- A client-side error boundary and a reload on stale chunks were added later (a08d356112, 2026-05-29; f50f3f9a05).

## Open questions / not recorded

- The backend's design and data source (the PR calls it a "Pinecone proxy"). It lives outside this repository.
