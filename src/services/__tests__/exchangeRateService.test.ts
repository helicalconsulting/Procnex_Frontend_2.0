import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockApiRequest = vi.fn();

vi.mock('../../api/client', () => ({
  apiRequest: mockApiRequest,
}));

const { exchangeRateService } = await import('../exchangeRateService');

describe('exchangeRateService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches live rates and supports forceRefresh', async () => {
    mockApiRequest.mockResolvedValue({ base: 'USD', rates: { KES: 130 }, source: 'xe.com' });
    await exchangeRateService.getExchangeRates(false);
    expect(mockApiRequest).toHaveBeenCalledWith('/exchange-rates', { cacheTtlMs: 60000 });

    await exchangeRateService.getExchangeRates(true);
    expect(mockApiRequest).toHaveBeenCalledWith('/exchange-rates?refresh=true', { cacheTtlMs: 0 });
  });

  it('syncs XE.com rates with credentials', async () => {
    mockApiRequest.mockResolvedValue({ source: 'xe.com', rates: { KES: 130.5 } });
    await exchangeRateService.syncXeRates({ xeApiKey: 'xecd_prod_test', saveCredentials: true });
    expect(mockApiRequest).toHaveBeenCalledWith('/exchange-rates/xe/sync', {
      method: 'POST',
      body: JSON.stringify({ xeApiKey: 'xecd_prod_test', saveCredentials: true }),
    });
  });

  it('lists documents and saves single + bulk manual rates', async () => {
    mockApiRequest.mockResolvedValue({ documents: [], counts: {}, defaultCurrency: 'KES', exchangeRateMode: 'MANUAL' });
    await exchangeRateService.listManualRateDocuments({ documentType: 'PO', search: 'PO-001' });
    expect(mockApiRequest).toHaveBeenCalledWith('/exchange-rates/documents?documentType=PO&search=PO-001', { cacheTtlMs: 0 });

    await exchangeRateService.upsertDocumentRate('PO', 'po-1', {
      documentNumber: 'PO-001',
      fromCurrency: 'USD',
      toCurrency: 'KES',
      exchangeRate: 131.5,
    });
    expect(mockApiRequest).toHaveBeenCalledWith('/exchange-rates/documents/PO/po-1', {
      method: 'PUT',
      body: JSON.stringify({
        documentNumber: 'PO-001',
        fromCurrency: 'USD',
        toCurrency: 'KES',
        exchangeRate: 131.5,
      }),
    });

    await exchangeRateService.bulkUpsertDocumentRates([
      { documentType: 'PI', documentId: 'inv-1', documentNumber: 'INV-1', fromCurrency: 'EUR', toCurrency: 'KES', exchangeRate: 142 },
    ]);
    expect(mockApiRequest).toHaveBeenCalledWith('/exchange-rates/documents/bulk', {
      method: 'PUT',
      body: JSON.stringify({
        items: [
          { documentType: 'PI', documentId: 'inv-1', documentNumber: 'INV-1', fromCurrency: 'EUR', toCurrency: 'KES', exchangeRate: 142 },
        ],
      }),
    });

    await exchangeRateService.copyDocumentRates({
      sourceDocumentType: 'PO',
      targetDocumentTypes: ['PI', 'VOUCHER'],
      mode: 'SKIP_EXISTING',
    });
    expect(mockApiRequest).toHaveBeenCalledWith('/exchange-rates/documents/copy', {
      method: 'POST',
      body: JSON.stringify({
        sourceDocumentType: 'PO',
        targetDocumentTypes: ['PI', 'VOUCHER'],
        mode: 'SKIP_EXISTING',
      }),
    });
  });
});
