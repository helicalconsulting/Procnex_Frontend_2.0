import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  X,
  BarChart3,
  Table2,
  Sparkles,
  Code2,
  Download,
  Printer,
  FileSpreadsheet,
  Presentation,
  Bookmark,
  Check,
  Copy,
  Search,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Sun,
  Moon,
  GripVertical,
  TrendingUp,
  ShieldCheck,
  Sliders,
  GitMerge,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import type { RepnexQueryResult } from '../../services/repnexService';
import { useTheme } from '../../context/ThemeContext';
import { TypewriterText } from './TypewriterText';
import { RepnexMarkdown, parseExecutiveSummary } from './RepnexMarkdown';

const CHART_COLORS = [
  '#2563eb',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
];

const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;

function isHiddenColumn(colName: string, rows: Record<string, unknown>[]): boolean {
  const lower = colName.toLowerCase();
  if (lower === '_id' || lower === 'id' || lower.endsWith('_id')) return true;
  // Hide columns whose non-null values are 24-char MongoDB ObjectIds
  const sample = rows.find((r) => r[colName] !== null && r[colName] !== undefined)?.[colName];
  if (typeof sample === 'string' && OBJECT_ID_REGEX.test(sample.trim())) return true;
  return false;
}

type FieldKind = 'dimension' | 'date' | 'metric';

interface FieldDescriptor {
  name: string;
  kind: FieldKind;
  label: string;
}

function classifyFields(
  columns: string[],
  rows: Record<string, unknown>[],
  colMeta?: RepnexQueryResult['col_meta']
): FieldDescriptor[] {
  return columns.map((col) => {
    const meta = colMeta?.[col];
    if (meta) {
      const role = String(meta.role || meta.type || '').toLowerCase();
      if (meta.is_numeric || role === 'metric' || role === 'number' || role === 'int' || role === 'float') {
        return { name: col, kind: 'metric', label: meta.label || col };
      }
      if (meta.is_date || role === 'date' || role === 'datetime' || role === 'timestamp') {
        return { name: col, kind: 'date', label: meta.label || col };
      }
    }

    const samples = rows
      .slice(0, 25)
      .map((r) => r[col])
      .filter((v) => v !== null && v !== undefined && v !== '');

    if (samples.length > 0 && samples.every((v) => typeof v === 'number' && Number.isFinite(v))) {
      return { name: col, kind: 'metric', label: meta?.label || col };
    }

    const lower = col.toLowerCase();
    if (
      lower.includes('date') ||
      lower.endsWith('at') ||
      (samples.length > 0 &&
        typeof samples[0] === 'string' &&
        /^\d{4}-\d{2}-\d{2}/.test(samples[0]))
    ) {
      return { name: col, kind: 'date', label: meta?.label || col };
    }

    return { name: col, kind: 'dimension', label: meta?.label || col };
  });
}

function buildVerificationQuery(sql: string, result: RepnexQueryResult): string {
  const dbName = result.tenant?.database || 'heliflow';
  const dbType = String(result.tenant?.db_type || '').toLowerCase();
  const trimmed = sql.trim();

  if (dbType === 'mongodb' || trimmed.startsWith('db.')) {
    return `use ${dbName};\n${trimmed}`;
  }
  if (dbType === 'mssql') {
    return `USE [${dbName}];\n${trimmed}`;
  }
  if (dbType === 'mysql') {
    return `USE \`${dbName}\`;\n${trimmed}`;
  }
  return `-- Connect to database: ${dbName}\n${trimmed}`;
}

interface ResponsePresentationProps {
  isOpen: boolean;
  onClose: () => void;
  question: string;
  result: RepnexQueryResult;
  isSaved?: boolean;
  onSaveReport?: () => void;
  onAskFollowUp?: (question: string) => void;
}

type ActiveTab = 'charts' | 'table' | 'insights' | 'sql';
type ChartType = 'bar' | 'horizontal_bar' | 'pie' | 'area';

export const ResponsePresentation: React.FC<ResponsePresentationProps> = ({
  isOpen,
  onClose,
  question,
  result,
  isSaved = false,
  onSaveReport,
  onAskFollowUp,
}) => {
  const { isDark } = useTheme();
  const rows = useMemo(() => (Array.isArray(result.rows) ? result.rows : []), [result.rows]);
  const allColumns = useMemo(() => {
    if (Array.isArray(result.columns) && result.columns.length > 0) return result.columns;
    return rows.length > 0 ? Object.keys(rows[0]) : [];
  }, [result.columns, rows]);

  const visibleColumns = useMemo(
    () => allColumns.filter((c) => !isHiddenColumn(c, rows)),
    [allColumns, rows]
  );

  const fields = useMemo(
    () => classifyFields(visibleColumns, rows, result.col_meta),
    [visibleColumns, rows, result.col_meta]
  );

  const xAxisCandidates = useMemo(
    () => fields.filter((f) => f.kind === 'dimension' || f.kind === 'date'),
    [fields]
  );
  const yAxisCandidates = useMemo(() => fields.filter((f) => f.kind === 'metric'), [fields]);

  const defaultXAxis = useMemo(() => {
    if (xAxisCandidates.length === 0) return visibleColumns[0] || '';
    // Prefer low-cardinality dimension
    let best = xAxisCandidates[0].name;
    let bestScore = Infinity;
    for (const f of xAxisCandidates) {
      const uniq = new Set(rows.map((r) => String(r[f.name] ?? ''))).size;
      if (uniq > 1 && uniq <= 20 && uniq < bestScore) {
        best = f.name;
        bestScore = uniq;
      }
    }
    return best;
  }, [xAxisCandidates, visibleColumns, rows]);

  const defaultYAxis = useMemo(
    () => (yAxisCandidates.length > 0 ? yAxisCandidates[0].name : '__count__'),
    [yAxisCandidates]
  );

  const [viewMode, setViewMode] = useState<'hub' | 'explorer'>('hub');
  const [activeTab, setActiveTab] = useState<ActiveTab>('charts');
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [xAxis, setXAxis] = useState<string>(defaultXAxis);
  const [yAxis, setYAxis] = useState<string>(defaultYAxis);
  const [draggedField, setDraggedField] = useState<string | null>(null);
  const [dropHighlight, setDropHighlight] = useState<'x' | 'y' | null>(null);

  // Table state
  const [searchQuery, setSearchQuery] = useState('');
  const [sortCol, setSortCol] = useState<string>('');
  const [sortAsc, setSortAsc] = useState(true);
  const [pageSize, setPageSize] = useState(8);
  const [page, setPage] = useState(1);
  const [hiddenUserCols, setHiddenUserCols] = useState<Record<string, boolean>>({});
  const [showColPicker, setShowColPicker] = useState(false);

  // Copy & Deck mode
  const [copiedSql, setCopiedSql] = useState<'raw' | 'verify' | null>(null);
  const [deckOpen, setDeckOpen] = useState(false);
  const [deckSlide, setDeckSlide] = useState(0);
  const [deckDark, setDeckDark] = useState(true);

  const effectiveX = xAxis || defaultXAxis;
  const effectiveY = yAxis || defaultYAxis;

  // Aggregated chart data
  const chartData = useMemo(() => {
    if (!effectiveX || rows.length === 0) return [];
    const groups = new Map<string, number>();
    for (const row of rows) {
      const rawKey = row[effectiveX];
      const key =
        rawKey === null || rawKey === undefined || rawKey === ''
          ? 'Unspecified'
          : String(rawKey).slice(0, 32);
      const val =
        effectiveY === '__count__'
          ? 1
          : Number(row[effectiveY]) || 0;
      groups.set(key, (groups.get(key) || 0) + val);
    }
    return Array.from(groups.entries())
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 15);
  }, [rows, effectiveX, effectiveY]);

  // 4 KPI Stats
  const kpis = useMemo(() => {
    const total = chartData.reduce((acc, d) => acc + d.value, 0);
    const top = chartData[0];
    const topShare = total > 0 && top ? ((top.value / total) * 100).toFixed(1) : '0';
    const avg = chartData.length > 0 ? total / chartData.length : 0;
    return {
      totalFormatted: total.toLocaleString(undefined, { maximumFractionDigits: 2 }),
      topLabel: top ? `${top.name} (${topShare}%)` : '—',
      uniqueCount: String(chartData.length),
      avgFormatted: avg.toLocaleString(undefined, { maximumFractionDigits: 2 }),
    };
  }, [chartData]);

  // Filtered & sorted table rows
  const tableColumns = useMemo(
    () => visibleColumns.filter((c) => !hiddenUserCols[c]),
    [visibleColumns, hiddenUserCols]
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = q
      ? rows.filter((row) =>
          tableColumns.some((col) =>
            String(row[col] ?? '')
              .toLowerCase()
              .includes(q)
          )
        )
      : [...rows];

    if (sortCol) {
      list.sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        if (typeof av === 'number' && typeof bv === 'number') {
          return sortAsc ? av - bv : bv - av;
        }
        return sortAsc
          ? String(av ?? '').localeCompare(String(bv ?? ''))
          : String(bv ?? '').localeCompare(String(av ?? ''));
      });
    }
    return list;
  }, [rows, tableColumns, searchQuery, sortCol, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const summaryText = result.summary || result.message || '';
  const parsedInsights = useMemo(() => parseExecutiveSummary(summaryText), [summaryText]);
  const sqlText = result.sql || result.generated_sql || '';
  const verifySqlText = sqlText ? buildVerificationQuery(sqlText, result) : '';

  // Reset to Screenshot 5 Hub Launcher Modal whenever a new message opens
  React.useEffect(() => {
    if (isOpen) {
      setViewMode('hub');
      setDeckOpen(false);
    }
  }, [isOpen, question, result]);

  if (!isOpen) return null;

  const handleCopy = async (text: string, which: 'raw' | 'verify') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSql(which);
      window.setTimeout(() => setCopiedSql(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleExportCsv = () => {
    const header = tableColumns.join(',');
    const csvRows = filteredRows.map((row) =>
      tableColumns
        .map((c) => `"${String(row[c] ?? '').replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob([[header, ...csvRows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `repnex-report-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = () => {
    const htmlRows = filteredRows
      .map(
        (r) =>
          `<tr>${tableColumns
            .map((c) => `<td>${String(r[c] ?? '').replace(/</g, '&lt;')}</td>`)
            .join('')}</tr>`
      )
      .join('');
    const tableHtml = `<table><thead><tr>${tableColumns
      .map((c) => `<th>${c}</th>`)
      .join('')}</tr></thead><tbody>${htmlRows}</tbody></table>`;
    const blob = new Blob([tableHtml], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `repnex-report-${Date.now()}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(filteredRows, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `repnex-report-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderChart = (height = 320, dark = false) => {
    const textColor = dark ? '#cbd5e1' : '#475569';
    const gridColor = dark ? '#334155' : '#e2e8f0';

    if (chartData.length === 0) {
      return (
        <div className="flex h-64 items-center justify-center text-sm text-slate-400">
          No chartable data available for the selected axes.
        </div>
      );
    }

    if (chartType === 'pie') {
      return (
        <ResponsiveContainer width="100%" height={height}>
          <PieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={58}
              outerRadius={105}
              paddingAngle={2}
            >
              {chartData.map((_, idx) => (
                <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      );
    }

    if (chartType === 'area') {
      return (
        <ResponsiveContainer width="100%" height={height}>
          <AreaChart data={chartData} margin={{ top: 12, right: 20, left: 10, bottom: 20 }}>
            <defs>
              <linearGradient id="repnexAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
            <XAxis dataKey="name" tick={{ fill: textColor, fontSize: 11 }} />
            <YAxis tick={{ fill: textColor, fontSize: 11 }} />
            <Tooltip />
            <Legend />
            <Area
              type="monotone"
              dataKey="value"
              name={effectiveY === '__count__' ? 'Record Count' : effectiveY}
              stroke="#2563eb"
              strokeWidth={2}
              fill="url(#repnexAreaGrad)"
            />
          </AreaChart>
        </ResponsiveContainer>
      );
    }

    if (chartType === 'horizontal_bar') {
      return (
        <ResponsiveContainer width="100%" height={height}>
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 10, right: 24, left: 40, bottom: 10 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
            <XAxis type="number" tick={{ fill: textColor, fontSize: 11 }} />
            <YAxis dataKey="name" type="category" width={110} tick={{ fill: textColor, fontSize: 11 }} />
            <Tooltip />
            <Bar
              dataKey="value"
              name={effectiveY === '__count__' ? 'Record Count' : effectiveY}
              radius={[0, 6, 6, 0]}
            >
              {chartData.map((_, idx) => (
                <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      );
    }

    return (
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={chartData} margin={{ top: 12, right: 20, left: 10, bottom: 20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis dataKey="name" tick={{ fill: textColor, fontSize: 11 }} />
          <YAxis tick={{ fill: textColor, fontSize: 11 }} />
          <Tooltip />
          <Legend />
          <Bar
            dataKey="value"
            name={effectiveY === '__count__' ? 'Record Count' : effectiveY}
            radius={[6, 6, 0, 0]}
          >
            {chartData.map((_, idx) => (
              <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  };

  // Fullscreen Executive Deck Mode
  if (deckOpen) {
    const slides = [
      { title: 'Executive Overview & KPIs', subtitle: question },
      { title: `Visual Analysis (${effectiveX} vs ${effectiveY === '__count__' ? 'Count' : effectiveY})`, subtitle: `${rows.length} records analyzed` },
      { title: 'Strategic Findings & Recommendations', subtitle: 'AI Intelligence Briefing' },
    ];
    return (
      <div
        className={`fixed inset-0 z-[70] flex flex-col ${
          deckDark ? 'bg-slate-950 text-slate-100' : 'bg-white text-slate-900'
        }`}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800/40">
          <div className="flex items-center gap-3">
            <span className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-bold text-white">
              EXECUTIVE DECK
            </span>
            <span className="text-sm font-medium opacity-80">
              Slide {deckSlide + 1} of {slides.length}: {slides[deckSlide].title}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDeckDark((d) => !d)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-500/30 px-3 py-1.5 text-xs font-medium hover:bg-slate-500/10"
            >
              {deckDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {deckDark ? 'Light' : 'Dark'}
            </button>
            <button
              type="button"
              onClick={() => setDeckOpen(false)}
              className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
            >
              <X className="h-3.5 w-3.5" /> Exit Deck
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-8 max-w-6xl w-full mx-auto flex flex-col justify-center">
          <h2 className="text-2xl font-bold mb-1">{slides[deckSlide].title}</h2>
          <p className="text-sm opacity-70 mb-6">{slides[deckSlide].subtitle}</p>

          {deckSlide === 0 && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: effectiveY === '__count__' ? 'Total Records' : `Total ${effectiveY}`, value: kpis.totalFormatted },
                  { label: 'Top Segment', value: kpis.topLabel },
                  { label: 'Unique Segments', value: kpis.uniqueCount },
                  { label: 'Average / Segment', value: kpis.avgFormatted },
                ].map((c) => (
                  <div
                    key={c.label}
                    className={`rounded-xl p-5 border ${
                      deckDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="text-xs uppercase tracking-wider opacity-60">{c.label}</div>
                    <div className="mt-2 text-2xl font-bold">{c.value}</div>
                  </div>
                ))}
              </div>
              {parsedInsights.synthesis && (
                <div
                  className={`rounded-xl p-6 border text-base leading-relaxed ${
                    deckDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  {parsedInsights.synthesis}
                </div>
              )}
            </div>
          )}

          {deckSlide === 1 && (
            <div
              className={`rounded-xl p-6 border ${
                deckDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              {renderChart(420, deckDark)}
            </div>
          )}

          {deckSlide === 2 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {parsedInsights.findings.map((f, i) => (
                <div
                  key={i}
                  className={`rounded-xl p-5 border ${
                    deckDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="text-xs font-bold text-blue-500 mb-1">
                    FINDING {String(i + 1).padStart(2, '0')}
                  </div>
                  <div className="font-semibold mb-1">{f.title}</div>
                  <div className="text-sm opacity-80">{f.body}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-8 py-4 border-t border-slate-800/40">
          <button
            type="button"
            disabled={deckSlide === 0}
            onClick={() => setDeckSlide((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-500/30 px-4 py-2 text-xs font-medium disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" /> Previous
          </button>
          <button
            type="button"
            disabled={deckSlide === slides.length - 1}
            onClick={() => setDeckSlide((s) => Math.min(slides.length - 1, s + 1))}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-40"
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  // ── SCREENSHOT 5: Visual Representation Hub Launcher Modal ──
  if (viewMode === 'hub') {
    const openTab = (tab: ActiveTab) => {
      setActiveTab(tab);
      setViewMode('explorer');
    };
    const hubCards = [
      {
        id: 'charts',
        title: 'Charts & Visuals',
        desc: 'Interactive Bar, Area & Donut charts with KPIs',
        icon: BarChart3,
        iconBg: 'bg-blue-50 text-blue-600',
        onClick: () => openTab('charts'),
        disabled: false,
      },
      {
        id: 'table',
        title: `Data Table (${rows.length})`,
        desc: 'Search, filter, sort & customize columns',
        icon: Table2,
        iconBg: 'bg-indigo-50 text-indigo-600',
        onClick: () => openTab('table'),
        disabled: false,
      },
      {
        id: 'insights',
        title: 'Executive Insights',
        desc: 'Key findings, Pareto analysis & data audit',
        icon: TrendingUp,
        iconBg: 'bg-emerald-50 text-emerald-600',
        onClick: () => openTab('insights'),
        disabled: false,
      },
      {
        id: 'sql',
        title: 'SQL Query',
        desc: 'Inspect & copy the executed database query',
        icon: Code2,
        iconBg: 'bg-sky-50 text-sky-600',
        onClick: () => openTab('sql'),
        disabled: false,
      },
      {
        id: 'audit',
        title: 'Security Audit',
        desc: 'Security firewall & execution verification',
        icon: ShieldCheck,
        iconBg: 'bg-emerald-50/60 text-emerald-400',
        onClick: () => {},
        disabled: true,
      },
      {
        id: 'export',
        title: 'Save & Export',
        desc: 'Save Report, CSV, Excel, JSON, PPTX & Print',
        icon: Download,
        iconBg: 'bg-purple-50 text-purple-600',
        onClick: () => openTab('table'),
        disabled: false,
      },
    ];

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-4"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`repnex-ai-shell ${isDark ? 'repnex-dark' : ''} stream-reveal w-full max-w-3xl rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden`}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-6 py-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900">Visual Representation</h2>
                  <span className="rounded-full bg-blue-50 border border-blue-200/70 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                    {rows.length} rows
                  </span>
                </div>
                <p className="truncate text-xs text-slate-500 mt-0.5">{question}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-5">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
                Select What You Want To See
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {hubCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      disabled={card.disabled}
                      onClick={card.onClick}
                      className={`group flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                        card.disabled
                          ? 'border-dashed border-slate-200 bg-slate-50/40 opacity-55 cursor-not-allowed'
                          : 'border-slate-200 bg-slate-50/50 hover:border-blue-300 hover:bg-blue-50/40 hover:shadow-sm'
                      }`}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${card.iconBg}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700 transition">
                          {card.title}
                        </div>
                        <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
                          {card.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Full-Width Present Executive Deck Banner */}
            <button
              type="button"
              onClick={() => {
                setDeckSlide(0);
                setDeckOpen(true);
              }}
              className="flex w-full items-center justify-between gap-4 rounded-2xl border border-dashed border-rose-200 bg-gradient-to-r from-rose-50/80 via-white to-rose-50/50 px-5 py-4 text-left hover:border-rose-300 hover:from-rose-50 transition"
            >
              <div className="flex items-center gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-500">
                  <Presentation className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-bold text-rose-500">Present Executive Deck</div>
                  <div className="text-xs text-slate-500">
                    Launch fullscreen boardroom slide deck with interactive charts &amp; PowerPoint export
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-xl bg-rose-100/80 px-3.5 py-2 text-xs font-semibold text-rose-500 shrink-0">
                Launch Deck <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>

            {/* Enterprise Product Roadmap Strip */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                Enterprise Product Roadmap (Coming Soon)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { title: 'Growth Advisory', desc: 'AI margin & liquidity levers', icon: Sparkles },
                  { title: 'What-If Scenarios', desc: 'Financial sensitivity simulator', icon: Sliders },
                  { title: 'Merge DBs', desc: 'Cross-database federation', icon: GitMerge },
                ].map((rm) => {
                  const Icon = rm.icon;
                  return (
                    <div
                      key={rm.title}
                      className="flex items-start justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/60 p-3 opacity-70"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200/70 text-slate-400">
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-600 truncate">{rm.title}</div>
                          <div className="text-[10px] text-slate-400 truncate">{rm.desc}</div>
                        </div>
                      </div>
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
                        Roadmap
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6">
      <div className={`repnex-ai-shell ${isDark ? 'repnex-dark' : ''} flex h-[90vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl`}>
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setViewMode('hub')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  <BarChart3 className="h-3 w-3" /> Visual Representation
                </span>
                <span className="text-xs text-slate-500">
                  {rows.length} rows • {visibleColumns.length} visible fields
                </span>
              </div>
              <h2 className="mt-0.5 truncate text-sm font-semibold text-slate-900">{question}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 transition"
            aria-label="Close Visual Representation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Split Body */}
        <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
          {/* Left Main Window */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            {/* Tabs */}
            <div className="flex items-center gap-1 border-b border-slate-200 bg-white px-5 pt-2.5">
              {[
                { id: 'charts', label: 'Charts & Visuals', icon: BarChart3 },
                { id: 'table', label: `Data Table (${rows.length})`, icon: Table2 },
                { id: 'insights', label: 'Executive Insights', icon: Sparkles },
                { id: 'sql', label: 'SQL / MQL Query', icon: Code2 },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id as ActiveTab)}
                    className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto p-5 bg-slate-50/40 space-y-4">
              {activeTab === 'charts' && (
                <>
                  {/* Chart Type + Axis Controls */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'bar', label: 'Bar' },
                            { id: 'horizontal_bar', label: 'Horizontal Bar' },
                            { id: 'pie', label: 'Pie / Donut' },
                            { id: 'area', label: 'Area / Line' },
                          ] as const
                        ).map((ct) => (
                          <button
                            key={ct.id}
                            type="button"
                            onClick={() => setChartType(ct.id)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                              chartType === ct.id
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {ct.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setXAxis(defaultXAxis);
                          setYAxis(defaultYAxis);
                          setChartType('bar');
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 transition"
                      >
                        Reset Axes
                      </button>
                    </div>

                    {/* X & Y Axis Dropdowns + Drag-and-Drop Zones */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDropHighlight('x');
                        }}
                        onDragLeave={() => setDropHighlight(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDropHighlight(null);
                          const f = draggedField || e.dataTransfer.getData('text/plain');
                          if (f) setXAxis(f);
                        }}
                        className={`rounded-lg border-2 border-dashed p-2.5 transition ${
                          dropHighlight === 'x'
                            ? 'border-blue-500 bg-blue-50'
                            : 'border-slate-200 bg-slate-50/70'
                        }`}
                      >
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                          X-Axis (Group By) — drop field here
                        </label>
                        <select
                          value={effectiveX}
                          onChange={(e) => setXAxis(e.target.value)}
                          className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                        >
                          {visibleColumns.map((col) => (
                            <option key={col} value={col}>
                              {col}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDropHighlight('y');
                        }}
                        onDragLeave={() => setDropHighlight(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDropHighlight(null);
                          const f = draggedField || e.dataTransfer.getData('text/plain');
                          if (f) setYAxis(f);
                        }}
                        className={`rounded-lg border-2 border-dashed p-2.5 transition ${
                          dropHighlight === 'y'
                            ? 'border-emerald-500 bg-emerald-50'
                            : 'border-slate-200 bg-slate-50/70'
                        }`}
                      >
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                          Y-Axis (Metric) — drop field here
                        </label>
                        <select
                          value={effectiveY}
                          onChange={(e) => setYAxis(e.target.value)}
                          className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                        >
                          <option value="__count__">Record Count</option>
                          {yAxisCandidates.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Draggable Database Fields Strip */}
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Database Fields (drag onto X or Y axis)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {fields.map((f) => {
                          const badge = f.kind === 'metric' ? '#' : f.kind === 'date' ? 'D' : 'Aa';
                          const badgeCls =
                            f.kind === 'metric'
                              ? 'bg-emerald-100 text-emerald-700'
                              : f.kind === 'date'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-blue-100 text-blue-700';
                          return (
                            <span
                              key={f.name}
                              draggable
                              onDragStart={(e) => {
                                setDraggedField(f.name);
                                e.dataTransfer.setData('text/plain', f.name);
                              }}
                              onDragEnd={() => setDraggedField(null)}
                              className="inline-flex cursor-grab items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:border-blue-300 active:cursor-grabbing"
                            >
                              <GripVertical className="h-3 w-3 text-slate-300" />
                              <span className={`rounded px-1 text-[10px] font-bold ${badgeCls}`}>
                                {badge}
                              </span>
                              {f.label}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* 4 KPI Stat Cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    {[
                      {
                        label: effectiveY === '__count__' ? 'Total Records' : `Total ${effectiveY}`,
                        value: kpis.totalFormatted,
                        cls: 'stream-reveal-1',
                      },
                      {
                        label: 'Top Segment',
                        value: kpis.topLabel,
                        cls: 'stream-reveal-2',
                      },
                      {
                        label: 'Unique Segments',
                        value: kpis.uniqueCount,
                        cls: 'stream-reveal-3',
                      },
                      {
                        label: 'Average / Segment',
                        value: kpis.avgFormatted,
                        cls: 'stream-reveal-4',
                      },
                    ].map((card) => (
                      <div
                        key={card.label}
                        className={`${card.cls} rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs`}
                      >
                        <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                          {card.label}
                        </div>
                        <div className="mt-1 truncate text-lg font-bold text-slate-900">
                          <TypewriterText text={card.value} showCursor={false} targetDurationMs={900} />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Interactive Recharts Chart Area */}
                  <div className="stream-reveal-5 rounded-xl border border-slate-200 bg-white p-4">
                    {renderChart(320, isDark)}
                  </div>

                  {/* Related DB Fields Split Panel */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                      <div className="text-xs font-semibold text-slate-700 mb-2">
                        X-Axis Fields (Categories &amp; Dates)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {xAxisCandidates.map((f) => (
                          <button
                            key={f.name}
                            type="button"
                            onClick={() => setXAxis(f.name)}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                              effectiveX === f.name
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                      <div className="text-xs font-semibold text-slate-700 mb-2">
                        Y-Axis Fields (Metrics &amp; Numbers)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setYAxis('__count__')}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                            effectiveY === '__count__'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          Record Count
                        </button>
                        {yAxisCandidates.map((f) => (
                          <button
                            key={f.name}
                            type="button"
                            onClick={() => setYAxis(f.name)}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                              effectiveY === f.name
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'table' && (
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  {/* Table Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-3">
                    <div className="relative flex-1 min-w-[200px] max-w-sm">
                      <Search className="absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setPage(1);
                        }}
                        placeholder="Search all visible columns..."
                        className="w-full rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-2 relative">
                      <select
                        value={pageSize}
                        onChange={(e) => {
                          setPageSize(Number(e.target.value));
                          setPage(1);
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700"
                      >
                        <option value={8}>8 / page</option>
                        <option value={25}>25 / page</option>
                        <option value={50}>50 / page</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setShowColPicker((s) => !s)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" /> Columns
                      </button>
                      {showColPicker && (
                        <div className="absolute right-0 top-9 z-20 w-56 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg max-h-64 overflow-y-auto">
                          {visibleColumns.map((col) => (
                            <label
                              key={col}
                              className="flex items-center gap-2 py-1 px-1.5 text-xs text-slate-700 hover:bg-slate-50 rounded cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={!hiddenUserCols[col]}
                                onChange={() =>
                                  setHiddenUserCols((prev) => ({ ...prev, [col]: !prev[col] }))
                                }
                              />
                              <span className="truncate">{col}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Table */}
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-xs">
                      <thead className="bg-slate-50">
                        <tr>
                          {tableColumns.map((col) => (
                            <th
                              key={col}
                              onClick={() => {
                                if (sortCol === col) setSortAsc((a) => !a);
                                else {
                                  setSortCol(col);
                                  setSortAsc(true);
                                }
                              }}
                              className="cursor-pointer px-3 py-2.5 text-left font-semibold uppercase tracking-wider text-slate-600 whitespace-nowrap hover:bg-slate-100"
                            >
                              <span className="inline-flex items-center gap-1">
                                {col}
                                <ArrowUpDown className="h-3 w-3 text-slate-400" />
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {pagedRows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            {tableColumns.map((col) => {
                              const v = row[col];
                              const display =
                                v === null || v === undefined
                                  ? '—'
                                  : typeof v === 'object'
                                    ? JSON.stringify(v)
                                    : String(v);
                              return (
                                <td key={col} className="px-3 py-2 text-slate-700 whitespace-nowrap">
                                  {display}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  <div className="flex items-center justify-between border-t border-slate-200 px-3 py-2 text-xs text-slate-500">
                    <span>
                      Page {safePage} of {totalPages} ({filteredRows.length} rows)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="rounded border border-slate-200 p-1 disabled:opacity-40"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="rounded border border-slate-200 p-1 disabled:opacity-40"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'insights' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-blue-200 bg-white p-5 shadow-xs">
                    <div className="text-xs font-bold uppercase tracking-wider text-blue-600 mb-2">
                      Executive Synthesis
                    </div>
                    {parsedInsights.synthesis ? (
                      <p className="text-sm leading-relaxed text-slate-700">
                        {parsedInsights.synthesis}
                      </p>
                    ) : (
                      <RepnexMarkdown content={summaryText} />
                    )}
                  </div>

                  {parsedInsights.findings.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {parsedInsights.findings.map((f, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                        >
                          <div className="flex items-center gap-2 mb-1.5">
                            <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <h4 className="text-sm font-semibold text-slate-900">{f.title}</h4>
                          </div>
                          <p className="text-xs leading-relaxed text-slate-600">{f.body}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {parsedInsights.followUps.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                        Recommended Follow-ups
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {parsedInsights.followUps.map((fu) => (
                          <button
                            key={fu}
                            type="button"
                            onClick={() => {
                              onClose();
                              onAskFollowUp?.(fu);
                            }}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 transition text-left"
                          >
                            {fu}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'sql' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-slate-100">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Executed Query
                      </span>
                      {sqlText && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(sqlText, 'raw')}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                        >
                          {copiedSql === 'raw' ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Copy
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <pre className="overflow-x-auto text-xs font-mono leading-relaxed text-emerald-300">
                      {sqlText || 'No query string returned for this response.'}
                    </pre>
                  </div>

                  {verifySqlText && (
                    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-slate-100">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                          Direct Copy-Paste Verification Query ({result.tenant?.database || 'heliflow'})
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(verifySqlText, 'verify')}
                          className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-xs text-white hover:bg-blue-700"
                        >
                          {copiedSql === 'verify' ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Copy Verification Query
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="overflow-x-auto text-xs font-mono leading-relaxed text-slate-200">
                        {verifySqlText}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar ("Other Options") */}
          <aside className="w-full lg:w-64 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white p-4 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Other Options
                </div>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('table')}
                    className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Table2 className="h-3.5 w-3.5 text-blue-600" /> Data Table
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold">
                      {rows.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('insights')}
                    className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-blue-600" /> Executive Insights
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('sql')}
                    className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Code2 className="h-3.5 w-3.5 text-blue-600" /> SQL Query
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Save &amp; Export
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 py-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-600" /> CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 py-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Excel
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 py-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Code2 className="h-3.5 w-3.5 text-blue-600" /> JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 py-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5 text-slate-600" /> Print
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setDeckSlide(0);
                  setDeckOpen(true);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
              >
                <Presentation className="h-3.5 w-3.5" /> Present Executive Deck
              </button>
              {onSaveReport && (
                <button
                  type="button"
                  onClick={onSaveReport}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    isSaved
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {isSaved ? <Check className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                  {isSaved ? 'Report Saved' : 'Save Report'}
                </button>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
