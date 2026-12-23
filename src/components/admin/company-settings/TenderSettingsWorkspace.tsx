import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  Edit3,
  FileText,
  Loader2,
  Plus,
  Printer,
  Save,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  companySettingsService,
  type CompanyTenderTemplate,
  type TenderEvalCategory,
} from '../../../services/companySettingsService';
import { PREDEFINED_EVAL_CATEGORIES } from '../../../mocks/rfqEvaluation.mock';
import { createCategory, type EvalCategory } from '../../../types/rfqEvaluation';
import RfqEvaluationPanel from '../../rfq/RfqEvaluationPanel';
import { Button } from '../../ui/button';
import { Input, Textarea } from '../../ui/input';
import { SettingsField } from './SettingsField';
import { PrintTenderTemplateModal, type PrintableTenderData } from './PrintTenderTemplateModal';

interface TenderSettingsWorkspaceProps {
  onMessage: (msg: string) => void;
}

function cloneEvalCategories(cats: EvalCategory[]): EvalCategory[] {
  return cats.map((c) => ({
    ...c,
    subParameters: c.subParameters.map((sp) => ({ ...sp })),
  }));
}

function toBackendEvalCategories(cats: EvalCategory[]): TenderEvalCategory[] {
  return cats.map((c) => ({
    name: c.name,
    weightage: Number(c.weightage) || 0,
    enabled: Boolean(c.enabled),
    parameters: c.subParameters.map((sp) => ({
      name: sp.name,
      weightage: Number(sp.weightage) || 0,
      enabled: sp.enabled,
      required: sp.required,
      maxScore: sp.maxScore,
      description: sp.description,
      subParameters: [],
    })),
  }));
}

function fromBackendEvalCategories(cats?: TenderEvalCategory[] | null): EvalCategory[] {
  if (!Array.isArray(cats) || cats.length === 0) {
    return [];
  }
  return cats.map((c, cIdx) => ({
    id: `tpl-cat-${Date.now()}-${cIdx}-${c.name}`,
    name: c.name,
    weightage: Number(c.weightage) || 0,
    enabled: c.enabled ?? true,
    expanded: false,
    subParameters: (c.parameters || []).map((p, pIdx) => ({
      id: `tpl-sp-${Date.now()}-${cIdx}-${pIdx}`,
      name: p.name,
      source: 'custom' as const,
      enabled: p.enabled ?? true,
      required: p.required ?? false,
      weightage: Number(p.weightage) || 0,
      maxScore: p.maxScore,
      description: p.description,
    })),
  }));
}

function mergeWithPredefinedForDefaultTemplate(cats?: TenderEvalCategory[] | null): EvalCategory[] {
  const mapped = fromBackendEvalCategories(cats);
  if (mapped.length === 0) return cloneEvalCategories(PREDEFINED_EVAL_CATEGORIES);
  if (mapped.length < PREDEFINED_EVAL_CATEGORIES.length) {
    const existingNames = new Set(mapped.map((c) => c.name.trim().toLowerCase()));
    const missing = cloneEvalCategories(
      PREDEFINED_EVAL_CATEGORIES.filter((pc) => !existingNames.has(pc.name.trim().toLowerCase()))
    );
    return [...mapped, ...missing];
  }
  return mapped;
}

function parseLinesToSubParams(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter((line) => line.length >= 3)
    .map((line, idx) => ({
      id: `ocr-biz-${Date.now()}-${idx}`,
      name: line,
      source: 'custom' as const,
      enabled: true,
      required: true,
      weightage: 0,
      maxScore: 10,
    }));
}

export function TenderSettingsWorkspace({ onMessage }: TenderSettingsWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const seededDefaultRef = useRef(false);
  const [templates, setTemplates] = useState<CompanyTenderTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [printData, setPrintData] = useState<PrintableTenderData | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [businessRequirements, setBusinessRequirements] = useState('');
  const [evalCategories, setEvalCategories] = useState<EvalCategory[]>([]);
  const [sourceFileName, setSourceFileName] = useState('');
  const [extractedRawText, setExtractedRawText] = useState('');
  const [isDefault, setIsDefault] = useState(false);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const list = await companySettingsService.listTenderTemplates();
      if (list.length === 0 && !seededDefaultRef.current) {
        seededDefaultRef.current = true;
        try {
          const defaultCats = cloneEvalCategories(PREDEFINED_EVAL_CATEGORIES);
          const bizSubs =
            defaultCats.find((c) => c.name === 'Business Requirements')?.subParameters || [];
          const created = await companySettingsService.createTenderTemplate({
            name: 'Default Tender Evaluation Template',
            businessRequirements: bizSubs.map((s) => `- ${s.name}`).join('\n'),
            evaluationCategories: toBackendEvalCategories(defaultCats),
            isDefault: true,
            isActive: true,
          });
          setTemplates([created]);
          return;
        } catch {
          // ignore seed failure
        }
      }

      // Upgrade legacy 1-category default template in DB to full 9-category template
      const legacyDefault = list.find(
        (t) => t.isDefault && (t.evaluationCategories || []).length <= 1
      );
      if (legacyDefault && !seededDefaultRef.current) {
        seededDefaultRef.current = true;
        try {
          const upgradedCats = mergeWithPredefinedForDefaultTemplate(legacyDefault.evaluationCategories);
          const updated = await companySettingsService.updateTenderTemplate(legacyDefault.id, {
            name:
              legacyDefault.name === 'Default Tender Business Requirements'
                ? 'Default Tender Evaluation Template'
                : legacyDefault.name,
            evaluationCategories: toBackendEvalCategories(upgradedCats),
          });
          setTemplates(list.map((t) => (t.id === updated.id ? updated : t)));
          return;
        } catch {
          // fall back to list
        }
      }

      setTemplates(list);
    } catch {
      setTemplates([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setBusinessRequirements('');
    setEvalCategories([]);
    setSourceFileName('');
    setExtractedRawText('');
    setIsDefault(false);
    setShowEditor(false);
  };

  const handleNewTemplate = () => {
    setEditingId(null);
    setName('');
    setBusinessRequirements('');
    setEvalCategories([]);
    setSourceFileName('');
    setExtractedRawText('');
    setIsDefault(false);
    setShowEditor(true);
  };

  const handleAddCategory = () => {
    setEvalCategories((prev) => [
      ...prev,
      createCategory(`Custom Category ${prev.length + 1}`, 0),
    ]);
  };

  const handleEditTemplate = (tpl: CompanyTenderTemplate) => {
    setEditingId(tpl.id);
    setName(tpl.name || '');
    setBusinessRequirements(tpl.businessRequirements || '');
    setEvalCategories(fromBackendEvalCategories(tpl.evaluationCategories));
    setSourceFileName(tpl.sourceFileName || '');
    setExtractedRawText(tpl.extractedRawText || '');
    setIsDefault(Boolean(tpl.isDefault));
    setShowEditor(true);
  };

  const handleOcrUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setExtracting(true);
    try {
      const extracted = await companySettingsService.extractTenderTemplateOcr(file);
      if (!name.trim()) setName(extracted.name || file.name.replace(/\.[^.]+$/, ''));
      const reqText = extracted.businessRequirements || extracted.description || '';
      setBusinessRequirements(reqText);

      const parsedBizParams = parseLinesToSubParams(reqText);
      const aiCats = Array.isArray(extracted.evaluationCategories)
        ? fromBackendEvalCategories(extracted.evaluationCategories)
        : [];

      if (aiCats.length > 0) {
        const hasBiz = aiCats.some(
          (c) => c.name.trim().toLowerCase() === 'business requirements'
        );
        const finalCats = hasBiz
          ? aiCats.map((c) =>
              c.name.trim().toLowerCase() === 'business requirements' &&
              c.subParameters.length === 0 &&
              parsedBizParams.length > 0
                ? { ...c, enabled: true, expanded: true, subParameters: parsedBizParams }
                : { ...c, expanded: c.name.trim().toLowerCase() === 'business requirements' }
            )
          : parsedBizParams.length > 0
          ? [
              {
                id: `ocr-cat-biz-${Date.now()}`,
                name: 'Business Requirements',
                weightage: 0,
                enabled: true,
                expanded: true,
                subParameters: parsedBizParams,
              },
              ...aiCats,
            ]
          : aiCats;
        setEvalCategories(finalCats);
      } else if (parsedBizParams.length > 0) {
        const baseCats = editingId ? evalCategories : [];
        const hasBiz = baseCats.some(
          (cat) => cat.name.trim().toLowerCase() === 'business requirements'
        );
        if (hasBiz) {
          setEvalCategories(
            baseCats.map((cat) =>
              cat.name.trim().toLowerCase() === 'business requirements'
                ? { ...cat, enabled: true, expanded: true, subParameters: parsedBizParams }
                : cat
            )
          );
        } else {
          setEvalCategories([
            {
              id: `ocr-cat-biz-${Date.now()}`,
              name: 'Business Requirements',
              weightage: 0,
              enabled: true,
              expanded: true,
              subParameters: parsedBizParams,
            },
            ...baseCats,
          ]);
        }
      } else if (!editingId) {
        setEvalCategories([]);
      }

      setSourceFileName(extracted.sourceFileName || file.name);
      setExtractedRawText(extracted.extractedRawText || '');
      setShowEditor(true);
      if (extracted.aiUsed) {
        onMessage(
          `AI extracted ${aiCats.length} evaluation categories from "${file.name}".`
        );
      } else if (extracted.aiError) {
        onMessage(
          `OCR extracted text from "${file.name}", but AI fallback occurred: ${extracted.aiError}`
        );
      } else {
        onMessage(
          `OCR extracted ${parsedBizParams.length} requirement(s) from "${file.name}".`
        );
      }
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Failed to extract business requirements via OCR');
    } finally {
      setExtracting(false);
    }
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      onMessage('Please enter a Template Name.');
      return;
    }

    const bizCat = evalCategories.find(
      (c) => c.name.trim().toLowerCase() === 'business requirements'
    );
    const reqSummary =
      businessRequirements.trim() ||
      (bizCat?.subParameters || []).map((s) => `- ${s.name}`).join('\n');

    setSaving(true);
    try {
      const payload: Partial<CompanyTenderTemplate> = {
        name: trimmedName,
        businessRequirements: reqSummary || null,
        evaluationCategories: toBackendEvalCategories(evalCategories),
        sourceFileName: sourceFileName || null,
        extractedRawText: extractedRawText || null,
        isDefault,
        isActive: true,
      };

      if (editingId) {
        await companySettingsService.updateTenderTemplate(editingId, payload);
        onMessage(`Tender template "${trimmedName}" updated!`);
      } else {
        await companySettingsService.createTenderTemplate(payload);
        onMessage(`Tender template "${trimmedName}" saved!`);
      }
      resetForm();
      await loadTemplates();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Failed to save tender template');
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (tpl: CompanyTenderTemplate) => {
    try {
      await companySettingsService.updateTenderTemplate(tpl.id, { isDefault: true });
      await loadTemplates();
      onMessage(`"${tpl.name}" set as the default template for RFQ Tender Mode.`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Failed to set default template');
    }
  };

  const handleDeleteTemplate = async (tpl: CompanyTenderTemplate) => {
    try {
      await companySettingsService.deleteTenderTemplate(tpl.id);
      if (editingId === tpl.id) resetForm();
      await loadTemplates();
      onMessage(`Deleted tender template "${tpl.name}".`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Failed to delete tender template');
    }
  };

  return (
    <div className="cs-tab-panel cs-mandatory-section" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="cs-section-card">
        <div
          className="cs-section-header"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}
        >
          <div className="cs-section-header__left">
            <h2>
              <Sparkles size={17} /> Tender Settings &amp; Evaluation Template Setup (OCR)
            </h2>
            <p>
              Configure Business Requirements and all 9 Evaluation Categories (with editable sub-parameters), or upload a Tender document via OCR to populate Business Requirements automatically.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {!showEditor && (
              <Button type="button" variant="default" size="sm" onClick={handleNewTemplate}>
                <Plus size={14} /> New Template
              </Button>
            )}
          </div>
        </div>

        {showEditor && (
        <div className="cs-section-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 10,
              background: 'rgba(14, 165, 233, 0.06)',
              border: '1px solid rgba(14, 165, 233, 0.22)',
            }}
          >
            <span style={{ fontSize: 13, color: 'var(--text-secondary, #475569)' }}>
              Upload a Tender / RFP / SOW PDF or DOCX to auto-extract categories, parameters &amp; business requirements via AI + OCR.
            </span>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt,.png,.jpg,.jpeg"
                onChange={handleOcrUpload}
                style={{ display: 'none' }}
              />
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={extracting}
              >
                {extracting ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                {extracting ? 'Extracting via OCR...' : 'Upload Tender Doc (OCR)'}
              </Button>
            </div>
          </div>
          {sourceFileName && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 8,
                background: 'rgba(16, 126, 62, 0.08)',
                border: '1px solid rgba(16, 126, 62, 0.25)',
                fontSize: 13,
                color: '#107e3e',
              }}
            >
              <CheckCircle2 size={15} />
              <span>
                OCR Extracted from: <strong>{sourceFileName}</strong>
              </span>
            </div>
          )}

          <SettingsField className="company-settings__field">
            <label>Template Name *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Standard Tender Evaluation & Business Requirements"
            />
          </SettingsField>

          <SettingsField className="company-settings__field">
            <label>Extracted Business Requirements Summary / Notes</label>
            <Textarea
              rows={3}
              value={businessRequirements}
              onChange={(e) => setBusinessRequirements(e.target.value)}
              placeholder="Upload a Tender document via OCR or enter business requirements summary..."
            />
          </SettingsField>

          {/* Evaluation Categories + Sub-parameters Editor */}
          <div style={{ border: '1px solid var(--border, #e2e8f0)', borderRadius: 10, padding: 14 }}>
            <RfqEvaluationPanel categories={evalCategories} onChange={setEvalCategories} />
            <div style={{ marginTop: 10 }}>
              <Button type="button" variant="outline" size="sm" onClick={handleAddCategory}>
                <Plus size={13} /> Add Category
              </Button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
              />
              Set as default template for RFQ Tender Mode
            </label>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setPrintData({
                    name: name.trim() || 'Tender Evaluation Template',
                    businessRequirements,
                    evaluationCategories: evalCategories,
                    sourceFileName: sourceFileName || null,
                    isDefault,
                  })
                }
              >
                <Printer size={14} /> Print Document
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={resetForm}>
                <X size={14} /> Cancel
              </Button>
              <Button type="button" variant="default" size="sm" onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {editingId ? 'Update Template' : 'Save Template'}
              </Button>
            </div>
          </div>
        </div>
        )}
      </div>

      {/* Saved Templates List */}
      <div className="cs-section-card">
        <div className="cs-section-header">
          <div className="cs-section-header__left">
            <h2>
              <FileText size={17} /> Saved Tender Templates ({templates.length})
            </h2>
            <p>Select any saved template on the RFQ Tender page to populate Business Requirements &amp; Evaluation Categories.</p>
          </div>
        </div>
        <div className="cs-section-body">
          {loading ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-secondary, #64748b)', fontSize: 13 }}>
              Loading tender templates...
            </div>
          ) : templates.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-secondary, #64748b)', fontSize: 13 }}>
              No Tender templates saved yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {templates.map((tpl) => {
                const catCount = (tpl.evaluationCategories || []).length;
                const paramCount = (tpl.evaluationCategories || []).reduce(
                  (sum, c) => sum + (c.parameters || []).length,
                  0
                );
                return (
                  <div
                    key={tpl.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 12,
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--border, #e2e8f0)',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 14 }}>
                        <span>{tpl.name}</span>
                        {tpl.isDefault && (
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              padding: '2px 8px',
                              borderRadius: 10,
                              background: 'rgba(16, 126, 62, 0.12)',
                              color: '#107e3e',
                            }}
                          >
                            Default
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary, #64748b)', marginTop: 2 }}>
                        {catCount} categories • {paramCount} sub-parameters
                        {tpl.sourceFileName ? ` • Source: ${tpl.sourceFileName}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {!tpl.isDefault && (
                        <Button type="button" variant="outline" size="sm" onClick={() => handleSetDefault(tpl)}>
                          <Star size={13} /> Set Default
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setPrintData({
                            name: tpl.name,
                            businessRequirements: tpl.businessRequirements,
                            evaluationCategories: fromBackendEvalCategories(tpl.evaluationCategories),
                            sourceFileName: tpl.sourceFileName,
                            isDefault: tpl.isDefault,
                            updatedAt: tpl.updatedAt,
                          })
                        }
                      >
                        <Printer size={13} /> Print
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => handleEditTemplate(tpl)}>
                        <Edit3 size={13} /> Edit
                      </Button>
                      <Button type="button" variant="ghost" size="icon-sm" onClick={() => handleDeleteTemplate(tpl)}>
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <PrintTenderTemplateModal
        open={Boolean(printData)}
        onClose={() => setPrintData(null)}
        data={printData}
      />
    </div>
  );
}
