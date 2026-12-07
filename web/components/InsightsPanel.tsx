'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** The on-screen data snapshot sent to the LLM. */
export interface InsightsContext {
  level: 'national' | 'state' | 'county';
  label: string;
  stats: Record<string, unknown>;
  rows: Record<string, unknown>[];
}

interface InsightsPanelProps {
  context: InsightsContext;
  /** False while the underlying Convex queries are still loading. */
  ready: boolean;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

const SUGGESTIONS = [
  'Which areas punch above their income level?',
  'How strong is the income–score relationship here?',
  'What are the biggest outliers and why might that be?',
];

/** Stable per-browser-session ID for server-side usage caps. */
function getSessionId(): string {
  if (typeof window === 'undefined') return 'ssr';
  let id = sessionStorage.getItem('insights-session-id');
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem('insights-session-id', id);
  }
  return id;
}

async function streamInsights(
  body: unknown,
  onChunk: (text: string) => void,
  signal: AbortSignal
): Promise<void> {
  const res = await fetch('/api/insights', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    if (res.status === 503) {
      // Service (or its usage tracking) is down — keep it friendly.
      throw new Error('GenAI service currently offline, please check back tomorrow.');
    }
    const detail = await res.text().catch(() => '');
    throw new Error(detail || `Request failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    onChunk(decoder.decode(value, { stream: true }));
  }
}

export default function InsightsPanel({ context, ready }: InsightsPanelProps) {
  const [summary, setSummary] = useState('');
  const [summaryStatus, setSummaryStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [summaryError, setSummaryError] = useState('');
  const [chat, setChat] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState('');

  // Latest context for chat sends; avoids stale closures
  const contextRef = useRef(context);
  contextRef.current = context;

  const summaryAbort = useRef<AbortController | null>(null);
  const chatAbort = useRef<AbortController | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const generateSummary = useCallback(() => {
    summaryAbort.current?.abort();
    const ctrl = new AbortController();
    summaryAbort.current = ctrl;
    setSummary('');
    setSummaryError('');
    setSummaryStatus('loading');
    streamInsights(
      { mode: 'summary', context: contextRef.current, sessionId: getSessionId() },
      chunk => setSummary(prev => prev + chunk),
      ctrl.signal
    )
      .then(() => { if (!ctrl.signal.aborted) setSummaryStatus('done'); })
      .catch((err: Error) => {
        if (ctrl.signal.aborted) return;
        setSummaryError(err.message);
        setSummaryStatus('error');
      });
  }, []);

  // Auto-generate when the drill level / selection changes (once data is ready)
  useEffect(() => {
    if (!ready || context.rows.length === 0) return;
    generateSummary();
    return () => summaryAbort.current?.abort();
    // Re-run only when the view identity changes, not on every data tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, context.level, context.label]);

  const ask = useCallback((questionRaw: string) => {
    const question = questionRaw.trim();
    if (!question || chatBusy) return;
    chatAbort.current?.abort();
    const ctrl = new AbortController();
    chatAbort.current = ctrl;
    setChatError('');
    setChatBusy(true);
    setInput('');

    setChat(prev => {
      const history = prev;
      const next: ChatTurn[] = [
        ...prev,
        { role: 'user', content: question },
        { role: 'assistant', content: '' },
      ];
      streamInsights(
        {
          mode: 'chat',
          context: contextRef.current,
          question,
          history,
          sessionId: getSessionId(),
        },
        chunk =>
          setChat(cur => {
            const copy = cur.slice();
            const last = copy[copy.length - 1];
            if (last?.role === 'assistant') {
              copy[copy.length - 1] = { ...last, content: last.content + chunk };
            }
            return copy;
          }),
        ctrl.signal
      )
        .then(() => { if (!ctrl.signal.aborted) setChatBusy(false); })
        .catch((err: Error) => {
          if (ctrl.signal.aborted) return;
          setChatError(err.message);
          setChatBusy(false);
        });
      return next;
    });
  }, [chatBusy]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [chat]);

  return (
    <div className="card overflow-hidden">
      <div className="grid lg:grid-cols-[1.15fr_1fr]">
      {/* ── Narrative summary ── */}
      <div className="p-6 sm:p-7 space-y-4 border-b lg:border-b-0 lg:border-r border-[var(--border)] bg-[linear-gradient(160deg,var(--accent-soft)_0%,transparent_45%)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="eyebrow flex items-center gap-1.5"><span aria-hidden>✦</span> AI reading</div>
          <h3 className="font-display text-2xl font-semibold tracking-tight mt-1">{context.label}</h3>
        </div>
        <button
          onClick={generateSummary}
          disabled={summaryStatus === 'loading' || !ready}
          className="shrink-0 text-sm font-medium text-[var(--accent)] border border-[var(--border-strong)] bg-[var(--surface)] rounded-full px-3.5 py-1.5 hover:border-[var(--accent)] transition-colors disabled:opacity-50"
        >
          {summaryStatus === 'loading' && summary === '' ? 'Thinking…' : 'Regenerate'}
        </button>
      </div>

      {summaryStatus === 'error' ? (
        <p className="text-sm text-red-600">{summaryError}</p>
      ) : summary === '' && summaryStatus === 'loading' ? (
        <div className="space-y-2">
          <div className="h-4 rounded skeleton w-full" />
          <div className="h-4 rounded skeleton w-11/12" />
          <div className="h-4 rounded skeleton w-4/5" />
        </div>
      ) : (
        <p className="font-display text-[1.08rem] text-[var(--text)] leading-[1.7] whitespace-pre-wrap">
          {summary || 'Select data to generate a summary.'}
          {summaryStatus === 'loading' && <span className="animate-pulse">▍</span>}
        </p>
      )}
      <p className="text-xs text-[var(--muted)]">
        Generated from the numbers on screen. Association, not causation.
      </p>
      </div>

      {/* ── Q&A ── */}
      <div className="p-6 sm:p-7 flex flex-col gap-3">
        <div className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
          Ask the data
        </div>
        {chat.length === 0 && (
          <div className="flex flex-col gap-2">
            {SUGGESTIONS.map(s => (
              <button
                key={s}
                onClick={() => ask(s)}
                disabled={chatBusy || !ready}
                className="text-left text-sm text-[var(--text)] border border-[var(--border)] bg-[var(--bg)] rounded-xl px-3.5 py-2.5 hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {chat.length > 0 && (
          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {chat.map((turn, i) => (
              <div
                key={i}
                className={
                  turn.role === 'user'
                    ? 'ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[var(--text)] text-[var(--bg)] px-3.5 py-2 text-sm w-fit'
                    : 'max-w-[95%] text-[var(--text)] text-sm leading-relaxed whitespace-pre-wrap'
                }
              >
                {turn.content}
                {turn.role === 'assistant' &&
                  chatBusy &&
                  i === chat.length - 1 && <span className="animate-pulse">▍</span>}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
        )}

        {chatError && <p className="text-sm text-red-600">{chatError}</p>}

        <form
          onSubmit={e => {
            e.preventDefault();
            ask(input);
          }}
          className="flex gap-2 mt-auto"
        >
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Ask anything about the data on screen…"
            disabled={!ready}
            className="flex-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2.5 text-sm placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)]"
          />
          <button
            type="submit"
            disabled={chatBusy || !input.trim() || !ready}
            className="rounded-full bg-[var(--accent)] text-white text-sm font-medium px-5 py-2.5 hover:opacity-90 transition-opacity disabled:opacity-40"
          >
            {chatBusy ? '…' : 'Ask'}
          </button>
        </form>
      </div>
      </div>
    </div>
  );
}
