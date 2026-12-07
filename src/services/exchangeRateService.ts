// ============================================================
// services/exchangeRateService.ts
// Client service for XE.com live exchange rates & Currency Master
// manual document-type exchange rate management.
// ============================================================
import { apiRequest } from '../api/client';

export type ExchangeRateMode = 'AUTO' | 'MANUAL';

export type ManualDocumentType =
  | 'PO'
  | 'PI'
  | 'VOUCHER'
  | 'PR'
  | 'RFQ'
  | 'QUOTATION'
  | 'CONTRACT'
  | 'SO';

export interface LiveExchangeRateData {
  base: string;
  date: string;
  rates: Record<string, number>;
  source?: 'xe.com' | 'open.er-api.com' | 'frankfurter.dev';
  xeConfigured?: boolean;
  xeError?: string | null;
  mode?: ExchangeRateMode;
  defaultCurrency?: string;
  xeLastSyncedAt?: string | null;
}

export interface DocumentExchangeRateRecord {
  id: string;
  companyCode: string;
  documentType: ManualDocumentType;
  documentId: string;
  documentNumber: string;
  fromCurrency: string;
  toCurrency: string;
  exchangeRate: number;
  notes?: string | null;
  updatedByName?: string | null;
  updatedAt: string;
}

export interface SavedDocumentTypeRate {
  id: string;
  documentId: string;
  fromCurrency: string;
  toCurrency: string;
  exchangeRate: number;
  updatedAt: string;
  updatedByName: string | null;
}

export interface ManualRateDocumentTypeRow {
  documentType: ManualDocumentType;
  label: string;
  description: string;
  selectedCurrency: string;
  targetCurrency: string;
  exchangeRate: number | null;
  updatedAt: string | null;
  updatedByName: string | null;
  savedRates: SavedDocumentTypeRate[];
}

export interface ManualDocumentsResponse {
  documents: ManualRateDocumentTypeRow[];
  defaultCurrency: string;
  exchangeRateMode: ExchangeRateMode;
}

export interface UpsertManualRatePayload {
  documentType: ManualDocumentType;
  documentId: string;
  documentNumber: string;
  fromCurrency: string;
  toCurrency: string;
  exchangeRate: number;
  notes?: string | null;
}

export const exchangeRateService = {
  async getExchangeRates(forceRefresh = false): Promise<LiveExchangeRateData> {
    const query = forceRefresh ? '?refresh=true' : '';
    return apiRequest<LiveExchangeRateData>(`/exchange-rates${query}`, {
      cacheTtlMs: forceRefresh ? 0 : 60000,
    });
  },

  async syncXeRates(payload?: {
    xeApiKey?: string;
    xeAccountId?: string;
    saveCredentials?: boolean;
  }): Promise<LiveExchangeRateData> {
    return apiRequest<LiveExchangeRateData>('/exchange-rates/xe/sync', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  },

  async convertAmount(params: {
    amount: number;
    from: string;
    to: string;
    documentType?: string;
    documentId?: string;
  }): Promise<{
    amount: number;
    from: string;
    to: string;
    exchangeRate: number;
    convertedAmount: number;
    source: string;
    mode: ExchangeRateMode;
  }> {
    const qs = new URLSearchParams({
      amount: String(params.amount),
      from: params.from,
      to: params.to,
    });
    if (params.documentType) qs.set('documentType', params.documentType);
    if (params.documentId) qs.set('documentId', params.documentId);
    return apiRequest(`/exchange-rates/convert?${qs.toString()}`, { cacheTtlMs: 0 });
  },

  async getSavedManualRates(): Promise<{
    mode: ExchangeRateMode;
    defaultCurrency: string;
    rates: DocumentExchangeRateRecord[];
  }> {
    return apiRequest('/exchange-rates/manual-rates', { cacheTtlMs: 0 });
  },

  async listManualRateDocuments(params?: {
    documentType?: string;
    search?: string;
  }): Promise<ManualDocumentsResponse> {
    const qs = new URLSearchParams();
    if (params?.documentType) qs.set('documentType', params.documentType);
    if (params?.search) qs.set('search', params.search);
    const q = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<ManualDocumentsResponse>(`/exchange-rates/documents${q}`, { cacheTtlMs: 0 });
  },

  async upsertDocumentRate(
    documentType: ManualDocumentType,
    documentId: string,
    payload: Omit<UpsertManualRatePayload, 'documentType' | 'documentId'>
  ): Promise<{ rate: DocumentExchangeRateRecord }> {
    return apiRequest(
      `/exchange-rates/documents/${encodeURIComponent(documentType)}/${encodeURIComponent(documentId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  },

  async bulkUpsertDocumentRates(
    items: UpsertManualRatePayload[]
  ): Promise<{ rates: DocumentExchangeRateRecord[]; count: number }> {
    return apiRequest('/exchange-rates/documents/bulk', {
      method: 'PUT',
      body: JSON.stringify({ items }),
    });
  },

  async deleteDocumentRate(documentType: ManualDocumentType, documentId: string): Promise<void> {
    await apiRequest(
      `/exchange-rates/documents/${encodeURIComponent(documentType)}/${encodeURIComponent(documentId)}`,
      { method: 'DELETE' }
    );
  },

  async copyDocumentRates(payload: {
    sourceDocumentType: ManualDocumentType;
    targetDocumentTypes: ManualDocumentType[];
    mode?: 'OVERWRITE' | 'SKIP_EXISTING';
  }): Promise<{
    sourceDocumentType: ManualDocumentType;
    targetDocumentTypes: ManualDocumentType[];
    copiedCount: number;
    skippedCount: number;
    mode: 'OVERWRITE' | 'SKIP_EXISTING';
  }> {
    return apiRequest('/exchange-rates/documents/copy', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
