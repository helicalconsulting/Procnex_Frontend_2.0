import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Sparkles,
  AlertCircle,
  RefreshCw,
  BarChart3,
  Database,
  Copy,
  Check,
  Bookmark,
  Trash2,
  ChevronUp,
  ChevronDown,
  Code2,
  ThumbsUp,
  Minus,
  ThumbsDown,
  ArrowUp,
  Mic,
  Square,
  Lightbulb,
  Maximize2,
  Zap,
  Table2,
  Clock,
  Cpu,
  Rocket,
  Terminal,
  FileSearch,
  Brain,
  CheckCircle2,
  SlidersHorizontal,
  Sun,
  Moon,
} from 'lucide-react';
import {
  repnexService,
  type ChatMessage,
  type RepnexQueryResult,
  type RepnexUsageResult,
} from '../../services/repnexService';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../context/ThemeContext';
import { TypewriterText } from './TypewriterText';
import { RepnexMarkdown } from './RepnexMarkdown';
import { ResponsePresentation } from './ResponsePresentation';

const SUGGESTED_QUESTIONS = [
  'Show me all overdue invoices and their total amount',
  'Who are our top 5 vendors by purchase order spend?',
  'List all open RFQs awaiting evaluation',
  'Summarize pending approvals by department',
];

const ENGINE_STEPS = [
  { label: 'Intent Understanding', log: 'Understanding question & business entities', icon: Brain },
  { label: 'Schema Introspection', log: 'Finding schema and preparing query', icon: FileSearch },
  { label: 'AST Query Compilation', log: 'Compiling safe read-only query AST', icon: Cpu },
  { label: 'Database Execution', log: 'Executing query against live database', icon: Rocket },
  { label: 'Executive Synthesis', log: 'Generating C-suite briefing & insights', icon: Sparkles },
];

const CHAT_STORAGE_KEY = 'procnex-repnex-chat-v2';

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `repnex-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getGreetingPrefix(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatFirstName(raw?: string | null): string {
  if (!raw || !raw.trim()) return 'there';
  const first = raw.trim().split(/\s+/)[0];
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function formatLatency(ms?: number | null): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
  return ms >= 1000 ? `${Math.round(ms)}ms` : `${Math.round(ms)}ms`;
}

function loadSavedMessages(): ChatMessage[] {
  try {
    const raw = window.sessionStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((m) => ({ ...m, animate: false }));
  } catch {
    return [];
  }
}

/** Crisp Repnex "R" emblem matching Screenshot 1–4 */
const RepnexMark: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M7 4.5h6.5a4.5 4.5 0 0 1 2.75 8.06L18.5 19.5h-3.6l-2.1-6.1H10.3v6.1H7V4.5Zm3.3 2.9v3.2h3.1a1.6 1.6 0 1 0 0-3.2h-3.1Z"
      fill="currentColor"
    />
    <circle cx="17.8" cy="5.8" r="1.4" fill="currentColor" opacity="0.85" />
  </svg>
);

export const RepnexAiAnalytics: React.FC = () => {
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const displayName = useMemo(
    () => formatFirstName(user?.fullName || user?.username || null),
    [user?.fullName, user?.username]
  );

  const [messages, setMessages] = useState<ChatMessage[]>(() => loadSavedMessages());
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());

  const [showPromptIdeas, setShowPromptIdeas] = useState(false);
  const [textSize, setTextSize] = useState<'sm' | 'base' | 'lg'>('sm');
  const [showTextSizeMenu, setShowTextSizeMenu] = useState(false);

  const [usage, setUsage] = useState<RepnexUsageResult | null>(null);
  const [showUsage, setShowUsage] = useState(false);
  const [usageLoading, setUsageLoading] = useState(false);

  const [collapsedSummaryIds, setCollapsedSummaryIds] = useState<Record<string, boolean>>({});
  const [expandedQueryIds, setExpandedQueryIds] = useState<Record<string, boolean>>({});
  const [templateCandidateState, setTemplateCandidateState] = useState<Record<string, 'saved' | 'dismissed'>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [presentationMsg, setPresentationMsg] = useState<ChatMessage | null>(null);
  const [connectedDb, setConnectedDb] = useState<{ name: string; count?: number }>({
    name: 'heliflow',
  });

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    try {
      const compact = messages.slice(-20).map((m) => ({ ...m, animate: false }));
      window.sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // ignore storage quota errors
    }
  }, [messages]);

  // Cycle through the 5 Intelligence Engine steps + live elapsed clock
  useEffect(() => {
    if (!loading) {
      setActiveStepIdx(0);
      setElapsedMs(0);
      return;
    }
    const started = Date.now();
    const clockTimer = window.setInterval(() => {
      const elapsed = Date.now() - started;
      setElapsedMs(elapsed);
      if (elapsed < 1200) setActiveStepIdx(0);
      else if (elapsed < 3000) setActiveStepIdx(1);
      else if (elapsed < 5500) setActiveStepIdx(2);
      else if (elapsed < 9000) setActiveStepIdx(3);
      else setActiveStepIdx(4);
    }, 100);
    return () => window.clearInterval(clockTimer);
  }, [loading]);

  const handleSend = async (questionText?: string, opts?: { refresh?: boolean }) => {
    const question = (questionText ?? input).trim();
    if (!question || loading) return;

    setShowPromptIdeas(false);
    const nowLabel = new Date().toLocaleString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: question,
      timestamp: nowLabel,
      status: 'sent',
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!questionText) setInput('');
    setLoading(true);

    try {
      const result = await repnexService.askQuery(question, sessionId, opts);
      if (result.session_id) setSessionId(result.session_id);

      if (result.tenant?.database) {
        setConnectedDb({
          name: result.tenant.database,
          count:
            typeof result.tenant.tables_count === 'number'
              ? result.tenant.tables_count
              : result.columns?.length,
        });
      }

      const isError = result.type === 'error' || Boolean(result.error);
      const summaryText =
        result.summary ||
        result.message ||
        (Array.isArray(result.insights) ? result.insights.join('\n') : result.insights) ||
        result.error ||
        (result.rows?.length
          ? `Returned ${result.rows.length} record${result.rows.length === 1 ? '' : 's'}.`
          : 'No records matched this query in the live database.');

      const botMsg: ChatMessage = {
        id: `repnex-${Date.now()}`,
        sender: 'repnex',
        text: summaryText,
        question,
        timestamp: nowLabel,
        status: isError ? 'error' : 'sent',
        result,
        animate: true,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      const errMessage =
        err instanceof Error ? err.message : 'Failed to query Repnex AI Analytics.';
      const errMsg: ChatMessage = {
        id: `err-${Date.now()}`,
        sender: 'repnex',
        text: errMessage,
        question,
        timestamp: nowLabel,
        status: 'error',
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleUsage = async () => {
    if (showUsage) {
      setShowUsage(false);
      return;
    }
    setShowUsage(true);
    setUsageLoading(true);
    try {
      const data = await repnexService.getUsage(30);
      setUsage(data);
    } catch {
      setUsage(null);
    } finally {
      setUsageLoading(false);
    }
  };

  const handleResetSession = () => {
    setMessages([]);
    setSessionId(createSessionId());
    setCollapsedSummaryIds({});
    setExpandedQueryIds({});
    setTemplateCandidateState({});
    setShowPromptIdeas(false);
    try {
      window.sessionStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const handleCopySummary = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleSaveState = (id: string, state: 'saved' | 'dismissed') => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, savedState: state } : m)));
  };

  const handleFeedback = (id: string, feedback: 'helpful' | 'partial' | 'not_helpful') => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, feedback } : m)));
  };

  const bodyTextClass = textSize === 'lg' ? 'text-base' : textSize === 'base' ? 'text-[15px]' : 'text-sm';
  const progressPct = Math.min(92, Math.max(12, Math.round(((activeStepIdx + 0.7) / ENGINE_STEPS.length) * 100)));

  const renderComposer = (placeholder: string, compact = false) => (
    <div className="relative w-full">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className={`rounded-3xl border border-blue-200/90 bg-white shadow-[0_10px_35px_rgba(37,99,235,0.08)] transition focus-within:border-blue-400 focus-within:shadow-[0_12px_40px_rgba(37,99,235,0.14)] ${
          compact ? 'px-4 pt-3 pb-2.5' : 'px-5 pt-4 pb-3'
        }`}
      >
        <textarea
          ref={textareaRef}
          rows={compact ? 1 : 2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder={placeholder}
          disabled={loading}
          className={`w-full resize-none bg-transparent text-slate-800 placeholder:text-slate-400 focus:outline-none ${
            compact ? 'text-sm min-h-[28px]' : 'text-[15px] min-h-[52px]'
          }`}
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2 relative">
            {/* AA text size selector */}
            <button
              type="button"
              onClick={() => setShowTextSizeMenu((s) => !s)}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 transition"
              title="Adjust text size"
            >
              <span>A</span>
              <span className="text-[10px] opacity-80">A</span>
              <ChevronDown className="h-3 w-3 text-slate-400" />
            </button>
            {showTextSizeMenu && (
              <div className="absolute bottom-9 left-0 z-20 flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                {(
                  [
                    { id: 'sm', label: 'Small' },
                    { id: 'base', label: 'Medium' },
                    { id: 'lg', label: 'Large' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setTextSize(opt.id);
                      setShowTextSizeMenu(false);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                      textSize === opt.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* Repnex AI model pill */}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50/80 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
              <span className="flex h-4 w-4 items-center justify-center rounded-md bg-blue-600/10 text-blue-600">
                <RepnexMark className="h-2.5 w-2.5" />
              </span>
              Repnex AI
              <ChevronDown className="h-3 w-3 text-slate-400" />
            </span>

            <span className="hidden sm:inline text-[11px] text-slate-400 ml-1">
              Enter to send · Shift + Enter for a new line
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              title="Voice input"
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
            >
              <Mic className="h-4 w-4" />
            </button>
            {loading ? (
              <button
                type="button"
                title="Processing query"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-white shadow-sm"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                title="Send question"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );

  const isEmpty = messages.length === 0 && !loading;

  return (
    <div
      className={`repnex-ai-shell relative flex flex-col w-full min-h-[calc(100vh-120px)] rounded-2xl overflow-hidden border ${
        isDark ? 'repnex-dark border-slate-700/80' : 'border-slate-200/80'
      }`}
      style={{
        background: isDark
          ? 'radial-gradient(circle at 18% 12%, rgba(37, 99, 235, 0.22) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(14, 165, 233, 0.14) 0%, transparent 42%), linear-gradient(180deg, #070d1a 0%, #0b1222 100%)'
          : 'radial-gradient(circle at 18% 12%, rgba(219, 234, 254, 0.55) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(224, 242, 254, 0.55) 0%, transparent 42%), linear-gradient(180deg, #f6f8fc 0%, #f1f5fb 100%)',
      }}
    >
      {/* Top Floating Context Bar (matching Screenshot 1–4 top-left DB pill + subtle actions) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 z-10">
        <div className="flex items-center gap-2">
          {!isEmpty && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/90 bg-emerald-50/90 px-3 py-1 text-xs font-medium text-emerald-700 shadow-2xs backdrop-blur-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <Database className="h-3.5 w-3.5" />
              <span>{connectedDb.name}</span>
              {typeof connectedDb.count === 'number' && (
                <span className="text-emerald-600/80">· {connectedDb.count} tables</span>
              )}
              <ChevronDown className="h-3 w-3 text-emerald-600/70" />
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => toggleTheme(e)}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900 shadow-2xs transition"
          >
            {isDark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-slate-600" />}
            {isDark ? 'Light' : 'Dark'}
          </button>
          <button
            type="button"
            onClick={handleToggleUsage}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900 shadow-2xs transition"
          >
            <BarChart3 className="h-3.5 w-3.5 text-blue-600" />
            Usage (30d)
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleResetSession}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900 shadow-2xs transition"
            >
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              New Chat
            </button>
          )}
        </div>
      </div>

      {/* Optional Usage Banner */}
      {showUsage && (() => {
        const s = usage?.summary;
        const queriesCount = s?.queries ?? usage?.total_queries ?? 0;
        const tokensCount = s?.total_tokens ?? usage?.total_tokens ?? 0;
        const costUsd = s?.cost_usd ?? usage?.total_cost ?? 0;
        const avgLatency = s?.avg_latency_ms ?? 0;
        const errorsCount = s?.error_count ?? 0;
        const usageUsers = Array.isArray(usage?.users) ? usage.users : [];
        return (
          <div className="mx-5 mb-2 rounded-2xl border border-blue-200/80 bg-white/95 px-4 py-3 text-xs text-slate-700 shadow-sm space-y-2.5 stream-reveal">
            {usageLoading ? (
              <span className="inline-flex items-center gap-1.5 text-blue-700">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Loading usage metrics...
              </span>
            ) : usage ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="inline-flex items-center gap-1.5 font-bold text-blue-900">
                      <Database className="h-3.5 w-3.5 text-blue-600" />
                      {usage.company_name || usage.external_tenant_id || connectedDb.name}
                      <span className="font-normal text-slate-400">· Last {usage.days ?? 30} days</span>
                    </span>
                    <span className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1">
                      Queries: <strong className="text-slate-900">{Number(queriesCount).toLocaleString()}</strong>
                    </span>
                    <span className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1">
                      Tokens: <strong className="text-slate-900">{Number(tokensCount).toLocaleString()}</strong>
                    </span>
                    <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-amber-800">
                      Cost: <strong>${Number(costUsd).toFixed(6)}</strong>
                    </span>
                    <span className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1">
                      Avg Latency: <strong className="text-slate-900">{Math.round(Number(avgLatency))} ms</strong>
                    </span>
                    <span className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1">
                      Errors: <strong className={errorsCount > 0 ? 'text-rose-600' : 'text-emerald-700'}>{errorsCount}</strong>
                    </span>
                  </div>
                  {usage.database && (
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                      DB: {usage.database}
                    </span>
                  )}
                </div>

                {usageUsers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Users:</span>
                    {usageUsers.map((u, idx) => (
                      <span
                        key={u.user_id || u.email || idx}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px]"
                      >
                        <strong className="text-slate-800">{u.name || u.email || 'User'}</strong>
                        <span className="text-slate-500">
                          {u.queries ?? 0} queries · {Number(u.total_tokens ?? 0).toLocaleString()} tok · ${Number(u.cost_usd ?? 0).toFixed(5)}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <span className="text-slate-500">Usage data unavailable right now.</span>
            )}
          </div>
        );
      })()}

      {/* Main Content Area */}
      {isEmpty ? (
        /* ── SCREENSHOT 1: Centered Repnex Welcome State ── */
        <div className="flex-1 flex flex-col items-center justify-center px-5 pb-12 -mt-6">
          <div className="w-full max-w-3xl flex flex-col items-center text-center stream-reveal">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
              {getGreetingPrefix()}, <span className="text-blue-600">{displayName}</span>
            </h1>
            <p className="mt-2.5 text-sm text-slate-500">
              Ask a business question. Repnex will find the right ERP data and build the report with you.
            </p>

            {/* Centered DB Pill + Explore Prompt Ideas */}
            <div className="mt-5 mb-5 flex flex-wrap items-center justify-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 px-3.5 py-1.5 text-xs font-medium text-emerald-700 shadow-2xs">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <Database className="h-3.5 w-3.5" />
                {connectedDb.name}
                {typeof connectedDb.count === 'number' && (
                  <span className="text-emerald-600/80">· {connectedDb.count} tables</span>
                )}
                <ChevronDown className="h-3 w-3 text-emerald-600/70" />
              </span>

              <button
                type="button"
                onClick={() => setShowPromptIdeas((s) => !s)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-2xs transition ${
                  showPromptIdeas
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50/40'
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                Explore Prompt Ideas
              </button>
            </div>

            {showPromptIdeas && (
              <div className="mb-4 grid w-full grid-cols-1 sm:grid-cols-2 gap-2 text-left stream-reveal">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void handleSend(q)}
                    className="rounded-xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50/60 shadow-2xs transition"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {/* Main Glowing Composer */}
            {renderComposer('Ask a question about invoices, vendors, POs, RFQs, or budgets...')}

            <p className="mt-3 text-[11px] text-slate-400">
              Repnex may make mistakes. Review important results before sharing them.
            </p>
          </div>
        </div>
      ) : (
        /* ── SCREENSHOTS 2–4: Active Conversation Stream ── */
        <>
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 pb-6 pt-2">
            <div className="mx-auto max-w-4xl space-y-6">
              {messages.map((msg) => {
                if (msg.sender === 'user') {
                  return (
                    <div key={msg.id} className="flex flex-col items-end stream-reveal">
                      <div className="max-w-[82%] rounded-full rounded-tr-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-[0_6px_18px_rgba(37,99,235,0.28)]">
                        {msg.text}
                      </div>
                      <span className="mt-1.5 px-1 text-[10px] text-slate-400">
                        {msg.timestamp}
                      </span>
                    </div>
                  );
                }

                const result: RepnexQueryResult = msg.result || {};
                const rows = Array.isArray(result.rows) ? result.rows : [];
                const hasRows = rows.length > 0;
                const rowCount = typeof result.rows_returned === 'number' ? result.rows_returned : rows.length;
                const sqlText = result.sql || result.generated_sql || '';
                const isMql =
                  String(result.tenant?.db_type || '').toLowerCase() === 'mongodb' ||
                  sqlText.trim().startsWith('db.');
                const isCollapsed = Boolean(collapsedSummaryIds[msg.id]);
                const isQueryExpanded = Boolean(expandedQueryIds[msg.id]);
                const candidateStatus = templateCandidateState[msg.id];
                const execTime = result.total_latency_ms ?? result.execution_time_ms;

                return (
                  <div key={msg.id} className="flex items-start gap-3 stream-reveal">
                    {/* Repnex Circular Glowing Avatar */}
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-[0_4px_14px_rgba(37,99,235,0.18)] ${
                        msg.status === 'error'
                          ? 'bg-red-50 text-red-600 border border-red-200'
                          : 'bg-white text-blue-600 border border-blue-100'
                      }`}
                    >
                      {msg.status === 'error' ? (
                        <AlertCircle className="h-4 w-4" />
                      ) : (
                        <RepnexMark className="h-4 w-4" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-3">
                      {msg.status === 'error' ? (
                        <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm text-red-700 shadow-2xs">
                          {msg.text}
                        </div>
                      ) : (
                        <>
                          {/* ── Executive AI Intelligence Briefing Card ── */}
                          <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_4px_20px_rgba(15,23,42,0.04)] overflow-hidden">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
                              <div className="flex items-center gap-2">
                                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                                  <Sparkles className="h-3.5 w-3.5" />
                                </span>
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                                  Executive AI Intelligence Briefing
                                </span>
                                <span className="rounded-md bg-blue-50 border border-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-700">
                                  C-Suite Report
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedSummaryIds((prev) => ({
                                    ...prev,
                                    [msg.id]: !prev[msg.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                              >
                                {isCollapsed ? (
                                  <>
                                    Show Summary <ChevronDown className="h-3.5 w-3.5" />
                                  </>
                                ) : (
                                  <>
                                    Hide Summary <ChevronUp className="h-3.5 w-3.5" />
                                  </>
                                )}
                              </button>
                            </div>

                            {!isCollapsed && (
                              <div className={`px-5 py-4 ${bodyTextClass}`}>
                                <TypewriterText
                                  text={msg.text}
                                  skipAnimation={!msg.animate}
                                  showCursor={Boolean(msg.animate)}
                                >
                                  {(visibleText) => <RepnexMarkdown content={visibleText} />}
                                </TypewriterText>
                              </div>
                            )}

                            {/* Card Footer: Copy / Save / Don't Save / Refresh */}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/40 px-5 py-2.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleCopySummary(msg)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                                >
                                  {copiedId === msg.id ? (
                                    <>
                                      <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3.5 w-3.5 text-slate-500" /> Copy
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveState(msg.id, 'saved')}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                                    msg.savedState === 'saved'
                                      ? 'border-blue-300 bg-blue-100 text-blue-800'
                                      : 'border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100/80'
                                  }`}
                                >
                                  <Bookmark className="h-3.5 w-3.5" />
                                  {msg.savedState === 'saved' ? 'Saved' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveState(msg.id, 'dismissed')}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                                    msg.savedState === 'dismissed'
                                      ? 'border-slate-300 bg-slate-100 text-slate-500'
                                      : 'border-rose-200 bg-rose-50/70 text-rose-600 hover:bg-rose-100/80'
                                  }`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Don&apos;t Save
                                </button>
                              </div>

                              {msg.question && (
                                <button
                                  type="button"
                                  onClick={() => void handleSend(msg.question, { refresh: true })}
                                  disabled={loading}
                                  title="Bypass cache and re-run live query"
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  Refresh
                                </button>
                              )}
                            </div>
                          </div>

                          {/* ── Collapsible SQL / MQL Query Execution Bar (Screenshot 4) ── */}
                          {(sqlText || typeof result.rows_returned === 'number') && (
                            <div className="space-y-1.5">
                              <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5">
                                    <span className="rounded-md bg-blue-50 border border-blue-200/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-700">
                                      {isMql ? 'MQL' : 'SQL'}
                                    </span>
                                    <span className="text-xs font-semibold text-slate-800">
                                      Query Execution
                                    </span>
                                  </div>
                                  {sqlText && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedQueryIds((prev) => ({
                                          ...prev,
                                          [msg.id]: !prev[msg.id],
                                        }))
                                      }
                                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-600 transition"
                                    >
                                      {isQueryExpanded ? 'Collapse query' : 'Expand query'}
                                      {isQueryExpanded ? (
                                        <ChevronUp className="h-3.5 w-3.5" />
                                      ) : (
                                        <ChevronDown className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                  )}
                                </div>
                                {isQueryExpanded && sqlText && (
                                  <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3.5 text-[11px] font-mono leading-relaxed text-emerald-300">
                                    {sqlText}
                                  </pre>
                                )}
                              </div>

                              {/* Meta strip: rows • ms • Cached */}
                              <div className="flex flex-wrap items-center gap-4 px-1 text-[11px] text-slate-500">
                                <span className="inline-flex items-center gap-1">
                                  <Table2 className="h-3.5 w-3.5 text-slate-400" />
                                  {rowCount} rows
                                </span>
                                {typeof execTime === 'number' && (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                                    {formatLatency(execTime)}
                                  </span>
                                )}
                                {result.cached && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                    <Zap className="h-2.5 w-2.5" /> Cached
                                  </span>
                                )}
                              </div>
                            </div>
                          )}

                          {/* ── 0-Row Notice OR AI Template Candidate + Visual Representation Pill (Screenshot 3 & 4) ── */}
                          {!hasRows ? (
                            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs text-slate-500 shadow-2xs">
                              <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
                              No records matched this query in the live database.
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-3">
                              {/* AI Template Candidate Pill */}
                              <div className="inline-flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs shadow-2xs">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                                  AI Template Candidate:
                                </span>
                                <span className="text-slate-500">
                                  Is this query correct for future reuse?
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTemplateCandidateState((prev) => ({ ...prev, [msg.id]: 'saved' }))
                                  }
                                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                    candidateStatus === 'saved'
                                      ? 'border-emerald-400 bg-emerald-100 text-emerald-800'
                                      : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  }`}
                                >
                                  <ThumbsUp className="h-3 w-3" />
                                  {candidateStatus === 'saved' ? 'Saved' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTemplateCandidateState((prev) => ({ ...prev, [msg.id]: 'dismissed' }))
                                  }
                                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                    candidateStatus === 'dismissed'
                                      ? 'border-slate-300 bg-slate-100 text-slate-500'
                                      : 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100'
                                  }`}
                                >
                                  <ThumbsDown className="h-3 w-3" />
                                  Don&apos;t Save
                                </button>
                              </div>

                              {/* Glowing Blue Visual Representation Pill */}
                              <button
                                type="button"
                                onClick={() => setPresentationMsg(msg)}
                                className="inline-flex items-center gap-2 rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50 px-4 py-2.5 text-xs font-bold text-blue-700 shadow-[0_4px_14px_rgba(37,99,235,0.12)] hover:from-blue-100 hover:to-indigo-100 hover:border-blue-300 transition"
                              >
                                <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                                Visual Representation
                                <span className="rounded-full bg-blue-600/12 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                                  {rowCount} rows
                                </span>
                                <Maximize2 className="h-3 w-3 text-blue-500" />
                              </button>
                            </div>
                          )}

                          {/* ── Feedback Row (Screenshot 4) ── */}
                          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-slate-500">
                            <span className="font-medium text-slate-400">Feedback:</span>
                            {(
                              [
                                { id: 'helpful', label: 'Helpful', icon: ThumbsUp },
                                { id: 'partial', label: 'Partially helpful', icon: Minus },
                                { id: 'not_helpful', label: 'Not helpful', icon: ThumbsDown },
                              ] as const
                            ).map((fb) => {
                              const Icon = fb.icon;
                              const active = msg.feedback === fb.id;
                              return (
                                <button
                                  key={fb.id}
                                  type="button"
                                  onClick={() => handleFeedback(msg.id, fb.id)}
                                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                                    active
                                      ? 'border-blue-300 bg-blue-50 text-blue-700'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  <Icon className="h-3 w-3" /> {fb.label}
                                </button>
                              );
                            })}
                          </div>

                          {/* ── Suggestions Row (Screenshot 4) ── */}
                          {Array.isArray(result.suggestions) && result.suggestions.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                                <Lightbulb className="h-3.5 w-3.5" /> Suggestions:
                              </span>
                              {result.suggestions.map((suggestion) => (
                                <button
                                  key={suggestion}
                                  type="button"
                                  onClick={() => void handleSend(suggestion)}
                                  disabled={loading}
                                  className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50/70 shadow-2xs transition"
                                >
                                  {suggestion}
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* ── SCREENSHOT 2 & 3: Repnex Intelligence Engine 5-Step Card ── */}
              {loading && (
                <div className="flex items-start gap-3 stream-reveal">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-blue-600 border border-blue-200 shadow-[0_0_20px_rgba(37,99,235,0.28)]">
                    <RepnexMark className="h-4 w-4 animate-pulse" />
                  </div>

                  <div className="flex-1 min-w-0 rounded-2xl border border-blue-200/80 bg-white p-5 shadow-[0_10px_32px_rgba(37,99,235,0.10)] space-y-4">
                    {/* Header row */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse" />
                        <span className="text-xs font-bold text-slate-900">
                          Repnex Intelligence Engine
                        </span>
                        <span className="rounded-md bg-blue-50 border border-blue-200/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-700">
                          Step {activeStepIdx + 1} of {ENGINE_STEPS.length}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-slate-600">
                        <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600" />
                        {(elapsedMs / 1000).toFixed(1)}s
                      </div>
                    </div>

                    {/* 5 Step Pills */}
                    <div className="flex flex-wrap items-center gap-2">
                      {ENGINE_STEPS.map((step, idx) => {
                        const Icon = step.icon;
                        const isDone = idx < activeStepIdx;
                        const isActive = idx === activeStepIdx;
                        return (
                          <React.Fragment key={step.label}>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                                isDone
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : isActive
                                    ? 'border-blue-300 bg-blue-50 text-blue-700 shadow-[0_0_12px_rgba(37,99,235,0.2)]'
                                    : 'border-slate-200 bg-slate-50/70 text-slate-400'
                              }`}
                            >
                              {isDone ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Icon className="h-3.5 w-3.5" />
                              )}
                              {step.label}
                              {isActive && (
                                <span className="ml-0.5 inline-flex gap-0.5" aria-hidden="true">
                                  <span className="h-1 w-1 rounded-full bg-blue-500 animate-bounce [animation-delay:-0.3s]" />
                                  <span className="h-1 w-1 rounded-full bg-blue-500 animate-bounce [animation-delay:-0.15s]" />
                                  <span className="h-1 w-1 rounded-full bg-blue-500 animate-bounce" />
                                </span>
                              )}
                            </span>
                            {idx < ENGINE_STEPS.length - 1 && (
                              <span
                                className={`hidden md:inline-block h-px w-4 ${
                                  idx < activeStepIdx ? 'bg-emerald-300' : 'bg-slate-200'
                                }`}
                              />
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>

                    {/* Terminal Strip */}
                    <div className="flex items-center gap-2 rounded-xl bg-slate-100/90 border border-slate-200/70 px-3.5 py-2 font-mono text-[11px] text-slate-600">
                      <Terminal className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                      <span>&gt; {ENGINE_STEPS[activeStepIdx].log}</span>
                      <span className="typewriter-cursor ml-auto" aria-hidden="true" />
                    </div>

                    {/* Gradient Progress Bar */}
                    <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${progressPct}%`,
                          background: 'linear-gradient(90deg, #8b5cf6 0%, #2563eb 52%, #10b981 100%)',
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          </div>

          {/* Sticky Follow-up Composer */}
          <div className="px-4 sm:px-6 pb-4 pt-2">
            <div className="mx-auto max-w-4xl">
              {renderComposer(
                loading ? 'Type next query to add to queue...' : 'Ask a follow-up question...',
                true
              )}
            </div>
          </div>
        </>
      )}

      {/* Screenshot 5 Visual Representation Hub + Split Explorer Modal */}
      {presentationMsg && presentationMsg.result && (
        <ResponsePresentation
          isOpen={Boolean(presentationMsg)}
          onClose={() => setPresentationMsg(null)}
          question={presentationMsg.question || 'AI Analytics Report'}
          result={presentationMsg.result}
          isSaved={presentationMsg.savedState === 'saved'}
          onSaveReport={() => handleSaveState(presentationMsg.id, 'saved')}
          onAskFollowUp={(q) => void handleSend(q)}
        />
      )}
    </div>
  );
};
