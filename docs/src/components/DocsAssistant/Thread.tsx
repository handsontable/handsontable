import { useEffect, useRef, useState } from 'react';
import { Message } from './Message';
import {
  BACK_TO_BOT_NOTICE_MS,
  INPUT_COUNTER_FROM,
  INPUT_MAX_CHARS,
  INPUT_PLACEHOLDER,
  SUPPORT_UI,
  WELCOME,
} from './constants';
import { IconClose, IconRetry, IconSend, IconStop, IllustrationWelcome } from './icons';
import { handoffAnchorId, outgoingMessage, retryableAssistantId } from './agentReplies';
import type { ChatMessage } from './useAssistant';

interface Props {
  messages: ChatMessage[];
  streaming: boolean;
  error: string | null;
  composerRef: React.RefObject<HTMLTextAreaElement>;
  pendingDraft?: string | null;
  onPendingDraftConsumed?: () => void;
  /** True while Support can still be written to: the conversation has a live Slack thread. */
  canWriteToSupport: boolean;
  onSend: (text: string) => void;
  onTalkToHuman: () => void;
  onSendToSupport: (text: string) => void;
  onStop: () => void;
  onRetry: () => void;
  onFeedback: (id: string, feedback: 'up' | 'down') => void;
}

export function Thread({
  messages,
  streaming,
  error,
  composerRef,
  pendingDraft,
  onPendingDraftConsumed,
  canWriteToSupport,
  onSend,
  onTalkToHuman,
  onSendToSupport,
  onStop,
  onRetry,
  onFeedback,
}: Props) {
  const [draft, setDraft] = useState('');
  // The next message goes to Support, not to the bot. It lasts for one message: sending it, or closing
  // the strip, puts the input back to the bot.
  const [toSupport, setToSupport] = useState(false);
  const [backToBotNotice, setBackToBotNotice] = useState(false);
  // The browser drops text that does not fit in `maxLength` without any event, and can stop below the
  // limit (an emoji is two UTF-16 units). So check what is about to be inserted.
  const [textCut, setTextCut] = useState(false);

  useEffect(() => {
    const input = composerRef.current;
    if (!input) return undefined;

    const onBeforeInput = (e: InputEvent) => {
      // An IME composition replaces its own text, so its length cannot be added to the current one.
      if (e.inputType === 'insertCompositionText') return;

      const inserted = e.inputType === 'insertLineBreak' ? '\n' : (e.data ?? e.dataTransfer?.getData('text/plain') ?? '');
      const kept = input.value.length - (input.selectionEnd - input.selectionStart);

      setTextCut(kept + inserted.replace(/\r\n/g, '\n').length > INPUT_MAX_CHARS);
    };

    input.addEventListener('beforeinput', onBeforeInput);

    return () => input.removeEventListener('beforeinput', onBeforeInput);
  }, []);

  // The strip cannot outlive the conversation it belongs to (a cleared thread, a thread too old to poll).
  useEffect(() => {
    if (!canWriteToSupport) setToSupport(false);
  }, [canWriteToSupport]);

  useEffect(() => {
    if (!backToBotNotice) return undefined;
    const timer = window.setTimeout(() => setBackToBotNotice(false), BACK_TO_BOT_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [backToBotNotice]);

  const startSupportReply = () => {
    setBackToBotNotice(false);
    setToSupport(true);
    composerRef.current?.focus();
  };

  const stopSupportReply = () => {
    setToSupport(false);
    setBackToBotNotice(true);
    composerRef.current?.focus();
  };

  useEffect(() => {
    if (pendingDraft) {
      setDraft(pendingDraft.slice(0, INPUT_MAX_CHARS));
      setTextCut(pendingDraft.length > INPUT_MAX_CHARS);
      onPendingDraftConsumed?.();
      setTimeout(() => composerRef.current?.focus(), 100);
    }
  }, [pendingDraft]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, streaming]);

  const submit = () => {
    const text = draft.trim();
    // Ask the same rule the hook uses, so a draft that would send nothing (a bare `!reply`) stays put.
    if (!outgoingMessage(text, { toSupport, canWriteToSupport }) || streaming) return;
    if (toSupport) {
      onSendToSupport(text);
      setToSupport(false);
    } else {
      onSend(text);
    }
    setDraft('');
    setTextCut(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;
  const retryableId = retryableAssistantId(messages);
  const handoffId = handoffAnchorId(messages);
  const empty = messages.length === 0;
  const showCounter = draft.length >= INPUT_COUNTER_FROM;
  const atLimit = draft.length >= INPUT_MAX_CHARS;
  // One message per state, so a screen reader hears it once and not on every keystroke.
  let limitNotice = '';

  if (atLimit || textCut) {
    limitNotice = 'Character limit reached. Longer text is cut off.';
  } else if (showCounter) {
    limitNotice = `You are close to the limit of ${INPUT_MAX_CHARS.toLocaleString('en-US')} characters.`;
  }

  return (
    <div className="da-thread">
      <div className="da-scroll" ref={scrollRef}>
        {empty ? (
          <div className="da-welcome">
            <div className="da-welcome-hero">
              <div className="da-welcome-text">
                <h3>{WELCOME.headline}</h3>
                <p>{WELCOME.sub}</p>
              </div>
              <IllustrationWelcome className="da-welcome-illustration" />
            </div>
          </div>
        ) : (
          <div className="da-messages" role="log">
            {messages.map((m) => (
              <Message
                key={m.id}
                message={m}
                isLastAssistant={m.id === lastAssistantId}
                canRetry={m.id === retryableId}
                streaming={streaming}
                canReplyToSupport={canWriteToSupport && !toSupport}
                onReplyToSupport={startSupportReply}
                canTalkToHuman={m.id === handoffId}
                onTalkToHuman={() => {
                  onTalkToHuman();
                  // The button goes away with the click, so the focus needs a new home.
                  composerRef.current?.focus();
                }}
                onRetry={onRetry}
                onFeedback={onFeedback}
              />
            ))}
            {error && (
              <div className="da-error" role="alert">
                <span>Something went wrong: {error}</span>
                <button type="button" className="da-error-retry" onClick={onRetry}>
                  <IconRetry /> Retry
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <form
        className="da-composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className={`da-input-wrap${toSupport ? ' has-support-strip' : ''}`}>
          {toSupport && (
            <div className="da-support-strip">
              <span className="da-support-strip-title">{SUPPORT_UI.stripTitle}</span>
              <span className="da-support-strip-actions">
                <button type="button" className="da-support-strip-back" onClick={stopSupportReply}>
                  {SUPPORT_UI.stripBack}
                </button>
                <button
                  type="button"
                  className="da-support-strip-remove"
                  aria-label={SUPPORT_UI.stripRemove}
                  onClick={stopSupportReply}
                >
                  <IconClose width={10} height={10} />
                </button>
              </span>
            </div>
          )}
          <textarea
            ref={composerRef}
            className="da-input"
            placeholder={
              toSupport
                ? SUPPORT_UI.placeholder
                : empty
                  ? INPUT_PLACEHOLDER.empty
                  : INPUT_PLACEHOLDER.default
            }
            rows={2}
            maxLength={INPUT_MAX_CHARS}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (backToBotNotice) setBackToBotNotice(false);
            }}
            onKeyDown={onKeyDown}
            aria-label={toSupport ? SUPPORT_UI.composerLabel : 'Ask a question'}
            aria-describedby={showCounter ? 'da-input-count' : undefined}
          />
          {streaming ? (
            <button
              type="button"
              className="da-send is-stop"
              aria-label="Stop generating"
              onClick={onStop}
            >
              <IconStop />
            </button>
          ) : (
            <button
              type="submit"
              className="da-send"
              aria-label="Send message"
              disabled={!draft.trim()}
            >
              <IconSend />
            </button>
          )}
        </div>
      </form>
      {showCounter && (
        <p id="da-input-count" className="da-input-count">
          {draft.length.toLocaleString('en-US')} / {INPUT_MAX_CHARS.toLocaleString('en-US')}
          {' characters'}
        </p>
      )}
      <p className="da-input-count" role="status">
        {limitNotice}
      </p>
      <p className="da-support-notice" role="status">
        {backToBotNotice ? SUPPORT_UI.backToBot : ''}
      </p>
      <p className="da-disclaimer" role="note">
        AI-generated responses may be inaccurate. Verify critical information before use.
      </p>
    </div>
  );
}
