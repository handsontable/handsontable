/**
 * Docs assistant widget root.
 *
 * The panel is triggered by header buttons (`#header-assistant-btn` and
 * `#mobile-assistant-btn`) rendered in Header.astro. The panel is
 * *non-modal* (`aria-modal="false"`) so readers can keep interacting
 * with the docs while the assistant is open. ESC and the close button
 * both dismiss the panel; opening moves focus to the composer, and closing
 * gives it back to the control that opened the panel (or to the header
 * button when that control is gone). The closed panel is `inert`: it is
 * off screen, so none of its controls may take the focus or reach the
 * accessibility tree.
 *
 * Open state, thread, and panel width are persisted to localStorage
 * (see `STORAGE_KEYS`) so navigation between docs pages does not reset
 * the conversation.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { canTakeFocus } from '../../lib/can-take-focus.mjs';
import { STORAGE_KEYS, WIDTH } from './constants';
import { IconChatbot, IconClose, IconTrash } from './icons';
import { ProactiveBubble } from './ProactiveBubble';
import { Thread } from './Thread';
import { useAssistant } from './useAssistant';
import { useProactiveBubble } from './useProactiveBubble';
import './DocsAssistant.css';

function readInitialOpen(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.open) === 'true';
  } catch {
    return false;
  }
}

function readInitialWidth(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.width);
    if (!raw) return WIDTH.default;
    const n = parseInt(raw, 10);
    if (Number.isNaN(n)) return WIDTH.default;
    return Math.min(WIDTH.max, Math.max(WIDTH.min, n));
  } catch {
    return WIDTH.default;
  }
}

const HEADER_BUTTONS_SELECTOR = '#header-assistant-btn, #mobile-assistant-btn';

/**
 * Reads the focused element outside the panel, the one to give the focus back to on close.
 *
 * @param panel The panel.
 * @returns The element, or `null` when the focus is on the page body or inside the panel.
 */
function focusedOutside(panel: HTMLElement): HTMLElement | null {
  const focused = document.activeElement;

  if (!(focused instanceof HTMLElement) || focused === document.body || panel.contains(focused)) {
    return null;
  }

  return focused;
}

export function DocsAssistantWidget() {
  const [open, setOpen] = useState<boolean>(() => readInitialOpen());
  const [width, setWidth] = useState<number>(() => readInitialWidth());
  const [pendingDraft, setPendingDraft] = useState<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const pendingOpenerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(open);
  const resizingRef = useRef(false);
  const { state, send, talkToHuman, sendToSupport, canWriteToSupport, stop, retry, clear, clearAndSend, setFeedback } =
    useAssistant({ active: open });
  const { visible: bubbleVisible, dismiss: dismissBubble, hideForFocus } = useProactiveBubble(open);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.open, open ? 'true' : 'false');
    } catch {
      // ignore
    }
  }, [open]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.width, String(width));
    } catch {
      // ignore
    }
  }, [width]);

  // Header buttons dispatch `docs-assistant:toggle` from Header.astro (re-bound on
  // astro:after-swap). ToC uses document delegation because PageSidebar can swap too.
  useEffect(() => {
    const onToggle = () => setOpen((v) => !v);
    window.addEventListener('docs-assistant:toggle', onToggle);
    return () => window.removeEventListener('docs-assistant:toggle', onToggle);
  }, []);

  /**
   * Names the control that opens the closed panel. A mouse click does not focus a button in Safari
   * or in Firefox on macOS, so the focused element cannot name it there.
   *
   * @param opener The control.
   */
  const rememberOpener = useCallback((opener: unknown) => {
    if (!wasOpenRef.current && opener instanceof HTMLElement) {
      pendingOpenerRef.current = opener;
    }
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const tocBtn = (e.target as HTMLElement).closest('#toc-assistant-btn');
      if (!tocBtn) return;
      const pageTitle = tocBtn.getAttribute('data-page-title') || document.title;
      clear();
      setPendingDraft(`I have a question about the "${pageTitle}" page.\n`);
      rememberOpener(tocBtn);
      setOpen(true);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [clear, rememberOpener]);

  // "Ask AI about this API" buttons on API reference pages — opens assistant
  // and auto-submits the prefilled question without user interaction.
  useEffect(() => {
    const handleAskAboutApi = (e: Event) => {
      const { question, opener } = (e as CustomEvent<{ question: string; opener?: HTMLElement }>).detail;
      rememberOpener(opener);
      setOpen(true);
      clearAndSend(question);
    };
    window.addEventListener('docs-assistant:ask', handleAskAboutApi);
    return () => window.removeEventListener('docs-assistant:ask', handleAskAboutApi);
  }, [clearAndSend, rememberOpener]);

  useLayoutEffect(() => {
    const panel = panelRef.current;

    if (!panel) return;

    const wasOpen = wasOpenRef.current;

    wasOpenRef.current = open;

    const pendingOpener = pendingOpenerRef.current;

    pendingOpenerRef.current = null;

    if (open) {
      panel.removeAttribute('inert');
      if (!wasOpen) {
        openerRef.current = pendingOpener ?? focusedOutside(panel);
      }
      return;
    }

    const focusWasInside = panel.contains(document.activeElement);

    panel.setAttribute('inert', '');

    if (!wasOpen) return;

    const opener = openerRef.current;

    openerRef.current = null;

    if (!focusWasInside && document.activeElement && document.activeElement !== document.body) return;

    const target = canTakeFocus(opener)
      ? opener
      : [...document.querySelectorAll<HTMLElement>(HEADER_BUTTONS_SELECTOR)].find(canTakeFocus);

    target?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => composerRef.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const startResize = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    resizingRef.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => {
      if (!resizingRef.current) return;
      const next = Math.min(WIDTH.max, Math.max(WIDTH.min, window.innerWidth - ev.clientX));
      setWidth(next);
    };
    const onUp = () => {
      resizingRef.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, []);

  // The bubble's "Ask AI" opens the chat with the same prefilled draft as the ToC button.
  // Unlike that explicit button, an unsolicited card must not cost the reader an existing
  // conversation: it starts a new thread only when there is none, and otherwise adds the
  // question to the composer of the current one.
  const hasThread = state.messages.length > 0;
  const askAboutPage = useCallback(
    (pageTitle: string) => {
      if (!hasThread) {
        clear();
      }
      setPendingDraft(`I have a question about the "${pageTitle}" page.\n`);
      setOpen(true);
    },
    [clear, hasThread],
  );

  return (
    <>
      <aside
        ref={panelRef}
        className="da-panel"
        role="dialog"
        aria-modal="false"
        aria-label="Docs assistant"
        data-open={open ? 'true' : 'false'}
        style={{ width: `${width}px` }}
      >
        <div
          className="da-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize assistant panel"
          onPointerDown={startResize}
        />
        <header className="da-header">
          <div className="da-title">
            <IconChatbot />
            <span>Docs assistant</span>
          </div>
          <div className="da-header-actions">
            {state.messages.length > 0 && (
              <button
                type="button"
                className="da-header-btn"
                onClick={clear}
                aria-label="Clear chat"
                title="Clear chat"
              >
                <IconTrash />
              </button>
            )}
            <button
              type="button"
              className="da-header-btn"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              title="Close"
            >
              <IconClose />
            </button>
          </div>
        </header>

        <Thread
          messages={state.messages}
          streaming={state.streaming}
          error={state.error}
          composerRef={composerRef}
          pendingDraft={pendingDraft}
          onPendingDraftConsumed={() => setPendingDraft(null)}
          canWriteToSupport={canWriteToSupport}
          onSend={send}
          onTalkToHuman={talkToHuman}
          onSendToSupport={sendToSupport}
          onStop={stop}
          onRetry={retry}
          onFeedback={setFeedback}
        />
      </aside>
      {bubbleVisible && (
        <ProactiveBubble onAsk={askAboutPage} onDismiss={dismissBubble} onFocusCovered={hideForFocus} />
      )}
    </>
  );
}
