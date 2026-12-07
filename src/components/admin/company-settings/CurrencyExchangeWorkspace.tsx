import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Globe,
  RefreshCw,
  Save,
  ArrowRightLeft,
  SlidersHorizontal,
  CheckCheck,
  List,
  Search,
  Trash2,
  Edit3,
  Copy,
} from 'lucide-react';
import { CurrencySelector, useCurrency } from '../../shared/CurrencyMaster';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../ui/dialog';
import { MessageStrip } from '../../shared/MessageStrip';
import { companySettingsService, type CompanyProfile } from '../../../services/companySettingsService';
import {
  exchangeRateService,
  type ExchangeRateMode,
  type ManualDocumentType,
  type ManualRateDocumentTypeRow,
  type UpsertManualRatePayload,
} from '../../../services/exchangeRateService';
import { invalidateApiCache } from '../../../api/client';
import './CurrencyExchangeWorkspace.css';

interface CurrencyExchangeWorkspaceProps {
  displayCurrency: string;
  onSelectDefaultCurrency: (code: string) => void;
  profile: CompanyProfile | null;
  onProfileUpdated: (profile: CompanyProfile) => void;
  canEdit: boolean;
}

interface DraftTypeEdit {
  fromCurrency: string;
  toCurrency: string;
  exchangeRate: string;
}

export function CurrencyExchangeWorkspace({
  displayCurrency,
  onSelectDefaultCurrency,
  profile,
  onProfileUpdated,
  canEdit,
}: CurrencyExchangeWorkspaceProps) {
  const {
    refresh: refreshRates,
    formatAmount,
    convert,
    getExchangeRate,
    exchangeRateMode: ctxMode,
    setExchangeRateMode: setCtxMode,
    xeError,
    refreshManualRates,
    companyDefaultCurrency,
  } = useCurrency();

  const [mode, setMode] = useState<ExchangeRateMode>(
    profile?.exchangeRateMode === 'MANUAL' ? 'MANUAL' : ctxMode || 'AUTO'
  );
  const [modeSaving, setModeSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Live currency conversion preview state
  const [calcAmount, setCalcAmount] = useState<string>('100');
  const [calcFrom, setCalcFrom] = useState<string>('USD');
  const [calcTo, setCalcTo] = useState<string>(displayCurrency || companyDefaultCurrency || 'KES');

  // Manual document-type exchange rates state
  const [docsLoading, setDocsLoading] = useState(false);
  const [docTypes, setDocTypes] = useState<ManualRateDocumentTypeRow[]>([]);
  const [draftEdits, setDraftEdits] = useState<Record<string, DraftTypeEdit>>({});
  const [savingType, setSavingType] = useState<string | null>(null);
  const [bulkSaving, setBulkSaving] = useState(false);

  // Quick Apply to All Document Types state (From defaults to Default Company Currency)
  const [quickFromCurrency, setQuickFromCurrency] = useState<string>(
    displayCurrency || companyDefaultCurrency || 'USD'
  );
  const [quickToCurrency, setQuickToCurrency] = useState<string>(
    (displayCurrency || companyDefaultCurrency || 'USD') !== 'USD' ? 'USD' : 'INR'
  );
  const [quickRate, setQuickRate] = useState<string>('');
  const [quickApplying, setQuickApplying] = useState(false);

  // Active Saved Rates LOV popup state
  const [lovDocType, setLovDocType] = useState<ManualDocumentType | null>(null);
  const [lovSearch, setLovSearch] = useState('');
  const [editingLovRateId, setEditingLovRateId] = useState<string | null>(null);
  const [editingLovRateValue, setEditingLovRateValue] = useState<string>('');
  const [savingLovRate, setSavingLovRate] = useState(false);
  const [lovError, setLovError] = useState<string | null>(null);

  // Copy Rates modal state (industry-standard copy from one doc type to others)
  const [copySourceType, setCopySourceType] = useState<ManualDocumentType | null>(null);
  const [copyTargetTypes, setCopyTargetTypes] = useState<ManualDocumentType[]>([]);
  const [copyConflictMode, setCopyConflictMode] = useState<'OVERWRITE' | 'SKIP_EXISTING'>('OVERWRITE');
  const [copySaving, setCopySaving] = useState(false);

  useEffect(() => {
    if (profile?.exchangeRateMode === 'AUTO' || profile?.exchangeRateMode === 'MANUAL') {
      setMode(profile.exchangeRateMode);
      setCtxMode(profile.exchangeRateMode);
    }
  }, [profile?.exchangeRateMode, setCtxMode]);

  useEffect(() => {
    if (displayCurrency) {
      setCalcTo(displayCurrency);
      setQuickFromCurrency(displayCurrency);
      setQuickToCurrency((prev) =>
        prev === displayCurrency ? (displayCurrency !== 'USD' ? 'USD' : 'INR') : prev
      );
      setDraftEdits({});
    }
  }, [displayCurrency]);

  const fetchDocumentTypes = useCallback(async () => {
    setDocsLoading(true);
    try {
      const data = await exchangeRateService.listManualRateDocuments();
      setDocTypes(data.documents || []);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load document types for manual exchange rates',
      });
    } finally {
      setDocsLoading(false);
    }
  }, []);

  // Whenever Manual mode is active, load all document types (PO, PI, Voucher, PR, RFQ, Quotation, Contract, SO)
  useEffect(() => {
    if (mode === 'MANUAL') {
      fetchDocumentTypes();
    }
  }, [mode, fetchDocumentTypes]);

  const handleModeChange = async (nextMode: ExchangeRateMode) => {
    if (!canEdit || modeSaving || nextMode === mode) return;
    setMode(nextMode);
    setCtxMode(nextMode);
    setModeSaving(true);
    setStatusMsg(null);
    try {
      const updated = await companySettingsService.updateCompanyProfile({
        exchangeRateMode: nextMode,
      });
      onProfileUpdated(updated);
      invalidateApiCache('/company-settings/profile');

      if (nextMode === 'AUTO') {
        await refreshRates(true);
        setStatusMsg({
          type: 'success',
          text: 'Auto Exchange Rates enabled — rates are automatically fetched for all documents.',
        });
      } else {
        await fetchDocumentTypes();
        setStatusMsg({
          type: 'info',
          text: 'Manual Exchange Rates enabled — set rules like 1 USD = 95 INR via Currency Master for all documents below.',
        });
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to switch exchange rate mode',
      });
    } finally {
      setModeSaving(false);
    }
  };

  const getDraftForRow = (row: ManualRateDocumentTypeRow): DraftTypeEdit => {
    if (draftEdits[row.documentType]) return draftEdits[row.documentType];
    const fromCurr = (displayCurrency || row.selectedCurrency || 'USD').toUpperCase();
    const fallbackTo = fromCurr !== 'USD' ? 'USD' : 'INR';
    const toCurr = (row.targetCurrency && row.targetCurrency.toUpperCase() !== fromCurr
      ? row.targetCurrency
      : fallbackTo
    ).toUpperCase();
    const matchedSaved = row.savedRates.find((r) => r.fromCurrency === fromCurr && r.toCurrency === toCurr);
    const defaultRate = matchedSaved
      ? String(matchedSaved.exchangeRate)
      : fromCurr === toCurr
        ? '1'
        : '';
    return {
      fromCurrency: fromCurr,
      toCurrency: toCurr,
      exchangeRate: defaultRate,
    };
  };

  const updateRowDraft = (row: ManualRateDocumentTypeRow, patch: Partial<DraftTypeEdit>) => {
    const current = getDraftForRow(row);
    const nextFrom = (patch.fromCurrency ?? current.fromCurrency).toUpperCase();
    const nextTo = (patch.toCurrency ?? current.toCurrency).toUpperCase();
    let nextRate = patch.exchangeRate ?? current.exchangeRate;

    if ((patch.fromCurrency || patch.toCurrency) && patch.exchangeRate === undefined) {
      const existingSaved = row.savedRates.find(
        (r) => r.fromCurrency === nextFrom && r.toCurrency === nextTo
      );
      if (existingSaved) {
        nextRate = String(existingSaved.exchangeRate);
      } else if (nextFrom === nextTo) {
        nextRate = '1';
      } else {
        const { rate } = getExchangeRate(nextFrom, nextTo);
        nextRate = rate > 0 ? String(Math.round(rate * 100000) / 100000) : '';
      }
    }

    setDraftEdits((prev) => ({
      ...prev,
      [row.documentType]: { fromCurrency: nextFrom, toCurrency: nextTo, exchangeRate: nextRate },
    }));
  };

  const handlePrefillXeRate = (row: ManualRateDocumentTypeRow) => {
    const draft = getDraftForRow(row);
    const { rate } = getExchangeRate(draft.fromCurrency, draft.toCurrency);
    updateRowDraft(row, {
      exchangeRate: String(Math.round(rate * 100000) / 100000),
    });
  };

  const isRowDirty = (row: ManualRateDocumentTypeRow): boolean => {
    const draft = draftEdits[row.documentType];
    if (!draft) return false;
    const existingSaved = row.savedRates.find(
      (r) => r.fromCurrency === draft.fromCurrency && r.toCurrency === draft.toCurrency
    );
    const savedStr = existingSaved ? String(existingSaved.exchangeRate) : '';
    return draft.exchangeRate !== '' && draft.exchangeRate !== savedStr;
  };

  const makePairKey = (fromCurr: string, toCurr: string) => `${fromCurr}_${toCurr}`;

  const handleSaveRow = async (row: ManualRateDocumentTypeRow) => {
    if (!canEdit) return;
    const draft = getDraftForRow(row);
    const parsedRate = Number(draft.exchangeRate);
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setStatusMsg({
        type: 'error',
        text: `Enter a valid positive exchange rate for ${row.label}.`,
      });
      return;
    }

    const fromKey = draft.fromCurrency.toUpperCase();
    const toKey = draft.toCurrency.toUpperCase();
    const pairId = makePairKey(fromKey, toKey);

    setSavingType(row.documentType);
    setStatusMsg(null);
    try {
      await exchangeRateService.upsertDocumentRate(row.documentType, pairId, {
        documentNumber: `${row.documentType} (${fromKey}→${toKey})`,
        fromCurrency: fromKey,
        toCurrency: toKey,
        exchangeRate: parsedRate,
      });
      setDraftEdits((prev) => {
        const next = { ...prev };
        delete next[row.documentType];
        return next;
      });
      await Promise.all([fetchDocumentTypes(), refreshManualRates()]);
      setStatusMsg({
        type: 'success',
        text: `Saved manual rate for all ${row.label}: 1 ${fromKey} = ${parsedRate} ${toKey}`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save exchange rate',
      });
    } finally {
      setSavingType(null);
    }
  };

  const handleDeleteSavedRate = async (
    docType: ManualDocumentType,
    documentId: string,
    pairLabel: string,
    docLabel: string
  ) => {
    if (!canEdit) return;
    setSavingType(docType);
    setStatusMsg(null);
    try {
      await exchangeRateService.deleteDocumentRate(docType, documentId);
      await Promise.all([fetchDocumentTypes(), refreshManualRates()]);
      setStatusMsg({
        type: 'info',
        text: `Removed ${pairLabel} manual rate from ${docLabel}.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to remove manual rate',
      });
    } finally {
      setSavingType(null);
    }
  };

  const handleSaveLovInlineRate = async (
    row: ManualRateDocumentTypeRow,
    sr: { id: string; documentId: string; fromCurrency: string; toCurrency: string; exchangeRate: number }
  ) => {
    if (!canEdit || savingLovRate) return;
    const parsedRate = Number(editingLovRateValue);
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setLovError('Enter a valid positive exchange rate.');
      return;
    }

    const fromKey = sr.fromCurrency.toUpperCase();
    const toKey = sr.toCurrency.toUpperCase();
    const pairId = sr.documentId || makePairKey(fromKey, toKey);

    setSavingLovRate(true);
    setLovError(null);
    try {
      await exchangeRateService.upsertDocumentRate(row.documentType, pairId, {
        documentNumber: `${row.documentType} (${fromKey}→${toKey})`,
        fromCurrency: fromKey,
        toCurrency: toKey,
        exchangeRate: parsedRate,
      });
      setDraftEdits((prev) => {
        const next = { ...prev };
        delete next[row.documentType];
        return next;
      });
      await Promise.all([fetchDocumentTypes(), refreshManualRates()]);
      setEditingLovRateId(null);
      setEditingLovRateValue('');
      setStatusMsg({
        type: 'success',
        text: `Updated manual rate for ${row.label}: 1 ${fromKey} = ${parsedRate} ${toKey}`,
      });
    } catch (err) {
      setLovError(err instanceof Error ? err.message : 'Failed to update exchange rate');
    } finally {
      setSavingLovRate(false);
    }
  };

  const dirtyRows = useMemo(
    () => docTypes.filter((d) => isRowDirty(d)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docTypes, draftEdits]
  );

  const openCopyModal = (sourceType?: ManualDocumentType) => {
    const firstWithRates =
      sourceType || docTypes.find((d) => d.savedRates.length > 0)?.documentType || null;
    if (!firstWithRates) {
      setStatusMsg({
        type: 'info',
        text: 'Save at least one exchange rate in any document type first before copying.',
      });
      return;
    }
    setCopySourceType(firstWithRates);
    setCopyTargetTypes(
      docTypes
        .filter((d) => d.documentType !== firstWithRates)
        .map((d) => d.documentType)
    );
    setCopyConflictMode('OVERWRITE');
  };

  const handleConfirmCopyRates = async () => {
    if (!canEdit || !copySourceType || copyTargetTypes.length === 0 || copySaving) return;
    setCopySaving(true);
    setStatusMsg(null);
    try {
      const res = await exchangeRateService.copyDocumentRates({
        sourceDocumentType: copySourceType,
        targetDocumentTypes: copyTargetTypes,
        mode: copyConflictMode,
      });
      setCopySourceType(null);
      setCopyTargetTypes([]);
      await Promise.all([fetchDocumentTypes(), refreshManualRates()]);
      setStatusMsg({
        type: 'success',
        text: `Copied ${res.copiedCount} exchange rate(s) from ${res.sourceDocumentType} to ${res.targetDocumentTypes.join(', ')}${res.skippedCount > 0 ? ` (${res.skippedCount} existing skipped)` : ''}.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to copy exchange rates',
      });
    } finally {
      setCopySaving(false);
    }
  };

  const handleBulkSave = async () => {
    if (!canEdit || dirtyRows.length === 0 || bulkSaving) return;
    const items: UpsertManualRatePayload[] = [];
    for (const row of dirtyRows) {
      const draft = getDraftForRow(row);
      const parsedRate = Number(draft.exchangeRate);
      if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
        setStatusMsg({
          type: 'error',
          text: `Enter a valid positive exchange rate for ${row.label} before saving all.`,
        });
        return;
      }
      const fromKey = draft.fromCurrency.toUpperCase();
      const toKey = draft.toCurrency.toUpperCase();
      items.push({
        documentType: row.documentType,
        documentId: makePairKey(fromKey, toKey),
        documentNumber: `${row.documentType} (${fromKey}→${toKey})`,
        fromCurrency: fromKey,
        toCurrency: toKey,
        exchangeRate: parsedRate,
      });
    }

    setBulkSaving(true);
    setStatusMsg(null);
    try {
      await exchangeRateService.bulkUpsertDocumentRates(items);
      setDraftEdits({});
      await Promise.all([fetchDocumentTypes(), refreshManualRates()]);
      setStatusMsg({
        type: 'success',
        text: `Saved manual exchange rates for ${items.length} document type(s).`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Bulk save failed',
      });
    } finally {
      setBulkSaving(false);
    }
  };

  const handleApplyToAllDocTypes = async () => {
    if (!canEdit || quickApplying || docTypes.length === 0) return;
    const parsedRate = Number(quickRate);
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setStatusMsg({
        type: 'error',
        text: 'Enter a valid positive exchange rate (e.g. 95) to apply across all document types.',
      });
      return;
    }

    const fromKey = quickFromCurrency.toUpperCase();
    const toKey = quickToCurrency.toUpperCase();
    const pairId = makePairKey(fromKey, toKey);

    const items: UpsertManualRatePayload[] = docTypes.map((row) => ({
      documentType: row.documentType,
      documentId: pairId,
      documentNumber: `${row.documentType} (${fromKey}→${toKey})`,
      fromCurrency: fromKey,
      toCurrency: toKey,
      exchangeRate: parsedRate,
    }));

    setQuickApplying(true);
    setStatusMsg(null);
    try {
      await exchangeRateService.bulkUpsertDocumentRates(items);
      setDraftEdits({});
      await Promise.all([fetchDocumentTypes(), refreshManualRates()]);
      setStatusMsg({
        type: 'success',
        text: `Applied 1 ${fromKey} = ${parsedRate} ${toKey} across all ${items.length} document types (PO, PI, Voucher, PR, RFQ, Quotation, Contract, SO).`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to apply rate to all document types',
      });
    } finally {
      setQuickApplying(false);
    }
  };

  const numericCalcAmount = Number(calcAmount) || 0;
  const calcResult = convert(numericCalcAmount, calcFrom, calcTo);
  const calcRateInfo = getExchangeRate(calcFrom, calcTo);

  return (
    <div className="cs-section-card">
      <div className="cs-section-header">
        <div className="cs-section-header__left">
          <h2>
            <Globe size={18} /> Currency Master &amp; Exchange Rates
          </h2>
          <p>
            Configure the default company currency and choose between automatic live rates or manual exchange rates for document types.
          </p>
        </div>
      </div>

      <div className="cs-section-body cew-root">
        {/* Default Currency Row */}
        <div className="cew-field">
          <label htmlFor="cs-default-currency">Default Company Currency</label>
          <div className="cs-currency-row">
            <CurrencySelector
              id="cs-default-currency"
              value={displayCurrency}
              onChange={onSelectDefaultCurrency}
              size="md"
              disabled={!canEdit}
            />
          </div>
        </div>

        {/* 2-Option Mode Selector */}
        <fieldset className="cew-fieldset" disabled={!canEdit || modeSaving}>
          <legend className="cew-legend">Document Currency Conversion Mode</legend>
          <div className="cew-mode-grid">
            <label
              htmlFor="fx-mode-auto"
              className={`cew-mode-card ${mode === 'AUTO' ? 'cew-mode-card--active' : ''} ${!canEdit ? 'cew-mode-card--disabled' : ''}`}
            >
              <input
                id="fx-mode-auto"
                type="radio"
                name="exchangeRateMode"
                value="AUTO"
                checked={mode === 'AUTO'}
                onChange={() => handleModeChange('AUTO')}
                disabled={!canEdit || modeSaving}
              />
              <div className="cew-mode-card__body">
                <div className="cew-mode-card__title-row">
                  <span className="cew-mode-card__title">1. Auto Exchange Rates for All Documents</span>
                </div>
                <span className="cew-mode-card__desc">
                  Automatically fetches live mid-market exchange rates across all POs, PIs, Vouchers, RFQs, and Contracts.
                </span>
              </div>
            </label>

            <label
              htmlFor="fx-mode-manual"
              className={`cew-mode-card ${mode === 'MANUAL' ? 'cew-mode-card--active' : ''} ${!canEdit ? 'cew-mode-card--disabled' : ''}`}
            >
              <input
                id="fx-mode-manual"
                type="radio"
                name="exchangeRateMode"
                value="MANUAL"
                checked={mode === 'MANUAL'}
                onChange={() => handleModeChange('MANUAL')}
                disabled={!canEdit || modeSaving}
              />
              <div className="cew-mode-card__body">
                <div className="cew-mode-card__title-row">
                  <span className="cew-mode-card__title">2. Manual Exchange Rates (Currency Master)</span>
                  <span className="cew-mode-card__badge cew-mode-card__badge--manual">
                    <SlidersHorizontal size={12} /> Document Types
                  </span>
                </div>
                <span className="cew-mode-card__desc">
                  Flag to list document types (PO, PI, Voucher, PR, RFQ, Quotation, Contract, SO) and manually set exchange rates (e.g. 1 USD = 95 INR) using Currency Master.
                </span>
              </div>
            </label>
          </div>
        </fieldset>

        {statusMsg && (
          <MessageStrip type={statusMsg.type} compact onClose={() => setStatusMsg(null)}>
            {statusMsg.text}
          </MessageStrip>
        )}

        {/* Option 1 Panel: Auto Exchange Rates */}
        {mode === 'AUTO' && (
          <div className="cew-panel">
            {xeError && (
              <MessageStrip type="warning" compact>
                Live exchange rate notice: {xeError}
              </MessageStrip>
            )}

            {/* Quick Live Currency Conversion Preview */}
            <div className="cew-converter-box">
              <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary, #0f172a)' }}>
                Live Currency Conversion Preview (Auto Mode)
              </div>
              <div className="cew-converter-row">
                <div className="cew-field">
                  <label htmlFor="cew-calc-amount">Amount</label>
                  <Input
                    id="cew-calc-amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={calcAmount}
                    onChange={(e) => setCalcAmount(e.target.value)}
                  />
                </div>
                <div className="cew-field">
                  <label htmlFor="cew-calc-from">From Currency</label>
                  <CurrencySelector
                    id="cew-calc-from"
                    value={calcFrom}
                    onChange={setCalcFrom}
                    size="sm"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Swap currencies"
                  onClick={() => {
                    const prevFrom = calcFrom;
                    setCalcFrom(calcTo);
                    setCalcTo(prevFrom);
                  }}
                >
                  <ArrowRightLeft size={14} />
                </Button>
                <div className="cew-field">
                  <label htmlFor="cew-calc-to">To Currency</label>
                  <CurrencySelector
                    id="cew-calc-to"
                    value={calcTo}
                    onChange={setCalcTo}
                    size="sm"
                  />
                </div>
              </div>

              <div className="cew-converter-result">
                <span>
                  <strong>{formatAmount(numericCalcAmount, calcFrom)}</strong> ={' '}
                  <strong>{formatAmount(calcResult, calcTo)}</strong>
                </span>
                <span style={{ fontSize: 13.5, color: 'var(--text-secondary, #64748b)' }}>
                  Rate: 1 {calcFrom} = {calcRateInfo.rate.toFixed(6)} {calcTo}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Option 2 Panel: Manual Exchange Rates per Document Type (Currency Master) */}
        {mode === 'MANUAL' && (
          <div className="cew-panel">
            <div className="cew-panel__header">
              <div className="cew-panel__title-group">
                <div className="cew-panel__title">
                  <SlidersHorizontal size={16} />
                  Manual Exchange Rates by Document Type (Currency Master)
                </div>
                <div className="cew-panel__subtitle">
                  Set manual exchange rates (e.g. <strong>1 USD = 95 INR</strong>) using Currency Master. Each rule applies to <strong>all documents</strong> of that type.
                </div>
              </div>

              <div className="cew-toolbar__actions">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openCopyModal()}
                  disabled={!canEdit || docsLoading || !docTypes.some((d) => d.savedRates.length > 0)}
                >
                  <Copy size={14} />
                  Copy Rates Between Documents
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={fetchDocumentTypes}
                  disabled={docsLoading}
                >
                  <RefreshCw size={14} className={docsLoading ? 'animate-spin' : ''} />
                  Refresh
                </Button>
                {dirtyRows.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleBulkSave}
                    disabled={!canEdit || bulkSaving}
                  >
                    <Save size={14} />
                    {bulkSaving ? 'Saving All…' : `Save All (${dirtyRows.length})`}
                  </Button>
                )}
              </div>
            </div>

            {/* Quick Apply to All Document Types */}
            <div className="cew-converter-box">
              <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary, #0f172a)' }}>
                Quick Set for All Document Types (e.g. 1 USD = 95 INR)
              </div>
              <div className="cew-quick-pair-row">
                <div className="cew-field">
                  <label htmlFor="cew-quick-from">From Currency (1 Unit)</label>
                  <CurrencySelector
                    id="cew-quick-from"
                    value={quickFromCurrency}
                    onChange={(code) => {
                      setQuickFromCurrency(code);
                      if (code.toUpperCase() === quickToCurrency.toUpperCase()) {
                        setQuickRate('1');
                      }
                    }}
                    size="sm"
                    disabled={!canEdit}
                  />
                </div>

                <span className="cew-eq-sign" aria-hidden="true">=</span>

                <div className="cew-field">
                  <label htmlFor="cew-quick-rate">Manual Exchange Rate</label>
                  <Input
                    id="cew-quick-rate"
                    type="number"
                    min="0.000001"
                    step="0.000001"
                    placeholder="e.g. 95"
                    value={quickRate}
                    onChange={(e) => setQuickRate(e.target.value)}
                    disabled={!canEdit}
                  />
                </div>

                <div className="cew-field">
                  <label htmlFor="cew-quick-to">To Currency</label>
                  <CurrencySelector
                    id="cew-quick-to"
                    value={quickToCurrency}
                    onChange={(code) => {
                      setQuickToCurrency(code);
                      if (code.toUpperCase() === quickFromCurrency.toUpperCase()) {
                        setQuickRate('1');
                      }
                    }}
                    size="sm"
                    disabled={!canEdit}
                  />
                </div>

                <Button
                  type="button"
                  size="sm"
                  onClick={handleApplyToAllDocTypes}
                  disabled={!canEdit || quickApplying || !quickRate}
                >
                  <CheckCheck size={14} />
                  {quickApplying ? 'Applying…' : 'Apply to All Document Types'}
                </Button>
              </div>
            </div>

            {/* Responsive Document Types Table */}
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="manual-fx-table-caption"
              className="cew-table-wrapper"
            >
              <table className="cew-table">
                <caption id="manual-fx-table-caption" className="sr-only">
                  Manual exchange rates per document type using Currency Master
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Document Type</th>
                    <th scope="col">Manual Conversion Rule (1 From = Rate To)</th>
                    <th scope="col">Active Saved Rates</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {docsLoading ? (
                    <tr>
                      <td colSpan={4} className="cew-empty">
                        Loading document types…
                      </td>
                    </tr>
                  ) : (
                    docTypes.map((row) => {
                      const draft = getDraftForRow(row);
                      const dirty = isRowDirty(row);
                      const isSaving = savingType === row.documentType;

                      return (
                        <tr key={row.documentType} className={dirty ? 'cew-row--dirty' : ''}>
                          <th scope="row">
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                              <span className={`cew-doc-type cew-doc-type--${row.documentType}`}>
                                {row.documentType}
                              </span>
                              <span>{row.label}</span>
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--text-secondary, #64748b)', fontWeight: 400, marginTop: 3 }}>
                              {row.description}
                            </div>
                          </th>

                          <td data-label="Conversion Rule">
                            <div className="cew-pair-cell">
                              <span className="cew-rate-unit">1</span>
                              <div className="cew-pair-select">
                                <CurrencySelector
                                  value={draft.fromCurrency}
                                  onChange={(code) => updateRowDraft(row, { fromCurrency: code })}
                                  size="sm"
                                  disabled={!canEdit || isSaving}
                                />
                              </div>
                              <span className="cew-rate-unit">=</span>
                              <input
                                type="number"
                                min="0.000001"
                                step="0.000001"
                                aria-label={`Exchange rate for ${row.label}`}
                                className="cew-rate-input"
                                placeholder="e.g. 95"
                                value={draft.exchangeRate}
                                onChange={(e) => updateRowDraft(row, { exchangeRate: e.target.value })}
                                disabled={!canEdit || isSaving}
                              />
                              <div className="cew-pair-select">
                                <CurrencySelector
                                  value={draft.toCurrency}
                                  onChange={(code) => updateRowDraft(row, { toCurrency: code })}
                                  size="sm"
                                  disabled={!canEdit || isSaving}
                                />
                              </div>
                              <button
                                type="button"
                                className="cew-xe-prefill-btn"
                                title={`Pre-fill live ${draft.fromCurrency} → ${draft.toCurrency} rate`}
                                onClick={() => handlePrefillXeRate(row)}
                                disabled={!canEdit || isSaving}
                              >
                                XE Ref
                              </button>
                            </div>
                          </td>

                          <td data-label="Active Saved Rates">
                            {row.savedRates.length === 0 ? (
                              <span style={{ fontSize: 13.5, color: 'var(--text-secondary, #64748b)' }}>
                                Not set yet
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="cew-lov-trigger"
                                onClick={() => {
                                  setLovDocType(row.documentType);
                                  setLovSearch('');
                                }}
                                title={`View all ${row.savedRates.length} saved rate(s) for ${row.label}`}
                              >
                                <List size={14} />
                                <span>
                                  {row.savedRates.length === 1
                                    ? `1 ${row.savedRates[0].fromCurrency} = ${row.savedRates[0].exchangeRate} ${row.savedRates[0].toCurrency}`
                                    : `${row.savedRates.length} Saved Rates (View LOV)`}
                                </span>
                              </button>
                            )}
                          </td>

                          <td data-label="Action">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <Button
                                type="button"
                                size="sm"
                                variant={dirty ? 'default' : 'outline'}
                                onClick={() => handleSaveRow(row)}
                                disabled={!canEdit || isSaving || !draft.exchangeRate}
                              >
                                <Save size={14} />
                                {isSaving ? 'Saving…' : 'Save'}
                              </Button>
                              {row.savedRates.length > 0 && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  title={`Copy ${row.label} rates to other document types`}
                                  onClick={() => openCopyModal(row.documentType)}
                                  disabled={!canEdit || isSaving}
                                >
                                  <Copy size={13} />
                                  Copy
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Active Saved Rates LOV Modal */}
      {(() => {
        const activeLovRow = lovDocType
          ? docTypes.find((d) => d.documentType === lovDocType) || null
          : null;
        const lovQuery = lovSearch.trim().toLowerCase();
        const lovRates = activeLovRow
          ? activeLovRow.savedRates.filter(
              (sr) =>
                !lovQuery ||
                sr.fromCurrency.toLowerCase().includes(lovQuery) ||
                sr.toCurrency.toLowerCase().includes(lovQuery) ||
                String(sr.exchangeRate).includes(lovQuery)
            )
          : [];

        return (
          <Dialog
            open={Boolean(activeLovRow)}
            onOpenChange={(open) => {
              if (!open) {
                setLovDocType(null);
                setLovSearch('');
                setEditingLovRateId(null);
                setEditingLovRateValue('');
                setLovError(null);
              }
            }}
          >
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {activeLovRow && (
                    <span className={`cew-doc-type cew-doc-type--${activeLovRow.documentType}`}>
                      {activeLovRow.documentType}
                    </span>
                  )}
                  <span>{activeLovRow?.label} — Saved Exchange Rates (LOV)</span>
                </DialogTitle>
                <DialogDescription>
                  All manual currency conversion rules active for {activeLovRow?.label}. Select a rate to edit or remove it.
                </DialogDescription>
              </DialogHeader>

              <div className="cew-lov-body">
                {lovError && (
                  <MessageStrip type="error" compact onClose={() => setLovError(null)}>
                    {lovError}
                  </MessageStrip>
                )}

                <div className="cew-search-box" style={{ maxWidth: '100%' }}>
                  <Search size={15} />
                  <input
                    type="search"
                    aria-label="Search saved currency pairs"
                    placeholder="Search currency code or rate (e.g. USD, INR, KES)..."
                    value={lovSearch}
                    onChange={(e) => setLovSearch(e.target.value)}
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                </div>

                <div className="cew-lov-table-wrap">
                  <table className="cew-table">
                    <thead>
                      <tr>
                        <th scope="col">From</th>
                        <th scope="col">To</th>
                        <th scope="col">Conversion Rate</th>
                        <th scope="col">Updated</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lovRates.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="cew-empty">
                            No saved exchange rates match this search.
                          </td>
                        </tr>
                      ) : (
                        lovRates.map((sr) => {
                          const isEditingThis = editingLovRateId === sr.id;
                          return (
                            <tr key={sr.id}>
                              <th scope="row">{sr.fromCurrency}</th>
                              <td>{sr.toCurrency}</td>
                              <td style={{ fontWeight: 700 }}>
                                {isEditingThis ? (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <span style={{ whiteSpace: 'nowrap' }}>1 {sr.fromCurrency} =</span>
                                    <Input
                                      type="number"
                                      step="any"
                                      min="0.000001"
                                      aria-label={`Exchange rate for ${sr.fromCurrency} to ${sr.toCurrency}`}
                                      value={editingLovRateValue}
                                      onChange={(e) => setEditingLovRateValue(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' && activeLovRow) {
                                          e.preventDefault();
                                          handleSaveLovInlineRate(activeLovRow, sr);
                                        } else if (e.key === 'Escape') {
                                          setEditingLovRateId(null);
                                          setEditingLovRateValue('');
                                          setLovError(null);
                                        }
                                      }}
                                      disabled={savingLovRate}
                                      style={{ width: 110, height: 32 }}
                                      autoFocus
                                    />
                                    <span style={{ whiteSpace: 'nowrap' }}>{sr.toCurrency}</span>
                                  </div>
                                ) : (
                                  <>1 {sr.fromCurrency} = {sr.exchangeRate} {sr.toCurrency}</>
                                )}
                              </td>
                              <td style={{ fontSize: 13, color: 'var(--text-secondary, #64748b)' }}>
                                {sr.updatedAt ? new Date(sr.updatedAt).toLocaleDateString() : '—'}
                              </td>
                              <td>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  {isEditingThis ? (
                                    <>
                                      <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => activeLovRow && handleSaveLovInlineRate(activeLovRow, sr)}
                                        disabled={savingLovRate}
                                      >
                                        <Save size={13} />
                                        {savingLovRate ? 'Saving…' : 'Save'}
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => {
                                          setEditingLovRateId(null);
                                          setEditingLovRateValue('');
                                          setLovError(null);
                                        }}
                                        disabled={savingLovRate}
                                      >
                                        Cancel
                                      </Button>
                                    </>
                                  ) : (
                                    <>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => {
                                          setEditingLovRateId(sr.id);
                                          setEditingLovRateValue(String(sr.exchangeRate));
                                          setLovError(null);
                                        }}
                                        disabled={!canEdit || savingLovRate}
                                      >
                                        <Edit3 size={13} />
                                        Edit
                                      </Button>
                                      {canEdit && activeLovRow && (
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="ghost"
                                          aria-label={`Delete ${sr.fromCurrency} to ${sr.toCurrency} rate`}
                                          onClick={() =>
                                            handleDeleteSavedRate(
                                              activeLovRow.documentType,
                                              sr.documentId,
                                              `${sr.fromCurrency}→${sr.toCurrency}`,
                                              activeLovRow.label
                                            )
                                          }
                                          disabled={savingType === activeLovRow.documentType || savingLovRate}
                                        >
                                          <Trash2 size={14} />
                                        </Button>
                                      )}
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <DialogFooter>
                <span style={{ marginRight: 'auto', fontSize: 13, color: 'var(--text-secondary, #64748b)', alignSelf: 'center' }}>
                  Total: {activeLovRow?.savedRates.length || 0} saved rate(s)
                </span>
                {canEdit && activeLovRow && activeLovRow.savedRates.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const src = activeLovRow.documentType;
                      setLovDocType(null);
                      openCopyModal(src);
                    }}
                  >
                    <Copy size={14} />
                    Copy to Other Document Types
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={() => setLovDocType(null)}>
                  Close
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}

      {/* Copy Exchange Rates Modal */}
      {(() => {
        const sourceRow = copySourceType
          ? docTypes.find((d) => d.documentType === copySourceType) || null
          : null;
        const availableTargets = docTypes.filter((d) => d.documentType !== copySourceType);
        const allTargetsSelected =
          availableTargets.length > 0 &&
          availableTargets.every((t) => copyTargetTypes.includes(t.documentType));

        return (
          <Dialog
            open={Boolean(copySourceType)}
            onOpenChange={(open) => {
              if (!open && !copySaving) {
                setCopySourceType(null);
                setCopyTargetTypes([]);
              }
            }}
          >
            <DialogContent className="max-w-xl">
              <DialogHeader>
                <DialogTitle style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Copy size={18} />
                  <span>Copy Exchange Rates Between Document Types</span>
                </DialogTitle>
                <DialogDescription>
                  Copy all saved manual currency rates as-is from one document type to one or more target document types.
                </DialogDescription>
              </DialogHeader>

              <div className="cew-copy-body">
                <div className="cew-field">
                  <label htmlFor="cew-copy-source">Source Document Type (Copy From)</label>
                  <select
                    id="cew-copy-source"
                    className="cew-native-select"
                    value={copySourceType || ''}
                    onChange={(e) => {
                      const nextSrc = e.target.value as ManualDocumentType;
                      setCopySourceType(nextSrc);
                      setCopyTargetTypes((prev) => prev.filter((t) => t !== nextSrc));
                    }}
                    disabled={copySaving}
                  >
                    {docTypes
                      .filter((d) => d.savedRates.length > 0)
                      .map((d) => (
                        <option key={d.documentType} value={d.documentType}>
                          {d.label} ({d.savedRates.length} rate{d.savedRates.length === 1 ? '' : 's'})
                        </option>
                      ))}
                  </select>
                </div>

                {sourceRow && sourceRow.savedRates.length > 0 && (
                  <div className="cew-copy-preview">
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary, #64748b)', marginBottom: 6 }}>
                      RATES TO BE COPIED ({sourceRow.savedRates.length})
                    </div>
                    <div className="cew-saved-pills">
                      {sourceRow.savedRates.map((sr) => (
                        <span key={sr.id} className="cew-saved-pill">
                          1 {sr.fromCurrency} = {sr.exchangeRate} {sr.toCurrency}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="cew-field">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <label>Target Document Types (Copy To)</label>
                    <button
                      type="button"
                      className="cew-link-btn"
                      onClick={() =>
                        setCopyTargetTypes(
                          allTargetsSelected ? [] : availableTargets.map((t) => t.documentType)
                        )
                      }
                      disabled={copySaving}
                    >
                      {allTargetsSelected ? 'Deselect All' : 'Select All'}
                    </button>
                  </div>

                  <div className="cew-copy-targets-grid">
                    {availableTargets.map((t) => {
                      const checked = copyTargetTypes.includes(t.documentType);
                      return (
                        <label
                          key={t.documentType}
                          className={`cew-copy-target-item ${checked ? 'cew-copy-target-item--checked' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={copySaving}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setCopyTargetTypes((prev) => [...prev, t.documentType]);
                              } else {
                                setCopyTargetTypes((prev) => prev.filter((x) => x !== t.documentType));
                              }
                            }}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span className={`cew-doc-type cew-doc-type--${t.documentType}`}>{t.documentType}</span>
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.label}</span>
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-secondary, #64748b)', marginTop: 2 }}>
                              {t.savedRates.length > 0 ? `${t.savedRates.length} existing rate(s)` : 'No rates set yet'}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <fieldset className="cew-fieldset" disabled={copySaving}>
                  <legend className="cew-legend" style={{ marginBottom: 6 }}>If Target Already Has a Rate for the Same Currency Pair</legend>
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13.5, cursor: 'pointer' }}>
                      <input
                        type="radio"
                        name="copyConflictMode"
                        checked={copyConflictMode === 'OVERWRITE'}
                        onChange={() => setCopyConflictMode('OVERWRITE')}
                      />
                      <span>Overwrite existing rates</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13.5, cursor: 'pointer' }}>
                      <input
                        type="radio"
                        name="copyConflictMode"
                        checked={copyConflictMode === 'SKIP_EXISTING'}
                        onChange={() => setCopyConflictMode('SKIP_EXISTING')}
                      />
                      <span>Skip if already exists</span>
                    </label>
                  </div>
                </fieldset>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setCopySourceType(null);
                    setCopyTargetTypes([]);
                  }}
                  disabled={copySaving}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleConfirmCopyRates}
                  disabled={!canEdit || copySaving || !copySourceType || copyTargetTypes.length === 0}
                >
                  <Copy size={14} />
                  {copySaving
                    ? 'Copying…'
                    : `Copy Rates to ${copyTargetTypes.length} Document Type${copyTargetTypes.length === 1 ? '' : 's'}`}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}
    </div>
  );
}
