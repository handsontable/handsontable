export const STORAGE_KEYS = {
  thread: 'hot-docs-chat-thread',
  open: 'hot-docs-chat-open',
  width: 'hot-docs-chat-width',
  threadId: 'hot-docs-chat-thread-id',
  /**
   * localStorage: what the panel needs to poll for a Support reply in the current conversation
   * (thread id, its token, the last reply shown). Cleared with the thread.
   */
  agentReplies: 'hot-docs-chat-agent-replies',
  /**
   * localStorage: set once the reader closes the proactive bubble, which then never shows again.
   */
  bubbleDismissed: 'hot-docs-chat-bubble-dismissed',
} as const;

export const WIDTH = {
  min: 360,
  max: 800,
  default: 520,
} as const;

/**
 * Proactive bubble trigger (SU-598, stage I): the reader reached the bottom of a
 * long page and stayed idle. The bubble can show again on later pages, until the
 * reader closes it once.
 */
export const BUBBLE = {
  /**
   * How long the reader must stay idle at the bottom of the page.
   */
  idleMs: 3000,
  /**
   * How close to the end of the page (px) still counts as "the bottom".
   */
  bottomTolerancePx: 64,
  /**
   * A page shorter than this many viewport heights is not "long", so it never triggers.
   */
  minPageViewports: 2,
} as const;

export const WELCOME = {
  headline: 'How can I help?',
  sub: 'I search the docs to answer questions about APIs, configuration, and usage. I say "I don\'t know" when the docs don\'t cover it.',
};

/**
 * Longest message the input accepts. The server refuses questions over 20,000 characters.
 */
export const INPUT_MAX_CHARS = 8000;

/**
 * The counter shows from this length on, so short questions see no extra text.
 */
export const INPUT_COUNTER_FROM = 7000;

/**
 * Placeholder of the input (SU-1306). An empty chat shows an example question instead of
 * clickable starter rows, so the input stays the one thing to act on.
 */
export const INPUT_PLACEHOLDER = {
  empty: 'Try: How do I freeze columns?',
  default: 'Ask a question...',
} as const;

/**
 * Canonical docs hosts where the marketing worker proxies a stable same-origin
 * path (`/docs-assistant/*`) through to the assistant backend (SU-664). On
 * these hosts the widget talks to its own origin, so future backend rollovers
 * need no docs-repo, CSP, or CORS change.
 */
const SAME_ORIGIN_DOCS_HOSTS = new Set(['handsontable.com', 'dev.handsontable.com']);

/** Same-origin base proxied by the marketing worker on the canonical hosts. */
const SAME_ORIGIN_BASE = '/docs-assistant';

/**
 * Absolute backend URL used everywhere the same-origin proxy does not exist —
 * `*.pages.dev` deploy previews and local development. Baked at build time from
 * `PUBLIC_CHAT_API_URL`, falling back to the production backend.
 */
const ABSOLUTE_API_URL =
  (import.meta.env.PUBLIC_CHAT_API_URL as string | undefined) ||
  'https://docs-assistant.handsontable.com';

/**
 * Resolve the backend base URL at runtime. The widget mounts client-side only
 * (see `docs-assistant-bootstrap.ts`), so `window` is available — but the guard
 * keeps the module safe to evaluate during SSR/build too.
 */
function resolveApiBase(): string {
  if (typeof window !== 'undefined' && SAME_ORIGIN_DOCS_HOSTS.has(window.location.hostname)) {
    return SAME_ORIGIN_BASE;
  }
  return ABSOLUTE_API_URL;
}

export const API_URL = resolveApiBase();

export const CHAT_ENDPOINT = `${API_URL.replace(/\/$/, '')}/api/chat`;
export const FEEDBACK_ENDPOINT = `${API_URL.replace(/\/$/, '')}/api/feedback`;
export const AGENT_REPLIES_ENDPOINT = `${API_URL.replace(/\/$/, '')}/api/agent-replies`;

/** The label above a reply a teammate wrote from Slack, so a reader can tell it from the bot. */
export const AGENT_LABEL = 'Handsontable Support';

/** Text of the controls a reader uses to answer Support instead of the bot (SU-1118). */
export const SUPPORT_UI = {
  replyButton: 'Reply to Support',
  stripTitle: 'Writing to Support',
  stripBack: 'Back to bot',
  stripRemove: 'Stop writing to Support',
  placeholder: 'Write to Support...',
  composerLabel: 'Write to Support',
  sentNote: 'Sent to Support. Please wait for a reply.',
  backToBot: 'You are replying to the bot again',
} as const;

/** "Talk to human" (SU-1227): the button, the fixed reply with the Support form, and the notice. */
export const HANDOFF_UI = {
  button: 'Talk to human',
  reply:
    "I'm sorry you didn't get an answer that works for you. Please send your question or concern to our Support team using",
  formLink: 'this form',
  formUrl: 'https://handsontable.com/contact/#support',
  notice: 'Replies may take a while. In the meantime, you can also ask on',
  forumLink: 'our forum',
  forumUrl: 'https://forum.handsontable.com/',
  noticeEnd: 'or browse earlier answers there.',
} as const;

/** How long the "replying to the bot again" notice stays under the input. */
export const BACK_TO_BOT_NOTICE_MS = 4000;

export const SHIKI_LANGS = ['js', 'ts', 'html', 'css', 'json', 'bash'] as const;
export const SHIKI_THEMES = { light: 'github-light', dark: 'github-dark' } as const;
