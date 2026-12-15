import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { exportCsvFile, getCsvValue, parseCsvText } from '../../utils/csv';
import { API_BASE } from '../../api/client';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';

export type CsvRowStatus = 'valid' | 'warning' | 'error';

export interface ValidatedCsvRow<TRow = Record<string, string>> {
  rowNumber: number;
  raw: Record<string, string>;
  normalized?: TRow;
  status: CsvRowStatus;
  messages: string[];
}

export interface CsvPreviewColumn<TRow = Record<string, string>> {
  key: string;
  label: string;
  options?: string[];
  render?: (row: ValidatedCsvRow<TRow>) => ReactNode;
}

export interface CsvImportResult {
  imported: number;
  failed: number;
  errors?: string[];
}

export interface CsvImportConfig<TRow = Record<string, string>> {
  title: string;
  description?: string;
  templateFileName: string;
  excelTemplateEndpoint?: string;
  excelTemplateFileName?: string;
  requiredHeaders: string[];
  allHeaders: string[];
  sampleRow: string[];
  previewColumns: CsvPreviewColumn<TRow>[];
  validateRows: (rows: Record<string, string>[]) => ValidatedCsvRow<TRow>[];
  onImportRows: (rowsToImport: ValidatedCsvRow<TRow>[]) => Promise<CsvImportResult>;
}

interface CsvImportModalProps<TRow = Record<string, string>> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: CsvImportConfig<TRow>;
  onComplete?: (result: CsvImportResult) => Promise<void> | void;
}

export function CsvImportModal<TRow = Record<string, string>>({
  open,
  onOpenChange,
  config,
  onComplete,
}: CsvImportModalProps<TRow>) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [headerError, setHeaderError] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<Record<string, string>[]>([]);
  const [validatedRows, setValidatedRows] = useState<ValidatedCsvRow<TRow>[]>([]);
  const [skipErrors, setSkipErrors] = useState(true);
  const [importing, setImporting] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [importResult, setImportResult] = useState<CsvImportResult | null>(null);

  const resetState = () => {
    setFileName(null);
    setHeaderError(null);
    setParsedRows([]);
    setValidatedRows([]);
    setSkipErrors(true);
    setImporting(false);
    setImportResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!open) {
      resetState();
    }
  }, [open]);

  const summary = useMemo(() => {
    let valid = 0;
    let warnings = 0;
    let errors = 0;
    for (const r of validatedRows) {
      if (r.status === 'valid') valid += 1;
      else if (r.status === 'warning') warnings += 1;
      else errors += 1;
    }
    return {
      total: validatedRows.length,
      valid,
      warnings,
      errors,
      eligible: valid,
    };
  }, [validatedRows]);

  const handleDownloadTemplate = () => {
    exportCsvFile(config.templateFileName, config.allHeaders, [config.sampleRow]);
  };

  const handleDownloadExcelTemplate = async () => {
    if (!config.excelTemplateEndpoint || downloadingExcel) return;
    setDownloadingExcel(true);
    setHeaderError(null);
    try {
      const token = localStorage.getItem('heliflow_token') || '';
      const companyCode = localStorage.getItem('heliflow_company_code') || '';
      const res = await fetch(`${API_BASE}${config.excelTemplateEndpoint}`, {
        credentials: 'include',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(companyCode ? { 'X-Company-Code': companyCode } : {}),
        },
      });
      if (!res.ok) {
        throw new Error('Failed to download Excel dropdown template');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = config.excelTemplateFileName || config.templateFileName.replace(/\.csv$/i, '.xlsx');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setHeaderError(err instanceof Error ? err.message : 'Failed to download Excel template');
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleCellSelectChange = (rowIdx: number, colKey: string, nextValue: string) => {
    const nextRows = parsedRows.map((r, idx) => {
      if (idx !== rowIdx) return r;
      const updated = { ...r };
      const existingKey = Object.keys(updated).find((k) => k.trim().toLowerCase() === colKey.trim().toLowerCase());
      updated[existingKey || colKey] = nextValue;
      return updated;
    });
    setParsedRows(nextRows);
    setValidatedRows(config.validateRows(nextRows));
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setHeaderError(null);
    setValidatedRows([]);
    setImportResult(null);
    setFileName(file.name);

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      setHeaderError(
        'Excel (.xlsx / .xls) files are not supported directly. Please Save As / Export as .csv (UTF-8) and upload again.'
      );
      return;
    }

    if (!lowerName.endsWith('.csv') && !lowerName.endsWith('.tsv')) {
      setHeaderError('Unsupported file format. Please upload a .csv or .tsv file.');
      return;
    }

    try {
      const text = await file.text();
      if (!text.replace(/^\uFEFF/, '').trim()) {
        setHeaderError('The uploaded file is empty. Please add headers and at least one data row.');
        return;
      }

      const forcedDelimiter = lowerName.endsWith('.tsv') ? '\t' : undefined;
      const { headers, rows } = parseCsvText(text, forcedDelimiter);

      if (headers.length === 0) {
        setHeaderError('No column headers found in the uploaded file.');
        return;
      }

      const normalizedHeaders = new Set(headers.map((h) => h.trim().toLowerCase()));
      const missingHeaders = config.requiredHeaders.filter(
        (req) => !normalizedHeaders.has(req.trim().toLowerCase())
      );

      if (missingHeaders.length > 0) {
        setHeaderError(
          `Missing required column header(s): ${missingHeaders.join(', ')}. Download the template CSV for the exact format.`
        );
        return;
      }

      if (rows.length === 0) {
        setHeaderError('The file contains headers but no data rows to import.');
        return;
      }

      setParsedRows(rows);
      const checked = config.validateRows(rows);
      setValidatedRows(checked);
    } catch (err) {
      setHeaderError(err instanceof Error ? err.message : 'Failed to parse CSV file.');
    }
  };

  const hasIssues = summary.errors > 0 || summary.warnings > 0;

  const handleConfirmImport = async () => {
    if (importing || summary.eligible === 0) return;
    if (hasIssues && !skipErrors) return;

    const rowsToImport = validatedRows.filter((r) => r.status === 'valid');
    if (rowsToImport.length === 0) return;

    setImporting(true);
    setHeaderError(null);
    try {
      const result = await config.onImportRows(rowsToImport);
      setImportResult(result);
      if (onComplete) {
        await onComplete(result);
      }
    } catch (err) {
      setHeaderError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const canImport =
    !importing &&
    !headerError &&
    !importResult &&
    summary.eligible > 0 &&
    (!hasIssues || skipErrors);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!importing) onOpenChange(next); }}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[95vw] sm:max-w-6xl max-h-[90dvh] flex flex-col p-0 overflow-hidden sm:rounded-2xl"
      >
        {/* Sticky Header */}
        <DialogHeader className="px-6 py-4 border-b border-border bg-muted/30 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                <FileSpreadsheet size={18} className="text-primary" />
                {config.title}
              </DialogTitle>
              {config.description && (
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  {config.description}
                </DialogDescription>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {config.excelTemplateEndpoint && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadExcelTemplate}
                  disabled={downloadingExcel}
                >
                  <Download size={14} /> {downloadingExcel ? 'Preparing...' : 'Excel Template (.xlsx)'}
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={handleDownloadTemplate}>
                <Download size={14} /> Template (.csv)
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* File Upload Dropzone / Picker */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-muted/20 p-4">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary shrink-0">
                <Upload size={18} />
              </div>
              <div>
                <div className="text-sm font-semibold text-foreground">
                  {fileName ? fileName : 'Select a .csv or .tsv file'}
                </div>
                <div className="text-xs text-muted-foreground">
                  Required columns: {config.requiredHeaders.join(', ')}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,text/csv,text/tab-separated-values"
                onChange={handleFileChange}
                className="hidden"
              />
              {fileName && (
                <Button type="button" variant="ghost" size="sm" onClick={resetState} disabled={importing}>
                  <X size={14} /> Clear
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
              >
                <Upload size={14} /> {fileName ? 'Choose Another File' : 'Choose File'}
              </Button>
            </div>
          </div>

          {/* Stage 1 Error */}
          {headerError && (
            <div
              className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              role="alert"
            >
              <AlertCircle size={17} className="mt-0.5 shrink-0" />
              <span>{headerError}</span>
            </div>
          )}

          {/* Import Result Banner */}
          {importResult && (
            <div
              className={
                importResult.failed > 0
                  ? 'rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200 space-y-1'
                  : 'rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200 space-y-1'
              }
              role="status"
            >
              <div className="font-semibold">
                Import Complete: {importResult.imported} imported, {importResult.failed} failed.
              </div>
              {importResult.errors && importResult.errors.length > 0 && (
                <ul className="list-disc pl-5 text-xs space-y-0.5">
                  {importResult.errors.slice(0, 10).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                  {importResult.errors.length > 10 && (
                    <li>...and {importResult.errors.length - 10} more error(s).</li>
                  )}
                </ul>
              )}
            </div>
          )}

          {/* Stage 2 Summary Bar + Preview Table */}
          {validatedRows.length > 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                  <span className="text-foreground">Total: {summary.total}</span>
                  <span className="text-border">|</span>
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 size={13} /> Valid: {summary.valid}
                  </span>
                  <span className="text-border">|</span>
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                    <AlertTriangle size={13} /> Warnings: {summary.warnings}
                  </span>
                  <span className="text-border">|</span>
                  <span className="inline-flex items-center gap-1 text-destructive">
                    <AlertCircle size={13} /> Errors: {summary.errors}
                  </span>
                </div>

                {hasIssues && (
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={skipErrors}
                      onChange={(e) => setSkipErrors(e.target.checked)}
                      disabled={importing || Boolean(importResult)}
                      className="size-4 cursor-pointer"
                    />
                    Skip error &amp; warning rows and import valid rows only
                  </label>
                )}
              </div>

              <div className="rounded-xl border border-border overflow-hidden">
                <div className="max-h-[45dvh] overflow-x-auto overflow-y-auto">
                  <table className="min-w-max w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Row</th>
                        <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Status</th>
                        {config.previewColumns.map((col) => (
                          <th key={col.key} className="px-3 py-2.5 font-semibold whitespace-nowrap">
                            {col.label}
                          </th>
                        ))}
                        <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Validation Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {validatedRows.map((row) => {
                        const rowBg =
                          row.status === 'error'
                            ? 'bg-destructive/5'
                            : row.status === 'warning'
                              ? 'bg-amber-500/5'
                              : '';
                        return (
                          <tr key={row.rowNumber} className={rowBg}>
                            <td className="px-3 py-2 font-mono text-muted-foreground">#{row.rowNumber}</td>
                            <td className="px-3 py-2">
                              {row.status === 'valid' && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  <CheckCircle2 size={11} /> Valid
                                </span>
                              )}
                              {row.status === 'warning' && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                  <AlertTriangle size={11} /> Warning
                                </span>
                              )}
                              {row.status === 'error' && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                                  <AlertCircle size={11} /> Error
                                </span>
                              )}
                            </td>
                            {config.previewColumns.map((col) => {
                              const cellVal = getCsvValue(row.raw, col.key);
                              if (col.options && col.options.length > 0 && !importResult) {
                                const hasMatch = col.options.some(
                                  (opt) => opt.toLowerCase() === cellVal.toLowerCase()
                                );
                                const matchedOpt = col.options.find(
                                  (opt) => opt.toLowerCase() === cellVal.toLowerCase()
                                );
                                const selectVal = matchedOpt ?? cellVal;
                                return (
                                  <td key={col.key} className="px-2 py-1.5 text-foreground min-w-[170px]">
                                    <select
                                      aria-label={`${col.label} row ${row.rowNumber}`}
                                      value={selectVal}
                                      onChange={(e) => handleCellSelectChange(row.rowNumber - 1, col.key, e.target.value)}
                                      className="w-full min-w-[160px] rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                                    >
                                      {!cellVal && <option value="">-- Select --</option>}
                                      {cellVal && !hasMatch && (
                                        <option value={cellVal}>{cellVal} (not in system)</option>
                                      )}
                                      {col.options.map((opt) => (
                                        <option key={opt} value={opt}>
                                          {opt}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                );
                              }
                              return (
                                <td key={col.key} className="px-3 py-2 text-foreground whitespace-nowrap">
                                  {col.render ? col.render(row) : cellVal || '—'}
                                </td>
                              );
                            })}
                            <td className="px-3 py-2 whitespace-nowrap min-w-[180px]">
                              {row.messages.length === 0 ? (
                                <span className="text-emerald-600 dark:text-emerald-400">Ready to import</span>
                              ) : (
                                <span
                                  className={
                                    row.status === 'error'
                                      ? 'text-destructive'
                                      : 'text-amber-700 dark:text-amber-300'
                                  }
                                >
                                  {row.messages.join(' • ')}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Sticky Footer */}
        <DialogFooter className="px-6 py-3.5 border-t border-border bg-muted/20 shrink-0 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-muted-foreground">
            {validatedRows.length > 0 && !importResult
              ? summary.eligible > 0
                ? `${summary.eligible} row(s) eligible for import`
                : 'No valid rows available to import'
              : 'Supports .csv and .tsv (UTF-8)'}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={importing}>
              {importResult ? 'Close' : 'Cancel'}
            </Button>
            {!importResult && (
              <Button type="button" onClick={handleConfirmImport} disabled={!canImport}>
                {importing ? 'Importing...' : `Import ${summary.eligible} Row${summary.eligible === 1 ? '' : 's'}`}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
