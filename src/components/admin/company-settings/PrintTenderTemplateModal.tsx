import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { useBranding } from '../../../context/BrandingContext';
import { printElementInIframe } from '../../../utils/pdfDownload';
import type { EvalCategory } from '../../../types/rfqEvaluation';
import procnexLogo from '../../../assets/procnex.png';

export interface PrintableTenderLineItem {
  itemCode?: string;
  name: string;
  description?: string;
  quantity: number;
  unit: string;
  expectedDate?: string;
  unitPrice?: number;
  lineTotal?: number;
}

export interface PrintableTenderData {
  name: string;
  businessRequirements?: string | null;
  evaluationCategories: EvalCategory[];
  sourceFileName?: string | null;
  isDefault?: boolean;
  updatedAt?: string;
  rfqNumber?: string;
  status?: string;
  department?: string;
  buyerCompany?: string;
  deadline?: string;
  createdAt?: string;
  items?: PrintableTenderLineItem[];
  customFields?: Array<{ fieldName: string; fieldType?: string; required?: boolean; weightage?: number }>;
  bidSecuritySummary?: string[];
  vendorResponses?: Record<string, string>;
  commercialQuote?: {
    currency: string;
    totalPrice: number;
    vendorQuotationNumber?: string;
    leadTimeDays?: string;
    paymentTerms?: string;
    notes?: string;
  };
}

interface PrintTenderTemplateModalProps {
  open: boolean;
  onClose: () => void;
  data: PrintableTenderData | null;
}

export const PrintTenderTemplateModal: React.FC<PrintTenderTemplateModalProps> = ({
  open,
  onClose,
  data,
}) => {
  const docRef = useRef<HTMLDivElement>(null);
  const {
    companyName,
    companyPhone,
    companyEmail,
    companyWebsite,
    companyAddress,
    companyCity,
    companyState,
    companyCountry,
    logoUrl,
    primaryColor,
    profile,
  } = useBranding();

  if (!open || !data) return null;

  const brandColor = primaryColor || '#0a6ed1';
  const resolvedLogo = logoUrl || procnexLogo;
  const companyCode = (profile as any)?.companyCode || '';
  const locationParts = [companyAddress, companyCity, companyState, companyCountry]
    .map((v) => (v || '').trim())
    .filter(Boolean);
  const contactParts = [companyPhone, companyEmail, companyWebsite]
    .map((v) => (v || '').trim())
    .filter(Boolean);

  const enabledCategories = (data.evaluationCategories || []).filter((c) => c.enabled !== false);
  const totalScoringWeight = enabledCategories.reduce((sum, c) => {
    if (c.name.trim().toLowerCase() === 'business requirements') return sum;
    return sum + (Number(c.weightage) || 0);
  }, 0);
  const totalParams = enabledCategories.reduce(
    (sum, c) => sum + (c.subParameters || []).filter((sp) => sp.enabled !== false).length,
    0
  );

  const handlePrint = () => {
    if (!docRef.current) return;
    const safeTitle = (data.name || 'Tender-Document').replace(/[^a-zA-Z0-9_-]+/g, '_');
    printElementInIframe(docRef.current, `${safeTitle}_Tender_Document`);
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 940,
          maxHeight: '90dvh',
          display: 'flex',
          flexDirection: 'column',
          background: '#ffffff',
          borderRadius: 14,
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.28)',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Modal Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 20px',
            borderBottom: '1px solid #e2e8f0',
            background: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Printer size={18} style={{ color: brandColor }} />
            <strong style={{ fontSize: 15, color: '#0f172a' }}>
              Tender Document Print Preview
            </strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={handlePrint}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 16px',
                borderRadius: 8,
                border: 'none',
                background: brandColor,
                color: '#ffffff',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Printer size={14} />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close print preview"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 34,
                height: 34,
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                background: '#ffffff',
                color: '#475569',
                cursor: 'pointer',
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Scrollable Printable Document Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 24, background: '#f1f5f9' }}>
          <div
            ref={docRef}
            style={{
              maxWidth: 820,
              margin: '0 auto',
              background: '#ffffff',
              padding: '32px 36px',
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              color: '#0f172a',
              fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
            }}
          >
            {/* Multi-tenant Branded Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 20,
                paddingBottom: 18,
                borderBottom: `2.5px solid ${brandColor}`,
                marginBottom: 20,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                <img
                  src={resolvedLogo}
                  alt={companyName}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = procnexLogo;
                  }}
                  style={{
                    height: 54,
                    width: 'auto',
                    maxWidth: 160,
                    objectFit: 'contain',
                    borderRadius: 6,
                  }}
                />
                <div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#0f172a' }}>
                    {companyName}
                    {companyCode ? (
                      <span style={{ fontSize: 12, fontWeight: 600, color: '#64748b', marginLeft: 8 }}>
                        ({companyCode})
                      </span>
                    ) : null}
                  </div>
                  {locationParts.length > 0 && (
                    <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
                      {locationParts.join(', ')}
                    </div>
                  )}
                  {contactParts.length > 0 && (
                    <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
                      {contactParts.join('  •  ')}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div
                  style={{
                    display: 'inline-block',
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: `${brandColor}18`,
                    color: brandColor,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                  }}
                >
                  {data.rfqNumber ? `Tender RFQ · ${data.rfqNumber}` : 'Tender Evaluation Matrix'}
                </div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 6 }}>
                  {data.deadline
                    ? `Closing Date: ${new Date(data.deadline).toLocaleDateString()}`
                    : `Generated: ${new Date().toLocaleDateString()}`}
                </div>
                {data.status && (
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#334155', marginTop: 2 }}>
                    Status: {data.status}
                  </div>
                )}
                {data.isDefault && (
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#107e3e', marginTop: 2 }}>
                    Default Company Template
                  </div>
                )}
              </div>
            </div>

            {/* Template Title & Metadata */}
            <div style={{ marginBottom: 20 }}>
              <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px', color: '#0f172a' }}>
                {data.name || 'Untitled Tender Template'}
              </h1>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, color: '#475569' }}>
                {data.rfqNumber && (
                  <span>
                    <strong>RFQ #:</strong> {data.rfqNumber}
                  </span>
                )}
                {data.department && data.department !== '—' && (
                  <span>
                    <strong>Department:</strong> {data.department}
                  </span>
                )}
                {data.createdAt && (
                  <span>
                    <strong>Issued:</strong> {new Date(data.createdAt).toLocaleDateString()}
                  </span>
                )}
                <span>
                  <strong>Categories:</strong> {enabledCategories.length}
                </span>
                <span>
                  <strong>Total Parameters:</strong> {totalParams}
                </span>
                {data.sourceFileName && (
                  <span>
                    <strong>Source Document:</strong> {data.sourceFileName}
                  </span>
                )}
              </div>
            </div>

            {/* Bid Security / Bond Requirements (when present on Tender RFQ) */}
            {Array.isArray(data.bidSecuritySummary) && data.bidSecuritySummary.length > 0 && (
              <div
                style={{
                  marginBottom: 18,
                  padding: '10px 14px',
                  borderRadius: 8,
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: '#92400e', marginBottom: 4 }}>
                  Bid Security / Bid Bond Requirements
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: '#78350f' }}>
                  {data.bidSecuritySummary.map((line, idx) => (
                    <li key={idx}>{line}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Line Items / BOQ (when present on Tender RFQ) */}
            {Array.isArray(data.items) && data.items.length > 0 && (() => {
              const showPrices = data.items.some((it) => it.unitPrice != null && it.unitPrice > 0);
              const curr = data.commercialQuote?.currency || '';
              return (
              <div
                style={{
                  marginBottom: 22,
                  border: '1px solid #cbd5e1',
                  borderRadius: 8,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    padding: '10px 14px',
                    background: '#f1f5f9',
                    borderBottom: '1px solid #cbd5e1',
                    fontSize: 13.5,
                    fontWeight: 700,
                    color: '#0f172a',
                  }}
                >
                  Requested Items / Bill of Quantities ({data.items.length})
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                      <th style={{ textAlign: 'left', padding: '7px 10px', width: 38, color: '#475569' }}>#</th>
                      <th style={{ textAlign: 'left', padding: '7px 10px', color: '#475569' }}>Item / Deliverable</th>
                      <th style={{ textAlign: 'right', padding: '7px 10px', width: 70, color: '#475569' }}>Qty</th>
                      <th style={{ textAlign: 'left', padding: '7px 10px', width: 70, color: '#475569' }}>UOM</th>
                      {showPrices ? (
                        <>
                          <th style={{ textAlign: 'right', padding: '7px 10px', width: 105, color: '#475569' }}>
                            Unit Price {curr ? `(${curr})` : ''}
                          </th>
                          <th style={{ textAlign: 'right', padding: '7px 10px', width: 110, color: '#475569' }}>
                            Line Total {curr ? `(${curr})` : ''}
                          </th>
                        </>
                      ) : (
                        <th style={{ textAlign: 'left', padding: '7px 10px', width: 110, color: '#475569' }}>Expected Date</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((item, idx) => (
                      <tr
                        key={idx}
                        style={{ borderBottom: idx === data.items!.length - 1 ? 'none' : '1px solid #f1f5f9' }}
                      >
                        <td style={{ padding: '8px 10px', color: '#64748b', verticalAlign: 'top' }}>{idx + 1}</td>
                        <td style={{ padding: '8px 10px', verticalAlign: 'top' }}>
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>
                            {item.itemCode ? `${item.itemCode} — ` : ''}
                            {item.name}
                          </div>
                          {item.description && (
                            <div style={{ fontSize: 11.5, color: '#475569', marginTop: 2 }}>{item.description}</div>
                          )}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600, verticalAlign: 'top' }}>
                          {item.quantity}
                        </td>
                        <td style={{ padding: '8px 10px', verticalAlign: 'top' }}>{item.unit}</td>
                        {showPrices ? (
                          <>
                            <td style={{ padding: '8px 10px', textAlign: 'right', verticalAlign: 'top' }}>
                              {(item.unitPrice ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, verticalAlign: 'top' }}>
                              {(item.lineTotal ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </>
                        ) : (
                          <td style={{ padding: '8px 10px', verticalAlign: 'top', color: '#475569' }}>
                            {item.expectedDate ? new Date(item.expectedDate).toLocaleDateString() : '—'}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              );
            })()}

            {/* Vendor Commercial Summary (when filled) */}
            {data.commercialQuote && (
              data.commercialQuote.totalPrice > 0 ||
              data.commercialQuote.vendorQuotationNumber ||
              data.commercialQuote.leadTimeDays ||
              data.commercialQuote.paymentTerms ||
              data.commercialQuote.notes
            ) && (
              <div
                style={{
                  marginBottom: 20,
                  padding: '12px 14px',
                  borderRadius: 8,
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: brandColor, marginBottom: 6 }}>
                  Commercial Quote Details
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 12.5, color: '#0f172a' }}>
                  <span>
                    <strong>Total Quote:</strong> {data.commercialQuote.currency}{' '}
                    {data.commercialQuote.totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  {data.commercialQuote.vendorQuotationNumber && (
                    <span><strong>Vendor Quote #:</strong> {data.commercialQuote.vendorQuotationNumber}</span>
                  )}
                  {data.commercialQuote.leadTimeDays && (
                    <span><strong>Lead Time:</strong> {data.commercialQuote.leadTimeDays} days</span>
                  )}
                  {data.commercialQuote.paymentTerms && (
                    <span><strong>Payment Terms:</strong> {data.commercialQuote.paymentTerms}</span>
                  )}
                </div>
                {data.commercialQuote.notes && (
                  <div style={{ fontSize: 12, color: '#475569', marginTop: 6 }}>
                    <strong>Notes:</strong> {data.commercialQuote.notes}
                  </div>
                )}
              </div>
            )}

            {/* Business Requirements Summary */}
            {data.businessRequirements && data.businessRequirements.trim() && (
              <div
                style={{
                  marginBottom: 22,
                  padding: '12px 14px',
                  borderRadius: 8,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: brandColor,
                    marginBottom: 6,
                  }}
                >
                  Business Requirements &amp; Scope Summary
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    lineHeight: 1.55,
                    color: '#334155',
                    whiteSpace: 'pre-line',
                  }}
                >
                  {data.businessRequirements.trim()}
                </div>
              </div>
            )}

            {/* Categories & Sub-Parameters Tables */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {enabledCategories.map((cat, cIdx) => {
                const isBiz = cat.name.trim().toLowerCase() === 'business requirements';
                const activeParams = (cat.subParameters || []).filter((sp) => sp.enabled !== false);
                return (
                  <div
                    key={cat.id || cIdx}
                    style={{
                      border: '1px solid #cbd5e1',
                      borderRadius: 8,
                      overflow: 'hidden',
                      pageBreakInside: 'avoid',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 14px',
                        background: '#f1f5f9',
                        borderBottom: '1px solid #cbd5e1',
                      }}
                    >
                      <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
                        {cIdx + 1}. {cat.name}
                      </div>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: '3px 10px',
                          borderRadius: 12,
                          background: isBiz ? '#e0f2fe' : `${brandColor}1a`,
                          color: isBiz ? '#0369a1' : brandColor,
                        }}
                      >
                        {isBiz ? 'Informational Only' : `${cat.weightage}% Weight`}
                      </span>
                    </div>

                    {activeParams.length === 0 ? (
                      <div style={{ padding: '10px 14px', fontSize: 12, color: '#64748b' }}>
                        No parameters defined for this category.
                      </div>
                    ) : (
                      <table
                        style={{
                          width: '100%',
                          borderCollapse: 'collapse',
                          fontSize: 12.5,
                        }}
                      >
                        <thead>
                          <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                            <th style={{ textAlign: 'left', padding: '7px 10px', width: 38, color: '#475569' }}>
                              #
                            </th>
                            <th style={{ textAlign: 'left', padding: '7px 10px', color: '#475569' }}>
                              Parameter / Criterion
                            </th>
                            {data.vendorResponses && (
                              <th style={{ textAlign: 'left', padding: '7px 10px', width: '34%', color: '#475569' }}>
                                Vendor Response
                              </th>
                            )}
                            <th style={{ textAlign: 'center', padding: '7px 10px', width: 80, color: '#475569' }}>
                              Mandatory
                            </th>
                            <th style={{ textAlign: 'right', padding: '7px 10px', width: 80, color: '#475569' }}>
                              Weight
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeParams.map((sp, pIdx) => (
                            <tr
                              key={sp.id || pIdx}
                              style={{
                                borderBottom:
                                  pIdx === activeParams.length - 1 ? 'none' : '1px solid #f1f5f9',
                              }}
                            >
                              <td style={{ padding: '8px 10px', color: '#64748b', verticalAlign: 'top' }}>
                                {pIdx + 1}
                              </td>
                              <td style={{ padding: '8px 10px', verticalAlign: 'top' }}>
                                <div style={{ fontWeight: 600, color: '#0f172a' }}>{sp.name}</div>
                                {sp.description && (
                                  <div style={{ fontSize: 11.5, color: '#475569', marginTop: 2 }}>
                                    {sp.description}
                                  </div>
                                )}
                              </td>
                              {data.vendorResponses && (
                                <td style={{ padding: '8px 10px', verticalAlign: 'top', color: '#0f172a', fontWeight: 500 }}>
                                  {data.vendorResponses[sp.id]?.trim() || '—'}
                                </td>
                              )}
                              <td style={{ padding: '8px 10px', textAlign: 'center', verticalAlign: 'top' }}>
                                {sp.required ? 'Yes' : 'No'}
                              </td>
                              <td
                                style={{
                                  padding: '8px 10px',
                                  textAlign: 'right',
                                  fontWeight: 600,
                                  verticalAlign: 'top',
                                }}
                              >
                                {isBiz ? '—' : `${sp.weightage}%`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div
              style={{
                marginTop: 24,
                paddingTop: 12,
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11,
                color: '#64748b',
              }}
            >
              <span>{companyName} — Official Tender Evaluation &amp; Requirements Document</span>
              <span>Powered by Procnex</span>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
