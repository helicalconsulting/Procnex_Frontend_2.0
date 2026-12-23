import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Send,
  AlertCircle,
  RefreshCw,
  Bot,
  BarChart3,
  Trash2,
  Database,
  Copy,
  Check,
  Bookmark,
  XCircle,
  ChevronUp,
  ChevronDown,
  Code2,
  ThumbsUp,
  Minus,
  ThumbsDown,
  Zap,
  Maximize2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  repnexService,
  type ChatMessage,
  type RepnexQueryResult,
  type RepnexUsageResult,
} from '../../services/repnexService';
import { TypewriterText } from './TypewriterText';
import { RepnexMarkdown } from './RepnexMarkdown';
import { ResponsePresentation } from './ResponsePresentation';

const SUGGESTED_QUESTIONS = [
  'Show me all overdue invoices and their total amount',
  'Who are our top 5 vendors by purchase order spend?',
  'List all open RFQs awaiting evaluation',
  'Summarize pending approvals by department',
];

const LOADING_STEPS = [
  'Classifying intent',
  'Searching schema',
  'Executing query',
  'Generating insights',
];

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `repnex-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const MINI_CHART_COLORS = ['#2563eb', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];
const CHAT_STORAGE_KEY = 'procnex-repnex-chat-v1';

function buildInlinePreview(result: RepnexQueryResult): {
  chartData: Array<{ name: string; value: number }>;
  xLabel: string;
  yLabel: string;
  total: number;
  topLabel: string;
} | null {
  const rows = Array.isArray(result.rows) ? result.rows : [];
  if (rows.length === 0) return null;

  const cols = (Array.isArray(result.columns) && result.columns.length > 0
    ? result.columns
    : Object.keys(rows[0])
  ).filter((c) => {
    const l = c.toLowerCase();
    if (l === '_id' || l === 'id' || l.endsWith('_id')) return false;
    const sample = rows.find((r) => r[c] !== null && r[c] !== undefined)?.[c];
    if (typeof sample === 'string' && /^[a-f0-9]{24}$/i.test(sample.trim())) return false;
    return true;
  });

  if (cols.length === 0) return null;

  const numericCol = cols.find((c) => {
    const sample = rows.slice(0, 20).map((r) => r[c]).filter((v) => v !== null && v !== undefined && v !== '');
    return sample.length > 0 && sample.every((v) => typeof v === 'number' && Number.isFinite(v));
  });

  const dimCols = cols.filter((c) => c !== numericCol);
  let xCol = dimCols[0] || cols[0];
  let bestUniq = Infinity;
  for (const c of dimCols) {
    const uniq = new Set(rows.map((r) => String(r[c] ?? ''))).size;
    if (uniq >= 2 && uniq <= 12 && uniq < bestUniq) {
      xCol = c;
      bestUniq = uniq;
    }
  }

  const groups = new Map<string, number>();
  for (const r of rows) {
    const rawKey = r[xCol];
    const key = rawKey === null || rawKey === undefined || rawKey === '' ? 'Unspecified' : String(rawKey).slice(0, 22);
    const val = numericCol ? Number(r[numericCol]) || 0 : 1;
    groups.set(key, (groups.get(key) || 0) + val);
  }

  const chartData = Array.from(groups.entries())
    .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  if (chartData.length === 0) return null;
  const total = chartData.reduce((s, d) => s + d.value, 0);
  const top = chartData[0];
  const topPct = total > 0 ? ((top.value / total) * 100).toFixed(0) : '0';

  return {
    chartData,
    xLabel: xCol,
    yLabel: numericCol || 'Records',
    total,
    topLabel: `${top.name} (${topPct}%)`,
  };
}

function formatLatency(ms?: number | null): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)} ms`;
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

export const RepnexAiAnalytics: React.FC = () => {
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadSavedMessages());
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingStepIdx, setLoadingStepIdx] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());

  const [usage, setUsage] = useState<RepnexUsageResult | null>(null);
  const [showUsage, setShowUsage] = useState(false);
  const [usageLoading, setUsageLoading] = useState(false);

  const [collapsedSummaryIds, setCollapsedSummaryIds] = useState<Record<string, boolean>>({});
  const [expandedQueryIds, setExpandedQueryIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [presentationMsg, setPresentationMsg] = useState<ChatMessage | null>(null);
  const [connectedDb, setConnectedDb] = useState<{ name: string; count?: number }>({
    name: 'heliflow',
  });

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Persist active chat across tab switches inside Procnex
  useEffect(() => {
    try {
      const compact = messages.slice(-20).map((m) => ({ ...m, animate: false }));
      window.sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // ignore storage quota errors
    }
  }, [messages]);

  // Cycle live progress steps + elapsed timer while waiting for Repnex response
  useEffect(() => {
    if (!loading) {
      setLoadingStepIdx(0);
      setElapsedMs(0);
      return;
    }
    const started = Date.now();
    const stepTimer = window.setInterval(() => {
      setLoadingStepIdx((prev) => (prev < LOADING_STEPS.length - 1 ? prev + 1 : prev));
    }, 1100);
    const clockTimer = window.setInterval(() => {
      setElapsedMs(Date.now() - started);
    }, 100);
    return () => {
      window.clearInterval(stepTimer);
      window.clearInterval(clockTimer);
    };
  }, [loading]);

  const handleSend = async (questionText?: string, opts?: { refresh?: boolean }) => {
    const question = (questionText ?? input).trim();
    if (!question || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: question,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'sent',
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!questionText) setInput('');
    setLoading(true);

    try {
      const result = await repnexService.askQuery(question, sessionId, opts);
      if (result.session_id) {
        setSessionId(result.session_id);
      }

      if (result.tenant?.database) {
        setConnectedDb({
          name: result.tenant.database,
          count:
            typeof result.tenant.tables_count === 'number'
              ? result.tenant.tables_count
              : result.columns?.length,
        });
      } else if (Array.isArray(result.columns) && result.columns.length > 0) {
        setConnectedDb((prev) => ({ ...prev, count: prev.count ?? result.columns?.length }));
      }

      const isError = result.type === 'error' || Boolean(result.error);
      const summaryText =
        result.summary ||
        result.message ||
        (Array.isArray(result.insights) ? result.insights.join('\n') : result.insights) ||
        result.error ||
        (result.rows?.length
          ? `Returned ${result.rows.length} record${result.rows.length === 1 ? '' : 's'}.`
          : 'Query completed.');

      const botMsg: ChatMessage = {
        id: `repnex-${Date.now()}`,
        sender: 'repnex',
        text: summaryText,
        question,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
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
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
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
      // ignore clipboard errors
    }
  };

  const handleSaveState = (id: string, state: 'saved' | 'dismissed') => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, savedState: state } : m)));
  };

  const handleFeedback = (id: string, feedback: 'helpful' | 'partial' | 'not_helpful') => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, feedback } : m)));
  };

  return (
    <div className="flex flex-col h-full min-h-[calc(100vh-140px)] bg-slate-50 rounded-xl border border-slate-200 overflow-hidden">
      {/* Header + Top Context Pill */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-white border-b border-slate-200">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-bold text-slate-900">Repnex AI Analytics</h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <Database className="h-3 w-3" />
                {connectedDb.name}
                {typeof connectedDb.count === 'number' ? ` • ${connectedDb.count} fields` : ''}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Executive AI Intelligence &amp; Visual Analytics for your company database
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleUsage}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            <BarChart3 className="h-3.5 w-3.5 text-blue-600" />
            Usage (30d)
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleResetSession}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <Trash2 className="h-3.5 w-3.5 text-slate-500" />
              New Chat
            </button>
          )}
        </div>
      </div>

      {/* Optional Usage Banner */}
      {showUsage && (
        <div className="px-5 py-2.5 bg-blue-50/70 border-b border-blue-100 text-xs text-slate-700 flex flex-wrap items-center gap-6">
          {usageLoading ? (
            <span className="inline-flex items-center gap-1.5 text-blue-700">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Loading usage metrics...
            </span>
          ) : usage ? (
            <>
              <span className="inline-flex items-center gap-1.5 font-medium text-blue-900">
                <Database className="h-3.5 w-3.5" /> Last {usage.days ?? 30} days
              </span>
              {usage.total_queries !== undefined && (
                <span>
                  Queries: <strong>{usage.total_queries}</strong>
                </span>
              )}
              {usage.total_tokens !== undefined && (
                <span>
                  Tokens: <strong>{usage.total_tokens.toLocaleString()}</strong>
                </span>
              )}
              {usage.total_cost !== undefined && (
                <span>
                  Cost: <strong>${Number(usage.total_cost).toFixed(4)}</strong>
                </span>
              )}
            </>
          ) : (
            <span className="text-slate-500">Usage data unavailable right now.</span>
          )}
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {messages.length === 0 ? (
          <div className="max-w-2xl mx-auto my-8 text-center stream-reveal">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
              <Bot className="h-6 w-6" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              Ask Repnex anything about your data
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Get instant C-suite summaries, interactive charts, data tables, and verified queries.
            </p>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
              {SUGGESTED_QUESTIONS.map((q, idx) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void handleSend(q)}
                  className={`stream-reveal-${Math.min(idx + 1, 6)} rounded-xl border border-slate-200 bg-white p-3.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50/40 transition shadow-2xs`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.sender === 'user') {
              return (
                <div key={msg.id} className="flex flex-col items-end stream-reveal">
                  <div className="max-w-[80%] rounded-2xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm">
                    {msg.text}
                  </div>
                  <span className="mt-1 px-1 text-[10px] text-slate-400">{msg.timestamp}</span>
                </div>
              );
            }

            const result: RepnexQueryResult = msg.result || {};
            const hasRows = Array.isArray(result.rows) && result.rows.length > 0;
            const sqlText = result.sql || result.generated_sql || '';
            const isMql =
              String(result.tenant?.db_type || '').toLowerCase() === 'mongodb' ||
              sqlText.trim().startsWith('db.');
            const isCollapsed = Boolean(collapsedSummaryIds[msg.id]);
            const isQueryExpanded = Boolean(expandedQueryIds[msg.id]);

            return (
              <div key={msg.id} className="flex items-start gap-3 stream-reveal">
                {/* Repnex Circular Avatar */}
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-xs ${
                    msg.status === 'error'
                      ? 'bg-red-100 text-red-600'
                      : 'bg-blue-600 text-white'
                  }`}
                >
                  {msg.status === 'error' ? (
                    <AlertCircle className="h-4 w-4" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                </div>

                {/* AI Response Card */}
                <div className="flex-1 min-w-0 max-w-4xl space-y-2.5">
                  {msg.status === 'error' ? (
                    <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                      {msg.text}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                      {/* Card Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            Executive AI Intelligence Briefing
                          </span>
                          <span className="rounded-md bg-blue-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                            C-SUITE REPORT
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
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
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

                      {/* Card Body (Markdown + Typewriter) */}
                      {!isCollapsed && (
                        <div className="px-5 py-4">
                          <TypewriterText
                            text={msg.text}
                            skipAnimation={!msg.animate}
                            showCursor={Boolean(msg.animate)}
                          >
                            {(visibleText) => <RepnexMarkdown content={visibleText} />}
                          </TypewriterText>
                        </div>
                      )}

                      {/* Card Footer Action Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopySummary(msg)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" /> Copy
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveState(msg.id, 'saved')}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                              msg.savedState === 'saved'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <Bookmark className="h-3.5 w-3.5" />
                            {msg.savedState === 'saved' ? 'Saved' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveState(msg.id, 'dismissed')}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                              msg.savedState === 'dismissed'
                                ? 'border-slate-300 bg-slate-100 text-slate-500'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Don&apos;t Save
                          </button>
                        </div>

                        {hasRows && (
                          <div className="flex items-center gap-1.5">
                            {msg.question && (
                              <button
                                type="button"
                                onClick={() => void handleSend(msg.question, { refresh: true })}
                                disabled={loading}
                                title="Bypass cache and fetch fresh live data"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                Refresh
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPresentationMsg(msg)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 transition"
                            >
                              <BarChart3 className="h-3.5 w-3.5" />
                              Visual Representation
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Inline Live Visual Preview Card (KPI strip + Mini Recharts Bar Chart) */}
                  {hasRows && (() => {
                    const preview = buildInlinePreview(result);
                    if (!preview) return null;
                    return (
                      <div className="stream-reveal-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                              Instant Visual Preview
                            </div>
                            <div className="text-xs text-slate-500">
                              {preview.yLabel} by <span className="font-medium text-slate-700">{preview.xLabel}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPresentationMsg(msg)}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 transition"
                          >
                            <Maximize2 className="h-3 w-3" />
                            Full Explorer
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2.5">
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Records</div>
                            <div className="text-sm font-bold text-slate-900">{result.rows?.length ?? 0}</div>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Total {preview.yLabel}
                            </div>
                            <div className="text-sm font-bold text-slate-900 truncate">
                              {preview.total.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                            </div>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 min-w-0">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Top Segment</div>
                            <div className="text-xs font-bold text-slate-900 truncate" title={preview.topLabel}>
                              {preview.topLabel}
                            </div>
                          </div>
                        </div>

                        <div className="h-44 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={preview.chartData} margin={{ top: 6, right: 8, left: -12, bottom: 4 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                              <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 10 }} interval={0} />
                              <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                              <Tooltip
                                contentStyle={{
                                  borderRadius: '10px',
                                  borderColor: '#e2e8f0',
                                  fontSize: '12px',
                                }}
                              />
                              <Bar dataKey="value" name={preview.yLabel} radius={[5, 5, 0, 0]}>
                                {preview.chartData.map((_, idx) => (
                                  <Cell key={idx} fill={MINI_CHART_COLORS[idx % MINI_CHART_COLORS.length]} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Collapsible Query Execution Pill */}
                  {(sqlText || typeof result.rows_returned === 'number') && (
                    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-slate-600">
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                            {isMql ? 'MQL' : 'SQL'}
                          </span>
                          <span className="font-medium">Query Execution</span>
                          {typeof result.rows_returned === 'number' && (
                            <span className="text-slate-400">
                              • {result.rows_returned} rows
                            </span>
                          )}
                          {(typeof result.total_latency_ms === 'number' || typeof result.execution_time_ms === 'number') && (
                            <span className="text-slate-400">
                              • {formatLatency(result.total_latency_ms ?? result.execution_time_ms)}
                            </span>
                          )}
                          {result.cached && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              <Zap className="h-2.5 w-2.5" /> Cached
                            </span>
                          )}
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
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                          >
                            <Code2 className="h-3.5 w-3.5" />
                            {isQueryExpanded ? 'Collapse query ⌃' : 'Expand query ⌄'}
                          </button>
                        )}
                      </div>
                      {isQueryExpanded && sqlText && (
                        <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-950 p-3 text-[11px] font-mono text-emerald-300">
                          {sqlText}
                        </pre>
                      )}
                    </div>
                  )}

                  {/* Feedback Bar */}
                  {msg.status !== 'error' && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span>Was this helpful?</span>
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
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 transition ${
                              active
                                ? 'border-blue-300 bg-blue-50 text-blue-700 font-medium'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="h-3 w-3" /> {fb.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Clickable Suggested Follow-ups */}
                  {Array.isArray(result.suggestions) && result.suggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {result.suggestions.map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => void handleSend(suggestion)}
                          disabled={loading}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 transition"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {/* Progress Streaming Loader */}
        {loading && (
          <div className="flex items-start gap-3 stream-reveal">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
              <Sparkles className="h-4 w-4 animate-pulse" />
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1" aria-hidden="true">
                  <span className="h-2 w-2 rounded-full bg-blue-600 animate-bounce [animation-delay:-0.3s]" />
                  <span className="h-2 w-2 rounded-full bg-blue-600 animate-bounce [animation-delay:-0.15s]" />
                  <span className="h-2 w-2 rounded-full bg-blue-600 animate-bounce" />
                </div>
                <span className="text-xs font-semibold text-slate-700">
                  {LOADING_STEPS[loadingStepIdx]}...
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-mono font-semibold text-slate-500">
                  {(elapsedMs / 1000).toFixed(1)}s
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {LOADING_STEPS.map((step, idx) => (
                  <span
                    key={step}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
                      idx === loadingStepIdx
                        ? 'bg-blue-600 text-white'
                        : idx < loadingStepIdx
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {step}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="flex items-center gap-2 border-t border-slate-200 bg-white px-4 py-3"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question about invoices, vendors, POs, RFQs, or budgets..."
          className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          disabled={loading}
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
        >
          <Send className="h-4 w-4" />
          Ask
        </button>
      </form>

      {/* Split Explorer Visual Representation Modal */}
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
