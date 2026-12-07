import LandingTable, { type LandingColumn } from '../../components/shared/LandingTable';
import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useServiceData } from '../../hooks/useServiceData';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { companySettingsService, ALLOWED_CONTRACT_UPLOAD_EXTENSIONS, type Department, type Category, type Unit, type Position, type Warehouse, type PaymentTerm, type CompanyProfile, type EmailTemplate, type RequiredDocument, type DocumentTemplate, type ContractTemplate, type FormFieldConfig, type CompanyLov, type FlexiFieldValidationRules, type SequenceSetting, type ItemClass, type SupplierClass } from '../../services/companySettingsService';
import {
  DEFAULT_FLEXI_ALLOWED_FILE_TYPES,
  DEFAULT_FLEXI_MAX_FILE_SIZE_MB,
  FLEXI_FILE_TYPE_PRESETS,
  formatFlexiValidationSummary,
} from '../../utils/flexiFieldValidation';
import { invalidateApiCache } from '../../api/client';
import {
  Plus, X, Edit3, Building2, Tag, ChevronDown, ChevronRight, Search,
  Save, Settings, Trash2, Ruler, Users, CreditCard, Mail, Phone, FileText, RotateCcw, Clock,
  Palette, Image, FileSignature, Eye, Upload, Loader2, ArrowRight, ArrowLeft, Sparkles, AlertTriangle, CheckCircle2, Info, FileCheck, Globe, Hash,
  Lock, Unlock, ShieldCheck, Key, EyeOff, Check, Copy, Send, RefreshCw, Wallet, Boxes, Truck,
  Columns, Maximize2, Minimize2, ExternalLink,
} from 'lucide-react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import ImageCropperModal from '../../components/shared/ImageCropperModal';
import { MessageStrip, inferMessageType } from '../../components/shared/MessageStrip';
import { useBranding } from '../../context/BrandingContext';
import { useCurrency } from '../../components/shared/CurrencyMaster';
import { CurrencyExchangeWorkspace } from '../../components/admin/company-settings/CurrencyExchangeWorkspace';
import RichTextEditor, { type RichTextEditorRef } from '../../components/shared/RichTextEditor';
import '../../components/shared/RichTextEditor.css';
import './CompanySettingsPage.css';
import { Button } from '../../components/ui/button';
import { Input, Select, Textarea } from '../../components/ui/input';
import { DetailTabs, DetailTabPanel } from '../../components/ui/detail-tabs';
import { requiredDocumentChanged, requiredDocumentErrors, requiredDocumentPayload } from '../../components/admin/company-settings/requiredDocumentModel';
import { unitAliases } from '../../components/admin/company-settings/unitAliases';
import { SettingsField } from '../../components/admin/company-settings/SettingsField';
import { SettingsModal } from '../../components/admin/company-settings/SettingsModal';
import { sequenceErrors, sequencePreview, SEQUENCE_TYPES } from '../../components/admin/company-settings/serializationModel';
import { SerializationWorkspace } from '../../components/admin/company-settings/SerializationWorkspace';
import { BudgetLogicWorkspace } from '../../components/admin/company-settings/BudgetLogicWorkspace';
import { FormLovManager } from '../../components/admin/company-settings/FormLovManager';
import { BranchSettingsPermissionsModal } from '../../components/admin/company-settings/BranchSettingsPermissionsModal';
import {
  BRANCH_SETTING_FLAG_DEFS,
  hasAnyBranchSettingFlag,
  resolveBranchSettingsFlags,
  type BranchSettingFlagKey,
  type BranchSettingsFlagsMap,
} from '../../constants/branchSettingsFlags';
import './company-settings-workspace.css';
import { DocumentPreview } from '../../components/shared/DocumentPreview';
import SignatureSection from '../../components/shared/SignatureSection';
import '../../components/shared/SignatureSection.css';
import '../../components/shared/OcrPreview.css';
import ErrorBoundary from '../../components/shared/ErrorBoundary';
import { TableSkeleton, PageSkeleton } from '../../components/shared/Skeleton';
import { useAuth } from '../../context/AuthContext';
import PhoneInput from '../../components/shared/PhoneInput';
import { COUNTRY_CODES } from '../../config/countryCodes';
import { ALL_PLACEHOLDERS, PLACEHOLDER_CATEGORIES } from '../../utils/placeholderResolver';
import { API_BASE } from '../../api/client';
import { canonicalModelToHtml, contractModelToHtml } from '../../utils/documentModelToHtml';

// ─── Predictive Match Analysis ──────────────────────────────
interface PredictiveMatchResult {
  exact: boolean;
  item: string;
  reason?: string;
  matchScore: number;
}

// Built-in standard unit synonym & symbol equivalence groups
const UNIT_SYNONYM_GROUPS: string[][] = [
  ['kilogram', 'kilograms', 'kg', 'kgs', 'kilo', 'kilos'],
  ['gram', 'grams', 'g', 'gm', 'gms'],
  ['milligram', 'milligrams', 'mg', 'mgs'],
  ['metric ton', 'metric tonne', 'ton', 'tonne', 'tons', 'tonnes', 'tn', 't'],
  ['quintal', 'quintals', 'qtl', 'qtls'],
  ['pound', 'pounds', 'lb', 'lbs'],

  ['litre', 'litres', 'liter', 'liters', 'ltr', 'ltrs', 'l'],
  ['millilitre', 'millilitres', 'milliliter', 'milliliters', 'ml', 'mls'],
  ['gallon', 'gallons', 'gal', 'gals'],
  ['cubic metre', 'cubic meter', 'cbm', 'cu m', 'm3'],
  ['barrel', 'barrels', 'bbl', 'bbls'],

  ['metre', 'metres', 'meter', 'meters', 'mtr', 'mtrs', 'm'],
  ['centimetre', 'centimetres', 'centimeter', 'centimeters', 'cm', 'cms'],
  ['millimetre', 'millimetres', 'millimeter', 'millimeters', 'mm', 'mms'],
  ['feet', 'foot', 'ft', 'feets'],
  ['inch', 'inches', 'in'],
  ['yard', 'yards', 'yd', 'yds'],
  ['kilometre', 'kilometres', 'kilometer', 'kilometres', 'km', 'kms'],

  ['square metre', 'square meter', 'sq m', 'sqm', 'sq.m', 'm2'],
  ['square feet', 'square foot', 'sq ft', 'sqft', 'sq.ft', 'ft2'],
  ['square yard', 'square yards', 'sq yd', 'sqyd'],
  ['acre', 'acres'],
  ['hectare', 'hectares', 'ha'],

  ['piece', 'pieces', 'pc', 'pcs'],
  ['box', 'boxes', 'bx', 'bxs'],
  ['pack', 'packs', 'pk', 'pks', 'packet', 'packets', 'pkt', 'pkts'],
  ['set', 'sets'],
  ['pair', 'pairs', 'pr', 'prs'],
  ['roll', 'rolls', 'rl'],
  ['dozen', 'dozens', 'doz'],
  ['bundle', 'bundles', 'bdl', 'bdls'],
  ['carton', 'cartons', 'ctn', 'ctns'],
  ['bag', 'bags'],
  ['container', 'containers', 'ctr'],
  ['drum', 'drums'],

  ['hour', 'hours', 'hr', 'hrs'],
  ['day', 'days'],
  ['month', 'months', 'mth', 'mths'],
  ['year', 'years', 'yr', 'yrs'],
  ['shift', 'shifts'],
  ['man-day', 'manday', 'man day', 'man days', 'man-days'],
];

function findSynonymGroup(unitStr: string): string[] | null {
  const norm = unitStr.trim().toLowerCase();
  for (const group of UNIT_SYNONYM_GROUPS) {
    if (group.includes(norm)) {
      return group;
    }
  }
  return null;
}

function analyzePredictiveMatches(
  query: string,
  existingItems: Array<{ id?: number | string; name: string; abbreviation?: string; aliases?: string[] | string }>,
  excludeId?: number | string
): PredictiveMatchResult | null {
  const trimmed = query.trim();
  if (trimmed.length < 1) return null;

  const normQuery = trimmed.toLowerCase();

  // 1. Check exact match (name, abbreviation, or aliases)
  for (const item of existingItems) {
    if (!item.name) continue;
    if (excludeId !== undefined && String(item.id) === String(excludeId)) continue;
    const normName = item.name.trim().toLowerCase();

    if (normName === normQuery) {
      return { exact: true, item: item.name, matchScore: 100 };
    }
    // Check abbreviation as exact match (e.g. "kg" matches "kilogram")
    if (item.abbreviation && item.abbreviation.trim().toLowerCase() === normQuery) {
      return { exact: true, item: item.name, reason: `"${normQuery}" is the abbreviation of "${item.name}"`, matchScore: 100 };
    }
    if (item.aliases && unitAliases(item.aliases).some((a) => a.trim().toLowerCase() === normQuery)) {
      return { exact: true, item: item.name, reason: `Matches alias of "${item.name}"`, matchScore: 100 };
    }
  }

  // 2. Check Built-in Synonym & Symbol mapping (e.g. "kg" <-> "Kilogram")
  const queryGroup = findSynonymGroup(normQuery);
  if (queryGroup) {
    for (const item of existingItems) {
      if (!item.name) continue;
      if (excludeId !== undefined && String(item.id) === String(excludeId)) continue;
      const normName = item.name.trim().toLowerCase();

      if (queryGroup.includes(normName)) {
        return {
          exact: true,
          item: item.name,
          reason: `"${trimmed}" is the standard symbol/equivalent for existing unit "${item.name}"`,
          matchScore: 100,
        };
      }
      if (item.abbreviation && queryGroup.includes(item.abbreviation.trim().toLowerCase())) {
        return {
          exact: true,
          item: item.name,
          reason: `"${trimmed}" matches symbol for existing unit "${item.name}"`,
          matchScore: 100,
        };
      }
    }
  }

  // 3. Check high similarity match (substring/contains/words)
  for (const item of existingItems) {
    if (!item.name) continue;
    if (excludeId !== undefined && String(item.id) === String(excludeId)) continue;
    const normName = item.name.trim().toLowerCase();

    if (normName.includes(normQuery) || normQuery.includes(normName)) {
      const score = Math.round((Math.min(normQuery.length, normName.length) / Math.max(normQuery.length, normName.length)) * 100);
      return { exact: false, item: item.name, matchScore: Math.max(70, score) };
    }

    if (item.abbreviation) {
      const normAbbr = item.abbreviation.trim().toLowerCase();
      if (normAbbr.includes(normQuery) || normQuery.includes(normAbbr)) {
        return { exact: false, item: item.name, reason: `Similar to abbreviation "${item.abbreviation}" of "${item.name}"`, matchScore: 80 };
      }
    }

    if (item.aliases) {
      for (const a of unitAliases(item.aliases)) {
        const normAlias = a.trim().toLowerCase();
        if (normAlias.includes(normQuery) || normQuery.includes(normAlias)) {
          return { exact: false, item: item.name, reason: `Similar to alias "${a}" of "${item.name}"`, matchScore: 75 };
        }
      }
    }
  }

  return null;
}

function PredictiveMatchCard({
  query,
  items,
  excludeId,
  labelName = 'item',
}: {
  query: string;
  items: Array<{ id?: number | string; name: string; abbreviation?: string; aliases?: string[] | string }>;
  excludeId?: number | string;
  labelName?: string;
}) {
  const trimmed = query.trim();
  if (trimmed.length < 2) return null;

  const result = analyzePredictiveMatches(query, items, excludeId);

  if (!result) {
    return (
      <div className="cs-predictive-card cs-predictive-card--unique">
        <CheckCircle2 size={13} className="cs-predictive-icon" />
        <span>Predictive Analysis: Name is unique &amp; available</span>
      </div>
    );
  }

  if (result.exact) {
    return (
      <div className="cs-predictive-card cs-predictive-card--exact">
        <AlertTriangle size={13} className="cs-predictive-icon" />
        <span>
          <strong>Predictive Match (100%):</strong> {labelName} <strong>"{result.item}"</strong> already exists. {result.reason || ''}
        </span>
      </div>
    );
  }

  return (
    <div className="cs-predictive-card cs-predictive-card--similar">
      <Sparkles size={13} className="cs-predictive-icon" />
      <span>
        <strong>Predictive Analysis ({result.matchScore}% Match):</strong> Similar {labelName.toLowerCase()} found: <strong>"{result.item}"</strong>. {result.reason || 'Please verify to avoid duplicates.'}
      </span>
    </div>
  );
}

function escapeHtml(str: string): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ─── Utility: Clean spaced-out OCR text & artifacts ───────────
function cleanSpacedText(str: string): string {
  if (!str) return '';
  let s = str;

  // Handle single-letter spaced words like "A n n e x u r e" or "A G R E E M E N T"
  // Strictly ensure that EVERY token in the run is a single alphabetic letter [A-Za-z]
  // Never collapse real words or numbers like "Page 2 of 3" or "Aid agencies should"
  const trimmed = s.trim();
  const tokens = trimmed.split(/\s+/);
  if (tokens.length >= 3 && tokens.every((t) => t.length === 1 && /^[A-Za-z]$/.test(t))) {
    s = tokens.join('');
  } else if (/ {2,}/.test(s)) {
    s = s
      .split(/ {2,}/)
      .map((part) => {
        const trimmedPart = part.trim();
        const pTokens = trimmedPart.split(/\s+/);
        if (pTokens.length >= 3 && pTokens.every((t) => t.length === 1 && /^[A-Za-z]$/.test(t))) {
          return pTokens.join('');
        }
        return part;
      })
      .join(' ');
  }

  s = s
    .replace(/\bTobemadeon\b/gi, 'To be made on')
    .replace(/\bNonJudicialStampPaper\b/gi, 'Non Judicial Stamp Paper')
    // Fix common OCR broken words where letters were split
    .replace(/\bAnn\s+e\s*xu\s*r\s*e\b/gi, 'Annexure')
    .replace(/\bD\s*r\s*af\s*t\b/gi, 'Draft')
    .replace(/\bFo\s*r\s*m\s*a\s*t\b/gi, 'Format')
    .replace(/\bContr\s*ac\s*t\b/gi, 'Contract')
    .replace(/\bAg\s*r\s*e\s*e\s*m\s*e\s*n\s*t\b/gi, 'Agreement')
    .replace(/\bR\s*e\s*leva\s*nt\b/gi, 'Relevant')
    .replace(/\bexpe\s*rie\s*nc\s*e\b/gi, 'experience')
    .replace(/\bc\s*ertific\s*a\s*tes\b/gi, 'certificates')
    .replace(/\bAnnua\s*l\b/gi, 'Annual')
    .replace(/\bt\s*urnov\s*e\s*r\b/gi, 'turnover')
    .replace(/\bsta\s*tem\s*e\s*nt\b/gi, 'statement')
    .replace(/\by\s*e\s*a\s*rs\b/gi, 'years')
    .replace(/\be\s*xc\s*lusi\s*ve\s*l\s*y\b/gi, 'exclusively')
    .replace(/\boutso\s*urc\s*ing\b/gi, 'outsourcing')
    .replace(/\bassignm\s*e\s*nts\b/gi, 'assignments')
    .replace(/\bce\s*rtifie\s*d\b/gi, 'certified')
    .replace(/\bb\s*y\s+C\s*h\s*a\s*rte\s*re\s*d\s+Ac\s*c\s*ountant\b/gi, 'by Chartered Accountant')
    .replace(/\bC\s*h\s*a\s*rte\s*re\s*d\b/gi, 'Chartered')
    .replace(/\bAc\s*c\s*ountant\b/gi, 'Accountant')
    .replace(/\bL\s*e\s*tt\s*er\b/gi, 'Letter')
    .replace(/\bo\s*f\s+c\s*om\s*for\s*t\b/gi, 'of comfort')
    .replace(/\bc\s*om\s*for\s*t\b/gi, 'comfort')
    .replace(/\bst\s*a\s*nding\b/gi, 'standing')
    .replace(/\bfr\s*om\b/gi, 'from')
    .replace(/\bdi\s*ffe\s*re\s*nt\b/gi, 'different')
    .replace(/\bcu\s*stom\s*er\b/gi, 'customer')
    .replace(/\borga\s*niz\s*a\s*ti\s*ons\b/gi, 'organizations')
    .replace(/\bte\s*a\s*c\s*hing\b/gi, 'teaching')
    .replace(/\bs\s*e\s*rvic\s*e\s*s\b/gi, 'services')
    .replace(/\bs\s*e\s*le\s*c\s*ted\b/gi, 'selected')
    .replace(/\bG\s*ov\s*e\s*rnme\s*nt\b/gi, 'Government')
    .replace(/\bH\s*igher\b/gi, 'Higher')
    .replace(/\bS\s*e\s*c\s*onda\s*r\s*y\b/gi, 'Secondary')
    .replace(/\bS\s*c\s*hools\b/gi, 'Schools')
    .replace(/\bdist\s*ric\s*ts\b/gi, 'districts')
    .replace(/\bC\s*hha\s*t{1,2}isga\s*r\s*h\b/gi, 'Chhattisgarh');
  return s;
}

// ─── Utility: Convert structured plain text to HTML ─────────
// Converts extracted OCR plain text into rich, beautifully formatted HTML
// matching enterprise SRM software standards (headings, bold clause titles,
// responsive tables, signature blocks, bulleted/numbered lists, key-value pairs).
function textToHtml(text: string): string {
  if (!text || !text.trim()) return '';

  const rawLines = text.split(/\r?\n/).map((l) => cleanSpacedText(l));
  const htmlBlocks: string[] = [];
  let currentListItems: string[] = [];
  let listType: 'ul' | 'ol' | null = null;

  const flushList = () => {
    if (currentListItems.length > 0) {
      const tag = listType === 'ol' ? 'ol' : 'ul';
      const itemsHtml = currentListItems
        .map((item) => `<li style="margin-bottom: 4px; line-height: 1.5;">${item}</li>`)
        .join('');
      htmlBlocks.push(`<${tag} style="margin-top: 4px; margin-bottom: 12px; padding-left: 24px;">${itemsHtml}</${tag}>`);
      currentListItems = [];
      listType = null;
    }
  };

  let i = 0;
  let isFirstContentLine = true;
  let isSecondContentLine = false;

  while (i < rawLines.length) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (!trimmed || (/^[•●▪\-\*\+~_.\s]+$/.test(trimmed) && trimmed.length <= 3)) {
      flushList();
      i++;
      continue;
    }

    // ── Pattern 1A: Markdown Pipe Table (| col 1 | col 2 |) ──
    if (trimmed.startsWith('|') || (trimmed.includes('|') && trimmed.split('|').length >= 3)) {
      flushList();
      const tableLines: string[] = [];
      let nextIdx = i;
      while (nextIdx < rawLines.length) {
        const nextLine = rawLines[nextIdx].trim();
        if (nextLine.startsWith('|') || (nextLine.includes('|') && nextLine.split('|').length >= 3)) {
          tableLines.push(nextLine);
          nextIdx++;
        } else {
          break;
        }
      }

      if (tableLines.length >= 2) {
        // Filter out markdown divider rows like |---|---|
        const parsedRows = tableLines
          .filter((tl) => !/^[\|\s\-:\+]+$/.test(tl))
          .map((tl) =>
            tl
              .split('|')
              .map((c) => c.trim())
              .filter((c, idx, arr) => (idx === 0 && !c ? false : idx === arr.length - 1 && !c ? false : true))
          );

        if (parsedRows.length > 0) {
          const headerRow = parsedRows[0];
          const bodyRows = parsedRows.slice(1);
          const ths = headerRow
            .map((c) => `<th style="padding: 10px 14px; border: 1px solid #64748b; background-color: #f1f5f9; text-align: left; font-weight: 700; color: #0f172a;">${c}</th>`)
            .join('');
          const trs = bodyRows
            .map(
              (r, rIdx) => `<tr style="background-color: ${rIdx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
                ${r.map((c) => `<td style="padding: 8px 12px; border: 1px solid #cbd5e1; color: #1e293b; vertical-align: top;">${c}</td>`).join('')}
              </tr>`
            )
            .join('');

          htmlBlocks.push(`
            <table border="1" style="width: 100%; border-collapse: collapse; border: 1.5px solid #64748b; margin: 18px 0; font-size: 13.5px;">
              <thead><tr>${ths}</tr></thead>
              <tbody>${trs}</tbody>
            </table>
          `);
          i = nextIdx;
          continue;
        }
      }
    }

    // ── Pattern 1B: Structured Numbered / Checklist / Tabular Data Tables ──
    // Matches headers like "# Check list of document Yes/ No" or "S.No Particulars Status"
    // or consecutive numbered rows (1 RFP document..., 2 Local office...)
    const isHeaderLine =
      /^#\s+|^Sr\.?\s*|^S\.?No\.?\s*|^Item\s*|^No\.?\s*|^Stage\b|^Code\b/i.test(trimmed) ||
      (/^(?:Check\s*list|Document|Description|Particulars|Scope|Item|Deliverable|Milestone)\b/i.test(trimmed) &&
        /(?:Yes\s*\/?\s*No|Status|Remarks|Date|Amount|Qty|Rate|Payment|Verified)/i.test(trimmed));

    if (isHeaderLine) {
      const candidateRows: Array<{ col1: string; col2: string; col3?: string }> = [];
      let nextIdx = i + 1;
      let headerCol1 = '#';
      let headerCol2 = 'Description';
      let headerCol3 = '';

      // Parse header text into columns
      const rawHeader = trimmed.replace(/^#\s*/, '').trim();
      const yesNoMatch = rawHeader.match(/\b(Yes\s*\/?\s*No|Status|Remarks|Payment|Amount|Rate|Verified)\b/i);
      if (yesNoMatch) {
        headerCol3 = yesNoMatch[1].replace(/\s+/g, ' ');
        headerCol2 = rawHeader.substring(0, rawHeader.indexOf(yesNoMatch[0])).trim() || 'Check list of document';
      } else {
        const splitCols = rawHeader.split(/\t|\s{3,}/);
        if (splitCols.length >= 2) {
          headerCol2 = splitCols[0].trim();
          headerCol3 = splitCols.slice(1).join(' ').trim();
        } else {
          headerCol2 = rawHeader || 'Description';
        }
      }

      while (nextIdx < rawLines.length) {
        const nextLine = rawLines[nextIdx].trim();
        if (!nextLine) {
          nextIdx++;
          continue;
        }

        const expectedNum = candidateRows.length + 1;
        let rowNum = '';
        let rowRest = '';

        const standardMatch = nextLine.match(/^(\d+)[\.\)]?\s{1,}(.+)$/);
        const bareMatch = nextLine.match(/^(\d+)[\.\)]?$/);

        if (standardMatch) {
          const numVal = parseInt(standardMatch[1], 10);
          // Only accept as a new row if it fits sequence or starts the table
          if (candidateRows.length === 0 || numVal === expectedNum || (numVal > 0 && numVal <= candidateRows.length + 2)) {
            rowNum = String(numVal);
            rowRest = standardMatch[2].trim();
          }
        } else if (bareMatch && nextIdx + 1 < rawLines.length) {
          const numVal = parseInt(bareMatch[1], 10);
          if (candidateRows.length === 0 || numVal === expectedNum || (numVal > 0 && numVal <= candidateRows.length + 2)) {
            rowNum = String(numVal);
            nextIdx++;
            rowRest = rawLines[nextIdx].trim();
          }
        }

        if (rowNum) {
          let rowCol3 = '';

          // Lookahead for continuation lines of this row before the truly next row number
          let subIdx = nextIdx + 1;
          const nextExpected = parseInt(rowNum, 10) + 1;
          while (subIdx < rawLines.length) {
            const subLine = rawLines[subIdx].trim();
            if (!subLine) {
              subIdx++;
              continue;
            }
            // Check if subLine is genuinely the next numbered row
            const nextRowMatch = subLine.match(/^(\d+)[\.\)]?(?:\s+(.+)|$)/);
            if (nextRowMatch) {
              const nextVal = parseInt(nextRowMatch[1], 10);
              if (nextVal === nextExpected || nextVal === candidateRows.length + 2) {
                break; // Genuinely the next row
              }
            }
            if (
              /^(?:Total|Subtotal|Note:|ANNEXURE|ARTICLE|SECTION|\bIN\s+WITNESS\b|This\s+checklist)/i.test(subLine)
            ) {
              break;
            }
            rowRest += ' ' + subLine;
            subIdx++;
          }
          nextIdx = subIdx;

          // Check if rowRest ends with a status or separate column (e.g. "Yes", "No", "10%", "$500")
          const endValueMatch =
            rowRest.match(/\s{2,}(Yes\b|No\b|N\/A\b|\d+(?:\.\d+)?%|\$?\d[\d,.]*)$/i) ||
            rowRest.match(/\s+(Yes\b|No\b|N\/A\b|\d+(?:\.\d+)?%|\$?\d[\d,.]*)$/i);
          if (endValueMatch && headerCol3) {
            rowCol3 = endValueMatch[1].trim();
            rowRest = rowRest.substring(0, rowRest.lastIndexOf(endValueMatch[0])).trim();
          }

          candidateRows.push({
            col1: rowNum,
            col2: rowRest,
            col3: rowCol3 || (headerCol3 ? '' : undefined),
          });
        } else if (/^(?:Total|Subtotal|Note:|ANNEXURE|ARTICLE|SECTION|\bIN\s+WITNESS\b)/i.test(nextLine)) {
          break;
        } else if (candidateRows.length > 0 && candidateRows.length < 2) {
          break;
        } else {
          break;
        }
      }

      if (candidateRows.length >= 2) {
        flushList();
        const hasCol3 = Boolean(headerCol3);
        const col1Width = '8%';
        const col2Width = hasCol3 ? '72%' : '92%';
        const col3Width = hasCol3 ? '20%' : '0%';

        const rowsHtml = candidateRows
          .map(
            (r, rIdx) => `
          <tr style="background-color: ${rIdx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
            <td style="padding: 10px 14px; border: 1px solid #cbd5e1; text-align: center; font-weight: 600; width: ${col1Width}; color: #1e293b; vertical-align: top;">${r.col1}</td>
            <td style="padding: 10px 14px; border: 1px solid #cbd5e1; text-align: left; width: ${col2Width}; color: #1e293b; vertical-align: top; line-height: 1.5;">${r.col2}</td>
            ${hasCol3 ? `<td style="padding: 10px 14px; border: 1px solid #cbd5e1; text-align: center; font-weight: 600; color: #1e293b; width: ${col3Width}; vertical-align: top;">${r.col3 || '<span style="color: #94a3b8;">[ &nbsp; ]</span>'}</td>` : ''}
          </tr>`
          )
          .join('');

        htmlBlocks.push(`
          <table border="1" style="width: 100%; border-collapse: collapse; border: 1.5px solid #64748b; font-size: 13.5px; margin: 18px 0; table-layout: auto;">
            <thead>
              <tr style="background-color: #f1f5f9;">
                <th style="padding: 11px 14px; border: 1px solid #94a3b8; text-align: center; width: ${col1Width}; font-weight: 700; color: #0f172a;">${headerCol1}</th>
                <th style="padding: 11px 14px; border: 1px solid #94a3b8; text-align: left; width: ${col2Width}; font-weight: 700; color: #0f172a;">${headerCol2}</th>
                ${hasCol3 ? `<th style="padding: 11px 14px; border: 1px solid #94a3b8; text-align: center; width: ${col3Width}; font-weight: 700; color: #0f172a;">${headerCol3}</th>` : ''}
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        `);
        i = nextIdx;
        continue;
      }
    }

    // ── Pattern 1.9: "In witness whereof" Preamble Block ──
    if (/^In\s+witness\s+whereof/i.test(trimmed)) {
      flushList();
      let witnessText = trimmed;
      let nextIdx = i + 1;
      while (nextIdx < rawLines.length) {
        const nextLine = rawLines[nextIdx].trim();
        if (!nextLine) {
          nextIdx++;
          continue;
        }
        if (/^(?:For\s+|SIGNATURES|Signed|On\s+behalf|\d+[\.\)]|ANNEXURE|ARTICLE|SECTION)/i.test(nextLine)) {
          break;
        }
        witnessText += ' ' + nextLine;
        nextIdx++;
      }
      const escWitness = witnessText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      htmlBlocks.push(
        `<p style="margin: 24px 0 16px; font-style: italic; color: #334155; line-height: 1.6; font-size: 14px;">${escWitness}</p>`
      );
      i = nextIdx;
      continue;
    }

    // ── Pattern 2A: Two-Column Side-by-Side Signature Table (e.g. "For & on behalf of the ... For & on behalf of Canara Bank" or "For [NGO/UN agency]  For [company/agent]") ──
    const isSigKeyword = /(?:For\s*(?:&|and)?\s*on\s+behalf\b|For\s+\[|Signed\s+by|On\s+behalf\b|Authorized\s+Signat|Contractor\s+with\s+seal|with\s+seal|Bank\s+with\s+seal|First\s+Party|Second\s+Party|Party\s+of\s+the|Employer|Contractor|Client|Vendor|Canara\s+Bank)/i;
    let splitCols = trimmed.includes('\t')
      ? trimmed.split('\t')
      : (trimmed.match(/For\s+\[/gi) || []).length >= 2
        ? trimmed.split(/(?<=\])\s+(?=For\s+\[)/)
        : trimmed.split(/\s{2,}/);

    if (splitCols.length >= 2 && isSigKeyword.test(trimmed)) {
      flushList();
      const party1: string[] = [splitCols[0].trim()];
      const party2: string[] = [splitCols.slice(1).join(' ').trim()];
      let nextIdx = i + 1;

      while (nextIdx < rawLines.length) {
        const nextLine = rawLines[nextIdx].trim();
        if (!nextLine) {
          nextIdx++;
          continue;
        }
        let nextCols = nextLine.includes('\t')
          ? nextLine.split('\t')
          : nextLine.split(/\s{2,}/);
        if (nextCols.length === 1 && /^(Name:|Position:|Date:)\s*(Name:|Position:|Date:)/i.test(nextLine)) {
          const m = nextLine.match(/^([A-Za-z]+:\s*)([A-Za-z]+:.*)$/);
          if (m) nextCols = [m[1].trim(), m[2].trim()];
        }
        if (nextCols.length >= 2) {
          party1.push(nextCols[0].trim());
          party2.push(nextCols.slice(1).join(' ').trim());
        } else if (party1.length > 0 && (nextLine.toLowerCase() === 'the' || nextLine.length < 30) && !/^(?:ANNEXURE|ARTICLE|SECTION|\d+[\.\)])/i.test(nextLine)) {
          party1.push(nextLine);
        } else {
          break;
        }
        nextIdx++;
      }

      const isStructuredFields = party1.some((l) => /^(?:Name:|Position:|Date:|For\s+\[)/i.test(l));

      const formatCell = (lines: string[]) =>
        lines
          .map((rawL) => {
            const l = rawL.trim();
            if (!l) return '<div style="height: 10px;"></div>';
            if (/^For\s+/i.test(l)) {
              return `<strong style="font-size: 13.5px; display: block; margin-bottom: 12px; color: #0f172a;">${escapeHtml(l)}</strong>`;
            }
            const m = l.match(/^([A-Za-z\s]+:)\s*(.*)/);
            if (m) {
              return `<div style="margin: 8px 0; font-size: 13px; color: #1e293b;"><strong style="display: inline-block; min-width: 65px; color: #0f172a;">${escapeHtml(m[1])}</strong> ${escapeHtml(m[2])}</div>`;
            }
            return `<div style="margin: 4px 0; font-size: 13px; color: #1e293b;">${escapeHtml(l)}</div>`;
          })
          .join('');

      if (isStructuredFields) {
        htmlBlocks.push(`
          <table border="1" style="width: 100%; border-collapse: collapse; margin-top: 24px; margin-bottom: 24px; border: 1.5px solid #475569; background-color: #ffffff; table-layout: fixed;">
            <tbody>
              <tr>
                <td style="width: 50%; vertical-align: top; padding: 16px 20px; border: 1.5px solid #475569; line-height: 1.8; color: #1e293b;">
                  ${formatCell(party1)}
                </td>
                <td style="width: 50%; vertical-align: top; padding: 16px 20px; border: 1.5px solid #475569; line-height: 1.8; color: #1e293b;">
                  ${formatCell(party2)}
                </td>
              </tr>
            </tbody>
          </table>
        `);
      } else {
        const p1Text = party1.join(' ').replace(/\bthe\s+the\b/gi, 'the').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const p2Text = party2.join(' ').replace(/\bthe\s+the\b/gi, 'the').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        htmlBlocks.push(`
          <table style="width: 100%; border-collapse: collapse; margin-top: 32px; margin-bottom: 24px; border: 1.5px solid #cbd5e1; background-color: #ffffff;">
            <tbody>
              <tr>
                <td style="width: 50%; vertical-align: top; padding: 18px 24px; border-right: 1.5px solid #cbd5e1;">
                  <p style="margin: 0 0 10px; font-weight: 700; color: #0f172a; font-size: 14px;">${p1Text}</p>
                  <div style="height: 48px;"></div>
                  <div style="border-top: 1px dashed #94a3b8; width: 80%; padding-top: 6px; font-size: 12px; color: #64748b;">(Authorized Signature &amp; Seal)</div>
                </td>
                <td style="width: 50%; vertical-align: top; padding: 18px 24px;">
                  <p style="margin: 0 0 10px; font-weight: 700; color: #0f172a; font-size: 14px;">${p2Text}</p>
                  <div style="height: 48px;"></div>
                  <div style="border-top: 1px dashed #94a3b8; width: 80%; padding-top: 6px; font-size: 12px; color: #64748b;">(Authorized Signature &amp; Seal)</div>
                </td>
              </tr>
            </tbody>
          </table>
        `);
      }
      i = nextIdx;
      continue;
    }

    // ── Pattern 2B: Sequential Two-Party Signature Table Box ──
    if (/^(?:For\s*(?:&|and)?\s*on\s+behalf\b|For\s+\[|SIGNATURES|Signed\s+by|On\s+behalf\s+of)/i.test(trimmed)) {
      flushList();
      const party1Lines: string[] = [trimmed];
      const party2Lines: string[] = [];
      let currentParty = 1;
      let nextIdx = i + 1;

      while (nextIdx < rawLines.length) {
        const nextLine = rawLines[nextIdx].trim();
        if (!nextLine) {
          nextIdx++;
          continue;
        }
        if (/^(?:For\s+\[|For\s+company|Contractor:?|Second\s+party)/i.test(nextLine)) {
          currentParty = 2;
          party2Lines.push(nextLine);
          nextIdx++;
          continue;
        }
        if (/^(?:Two\s+original\s+signed|Page\s+\d+|ARTICLE|SECTION|\d+[\.\)]\s+[A-Z])/i.test(nextLine)) {
          break;
        }
        if (currentParty === 1) {
          party1Lines.push(nextLine);
        } else {
          party2Lines.push(nextLine);
        }
        nextIdx++;
      }

      if (party1Lines.length > 0 && party2Lines.length > 0) {
        const formatCell = (lines: string[]) =>
          lines
            .map((l) => {
              if (/^(?:For\s+|Client:|Contractor:)/i.test(l)) {
                return `<strong style="font-size: 14px; display: block; margin-bottom: 12px; color: inherit;">${l}</strong>`;
              }
              const m = l.match(/^([A-Za-z\s]+:)\s*(.*)/);
              if (m) {
                return `<div style="margin: 8px 0; font-size: 13.5px; color: inherit;"><strong style="display: inline-block; min-width: 65px; color: inherit;">${m[1]}</strong> ${m[2]}</div>`;
              }
              return `<div style="margin: 6px 0; font-size: 13.5px; color: inherit;">${l}</div>`;
            })
            .join('');

        htmlBlocks.push(`
          <table style="width: 100%; border-collapse: collapse; border: 1.5px solid #475569; margin: 24px 0; font-family: inherit;">
            <tbody>
              <tr>
                <td style="width: 50%; border: 1.5px solid #475569; padding: 18px 22px; vertical-align: top; line-height: 1.8; color: inherit;">
                  ${formatCell(party1Lines)}
                </td>
                <td style="width: 50%; border: 1.5px solid #475569; padding: 18px 22px; vertical-align: top; line-height: 1.8; color: inherit;">
                  ${formatCell(party2Lines)}
                </td>
              </tr>
            </tbody>
          </table>
        `);
        i = nextIdx;
        continue;
      }
    }

    // ── Pattern 2.5: Signatures Block Fallback ──
    if (/^SIGNATURES$/i.test(trimmed)) {
      flushList();
      htmlBlocks.push(
        `<h3 style="margin-top: 30px; margin-bottom: 14px; font-size: 1.25em; font-weight: 700; color: #002d62; border-bottom: 2px solid #002d62; padding-bottom: 5px; text-transform: uppercase;">Signatures</h3>`
      );

      const clientLines: string[] = [];
      const contractorLines: string[] = [];
      let currentParty: 'client' | 'contractor' | null = null;
      let nextIdx = i + 1;

      while (nextIdx < rawLines.length) {
        const nextLine = rawLines[nextIdx].trim();
        if (!nextLine) {
          nextIdx++;
          continue;
        }
        if (/^Client:?$/i.test(nextLine)) {
          currentParty = 'client';
          nextIdx++;
          continue;
        } else if (/^Contractor:?$/i.test(nextLine)) {
          currentParty = 'contractor';
          nextIdx++;
          continue;
        } else if (/^(?:\d+[\.\)]|SECTION|ARTICLE)/i.test(nextLine)) {
          break;
        }

        if (currentParty === 'client') {
          clientLines.push(nextLine);
          nextIdx++;
        } else if (currentParty === 'contractor') {
          contractorLines.push(nextLine);
          nextIdx++;
        } else {
          break;
        }
      }

      if (clientLines.length > 0 || contractorLines.length > 0) {
        const formatParty = (lines: string[]) =>
          lines
            .map((l) => {
              const m = l.match(/^([A-Za-z\s]+:)\s*(.*)/);
              if (m) {
                return `<p style="margin: 6px 0; font-size: 13.5px;"><strong style="color: #334155;">${m[1]}</strong> ${m[2]}</p>`;
              }
              return `<p style="margin: 6px 0; font-size: 13.5px;">${l}</p>`;
            })
            .join('');

        htmlBlocks.push(`
          <div style="display: flex; gap: 24px; margin: 20px 0; flex-wrap: wrap;">
            <div style="flex: 1; min-width: 260px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 18px; background-color: #f8fafc;">
              <h4 style="margin: 0 0 12px; font-size: 14px; font-weight: 700; color: #002d62; text-transform: uppercase;">Client</h4>
              ${formatParty(clientLines)}
            </div>
            <div style="flex: 1; min-width: 260px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 18px; background-color: #f8fafc;">
              <h4 style="margin: 0 0 12px; font-size: 14px; font-weight: 700; color: #002d62; text-transform: uppercase;">Contractor</h4>
              ${formatParty(contractorLines)}
            </div>
          </div>
        `);
        i = nextIdx;
        continue;
      }
    }

    // Escape entities for safety while preserving structure
    const escaped = trimmed
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // ── Pattern 3: Main Document Titles & Annexures ──
    if (
      isFirstContentLine ||
      /^(?:Annexure[-\s\d:]+|Draft\s+Format|Turnkey|Contract\s+Agreement|Master\s+Services|Non-Disclosure)/i.test(trimmed)
    ) {
      flushList();
      isFirstContentLine = false;
      isSecondContentLine = true;
      htmlBlocks.push(
        `<h2 style="margin-top: 10px; margin-bottom: 8px; font-size: 1.5em; font-weight: 800; text-align: center; letter-spacing: -0.01em;">${escaped}</h2>`
      );
      i++;
      continue;
    }

    // ── Pattern 4: Subtitles in parentheses (e.g. stamp paper, location) ──
    if (/^\([^\)]+\)$/.test(trimmed) && trimmed.length < 120) {
      flushList();
      const isStampPaper = /stamp\s+paper/i.test(trimmed);
      htmlBlocks.push(
        `<p style="margin-top: 2px; margin-bottom: 12px; font-size: 1.05em; font-style: ${isStampPaper ? 'italic' : 'normal'}; font-weight: ${isStampPaper ? 'normal' : '700'}; text-align: center;">${escaped}</p>`
      );
      i++;
      continue;
    }
    isSecondContentLine = false;

    // ── Pattern 4.5: Contract Preamble Subject / Scope ──
    if (/^(?:Outsourcing\s+of|Construction\s+of|Provision\s+of|Supply\s+of|Engagement\s+of|Rendering\s+of)\b/i.test(trimmed)) {
      flushList();
      htmlBlocks.push(
        `<p style="margin-top: 8px; margin-bottom: 14px; font-size: 1.05em; text-align: center; line-height: 1.6;">${escaped}</p>`
      );
      i++;
      continue;
    }

    // ── Pattern 4.6: Prominent AGREEMENT Header ──
    if (/^(?:AGREEMENT|DRAFT\s+CONTRACT\s+AGREEMENT)$/i.test(trimmed)) {
      flushList();
      htmlBlocks.push(
        `<h3 style="margin-top: 22px; margin-bottom: 14px; font-size: 1.3em; font-weight: 800; text-align: center; text-decoration: underline; text-underline-offset: 4px; letter-spacing: 0.05em;">${escaped}</h3>`
      );
      i++;
      continue;
    }

    // ── Pattern 4.7: Date and Location Line / Contract Preamble Line ──
    if (/^(?:The\s+agreement\s+is\s+made|This\s+(?:contract|agreement))/i.test(trimmed)) {
      flushList();
      htmlBlocks.push(
        `<p style="margin-top: 8px; margin-bottom: 4px; font-size: 11pt; text-align: center; line-height: 1.5; color: #1e293b;">${escaped}</p>`
      );
      i++;
      continue;
    }

    // ── Pattern 4.8: Legal Parties Header (BETWEEN / AND) ──
    if (/^(?:BETWEEN|AND)$/i.test(trimmed)) {
      flushList();
      const isLower = /^(?:between|and)$/.test(trimmed);
      htmlBlocks.push(
        `<p style="margin-top: ${isLower ? '6px' : '14px'}; margin-bottom: 4px; font-size: ${isLower ? '11pt' : '1.1em'}; font-weight: ${isLower ? '700' : '800'}; text-align: center; color: ${isLower ? '#475569' : '#0f172a'}; text-transform: ${isLower ? 'lowercase' : 'uppercase'}; letter-spacing: ${isLower ? 'normal' : '0.06em'};">${escaped}</p>`
      );
      i++;
      continue;
    }

    // ── Pattern 4.9: Named Parties Under BETWEEN / AND ──
    if (
      /^(?:NGO\s*\/UN\s+agency|Company\/agent|Director|Managing\s+Director|Secretary|Collector|represented\s+by|--+\s*Successful\s+bidder|M\/s\b|The\s+Client\b|The\s+Contractor\b)/i.test(trimmed)
    ) {
      flushList();
      htmlBlocks.push(
        `<p style="margin-top: 4px; margin-bottom: 4px; font-size: 11pt; font-weight: 600; text-align: center; line-height: 1.5; color: #1e293b;">${escaped}</p>`
      );
      i++;
      continue;
    }

    // ── Pattern 4.91: Page Footer (e.g. "Page 2 of 3") ──
    if (/^Page\s+\d+\s+of\s+\d+$/i.test(trimmed)) {
      flushList();
      htmlBlocks.push(
        `<p style="margin-top: 20px; margin-bottom: 6px; font-size: 9.5pt; text-align: center; color: #64748b;">${escaped}</p>`
      );
      i++;
      continue;
    }

    // ── Pattern 4.95: Articles / Named Clauses (e.g. "ARTICLE—1", "ARTICLE 4. Duration") ──
    if (/^(?:ARTICLE|SECTION|CLAUSE|ANNEXURE)[\s\u2014\u2013\-\.:]+[A-Za-z0-9]+.*$/i.test(trimmed)) {
      flushList();
      htmlBlocks.push(
        `<h3 style="margin-top: 24px; margin-bottom: 8px; font-size: 1.2em; font-weight: 800; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 4px;">${escaped}</h3>`
      );
      i++;
      continue;
    }

    // ── Pattern 4.96: Standalone Clause Number Joiner (e.g. "4.1" followed by clause text) ──
    if (/^(\d+\.\d+(?:\.\d+)?|\d+[\.\)])\s*$/.test(trimmed) && i + 1 < rawLines.length) {
      const nextLine = rawLines[i + 1].trim();
      if (nextLine && !/^(\d+\.\d+|\d+[\.\)]|ARTICLE|SECTION|CLAUSE)/i.test(nextLine)) {
        flushList();
        const nextEscaped = nextLine.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        htmlBlocks.push(
          `<p style="margin-bottom: 12px; line-height: 1.65; text-align: justify; padding-left: 30px; text-indent: -30px;"><strong style="font-weight: 700;">${escaped}</strong> ${nextEscaped}</p>`
        );
        i += 2;
        continue;
      }
    }

    // ── Pattern 4.97: Universal Numbered / Lettered Clause (e.g. "4.13 The replacement...", "a) Cooking...") ──
    const clauseMatch = trimmed.match(/^(?:(\d+(?:\.\d+)+|\d+[\.\)])|([a-z][\.\)])|([A-Z][\.\)])|([ivxIVX]+[\.\)]))\s+(.*)/);
    if (clauseMatch) {
      flushList();
      const numPart = clauseMatch[1] || clauseMatch[2] || clauseMatch[3] || clauseMatch[4];
      const bodyPart = clauseMatch[5] || '';
      const isSub = /^[a-z][\.\)]|^[ivxIVX]+[\.\)]/.test(numPart);
      const padLeft = isSub ? '44px' : '30px';
      const indent = isSub ? '-22px' : '-30px';
      const escNum = numPart.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const escBody = bodyPart.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      htmlBlocks.push(
        `<p style="margin-bottom: 12px; line-height: 1.65; text-align: justify; padding-left: ${padLeft}; text-indent: ${indent};"><strong style="font-weight: 700;">${escNum}</strong> ${escBody}</p>`
      );
      i++;
      continue;
    }

    // ── Pattern 5: Numbered Section Headings (e.g. "1. Project Details", "2. Scope of Work") ──
    const sectionHeadingMatch = trimmed.match(/^(\d+[\.\)]\s+[A-Z][A-Za-z0-9\s,&()/-]{2,70})$/);
    if (sectionHeadingMatch && !trimmed.endsWith('.')) {
      flushList();
      htmlBlocks.push(
        `<h3 style="margin-top: 24px; margin-bottom: 10px; font-size: 1.25em; font-weight: 700; color: #002d62; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 5px;">${escaped}</h3>`
      );
      i++;
      continue;
    }

    // ── Pattern 6: Sub-clause numbering (e.g. "1.1 The Client is...", "3.2 The following...") ──
    const subClauseMatch = trimmed.match(/^(\d+\.\d+(?:\.\d+)?|\b[A-Z]\.\d+)\s+(.*)/);
    if (subClauseMatch) {
      flushList();
      htmlBlocks.push(
        `<p style="margin-bottom: 10px; line-height: 1.6; font-size: 14px;"><strong style="color: #002d62;">${subClauseMatch[1]}</strong> ${subClauseMatch[2]}</p>`
      );
      i++;
      continue;
    }

    // ── Pattern 6.5: Payment Conditions Block ──
    if (/^Payment\s+Conditions/i.test(trimmed)) {
      flushList();
      htmlBlocks.push(
        `<h4 style="margin-top: 18px; margin-bottom: 8px; font-size: 1.05em; font-weight: 700; color: #0f172a;">${escaped}</h4>`
      );
      let pIdx = i + 1;
      const paymentBullets: string[] = [];
      let currentBullet = '';

      while (pIdx < rawLines.length) {
        const pLine = rawLines[pIdx].trim();
        if (!pLine) {
          pIdx++;
          continue;
        }
        if (/^(?:\d+[\.\)]\s+[A-Z]|SIGNATURES)/i.test(pLine)) {
          break;
        }
        if (currentBullet && (/^[a-z]/.test(pLine) || pLine.length < 25 || !/[.:;!?\)\"]$/.test(currentBullet))) {
          currentBullet += ' ' + pLine;
        } else {
          if (currentBullet) paymentBullets.push(currentBullet);
          currentBullet = pLine.replace(/^[•●▪\-\*\+]\s*/, '');
        }
        pIdx++;
      }
      if (currentBullet) paymentBullets.push(currentBullet);

      if (paymentBullets.length > 0) {
        const bulletsHtml = paymentBullets
          .map((b) => `<li style="margin-bottom: 5px; line-height: 1.6;">${b}</li>`)
          .join('');
        htmlBlocks.push(`<ul style="margin-top: 6px; margin-bottom: 16px; padding-left: 24px; color: #1e293b;">${bulletsHtml}</ul>`);
      }
      i = pIdx;
      continue;
    }

    // ── Pattern 7: Section Highlight Headers (e.g. "Items EXCLUDED...") ──
    if (/^(?:Items\s+EXCLUDED.*|By\s+Client:|By\s+Contractor:)/i.test(trimmed)) {
      flushList();
      htmlBlocks.push(
        `<h4 style="margin-top: 18px; margin-bottom: 6px; font-size: 1.05em; font-weight: 700;">${escaped}</h4>`
      );
      i++;
      continue;
    }

    // ── Pattern 8: Key-Value Pairs (e.g. "Cement: Ultratech / ACC / equivalent") ──
    const kvMatch = trimmed.match(/^([A-Za-z0-9_\s]{2,35}:)\s*(.+)/);
    if (kvMatch && !kvMatch[1].toLowerCase().startsWith('http')) {
      flushList();
      htmlBlocks.push(
        `<p style="margin-bottom: 6px; line-height: 1.5; font-size: 13.5px;"><strong style="color: #334155; min-width: 120px; display: inline-block;">${kvMatch[1]}</strong> ${kvMatch[2]}</p>`
      );
      i++;
      continue;
    }

    // ── Pattern 9: Explicit Bullet Points Only ──
    const isExplicitBullet =
      (/^[•●▪]\s*(.*)/.test(trimmed) || /^\s*[\-\*]\s+[A-Za-z0-9]/.test(trimmed)) &&
      !/^(?:Annexure|Draft|Format|Contract|Agreement|Between|Director|Article|Section|Schedule)\b/i.test(
        trimmed.replace(/^[•●▪\-\*]\s*/, '')
      );
    if (isExplicitBullet) {
      const bulletContent = trimmed.replace(/^[•●▪]\s*|^\s*[\-\*]\s+/, '').trim();
      if (bulletContent.length > 1) {
        if (listType !== 'ul') {
          flushList();
        }
        listType = 'ul';
        currentListItems.push(bulletContent);
        i++;
        continue;
      }
    }

    // ── Pattern 10: Standard Paragraph ──
    flushList();
    htmlBlocks.push(`<p style="margin-bottom: 10px; line-height: 1.6; font-size: 14px;">${escaped}</p>`);
    i++;
  }

  flushList();
  return htmlBlocks.join('\n');
}

// ─── Resolve dynamic placeholders ({YYYY} {YY} {MM} {DD}) ──────────────
// ─── Tab Definitions ────────────────────────────────────────

type TabKey = 'general' | 'branding' | 'departments' | 'warehouses' | 'forms' | 'form-documents' | 'email-templates' | 'documents-contracts' | 'doc-serialization' | 'budget-logic';

interface TabDef {
  key: TabKey;
  label: string;
  icon: typeof Settings;
}

const TABS: TabDef[] = [
  { key: 'general',             label: 'General',                icon: Settings },
  { key: 'branding',            label: 'Branding',               icon: Palette },
  { key: 'departments',         label: 'Departments',            icon: Building2 },
  { key: 'warehouses',          label: 'Warehouses',             icon: Building2 },
  { key: 'forms',               label: 'Forms Settings',         icon: FileText },
  { key: 'form-documents',      label: 'Required Documents',     icon: FileCheck },
  { key: 'email-templates',     label: 'Email Templates',        icon: Mail },
  { key: 'documents-contracts', label: 'Documents & Contracts',  icon: FileSignature },
  { key: 'doc-serialization',   label: 'Document Serialization', icon: Hash },
  { key: 'budget-logic',        label: 'Budget Settings',        icon: Wallet },
];

const VALID_TABS: TabKey[] = [
  'general', 'branding', 'departments', 'warehouses', 'forms',
  'form-documents', 'email-templates', 'documents-contracts',
  'doc-serialization', 'budget-logic'
];

const SETTINGS_DETAIL_TABS = TABS.map(({ key, label, icon }) => ({ id: key, label, icon }));

// ─── Email Template Labels & Placeholders ───────────────────

const EMAIL_TEMPLATE_LABELS: Record<string, string> = {
  vendor_onboarding_invitation: 'Supplier Onboarding Invitation',
  vendor_approval_credentials: 'Vendor Portal Credentials',
  vendor_password_setup: 'Vendor Password Setup',
  vendor_rejection_resubmit: 'Onboarding Revision Required',
  vendor_invite_expired_notice: 'Vendor Invitation Expired (Customer Notice)',
  vendor_rejection: 'Vendor Rejection Notice',
  rfq_invitation: 'RFQ Invitation (Existing Vendor)',
  new_vendor_rfq_invitation: 'RFQ Invitation (New Vendor)',
  rfq_approval: 'RFQ Approval Request',
  quotation_approval: 'Quotation Approval Request',
  quotation_submitted: 'Quotation Submitted Notification',
  vendor_winning: 'Vendor Winning Notification',
  vendor_not_selected: 'Vendor Not Selected',
  vendor_quotation_returned: 'Quotation Returned to Vendor',
  quotation_returned_review: 'Quotation Returned for Re-review',
  po_to_vendor: 'Purchase Order to Vendor',
  po_info_copy: 'PO Info Copy (CC Vendors)',
  po_approval: 'Purchase Order Approval Request',
  po_returned: 'Purchase Order Returned',
  invoice_approval: 'Purchase Invoice Approval Request',
  invoice_submission_info: 'Invoice Submitted (Info Copy)',
  vendor_invoice_received: 'Vendor Invoice Received',
  vendor_dispatch_note_received: 'Vendor Dispatch Note Received',
  payment_approval: 'Payment Voucher Approval Request',
  payment_voucher_created: 'Payment Voucher Created (Vendor Notice)',
  contract_to_vendor: 'Contract Sent to Vendor',
  contract_signed_admin: 'Contract Signed by Vendor (Admin Alert)',
  contract_terminated_vendor: 'Contract Terminated (Vendor Notice)',
  document_expiration_alert: 'Vendor Document Expiration Alert',
  form_approval: 'Form Submission Approval Request',
  form_return: 'Form Submission Returned',
  form_returned_review: 'Form Returned for Re-review',
  custom_form_assigned: 'Custom Form Assigned to Vendor',
  custom_form_submitted: 'Custom Form Submitted by Vendor',
};

const EMAIL_TEMPLATE_KEYS = Object.keys(EMAIL_TEMPLATE_LABELS);

const EMAIL_PLACEHOLDERS: Record<string, string> = {
  '{{recipient}}': 'Recipient name (contact person or vendor name)',
  '{{vendorName}}': 'Vendor company name',
  '{{company}}': 'Your company name',
  '{{rfqNumber}}': 'RFQ number',
  '{{rfqTitle}}': 'RFQ title',
  '{{poNumber}}': 'Purchase Order number',
  '{{invoiceNumber}}': 'Invoice number',
  '{{voucherNumber}}': 'Payment Voucher number',
  '{{contractNumber}}': 'Contract number',
  '{{contractValue}}': 'Contract value',
  '{{currency}}': 'Currency code',
  '{{winningVendorName}}': 'Name of the winning vendor',
  '{{returnedByLevel}}': 'Approval level number',
  '{{invitationExpiryDays}}': 'Number of days until the onboarding invitation expires (set in Company Settings > Time Limits)',
  '{{resubmissionDeadlineDays}}': 'Number of days the vendor has to resubmit after rejection (set in Company Settings > Time Limits)',
};

// ─── Standard Embedded Units Preset List ─────────────────────

interface EmbeddedUnit {
  name: string;
  category: string;
}

const EMBEDDED_STANDARD_UNITS: EmbeddedUnit[] = [
  // Weight & Mass
  { name: 'Kilogram', category: 'Weight & Mass' },
  { name: 'Gram', category: 'Weight & Mass' },
  { name: 'Milligram', category: 'Weight & Mass' },
  { name: 'Metric Ton', category: 'Weight & Mass' },
  { name: 'Quintal', category: 'Weight & Mass' },
  { name: 'Pound', category: 'Weight & Mass' },

  // Volume & Liquids
  { name: 'Litre', category: 'Volume & Liquids' },
  { name: 'Millilitre', category: 'Volume & Liquids' },
  { name: 'Gallon', category: 'Volume & Liquids' },
  { name: 'Cubic Metre', category: 'Volume & Liquids' },
  { name: 'Barrel', category: 'Volume & Liquids' },

  // Length & Distance
  { name: 'Metre', category: 'Length & Distance' },
  { name: 'Centimetre', category: 'Length & Distance' },
  { name: 'Millimetre', category: 'Length & Distance' },
  { name: 'Feet', category: 'Length & Distance' },
  { name: 'Inch', category: 'Length & Distance' },
  { name: 'Yard', category: 'Length & Distance' },
  { name: 'Kilometre', category: 'Length & Distance' },

  // Area
  { name: 'Square Metre', category: 'Area' },
  { name: 'Square Feet', category: 'Area' },
  { name: 'Square Yard', category: 'Area' },
  { name: 'Acre', category: 'Area' },
  { name: 'Hectare', category: 'Area' },

  // Quantity & Count
  { name: 'Piece', category: 'Quantity & Count' },
  { name: 'Box', category: 'Quantity & Count' },
  { name: 'Pack', category: 'Quantity & Count' },
  { name: 'Packet', category: 'Quantity & Count' },
  { name: 'Set', category: 'Quantity & Count' },
  { name: 'Pair', category: 'Quantity & Count' },
  { name: 'Roll', category: 'Quantity & Count' },
  { name: 'Dozen', category: 'Quantity & Count' },
  { name: 'Bundle', category: 'Quantity & Count' },
  { name: 'Carton', category: 'Quantity & Count' },
  { name: 'Bag', category: 'Quantity & Count' },
  { name: 'Container', category: 'Quantity & Count' },
  { name: 'Drum', category: 'Quantity & Count' },

  // Time & Service
  { name: 'Hour', category: 'Time & Service' },
  { name: 'Day', category: 'Time & Service' },
  { name: 'Month', category: 'Time & Service' },
  { name: 'Year', category: 'Time & Service' },
  { name: 'Shift', category: 'Time & Service' },
  { name: 'Man-day', category: 'Time & Service' },
];

// ─── Component ──────────────────────────────────────────────

export default function CompanySettingsPage() {
  const navigate = useNavigate();
  const { hasPermission, user, roles } = useAuth();

  const isSuperAdmin = (roles || []).some((r: any) => {
    const roleStr = String(typeof r === 'string' ? r : r?.roleName || r?.name || '').toLowerCase().trim();
    return (
      roleStr === 'super admin' ||
      roleStr === 'superadmin' ||
      roleStr === 'administrator' ||
      roleStr === 'company_admin'
    );
  });

  const isBranchAdmin = (roles || []).some((r: any) => {
    const roleStr = String(typeof r === 'string' ? r : r?.roleName || r?.name || '').toLowerCase().trim();
    return (
      roleStr === 'admin' ||
      roleStr === 'branch admin' ||
      roleStr === 'branch_admin' ||
      roleStr === 'branch manager' ||
      roleStr === 'branch_manager'
    );
  });

  const [branchFlags, setBranchFlags] = useState<BranchSettingsFlagsMap>(() =>
    resolveBranchSettingsFlags(user?.branchSettingsFlags)
  );
  const [branchFlagsLoaded, setBranchFlagsLoaded] = useState<boolean>(isSuperAdmin);
  const [showBranchPermissionsModal, setShowBranchPermissionsModal] = useState(false);

  useEffect(() => {
    if (isSuperAdmin) {
      setBranchFlagsLoaded(true);
      return;
    }
    if (!isBranchAdmin) {
      setBranchFlagsLoaded(true);
      return;
    }
    let cancelled = false;
    companySettingsService
      .getMyBranchSettingsFlags()
      .then((res) => {
        if (!cancelled) {
          setBranchFlags(resolveBranchSettingsFlags(res.flags));
          setBranchFlagsLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setBranchFlagsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isSuperAdmin, isBranchAdmin]);

  const hasFlag = useCallback(
    (flagKey: BranchSettingFlagKey): boolean => {
      if (isSuperAdmin) return true;
      return Boolean(branchFlags[flagKey]);
    },
    [isSuperAdmin, branchFlags]
  );

  const canAccessCompanySettings =
    isSuperAdmin || (isBranchAdmin && hasAnyBranchSettingFlag(branchFlags));

  const visibleTabs = useMemo(() => {
    if (isSuperAdmin) return TABS;
    return TABS.filter((tab) =>
      BRANCH_SETTING_FLAG_DEFS.some((def) => def.tab === tab.key && branchFlags[def.key] === true)
    );
  }, [isSuperAdmin, branchFlags]);

  const visibleDetailTabs = useMemo(
    () => visibleTabs.map(({ key, label, icon }) => ({ id: key, label, icon })),
    [visibleTabs]
  );

  const hasCreatePermission = canAccessCompanySettings;
  const [viewOnlyBypass, setViewOnlyBypass] = useState(false);
  const canCreateSettings = canAccessCompanySettings && !viewOnlyBypass;
  const noPermissionTitle = "Super Admin has not allowed this action. You do not have permission to modify company settings.";
  const disabledActionStyle = !canCreateSettings ? { opacity: 0.6, cursor: 'not-allowed', pointerEvents: 'auto' as const } : undefined;

  // Passcode & Access control check
  const [isPasscodeProtected, setIsPasscodeProtected] = useState<boolean>(false);
  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [checkingPasscodeStatus, setCheckingPasscodeStatus] = useState<boolean>(true);

  // Super Admin or authorized Branch Admin fetches settings data
  const isDataFetchEnabled =
    canAccessCompanySettings &&
    (!isSuperAdmin || isUnlocked || (!checkingPasscodeStatus && !isPasscodeProtected) || !canCreateSettings);

  // Data
  const { data: departments, loading, reload } = useServiceData(
    () => companySettingsService.listDepartments(),
    [] as Department[],
    [],
    { cacheTtlMs: 60000, enabled: isDataFetchEnabled }
  );

  const { data: categories, reload: reloadCategories } = useServiceData(
    () => companySettingsService.listCategories(),
    [] as Category[],
    [],
    { cacheTtlMs: 60000, enabled: isDataFetchEnabled }
  );

  const { data: units, reload: reloadUnits } = useServiceData(
    () => companySettingsService.listUnits(),
    [] as Unit[],
    [],
    { cacheTtlMs: 60000, enabled: isDataFetchEnabled }
  );

  const { data: positions, reload: reloadPositions } = useServiceData(
    () => companySettingsService.listPositions(),
    [] as Position[],
    [],
    { cacheTtlMs: 60000, enabled: isDataFetchEnabled }
  );

  const { data: paymentTerms, reload: reloadPaymentTerms } = useServiceData(
    () => companySettingsService.listPaymentTerms(),
    [] as PaymentTerm[],
    [],
    { cacheTtlMs: 60000, enabled: isDataFetchEnabled }
  );

  const { data: requiredDocuments, loading: requiredDocsLoading, reload: reloadRequiredDocuments } = useServiceData(
    () => companySettingsService.listRequiredDocuments(),
    [] as RequiredDocument[],
    [],
    { cacheTtlMs: 30000, enabled: isDataFetchEnabled }
  );

  // ── Warehouses State ──
  const { data: warehouses, loading: warehousesLoading, reload: reloadWarehouses } = useServiceData(
    () => companySettingsService.listWarehouses(true),
    [] as Warehouse[],
    [],
    { cacheTtlMs: 30000, enabled: isDataFetchEnabled }
  );

  const [warehouseSearch, setWarehouseSearch] = useState('');
  const [warehouseTypeFilter, setWarehouseTypeFilter] = useState('ALL');
  const [showWarehouseModal, setShowWarehouseModal] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState<Warehouse | null>(null);

  const [whCode, setWhCode] = useState('');
  const [whName, setWhName] = useState('');
  const [whType, setWhType] = useState('Central Warehouse');
  const [whAddress, setWhAddress] = useState('');
  const [whCity, setWhCity] = useState('');
  const [whCountry, setWhCountry] = useState('');
  const [whContactPerson, setWhContactPerson] = useState('');
  const [whCountryCode, setWhCountryCode] = useState('+91');
  const [whPhone, setWhPhone] = useState('');
  const [whEmail, setWhEmail] = useState('');
  const [whIsDefault, setWhIsDefault] = useState(false);
  const [whIsActive, setWhIsActive] = useState(true);

  const filteredWarehouses = useMemo(() => {
    return warehouses.filter((wh) => {
      const matchType = warehouseTypeFilter === 'ALL' || wh.type === warehouseTypeFilter;
      if (!matchType) return false;

      if (!warehouseSearch.trim()) return true;
      const q = warehouseSearch.toLowerCase().trim();
      return (
        wh.code.toLowerCase().includes(q) ||
        wh.name.toLowerCase().includes(q) ||
        wh.type.toLowerCase().includes(q) ||
        (wh.city && wh.city.toLowerCase().includes(q)) ||
        (wh.address && wh.address.toLowerCase().includes(q)) ||
        (wh.contactPerson && wh.contactPerson.toLowerCase().includes(q))
      );
    });
  }, [warehouses, warehouseTypeFilter, warehouseSearch]);

  const openWarehouseModal = useCallback((wh: Warehouse | null) => {
    if (wh) {
      setEditingWarehouse(wh);
      setWhCode(wh.code);
      setWhName(wh.name);
      setWhType(wh.type || 'Central Warehouse');
      setWhAddress(wh.address || '');
      setWhCity(wh.city || '');
      setWhCountry(wh.country || '');
      setWhContactPerson(wh.contactPerson || '');

      let dial = '+91';
      let phoneDigits = wh.phone || '';
      if (phoneDigits.startsWith('+')) {
        const found = COUNTRY_CODES.find((c) => phoneDigits.startsWith(c.dial));
        if (found) {
          dial = found.dial;
          phoneDigits = phoneDigits.slice(found.dial.length).trim();
        }
      }
      setWhCountryCode(dial);
      setWhPhone(phoneDigits);
      setWhEmail(wh.email || '');
      setWhIsDefault(wh.isDefault || false);
      setWhIsActive(wh.isActive ?? true);
    } else {
      setEditingWarehouse(null);
      setWhCode(`WH-00${warehouses.length + 1}`);
      setWhName('');
      setWhType('Central Warehouse');
      setWhAddress('');
      setWhCity('');
      setWhCountry('');
      setWhContactPerson('');
      setWhCountryCode('+91');
      setWhPhone('');
      setWhEmail('');
      setWhIsDefault(warehouses.length === 0);
      setWhIsActive(true);
    }
    setShowWarehouseModal(true);
  }, [warehouses.length]);

  const handleSaveWarehouse = useCallback(async () => {
    if (!canCreateSettings) return;
    if (!whCode.trim() || !whName.trim()) {
      setPageMsg('Warehouse Code and Name are required.');
      return;
    }
    setActionLoading(true);
    try {
      const formattedPhone = whPhone.trim() ? `${whCountryCode} ${whPhone.trim()}` : undefined;
      const payload: Partial<Warehouse> = {
        code: whCode.trim().toUpperCase(),
        name: whName.trim(),
        type: whType,
        address: whAddress.trim() || undefined,
        city: whCity.trim() || undefined,
        country: whCountry.trim() || undefined,
        contactPerson: whContactPerson.trim() || undefined,
        phone: formattedPhone,
        email: whEmail.trim() || undefined,
        isDefault: whIsDefault,
        isActive: whIsActive,
      };

      if (editingWarehouse) {
        await companySettingsService.updateWarehouse(editingWarehouse.id, payload);
        setPageMsg(`Warehouse ${payload.code} updated successfully.`);
      } else {
        await companySettingsService.createWarehouse(payload);
        setPageMsg(`Warehouse ${payload.code} created successfully.`);
      }
      setShowWarehouseModal(false);
      reloadWarehouses();
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to save warehouse');
    } finally {
      setActionLoading(false);
    }
  }, [canCreateSettings, whCode, whName, whType, whAddress, whCity, whCountry, whContactPerson, whCountryCode, whPhone, whEmail, whIsDefault, whIsActive, editingWarehouse, reloadWarehouses]);

  const handleSetDefaultWarehouse = useCallback(async (id: string) => {
    if (!canCreateSettings) return;
    try {
      await companySettingsService.setDefaultWarehouse(id);
      setPageMsg('Default Ship-To Warehouse updated.');
      reloadWarehouses();
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to set default warehouse');
    }
  }, [canCreateSettings, reloadWarehouses]);

  // UI state
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab') as TabKey | null;
  const [activeTab, setActiveTab] = useState<TabKey>(() => {
    if (urlTab && VALID_TABS.includes(urlTab)) {
      return urlTab;
    }
    return 'general';
  });

  const prevUrlTabRef = useRef<TabKey | null>(urlTab);
  useEffect(() => {
    if (urlTab !== prevUrlTabRef.current) {
      prevUrlTabRef.current = urlTab;
      const valid = urlTab && VALID_TABS.includes(urlTab) ? urlTab : 'general';
      setActiveTab(valid);
    }
  }, [urlTab]);

  const handleTabChange = useCallback((key: string) => {
    const nextTab = key as TabKey;
    prevUrlTabRef.current = nextTab;
    setActiveTab(nextTab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextTab === 'general') {
        next.delete('tab');
      } else {
        next.set('tab', nextTab);
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  const [docContractSubTab, setDocContractSubTab] = useState<'contracts' | 'doc-templates'>('contracts');

  // ── Document Serialization Sequences ──
  const [sequences, setSequences] = useState<SequenceSetting[]>([]);
  const [seqLoading, setSeqLoading] = useState(false);
  const [seqSaving, setSeqSaving] = useState<string | null>(null);
  const [seqErrMsg, setSeqErrMsg] = useState<string | null>(null);
  const [seqSuccessInfo, setSeqSuccessInfo] = useState<{ label: string; preview: string } | null>(null);
  const [seqEdits, setSeqEdits] = useState<Record<string, Partial<SequenceSetting>>>({});

  const fetchSequences = useCallback(async () => {
    setSeqLoading(true);
    setSeqErrMsg(null);
    try {
      const list = await companySettingsService.listSequenceSettings();
      setSequences(list);
      // Initialize edits from fetched data
      const edits: Record<string, Partial<SequenceSetting>> = {};
      list.forEach((s) => { edits[s.entityType] = { ...s }; });
      setSeqEdits(edits);
    } catch (error) {
      setSeqErrMsg(error instanceof Error ? error.message : 'Could not load document number formats.');
    } finally {
      setSeqLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'doc-serialization' && !sequences.length) fetchSequences();
  }, [activeTab, fetchSequences, sequences.length]);

  const handleSeqFieldChange = useCallback((entityType: string, field: keyof SequenceSetting, value: string | number) => {
    if (!canCreateSettings) return;
    setSeqEdits((prev) => ({
      ...prev,
      [entityType]: { ...prev[entityType], [field]: value },
    }));
  }, [canCreateSettings]);

  const handleSeqSave = useCallback(async (entityType: string) => {
    if (!canCreateSettings) return;
    const edit = seqEdits[entityType];
    if (!edit || seqSaving || sequenceErrors(edit).length) return;
    setSeqSaving(entityType);
    setSeqErrMsg(null);
    setSeqSuccessInfo(null);
    try {
      const updated = await companySettingsService.updateSequenceSetting({
        entityType,
        prefix: String(edit.prefix ?? ''),
        suffix: String(edit.suffix ?? ''),
        nextNumber: Number(edit.nextNumber ?? 1),
        paddingLength: Number(edit.paddingLength ?? 4),
        resetFrequency: String(edit.resetFrequency ?? 'NEVER'),
        periodStartDate: edit.periodStartDate ? String(edit.periodStartDate) : null,
        periodEndDate: edit.periodEndDate ? String(edit.periodEndDate) : null,
      });
      setSequences((prev) => prev.map((s) => s.entityType === entityType ? { ...s, ...updated } : s));
      setSeqEdits(previous => ({ ...previous, [entityType]: { ...updated } }));
      const meta = SEQUENCE_TYPES.find(type => type.key === entityType);
      setSeqSuccessInfo({ label: meta?.label ?? entityType, preview: sequencePreview(updated) });

    } catch (err) {
      setSeqErrMsg(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSeqSaving(null);
    }
  }, [seqEdits, canCreateSettings, seqSaving]);

  const [isBackfilling, setIsBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState<{ updated: number; nextCounter: number } | null>(null);
  const [showBackfillSuccess, setShowBackfillSuccess] = useState(false);

  const runBackfill = useCallback(async () => {
    if (!canCreateSettings) return;
    setIsBackfilling(true);
    setBackfillResult(null);
    try {
      const result = await companySettingsService.backfillSupplierCodes();
      setBackfillResult(result);
      setShowBackfillSuccess(true);
      // Reload sequences so counter reflects the new value
      const settings = await companySettingsService.listSequenceSettings();
      if (settings.length) {
        setSequences(settings);
        setSeqEdits(previous => {
          const edits = { ...previous };
          for (const row of settings) {
            if (row.entityType === 'SUPPLIER_CODE' || !edits[row.entityType]) edits[row.entityType] = { ...row };
          }
          return edits;
        });
      }
    } catch (err) {
      setConfirmModalConfig({
        isOpen: true,
        title: 'Backfill Failed',
        message: err instanceof Error ? err.message : 'Something went wrong. Please try again.',
        variant: 'danger',
        confirmText: 'OK',
        onConfirm: () => setConfirmModalConfig(null),
      });
    } finally {
      setIsBackfilling(false);
    }
  }, [canCreateSettings]);

  const handleBackfillSuppliers = useCallback(() => {
    if (!canCreateSettings) return;
    setConfirmModalConfig({
      isOpen: true,
      title: 'Assign Supplier Codes',
      message: 'This will assign sequential supplier codes to all existing vendors that do not have one. New vendors will continue from the next counter. Continue?',
      variant: 'primary',
      confirmText: 'Yes, Assign Codes',
      cancelText: 'Cancel',
      onConfirm: runBackfill,
    });
  }, [runBackfill, canCreateSettings]);



  const [search, setSearch] = useState('');
  const [expandedDept, setExpandedDept] = useState<Set<string>>(new Set());
  const [pageMsg, setPageMsg] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const { language, setLanguage, t } = useLanguage();
  const [langMsg, setLangMsg] = useState<string | null>(null);

  // Auto-dismiss language toast notification after 3 seconds
  useEffect(() => {
    if (!langMsg) return;
    const timer = setTimeout(() => {
      setLangMsg(null);
    }, 3000);
    return () => clearTimeout(timer);
  }, [langMsg]);

  // Currency default
  const { companyDefaultCurrency: ctxDefaultCurrency, setCompanyDefaultCurrency } = useCurrency();
  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [pendingCurrency, setPendingCurrency] = useState<string | null>(null);
  const [savingCurrency, setSavingCurrency] = useState(false);

  // Portal name
  const [portalName, setPortalName] = useState('Employee');
  const [pendingPortalName, setPendingPortalName] = useState<string | null>(null);

  // Time limit settings
  const [invitationExpiryHours, setInvitationExpiryHours] = useState(168);
  const [resubmissionDeadlineHours, setResubmissionDeadlineHours] = useState(72);
  const [pendingInvitationExpiry, setPendingInvitationExpiry] = useState<number | null>(null);
  const [pendingResubmissionDeadline, setPendingResubmissionDeadline] = useState<number | null>(null);
  const [pendingMaxUsers, setPendingMaxUsers] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const p = await companySettingsService.getCompanyProfile();
        setProfile(p);
        setInvitationExpiryHours(p.invitationExpiryHours ?? 168);
        setResubmissionDeadlineHours(p.resubmissionDeadlineHours ?? 72);
        setPortalName(p.primaryPortalName || 'Employee');
      } catch {
        // ignore
      }
    })();
  }, []);

  // ── Passcode Protection State ──
  const [lockPasscode, setLockPasscode] = useState<string>('');
  const [lockError, setLockError] = useState<string | null>(null);
  const [verifyingLock, setVerifyingLock] = useState<boolean>(false);
  const [showPasscodeModal, setShowPasscodeModal] = useState<boolean>(false);
  const [passcodeModalMode, setPasscodeModalMode] = useState<'set' | 'change' | 'remove'>('set');

  // Passcode Modal Form State
  const [passcodeCurrent, setPasscodeCurrent] = useState<string>('');
  const [passcodeNew, setPasscodeNew] = useState<string>('');
  const [passcodeConfirm, setPasscodeConfirm] = useState<string>('');
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [passcodeSaving, setPasscodeSaving] = useState<boolean>(false);
  const [showPasscodeText, setShowPasscodeText] = useState<boolean>(false);
  const [showCurrentPasscodeText, setShowCurrentPasscodeText] = useState<boolean>(false);

  useEffect(() => {
    if (!isSuperAdmin && !branchFlagsLoaded) return;
    if (!hasFlag('general.access_password')) {
      setIsUnlocked(true);
      setIsPasscodeProtected(false);
      setCheckingPasscodeStatus(false);
      return;
    }

    let isMounted = true;
    (async () => {
      try {
        setCheckingPasscodeStatus(true);
        const res = await companySettingsService.getSettingsPasswordStatus();
        if (!isMounted) return;
        setIsPasscodeProtected(res.isPasswordProtected);
        if (res.isPasswordProtected) {
          setIsUnlocked(false);
        } else {
          setIsUnlocked(true);
        }
      } catch {
        if (!isMounted) return;
        setIsUnlocked(true);
        setIsPasscodeProtected(false);
      } finally {
        if (isMounted) {
          setCheckingPasscodeStatus(false);
        }
      }
    })();

    return () => {
      isMounted = false;
      sessionStorage.removeItem('heliflow_cs_unlocked');
    };
  }, [isSuperAdmin, branchFlagsLoaded, hasFlag]);

  const handleUnlock = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lockPasscode.trim()) return;
    setVerifyingLock(true);
    setLockError(null);
    try {
      const res = await companySettingsService.verifySettingsPassword(lockPasscode.trim());
      if (res.verified) {
        setIsUnlocked(true);
        setViewOnlyBypass(false);
        setLockPasscode('');
      } else {
        setLockError('Incorrect Security Passcode. Access Denied.');
      }
    } catch (err) {
      setLockError(err instanceof Error ? err.message : 'Incorrect Security Passcode');
    } finally {
      setVerifyingLock(false);
    }
  }, [lockPasscode]);

  const handleSavePasscode = useCallback(async () => {
    if (!canCreateSettings) return;
    if (passcodeModalMode === 'remove') {
      if (!passcodeCurrent.trim()) {
        setPasscodeError('Current passcode is required to disable protection');
        return;
      }
      setPasscodeSaving(true);
      setPasscodeError(null);
      try {
        await companySettingsService.removeSettingsPassword(passcodeCurrent.trim());
        sessionStorage.removeItem('heliflow_cs_unlocked');
        setIsPasscodeProtected(false);
        setIsUnlocked(true);
        setShowPasscodeModal(false);
        setPasscodeCurrent('');
        setPasscodeNew('');
        setPasscodeConfirm('');
        setPageMsg('Company Settings Security Passcode disabled.');
      } catch (err) {
        setPasscodeError(err instanceof Error ? err.message : 'Incorrect passcode. Could not disable protection.');
      } finally {
        setPasscodeSaving(false);
      }
      return;
    }

    if (passcodeNew.trim().length < 4) {
      setPasscodeError('New passcode must be at least 4 characters');
      return;
    }
    if (passcodeNew !== passcodeConfirm) {
      setPasscodeError('Passcodes do not match');
      return;
    }
    if (isPasscodeProtected && passcodeModalMode === 'change' && !passcodeCurrent.trim()) {
      setPasscodeError('Current passcode is required');
      return;
    }

    setPasscodeSaving(true);
    setPasscodeError(null);
    try {
      await companySettingsService.updateSettingsPassword(passcodeNew.trim(), isPasscodeProtected ? passcodeCurrent.trim() : undefined);
      setIsPasscodeProtected(true);
      setIsUnlocked(true);
      setShowPasscodeModal(false);
      setPasscodeCurrent('');
      setPasscodeNew('');
      setPasscodeConfirm('');
      setPageMsg('Company Settings Security Passcode updated successfully.');
    } catch (err) {
      setPasscodeError(err instanceof Error ? err.message : 'Failed to save passcode');
    } finally {
      setPasscodeSaving(false);
    }
  }, [passcodeModalMode, passcodeCurrent, passcodeNew, passcodeConfirm, isPasscodeProtected, canCreateSettings]);

  // The currently saved currency from the backend
  const savedCurrency = profile?.defaultCurrency || ctxDefaultCurrency;
  // Effective display value: use pending if different from saved, else saved
  const displayCurrency = pendingCurrency !== null ? pendingCurrency : savedCurrency;
  const hasPendingChange = pendingCurrency !== null && pendingCurrency !== savedCurrency;

  const handleCurrencySelect = useCallback((code: string) => {
    if (!canCreateSettings) return;
    // Just store the selection - don't save yet
    setPendingCurrency(code);
  }, [canCreateSettings]);

  const hasPortalNameChange = pendingPortalName !== null && pendingPortalName !== portalName;
  const hasMaxUsersChange = pendingMaxUsers !== null && pendingMaxUsers !== (profile?.maxUsers ?? 50);

  const hasTimeLimitChanges = (pendingInvitationExpiry !== null && pendingInvitationExpiry !== invitationExpiryHours) ||
    (pendingResubmissionDeadline !== null && pendingResubmissionDeadline !== resubmissionDeadlineHours);

  // ── White Label / Branding ──
  const { primaryColor: contextPrimaryColor, refresh: refreshBranding, applyProfile: applyBranding, setPrimaryColor: setContextPrimaryColor } = useBranding();

  const handleSaveGeneralSettings = useCallback(async () => {
    if (!canCreateSettings) return;
    const currencyToSave = pendingCurrency || savedCurrency;
    const invExpiry = pendingInvitationExpiry !== null ? pendingInvitationExpiry : invitationExpiryHours;
    const resubDeadline = pendingResubmissionDeadline !== null ? pendingResubmissionDeadline : resubmissionDeadlineHours;
    const nameToSave = pendingPortalName !== null ? pendingPortalName : portalName;

    if (!hasPendingChange && !hasTimeLimitChanges && !hasPortalNameChange && !hasMaxUsersChange) return;

    setSavingCurrency(true);
    setPageMsg(null);
    try {
      const payload: Record<string, unknown> = {
        defaultCurrency: currencyToSave,
      };
      if (hasTimeLimitChanges) {
        payload.invitationExpiryHours = invExpiry;
        payload.resubmissionDeadlineHours = resubDeadline;
      }
      if (hasPortalNameChange) {
        payload.primaryPortalName = nameToSave;
      }
      if (hasMaxUsersChange) {
        payload.maxUsers = pendingMaxUsers;
      }
      const updated = await companySettingsService.updateCompanyProfile(payload);
      setProfile(updated);
      setCompanyDefaultCurrency(currencyToSave);
      setInvitationExpiryHours(updated.invitationExpiryHours);
      setResubmissionDeadlineHours(updated.resubmissionDeadlineHours);
      setPortalName(updated.primaryPortalName || 'Employee');
      setPendingCurrency(null);
      setPendingInvitationExpiry(null);
      setPendingResubmissionDeadline(null);
      setPendingPortalName(null);
      setPendingMaxUsers(null);

      // Invalidate frontend API cache for company profile so GET endpoints return fresh data
      invalidateApiCache('/company-settings/profile');
      invalidateApiCache('/company-settings/default-currency');

      // Refresh branding context so login pages reflect the change immediately
      if (hasPortalNameChange) {
        await refreshBranding();
      }

      const changes: string[] = [];
      if (hasPendingChange) changes.push(`currency changed to ${currencyToSave}`);
      if (hasTimeLimitChanges) changes.push('time limits updated');
      if (hasPortalNameChange) changes.push(`portal name changed to "${nameToSave}"`);
      setPageMsg(`Settings saved: ${changes.join(', ')}.`);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSavingCurrency(false);
    }
  }, [pendingCurrency, savedCurrency, pendingInvitationExpiry, invitationExpiryHours, pendingResubmissionDeadline, resubmissionDeadlineHours, hasPendingChange, hasTimeLimitChanges, hasPortalNameChange, pendingPortalName, portalName, setCompanyDefaultCurrency, refreshBranding, canCreateSettings, pendingMaxUsers, hasMaxUsersChange]);

  const handleCurrencyCancel = useCallback(() => {
    setPendingCurrency(null);
    setPendingInvitationExpiry(null);
    setPendingResubmissionDeadline(null);
    setPendingPortalName(null);
    setPendingMaxUsers(null);
  }, []);
  const [brandingName, setBrandingName] = useState('');
  const [brandingLogoUrl, setBrandingLogoUrl] = useState('');
  const [brandingFaviconUrl, setBrandingFaviconUrl] = useState('');
  const [brandingColor, setBrandingColor] = useState(contextPrimaryColor || '#0a6ed1');
  const [brandingLoginText, setBrandingLoginText] = useState('');
  const [brandingSupportEmail, setBrandingSupportEmail] = useState('');
  const [brandingCompanyPhone, setBrandingCompanyPhone] = useState('');
  const [brandingCompanyEmail, setBrandingCompanyEmail] = useState('');
  const [brandingCompanyWebsite, setBrandingCompanyWebsite] = useState('');
  const [brandingCompanyAddress, setBrandingCompanyAddress] = useState('');
  const [brandingCompanyCity, setBrandingCompanyCity] = useState('');
  const [brandingCompanyState, setBrandingCompanyState] = useState('');
  const [brandingCompanyCountry, setBrandingCompanyCountry] = useState('');
  const [brandingBankName, setBrandingBankName] = useState('');
  const [brandingShowValuesOnVerification, setBrandingShowValuesOnVerification] = useState(true);
  const [brandingShowBranchOnDocuments, setBrandingShowBranchOnDocuments] = useState(true);
  const [brandingShowApproverBranchOnDocs, setBrandingShowApproverBranchOnDocs] = useState(true);
  const [brandingShowBranchIdOnDocuments, setBrandingShowBranchIdOnDocuments] = useState(true);
  const [brandingSenderDisplayName, setBrandingSenderDisplayName] = useState('');
  const [brandingSenderEmail, setBrandingSenderEmail] = useState('');
  const [brandingReplyToEmail, setBrandingReplyToEmail] = useState('');
  const [customDomainInput, setCustomDomainInput] = useState('');
  const [registeringDomain, setRegisteringDomain] = useState(false);
  const [verifyingDomain, setVerifyingDomain] = useState(false);
  const [removingDomain, setRemovingDomain] = useState(false);
  const [copiedRecordKey, setCopiedRecordKey] = useState<string | null>(null);
  const [testEmailRecipient, setTestEmailRecipient] = useState('');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [testEmailFeedback, setTestEmailFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [brandingDirty, setBrandingDirty] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [removingLogo, setRemovingLogo] = useState(false);
  const [savingBranding, setSavingBranding] = useState(false);
  const [emailSettingsDirty, setEmailSettingsDirty] = useState(false);
  const [savingEmailSettings, setSavingEmailSettings] = useState(false);
  const [emailSaveFeedback, setEmailSaveFeedback] = useState<string | null>(null);
  const brandingInitialized = useRef(false);

  // Load branding from profile once
  useEffect(() => {
    if (profile && !brandingInitialized.current) {
      brandingInitialized.current = true;
      setBrandingName(profile.companyName || '');
      setBrandingLogoUrl(profile.logoUrl || '');
      setBrandingFaviconUrl(profile.faviconUrl || '');
      setBrandingColor(profile.primaryColor || '#0a6ed1');
      setBrandingLoginText(profile.loginText || '');
      setBrandingSupportEmail(profile.supportEmail || '');
      setBrandingCompanyPhone(profile.companyPhone || '');
      setBrandingCompanyEmail(profile.companyEmail || '');
      setBrandingCompanyWebsite(profile.companyWebsite || '');
      setBrandingCompanyAddress(profile.companyAddress || '');
      setBrandingCompanyCity(profile.companyCity || '');
      setBrandingCompanyState(profile.companyState || '');
      setBrandingCompanyCountry(profile.companyCountry || '');
      setBrandingBankName(profile.bankName || '');
      setBrandingShowValuesOnVerification(profile.showValuesOnVerification !== false);
      setBrandingShowBranchOnDocuments(profile.showBranchOnDocuments !== false);
      setBrandingShowApproverBranchOnDocs(profile.showApproverBranchOnDocs !== false);
      setBrandingShowBranchIdOnDocuments(profile.showBranchIdOnDocuments !== false);
      setBrandingSenderDisplayName(profile.senderDisplayName || '');
      setBrandingSenderEmail(profile.senderEmail || '');
      setBrandingReplyToEmail(profile.replyToEmail || '');
      setCustomDomainInput(profile.customDomain || '');
    }
  }, [profile]);

  const handleSaveBranding = useCallback(async () => {
    if (!canCreateSettings) return;
    setSavingBranding(true);
    setPageMsg(null);
    try {
      const payload: Record<string, unknown> = {};
      if (brandingName !== (profile?.companyName || '')) payload.companyName = brandingName;
      if (brandingLogoUrl !== (profile?.logoUrl || '')) {
        payload.logoUrl = brandingLogoUrl;
        payload.faviconUrl = brandingLogoUrl;
      }
      if (brandingColor !== (profile?.primaryColor || '#0a6ed1')) payload.primaryColor = brandingColor;
      if (brandingLoginText !== (profile?.loginText || '')) payload.loginText = brandingLoginText;
      if (brandingSupportEmail !== (profile?.supportEmail || '')) payload.supportEmail = brandingSupportEmail;
      if (brandingCompanyPhone !== (profile?.companyPhone || '')) payload.companyPhone = brandingCompanyPhone;
      if (brandingCompanyEmail !== (profile?.companyEmail || '')) payload.companyEmail = brandingCompanyEmail;
      if (brandingCompanyWebsite !== (profile?.companyWebsite || '')) payload.companyWebsite = brandingCompanyWebsite;
      if (brandingCompanyAddress !== (profile?.companyAddress || '')) payload.companyAddress = brandingCompanyAddress;
      if (brandingCompanyCity !== (profile?.companyCity || '')) payload.companyCity = brandingCompanyCity;
      if (brandingCompanyState !== (profile?.companyState || '')) payload.companyState = brandingCompanyState;
      if (brandingCompanyCountry !== (profile?.companyCountry || '')) payload.companyCountry = brandingCompanyCountry;
      if (brandingBankName !== (profile?.bankName || '')) payload.bankName = brandingBankName;
      if (brandingShowValuesOnVerification !== (profile?.showValuesOnVerification !== false)) {
        payload.showValuesOnVerification = brandingShowValuesOnVerification;
      }
      if (brandingShowBranchOnDocuments !== (profile?.showBranchOnDocuments !== false)) {
        payload.showBranchOnDocuments = brandingShowBranchOnDocuments;
      }
      if (brandingShowApproverBranchOnDocs !== (profile?.showApproverBranchOnDocs !== false)) {
        payload.showApproverBranchOnDocs = brandingShowApproverBranchOnDocs;
      }
      if (brandingShowBranchIdOnDocuments !== (profile?.showBranchIdOnDocuments !== false)) {
        payload.showBranchIdOnDocuments = brandingShowBranchIdOnDocuments;
      }

      if (Object.keys(payload).length === 0) {
        setPageMsg('No changes to save.');
        setBrandingDirty(false);
        return;
      }

      const updated = await companySettingsService.updateCompanyProfile(payload);
      setProfile(updated);
      setBrandingDirty(false);
      setPageMsg('Branding & company details saved successfully! Changes applied immediately.');
      applyBranding(updated);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to save branding settings');
    } finally {
      setSavingBranding(false);
    }
  }, [
    canCreateSettings, brandingName, brandingLogoUrl, brandingColor, brandingLoginText,
    brandingSupportEmail, brandingCompanyPhone, brandingCompanyEmail, brandingCompanyWebsite,
    brandingCompanyAddress, brandingCompanyCity, brandingCompanyState, brandingCompanyCountry,
    brandingBankName, brandingShowValuesOnVerification, brandingShowBranchOnDocuments,
    brandingShowApproverBranchOnDocs, brandingShowBranchIdOnDocuments, profile, applyBranding
  ]);

  const markBrandingDirty = useCallback(() => {
    if (!canCreateSettings) return;
    if (!brandingDirty) setBrandingDirty(true);
  }, [brandingDirty, canCreateSettings]);

  const markEmailSettingsDirty = useCallback(() => {
    if (!canCreateSettings) return;
    if (!emailSettingsDirty) setEmailSettingsDirty(true);
  }, [emailSettingsDirty, canCreateSettings]);

  const handleSaveEmailSettings = useCallback(async () => {
    if (!canCreateSettings) return;
    setSavingEmailSettings(true);
    setEmailSaveFeedback(null);
    try {
      const payload: Record<string, unknown> = {};
      if (brandingSenderDisplayName !== (profile?.senderDisplayName || '')) {
        payload.senderDisplayName = brandingSenderDisplayName;
      }
      if (brandingSenderEmail !== (profile?.senderEmail || '')) {
        payload.senderEmail = brandingSenderEmail;
      }
      if (brandingReplyToEmail !== (profile?.replyToEmail || '')) {
        payload.replyToEmail = brandingReplyToEmail;
      }

      if (Object.keys(payload).length === 0) {
        setEmailSaveFeedback('Settings are already up to date.');
        setEmailSettingsDirty(false);
        setTimeout(() => setEmailSaveFeedback(null), 3000);
        return;
      }

      const updated = await companySettingsService.updateCompanyProfile(payload);
      setProfile(updated);
      setEmailSettingsDirty(false);
      setEmailSaveFeedback('Email settings saved successfully!');
      setTimeout(() => setEmailSaveFeedback(null), 4500);
      refreshBranding();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to save email settings';
      setEmailSaveFeedback(`Error: ${errorMsg}`);
    } finally {
      setSavingEmailSettings(false);
    }
  }, [
    canCreateSettings, brandingSenderDisplayName, brandingSenderEmail, brandingReplyToEmail,
    profile, refreshBranding
  ]);

  // ── Custom Domain & Test Email Handlers ───────────────────────
  const handleRegisterDomain = async () => {
    if (!customDomainInput.trim()) return;
    setRegisteringDomain(true);
    setPageMsg(null);
    try {
      const res = await companySettingsService.registerCustomDomain(customDomainInput.trim());
      if (res.success) {
        setPageMsg('Domain registered successfully! Please add the DNS records below to your DNS provider.');
        const refreshed = await companySettingsService.getCompanyProfile();
        setProfile(refreshed);
      } else {
        setPageMsg(res.error || 'Failed to register domain');
      }
    } catch (err: any) {
      setPageMsg(err?.message || 'Failed to register domain');
    } finally {
      setRegisteringDomain(false);
    }
  };

  const handleVerifyDomain = async () => {
    setVerifyingDomain(true);
    setPageMsg(null);
    try {
      const res = await companySettingsService.verifyCustomDomain();
      if (res.success) {
        if (res.status === 'VERIFIED') {
          setProfile((prev) => prev ? { ...prev, domainStatus: 'VERIFIED', domainDnsRecords: (res.records || prev.domainDnsRecords) as any } : prev);
          setPageMsg('✅ Domain DNS verified! Outgoing emails will now be sent directly from your custom domain.');
        } else {
          setPageMsg('DNS check completed. DNS records are still propagating. Please allow a few minutes and try again.');
        }
        const refreshed = await companySettingsService.getCompanyProfile(true);
        if (refreshed) {
          setProfile(refreshed);
        }
      } else {
        setPageMsg(res.error || 'Failed to verify domain');
      }
    } catch (err: any) {
      setPageMsg(err?.message || 'Verification failed');
    } finally {
      setVerifyingDomain(false);
    }
  };

  const handleRemoveDomain = async () => {
    if (!window.confirm('Are you sure you want to disconnect this custom domain? Emails will revert to Procnex platform delivery.')) return;
    setRemovingDomain(true);
    setPageMsg(null);
    try {
      await companySettingsService.removeCustomDomain();
      const refreshed = await companySettingsService.getCompanyProfile();
      setProfile(refreshed);
      setCustomDomainInput('');
      setPageMsg('Custom domain removed. Default platform delivery restored.');
    } catch (err: any) {
      setPageMsg(err?.message || 'Failed to remove domain');
    } finally {
      setRemovingDomain(false);
    }
  };

  const handleSendTestEmail = async () => {
    const target = testEmailRecipient.trim() || user?.email || '';
    if (!target) {
      setTestEmailFeedback({ ok: false, msg: 'Please enter a recipient email address.' });
      return;
    }
    setSendingTestEmail(true);
    setTestEmailFeedback(null);
    try {
      const res = await companySettingsService.sendTestEmail(target);
      if (res.success) {
        setTestEmailFeedback({ ok: true, msg: `Test email sent to ${target}! Check your inbox and try replying.` });
      } else {
        setTestEmailFeedback({ ok: false, msg: res.message || 'Failed to send test email' });
      }
    } catch (err: any) {
      setTestEmailFeedback({ ok: false, msg: err?.message || 'Failed to send test email' });
    } finally {
      setSendingTestEmail(false);
    }
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedRecordKey(key);
    setTimeout(() => setCopiedRecordKey(null), 2000);
  };

  // ── Image Cropper (after branding so all variables are declared) ──
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropType, setCropType] = useState<'logo'>('logo');

  const handleCropAndUpload = useCallback(async (blob: Blob) => {
    setCropFile(null);
    setUploadingLogo(true);
    try {
      const file = new File([blob], `logo-${Date.now()}.png`, { type: 'image/png' });
      const result = await companySettingsService.uploadBrandingImage('logo', file);
      setBrandingLogoUrl(result.url);
      setBrandingFaviconUrl(result.url);
      // Apply favicon immediately to browser tab
      const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]') || document.createElement('link');
      link.rel = 'icon';
      link.href = result.url;
      if (!link.parentNode) document.head.appendChild(link);

      setProfile(result.profile);
      setPageMsg('Logo uploaded successfully!');
      // Bust the GET cache for /company-settings/profile so refreshBranding()
      // fetches fresh data (uploadBrandingImage uses raw fetch, not apiRequest)
      invalidateApiCache('/company-settings/profile');
      refreshBranding();
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingLogo(false);
    }
  }, [refreshBranding]);

  // Modal state
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptName, setDeptName] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [deptError, setDeptError] = useState<string | null>(null);

  const [showCatModal, setShowCatModal] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catDeptId, setCatDeptId] = useState<string>('');
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catError, setCatError] = useState<string | null>(null);

  // Unit modal state
  const [showUnitModal, setShowUnitModal] = useState(false);
  const [unitName, setUnitName] = useState('');
  const [selectedPresetUnit, setSelectedPresetUnit] = useState('');
  const [unitError, setUnitError] = useState<string | null>(null);

  // Payment Term modal state
  const [showPaymentTermModal, setShowPaymentTermModal] = useState(false);
  const [paymentTermName, setPaymentTermName] = useState('');
  const [paymentTermError, setPaymentTermError] = useState<string | null>(null);

  // Position modal state
  const [showPositionModal, setShowPositionModal] = useState(false);
  const [positionName, setPositionName] = useState('');
  const [positionDesc, setPositionDesc] = useState('');
  const [positionError, setPositionError] = useState<string | null>(null);

  // Item Classes state
  const [itemClasses, setItemClasses] = useState<ItemClass[]>([]);
  const [itemClassSearch, setItemClassSearch] = useState('');
  const [showItemClassModal, setShowItemClassModal] = useState(false);
  const [editingItemClass, setEditingItemClass] = useState<ItemClass | null>(null);
  const [itemClassName, setItemClassName] = useState('');
  const [itemClassCode, setItemClassCode] = useState('');
  const [itemClassDesc, setItemClassDesc] = useState('');
  const [itemClassSupplierClassId, setItemClassSupplierClassId] = useState('');
  const [itemClassSupplierClassName, setItemClassSupplierClassName] = useState('');
  const [itemClassError, setItemClassError] = useState<string | null>(null);

  // Supplier Classes state
  const [supplierClasses, setSupplierClasses] = useState<SupplierClass[]>([]);
  const [supplierClassSearch, setSupplierClassSearch] = useState('');
  const [showSupplierClassModal, setShowSupplierClassModal] = useState(false);
  const [editingSupplierClass, setEditingSupplierClass] = useState<SupplierClass | null>(null);
  const [supplierClassName, setSupplierClassName] = useState('');
  const [supplierClassCode, setSupplierClassCode] = useState('');
  const [supplierClassDesc, setSupplierClassDesc] = useState('');
  const [supplierClassError, setSupplierClassError] = useState<string | null>(null);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'department' | 'category' | 'unit' | 'position' | 'paymentTerm' | 'requiredDocument' | 'itemClass' | 'supplierClass'; id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Financial Year Configuration Modal State

  // Custom confirmation modal state
  const [confirmModalConfig, setConfirmModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    variant?: 'danger' | 'warning' | 'primary';
    onConfirm: () => void;
  } | null>(null);

  // Filtered departments
  const filtered = search.trim()
    ? departments.filter(
        (d) => d.name.toLowerCase().includes(search.toLowerCase()) ||
          d.description?.toLowerCase().includes(search.toLowerCase())
      )
    : departments;

  // Filtered item classes
  const filteredItemClasses = useMemo(() => {
    if (!itemClassSearch.trim()) return itemClasses;
    const q = itemClassSearch.toLowerCase();
    return itemClasses.filter(
      (ic) => ic.name.toLowerCase().includes(q) ||
        (ic.code || '').toLowerCase().includes(q) ||
        (ic.description || '').toLowerCase().includes(q)
    );
  }, [itemClasses, itemClassSearch]);

  // Filtered supplier classes
  const filteredSupplierClasses = useMemo(() => {
    if (!supplierClassSearch.trim()) return supplierClasses;
    const q = supplierClassSearch.toLowerCase();
    return supplierClasses.filter(
      (sc) => sc.name.toLowerCase().includes(q) ||
        (sc.code || '').toLowerCase().includes(q) ||
        (sc.description || '').toLowerCase().includes(q)
    );
  }, [supplierClasses, supplierClassSearch]);

  // Categories grouped by department
  const categoriesByDept = new Map<string, Category[]>();
  for (const cat of categories) {
    const existing = categoriesByDept.get(cat.departmentId);
    if (existing) existing.push(cat);
    else categoriesByDept.set(cat.departmentId, [cat]);
  }

  const toggleExpand = (id: string) => {
    setExpandedDept((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // ── Email Templates ──
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplate[]>([]);
  const [emailTemplatesLoading, setEmailTemplatesLoading] = useState(false);
  const [selectedTemplateKey, setSelectedTemplateKey] = useState<string | null>(null);
  const [editedBodyHtml, setEditedBodyHtml] = useState('');
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateDirty, setTemplateDirty] = useState(false);
  const [emailSearchQuery, setEmailSearchQuery] = useState('');
  const [emailFilterType, setEmailFilterType] = useState('ALL');

  const filteredEmailTemplateKeys = useMemo(() => {
    return EMAIL_TEMPLATE_KEYS.filter(key => {
      const label = EMAIL_TEMPLATE_LABELS[key] || key;
      const matchesSearch = !emailSearchQuery.trim() ||
        label.toLowerCase().includes(emailSearchQuery.toLowerCase()) ||
        key.toLowerCase().includes(emailSearchQuery.toLowerCase());

      const saved = emailTemplates.find(t => t.templateKey === key);
      const isCustom = !!saved && saved.bodyHtml !== '' && saved.bodyHtml !== undefined;

      if (emailFilterType === 'CUSTOMIZED') return matchesSearch && isCustom;
      if (emailFilterType === 'DEFAULT') return matchesSearch && !isCustom;
      return matchesSearch;
    });
  }, [emailTemplates, emailSearchQuery, emailFilterType, EMAIL_TEMPLATE_KEYS, EMAIL_TEMPLATE_LABELS]);

  const selectedTemplate = emailTemplates.find((t) => t.templateKey === selectedTemplateKey);
  const isDefaultTemplate = selectedTemplate && !emailTemplates.find(
    (t) => t.templateKey === selectedTemplateKey
  )?.subject;

  const fetchEmailTemplates = useCallback(async () => {
    setEmailTemplatesLoading(true);
    try {
      const templates = await companySettingsService.listEmailTemplates();
      setEmailTemplates(templates);
    } catch {
      // ignore
    } finally {
      setEmailTemplatesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'email-templates') {
      fetchEmailTemplates();
    }
  }, [activeTab, fetchEmailTemplates]);

  const handleSelectTemplate = useCallback((key: string) => {
    const proceed = () => {
      setSelectedTemplateKey(key);
      setTemplateDirty(false);
      const tmpl = emailTemplates.find((t) => t.templateKey === key);
      setEditedBodyHtml(tmpl?.bodyHtml || '');
    };
    if (templateDirty) {
      setConfirmModalConfig({
        isOpen: true,
        title: 'Unsaved Changes',
        message: 'You have unsaved changes. Discard them?',
        confirmText: 'Discard',
        cancelText: 'Cancel',
        variant: 'warning',
        onConfirm: proceed,
      });
    } else {
      proceed();
    }
  }, [emailTemplates, templateDirty]);

  const handleBodyChange = useCallback((html: string) => {
    setEditedBodyHtml(html);
    setTemplateDirty(true);
  }, []);

  const handleSaveTemplate = useCallback(async () => {
    if (!selectedTemplateKey || !editedBodyHtml) return;
    setSavingTemplate(true);
    setPageMsg(null);
    try {
      const updated = await companySettingsService.updateEmailTemplate(selectedTemplateKey, editedBodyHtml);
      setEmailTemplates((prev) =>
        prev.map((t) => (t.templateKey === selectedTemplateKey ? updated : t))
      );
      setTemplateDirty(false);
      setPageMsg(`Email template "${EMAIL_TEMPLATE_LABELS[selectedTemplateKey] || selectedTemplateKey}" updated.`);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to save template');
    } finally {
      setSavingTemplate(false);
    }
  }, [selectedTemplateKey, editedBodyHtml]);

  const handleResetTemplate = useCallback(async () => {
    if (!selectedTemplateKey) return;
    setConfirmModalConfig({
      isOpen: true,
      title: 'Reset Email Template?',
      message: 'Reset this template to its default content? Unsaved changes will be discarded.',
      confirmText: 'Reset Content',
      cancelText: 'Cancel',
      variant: 'warning',
      onConfirm: async () => {
        setSavingTemplate(true);
        setPageMsg(null);
        try {
          await companySettingsService.resetEmailTemplate(selectedTemplateKey);
          setEditedBodyHtml('');
          setTemplateDirty(false);
          await fetchEmailTemplates();
          setPageMsg(`Email template "${EMAIL_TEMPLATE_LABELS[selectedTemplateKey] || selectedTemplateKey}" reset to default.`);
        } catch (err) {
          setPageMsg(err instanceof Error ? err.message : 'Failed to reset template');
        } finally {
          setSavingTemplate(false);
        }
      },
    });
  }, [selectedTemplateKey, fetchEmailTemplates]);

  // ── Contract Templates (Company Settings) state ──
  const [contractTemplates, setContractTemplates] = useState<ContractTemplate[]>([]);
  const [contractTemplatesLoading, setContractTemplatesLoading] = useState(false);
  const [selectedContractType, setSelectedContractType] = useState<string | null>(null);
  const [editedContractContent, setEditedContractContent] = useState('');
  const [editedContractName, setEditedContractName] = useState('');
  const [editedContractDescription, setEditedContractDescription] = useState('');
  const [editedContractIsActive, setEditedContractIsActive] = useState(true);
  const [contractPreviewOpen, setContractPreviewOpen] = useState(false);
  const [contractTemplateDirty, setContractTemplateDirty] = useState(false);
  const [contractViewMode, setContractViewMode] = useState<'editor' | 'side-by-side'>('side-by-side');
  const [savingContractTemplate, setSavingContractTemplate] = useState(false);
  const [editingNewContractType, setEditingNewContractType] = useState(false);
  const [newContractTypeName, setNewContractTypeName] = useState('');
  const [renamingContractType, setRenamingContractType] = useState<string | null>(null);
  const [renamingContractTypeName, setRenamingContractTypeName] = useState('');
  const [deleteContractTypeTarget, setDeleteContractTypeTarget] = useState<string | null>(null);
  const [contractFileUploading, setContractFileUploading] = useState(false);
  const [contractSearchQuery, setContractSearchQuery] = useState('');
  const [contractFilterType, setContractFilterType] = useState('ALL');
  const ocrPollActiveRef = useRef(false);
  const [selectedPlaceholderCategory, setSelectedPlaceholderCategory] = useState<string>('all');
  const [insertedPlaceholderNotice, setInsertedPlaceholderNotice] = useState<string | null>(null);
  const contractEditorRef = useRef<RichTextEditorRef>(null);
  const [isContractFullscreen, setIsContractFullscreen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isContractFullscreen) {
        setIsContractFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isContractFullscreen]);

  const resolveDocumentUrl = (url?: string | null): string => {
    if (!url) return '';
    if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }
    const backendBase = (API_BASE || 'http://localhost:3000/api').replace(/\/api\/?$/, '');
    const cleanPath = url.startsWith('/') ? url : `/${url}`;
    return `${backendBase}${cleanPath}`;
  };

  /** Clean uploaded contract file names by stripping leading timestamp/UUID prefixes and normalizing underscores. */
  const formatSourceFileName = (fileName?: string | null, fileUrl?: string | null): string => {
    let raw = (fileName || '').trim();
    if (!raw && fileUrl) {
      const cleanUrl = fileUrl.split('?')[0].split('#')[0];
      raw = cleanUrl.split('/').pop() || '';
    }
    if (!raw) return 'PDF/DOC';

    try {
      raw = decodeURIComponent(raw);
    } catch {
      // keep raw if malformed URI sequence
    }

    const stripped = raw
      .replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[-_]+/i, '')
      .replace(/^\d{10,16}[-_]+/, '');

    const dotIdx = stripped.lastIndexOf('.');
    if (dotIdx > 0) {
      const stem = stripped.slice(0, dotIdx).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
      const ext = stripped.slice(dotIdx);
      return stem ? `${stem}${ext}` : stripped;
    }
    return stripped.replace(/_/g, ' ').replace(/\s+/g, ' ').trim() || 'PDF/DOC';
  };

  const handleInsertPlaceholderTag = (tagCode: string) => {
    if (contractEditorRef.current) {
      contractEditorRef.current.insertText(tagCode);
    } else {
      setEditedContractContent((prev) => {
        const spacePrefix = prev && !prev.endsWith(' ') && !prev.endsWith('>') ? ' ' : '';
        return `${prev}${spacePrefix}${tagCode} `;
      });
    }
    setContractTemplateDirty(true);
    setInsertedPlaceholderNotice(tagCode);
    setTimeout(() => setInsertedPlaceholderNotice(null), 2500);
  };

  const handleInsertSignatureIntoContract = useCallback((sigDataUrl: string) => {
    const sigHtml = `<div class="contract-signature-wrapper" style="display: inline-block; margin: 16px 0; text-align: left;">
      <img src="${sigDataUrl}" alt="Company Signature" style="max-height: 70px; width: auto; object-fit: contain; display: block; margin-bottom: 4px;" />
      <div style="border-top: 1.5px solid #475569; width: 220px; padding-top: 4px; font-size: 12px; color: #64748b; font-family: Arial, sans-serif;">Authorized Signature</div>
    </div>`;

    if (contractEditorRef.current) {
      contractEditorRef.current.insertHtml(sigHtml);
    } else {
      setEditedContractContent((prev) => `${prev || ''}\n${sigHtml}`);
    }
    setContractTemplateDirty(true);
    setInsertedPlaceholderNotice('Company Signature dropped into document');
    setTimeout(() => setInsertedPlaceholderNotice(null), 3000);
  }, []);

  const filteredContractTemplates = useMemo(() => {
    return contractTemplates.filter(t => {
      const matchesSearch = !contractSearchQuery.trim() ||
        t.name.toLowerCase().includes(contractSearchQuery.toLowerCase()) ||
        t.type.toLowerCase().includes(contractSearchQuery.toLowerCase());
      return matchesSearch;
    });
  }, [contractTemplates, contractSearchQuery]);

  const CONTRACT_PLACEHOLDERS: Record<string, string> = {
    '{{company_name}}': 'Company name',
    '{{vendor_name}}': 'Vendor name',
    '{{vendor_address}}': 'Vendor address',
    '{{vendor_email}}': 'Vendor email',
    '{{vendor_contact}}': 'Vendor contact',
    '{{rfq_number}}': 'RFQ number',
    '{{contract_number}}': 'Auto-generated contract number',
    '{{effective_date}}': 'Contract effective date',
    '{{expiry_date}}': 'Contract expiry date',
    '{{payment_terms}}': 'Payment terms',
    '{{delivery_terms}}': 'Delivery terms',
    '{{currency}}': 'Currency code',
    '{{contract_value}}': 'Contract value',
    '{{created_date}}': 'Creation date',
    '{{companySignature}}': 'Company signature image (auto-embedded from default signature)',
    '{{company_signature}}': 'Company signature image (auto-embedded from default signature)',
  };

  const fetchContractTemplates = useCallback(async () => {
    setContractTemplatesLoading(true);
    try {
      const templates = await companySettingsService.listContractTemplates();
      // Reset any PROCESSING status from backend — OCR should only show as
      // processing when the user explicitly clicks "Run OCR" in the preview.
      const cleaned = templates.map(t => ({
        ...t,
        ocrStatus: t.ocrStatus === 'PROCESSING' ? null : t.ocrStatus,
      }));
      setContractTemplates(cleaned);
    } catch {
      // ignore
    } finally {
      setContractTemplatesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'documents-contracts') {
      fetchContractTemplates();
    }
  }, [activeTab, fetchContractTemplates]);

  const selectedContractTemplate = contractTemplates.find(t => t.type === selectedContractType);
  const contractTemplateIsDefault = !selectedContractTemplate || selectedContractTemplate.version <= 1;

  const handleSelectContractType = useCallback(async (type: string) => {
    const proceed = async () => {
      setSelectedContractType(type);
      setContractTemplateDirty(false);
      const tmpl = contractTemplates.find(t => t.type === type);
      if (tmpl) {
        setEditedContractName(tmpl.name || type);
        setEditedContractDescription(tmpl.description || '');
        setEditedContractIsActive(tmpl.isActive ?? true);
        setContractViewMode(tmpl.fileUrl ? 'side-by-side' : 'editor');

        if (tmpl.content && tmpl.content.trim()) {
          setEditedContractContent(tmpl.content);
        } else if ((tmpl as any).layoutModel?.pages?.length) {
          setEditedContractContent(canonicalModelToHtml((tmpl as any).layoutModel));
        } else if (tmpl.ocrText) {
          setEditedContractContent(textToHtml(tmpl.ocrText));
        } else if ((tmpl as any).layoutModel?.plainText) {
          setEditedContractContent(textToHtml((tmpl as any).layoutModel.plainText));
        }
      }

      try {
        const result = await companySettingsService.getContractTemplate(type);
        if (result?.template) {
          setEditedContractName(result.template.name || type);
          setEditedContractDescription(result.template.description || '');
          setEditedContractIsActive(result.template.isActive ?? true);
          setContractViewMode(result.template.fileUrl ? 'side-by-side' : 'editor');

          if (result.template.content && result.template.content.trim()) {
            setEditedContractContent(result.template.content);
          } else if (result.template.layoutModel?.pages?.length) {
            setEditedContractContent(canonicalModelToHtml(result.template.layoutModel));
          } else if (result.template.ocrText) {
            setEditedContractContent(textToHtml(result.template.ocrText));
          } else if (result.template.layoutModel?.plainText) {
            setEditedContractContent(textToHtml(result.template.layoutModel.plainText));
          } else if (result.defaultContent) {
            setEditedContractContent(result.defaultContent);
          }
        }
      } catch {
        // keep local state
      }
    };
    if (contractTemplateDirty) {
      setConfirmModalConfig({
        isOpen: true,
        title: 'Unsaved Changes',
        message: 'You have unsaved changes. Discard them?',
        confirmText: 'Discard',
        cancelText: 'Cancel',
        variant: 'warning',
        onConfirm: proceed,
      });
    } else {
      await proceed();
    }
  }, [contractTemplates, contractTemplateDirty]);

  const handleContractContentChange = useCallback((html: string) => {
    setEditedContractContent(html);
    setContractTemplateDirty(true);
  }, []);

  const handleContractNameChange = useCallback((name: string) => {
    setEditedContractName(name);
    setContractTemplateDirty(true);
  }, []);

  const handleSaveContractTemplate = useCallback(async () => {
    if (!selectedContractType) return;
    setSavingContractTemplate(true);
    setPageMsg(null);
    try {
      const updated = await companySettingsService.saveContractTemplate(selectedContractType, {
        name: (editedContractName || selectedContractTemplate?.name || selectedContractType).trim(),
        content: editedContractContent || ' ',
        description: editedContractDescription?.trim() || selectedContractTemplate?.description || null,
        isActive: editedContractIsActive,
        fileUrl: selectedContractTemplate?.fileUrl || null,
        fileName: selectedContractTemplate?.fileName || null,
        fileType: selectedContractTemplate?.fileType || null,
        layoutModel: selectedContractTemplate?.layoutModel ?? undefined,
      });
      setContractTemplates((prev) => {
        const filtered = prev.filter(t => t.type !== selectedContractType);
        return [...filtered, updated];
      });
      setContractTemplateDirty(false);
      setPageMsg(`${selectedContractType} template saved successfully.`);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to save contract template');
    } finally {
      setSavingContractTemplate(false);
    }
  }, [selectedContractType, editedContractContent, editedContractName, editedContractDescription, editedContractIsActive, selectedContractTemplate]);

  const handleResetContractTemplate = useCallback(async () => {
    if (!selectedContractType) return;
    setConfirmModalConfig({
      isOpen: true,
      title: 'Reset Contract Template?',
      message: 'Reset this contract template content and clear uploaded files? Unsaved changes will be discarded.',
      confirmText: 'Reset Content',
      cancelText: 'Cancel',
      variant: 'warning',
      onConfirm: async () => {
        setSavingContractTemplate(true);
        setPageMsg(null);
        try {
          const tmpl = contractTemplates.find(t => t.type === selectedContractType);
          const typeLabel = tmpl?.name || selectedContractType;
          const defaultHtml = `<h1>${typeLabel}</h1><p>Template for {{contractType}}.</p>`;

          setEditedContractContent(defaultHtml);
          if (tmpl) {
            setEditedContractName(typeLabel);
            setEditedContractDescription('');
            setEditedContractIsActive(true);
          }
          setContractViewMode('editor');

          // Clear file & OCR state locally
          setContractTemplates(prev => prev.map(t =>
            t.type === selectedContractType
              ? { ...t, content: defaultHtml, fileUrl: null, fileName: null, fileType: null, ocrStatus: null, ocrText: null, ocrProcessedAt: null, layoutModel: null }
              : t
          ));

          // Persist reset to backend
          await companySettingsService.saveContractTemplate(selectedContractType, {
            name: typeLabel,
            content: defaultHtml,
            description: null,
            isActive: true,
            fileUrl: null,
            fileName: null,
            fileType: null,
            layoutModel: null,
          });

          setContractTemplateDirty(false);
          setPageMsg('Template content and uploaded files reset to default.');
        } catch (err) {
          setPageMsg(err instanceof Error ? err.message : 'Failed to reset template');
        } finally {
          setSavingContractTemplate(false);
        }
      },
    });
  }, [selectedContractType, contractTemplates]);

  const handleCreateNewContractType = useCallback(async () => {
    const typeName = newContractTypeName.trim()
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .toUpperCase()
      .replace(/\s+/g, '_');
    if (!typeName) return;
    setSavingContractTemplate(true);
    setPageMsg(null);
    try {
      const created = await companySettingsService.saveContractTemplate(typeName, {
        name: newContractTypeName.trim(),
        content: '<h1>' + newContractTypeName.trim() + '</h1><p>Template for {{contractType}}.</p>',
        isActive: true,
      });
      setContractTemplates(prev => [...prev, created]);
      setSelectedContractType(typeName);
      setEditedContractContent(created.content);
      setEditedContractName(created.name);
      setEditingNewContractType(false);
      setNewContractTypeName('');
      setPageMsg('Contract type "' + newContractTypeName.trim() + '" created. Edit the content below.');
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to create contract type');
    } finally {
      setSavingContractTemplate(false);
    }
  }, [newContractTypeName]);

  const handleRenameContractType = useCallback(async (type: string, newName: string) => {
    if (!newName.trim() || newName.trim() === contractTemplates.find(t => t.type === type)?.name) {
      setRenamingContractType(null);
      return;
    }
    setSavingContractTemplate(true);
    setPageMsg(null);
    try {
      const updated = await companySettingsService.saveContractTemplate(type, {
        name: newName.trim(),
        content: contractTemplates.find(t => t.type === type)?.content || '',
        isActive: true,
      });
      setContractTemplates(prev => prev.map(t => t.type === type ? updated : t));
      if (selectedContractType === type) {
        setEditedContractName(updated.name);
      }
      setRenamingContractType(null);
      setPageMsg(`Contract type renamed to "${newName.trim()}".`);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to rename contract type');
    } finally {
      setSavingContractTemplate(false);
    }
  }, [contractTemplates, selectedContractType]);

  const handleDeleteContractType = useCallback((type: string) => {
    setDeleteContractTypeTarget(type);
  }, []);

  const handleDeleteContractTypeConfirm = useCallback(async () => {
    const type = deleteContractTypeTarget;
    if (!type) return;
    const template = contractTemplates.find(t => t.type === type);
    const typeLabel = template?.name || type;
    setSavingContractTemplate(true);
    setPageMsg(null);
    setDeleteContractTypeTarget(null);
    try {
      await companySettingsService.deleteContractTemplate(type);
      setContractTemplates(prev => prev.filter(t => t.type !== type));
      // Re-fetch to reload default templates from backend
      fetchContractTemplates();
      if (selectedContractType === type) {
        setSelectedContractType(null);
        setEditedContractContent('');
        setEditedContractName('');
      }
      setPageMsg(`Contract type "${typeLabel}" deleted.`);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to delete contract type');
    } finally {
      setSavingContractTemplate(false);
    }
  }, [deleteContractTypeTarget, contractTemplates, selectedContractType]);

  const cancelDeleteContractType = useCallback(() => {
    setDeleteContractTypeTarget(null);
  }, []);

  // ── OCR Handlers ──
  const handleTriggerContractOcr = useCallback(async () => {
    if (!selectedContractType) return;
    // Cancel any previous OCR polling
    ocrPollActiveRef.current = false;

    // Show processing state inside the OCR Preview box immediately
    setContractTemplates(prev => prev.map(t =>
      t.type === selectedContractType
        ? { ...t, ocrStatus: 'PROCESSING' }
        : t
    ));
    try {
      await companySettingsService.triggerContractOcr(selectedContractType);

      const typeAtTrigger = selectedContractType;
      const MAX_POLL_MS = 180000; // 3 minutes for large scanned documents
      const INTERVAL_MS = 2000;
      const LONG_INTERVAL_MS = 5000;
      const startTime = Date.now();
      ocrPollActiveRef.current = true;

      const poll = async () => {
        if (!ocrPollActiveRef.current) return;

        const elapsed = Date.now() - startTime;
        if (elapsed >= MAX_POLL_MS) {
          ocrPollActiveRef.current = false;
          setContractTemplates(prev => prev.map(t =>
            t.type === typeAtTrigger ? { ...t, ocrStatus: t.ocrStatus === 'PROCESSING' ? (t.ocrText ? 'COMPLETED' : null) : t.ocrStatus } : t
          ));
          setPageMsg('OCR request timed out. Please check your document and try again.');
          return;
        }
        try {
          const status = await companySettingsService.getContractOcrStatus(typeAtTrigger);
          if (status.ocrStatus === 'COMPLETED' || status.ocrStatus === 'FAILED') {
            ocrPollActiveRef.current = false;
            // Bust cache so next fetchContractTemplates gets fresh data
            invalidateApiCache('/company-settings/contract-templates');
            const layoutModel = status.layoutModel;
            setContractTemplates(prev => prev.map(t =>
              t.type === typeAtTrigger
                ? { ...t, ocrText: status.ocrText, ocrStatus: status.ocrStatus, ocrProcessedAt: status.ocrProcessedAt, layoutModel: layoutModel ?? t.layoutModel }
                : t
            ));
            if (status.ocrStatus === 'COMPLETED' && status.ocrText) {
              setEditedContractContent(layoutModel?.pages?.length ? canonicalModelToHtml(layoutModel) : textToHtml(status.ocrText));
              setContractTemplateDirty(true);
              setPageMsg('OCR completed. Review and save the extracted contract content.');
            } else if (status.ocrStatus === 'FAILED') {
              setPageMsg(status.ocrText || 'OCR failed. The uploaded file may contain no readable text.');
            }
          } else {
            // Use longer interval if we've already waited a while
            const interval = elapsed >= 60000 ? LONG_INTERVAL_MS : INTERVAL_MS;
            setTimeout(poll, interval);
          }
        } catch {
          // On API error, retry with the appropriate interval
          const interval = elapsed >= 60000 ? LONG_INTERVAL_MS : INTERVAL_MS;
          setTimeout(poll, interval);
        }
      };

      // Start polling after a short initial delay
      setTimeout(poll, 1000);
    } catch (err) {
      ocrPollActiveRef.current = false;
      setContractTemplates(prev => prev.map(t =>
        t.type === selectedContractType
          ? { ...t, ocrStatus: null }
          : t
      ));
      setPageMsg(err instanceof Error ? err.message : 'Failed to trigger OCR');
    }
  }, [selectedContractType]);

  // Cancel OCR polling on unmount
  useEffect(() => {
    return () => { ocrPollActiveRef.current = false; };
  }, []);

  // Cancel document OCR polling on unmount
  useEffect(() => {
    return () => { docOcrPollActiveRef.current = false; };
  }, []);

  const handleSaveContractOcrText = useCallback(async (text: string) => {
    if (!selectedContractType) return;
    try {
      await companySettingsService.saveContractOcrText(selectedContractType, text);
      setContractTemplates(prev => prev.map(t =>
        t.type === selectedContractType ? { ...t, ocrText: text } : t
      ));
      setPageMsg('OCR text saved.');
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to save OCR text');
    }
  }, [selectedContractType]);

  // ── Document Templates (NDA / MNDA) state ──
  // Supports MULTIPLE templates per type (like Contract Templates)
  const [documentTemplates, setDocumentTemplates] = useState<DocumentTemplate[]>([]);
  const [docTemplatesLoading, setDocTemplatesLoading] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [editedDocContent, setEditedDocContent] = useState('');
  const [editedDocName, setEditedDocName] = useState('');
  const [docTemplateDirty, setDocTemplateDirty] = useState(false);
  const [savingDocTemplate, setSavingDocTemplate] = useState(false);
  const [docFileUploading, setDocFileUploading] = useState(false);
  const [editingNewDoc, setEditingNewDoc] = useState<'NDA' | 'MNDA' | 'ANY_OTHER' | null>(null);
  const [newDocName, setNewDocName] = useState('');
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renamingDocName, setRenamingDocName] = useState('');
  const [deleteDocIdTarget, setDeleteDocIdTarget] = useState<string | null>(null);
  const [docSearchQuery, setDocSearchQuery] = useState('');
  const [docTypeFilter, setDocTypeFilter] = useState<'ALL' | 'NDA' | 'MNDA' | 'ANY_OTHER'>('ALL');
  const docOcrPollActiveRef = useRef(false);
  const docEditorRef = useRef<RichTextEditorRef>(null);
  const [selectedDocPlaceholderCategory, setSelectedDocPlaceholderCategory] = useState<string>('all');
  const [insertedDocPlaceholderNotice, setInsertedDocPlaceholderNotice] = useState<string | null>(null);

  const handleInsertDocPlaceholderTag = (tagCode: string) => {
    if (docEditorRef.current) {
      docEditorRef.current.insertText(tagCode);
    } else {
      setEditedDocContent((prev) => {
        const spacePrefix = prev && !prev.endsWith(' ') && !prev.endsWith('>') ? ' ' : '';
        return `${prev}${spacePrefix}${tagCode} `;
      });
    }
    setDocTemplateDirty(true);
    setInsertedDocPlaceholderNotice(tagCode);
    setTimeout(() => setInsertedDocPlaceholderNotice(null), 2500);
  };

  const handleInsertSignatureIntoDoc = useCallback((sigDataUrl: string) => {
    const sigHtml = `<div class="contract-signature-wrapper" style="display: inline-block; margin: 16px 0; text-align: left;">
      <img src="${sigDataUrl}" alt="Company Signature" style="max-height: 70px; width: auto; object-fit: contain; display: block; margin-bottom: 4px;" />
      <div style="border-top: 1.5px solid #475569; width: 220px; padding-top: 4px; font-size: 12px; color: #64748b; font-family: Arial, sans-serif;">Authorized Signature</div>
    </div>`;

    if (docEditorRef.current) {
      docEditorRef.current.insertHtml(sigHtml);
    } else {
      setEditedDocContent((prev) => `${prev || ''}\n${sigHtml}`);
    }
    setDocTemplateDirty(true);
    setInsertedDocPlaceholderNotice('Company Signature dropped into document');
    setTimeout(() => setInsertedDocPlaceholderNotice(null), 3000);
  }, []);

  // Derived values for the currently selected document template
  const selectedDocTemplate = useMemo(
    () => documentTemplates.find(t => t.id === selectedDocId) || null,
    [documentTemplates, selectedDocId]
  );
  const docTemplateIsDefault = !selectedDocTemplate || selectedDocTemplate.version <= 1;

  const filteredDocTemplates = useMemo(() => {
    return documentTemplates.filter(t => {
      const matchesType = docTypeFilter === 'ALL' || t.type === docTypeFilter;
      const matchesSearch = !docSearchQuery.trim() || t.name.toLowerCase().includes(docSearchQuery.toLowerCase()) || t.type.toLowerCase().includes(docSearchQuery.toLowerCase());
      return matchesType && matchesSearch;
    });
  }, [documentTemplates, docTypeFilter, docSearchQuery]);

  const DOC_TEMPLATE_TYPES = ['NDA', 'MNDA', 'ANY_OTHER'] as const;
  const DOC_TEMPLATE_LABELS: Record<string, string> = {
    'NDA': 'Non-Disclosure Agreement',
    'MNDA': 'Mutual Non-Disclosure Agreement',
    'ANY_OTHER': 'Any Other Document',
  };

  const DOC_TEMPLATE_PLACEHOLDERS: Record<string, string> = {
    '{{companyName}}': 'Company name from Company Settings',
    '{{companyAddress}}': 'Company address from Company Settings',
    '{{companyEmail}}': 'Company support email from Company Settings',
    '{{companyPhone}}': 'Company phone number',
    '{{companySignatory}}': 'Company signatory name',
    '{{companyDesignation}}': 'Company signatory designation/title',
    '{{companySignature}}': 'Company signature image (auto-embedded)',
    '{{vendorName}}': 'Vendor/supplier company name',
    '{{vendorCompany}}': 'Vendor company name',
    '{{vendorEmail}}': 'Vendor email address',
    '{{vendorPhone}}': 'Vendor phone number',
    '{{vendorAddress}}': 'Vendor address from onboarding form',
    '{{vendorSignature}}': 'Vendor signature image',
    '{{currentDate}}': 'Current date of document generation',
    '{{effectiveDate}}': 'Effective date of the agreement',
    '{{signedBy}}': 'Name of the company signatory',
    '{{signedFor}}': 'Name of the vendor signatory',
    'Snake case variants also work (e.g. {{company_name}})': 'All placeholders accept snake_case format too',
  };

  const fetchDocumentTemplates = useCallback(async () => {
    setDocTemplatesLoading(true);
    try {
      const templates = await companySettingsService.listDocumentTemplates();
      const cleaned = templates.map(t => ({
        ...t,
        ocrStatus: t.ocrStatus === 'PROCESSING' ? null : t.ocrStatus,
      }));
      setDocumentTemplates(cleaned);
    } catch {
      // ignore
    } finally {
      setDocTemplatesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'documents-contracts') {
      fetchDocumentTemplates();
    }
  }, [activeTab, fetchDocumentTemplates]);

  const handleSelectDocTemplate = useCallback((id: string) => {
    const proceed = () => {
      setSelectedDocId(id);
      setDocTemplateDirty(false);
      const tmpl = documentTemplates.find(t => t.id === id);
      if (tmpl) {
        setEditedDocContent(tmpl.content || '');
        setEditedDocName(tmpl.name || '');
      }
    };
    if (docTemplateDirty) {
      setConfirmModalConfig({
        isOpen: true,
        title: 'Unsaved Changes',
        message: 'You have unsaved changes. Discard them?',
        confirmText: 'Discard',
        cancelText: 'Cancel',
        variant: 'warning',
        onConfirm: proceed,
      });
    } else {
      proceed();
    }
  }, [documentTemplates, docTemplateDirty]);

  const handleDocContentChange = useCallback((html: string) => {
    setEditedDocContent(html);
    setDocTemplateDirty(true);
  }, []);

  const handleDocNameChange = useCallback((name: string) => {
    setEditedDocName(name);
    setDocTemplateDirty(true);
  }, []);

  const handleSaveDocTemplate = useCallback(async () => {
    if (!selectedDocId || !editedDocContent) return;
    setSavingDocTemplate(true);
    setPageMsg(null);
    try {
      const updated = await companySettingsService.updateDocumentTemplateById(selectedDocId, {
        name: editedDocName.trim(),
        content: editedDocContent,
        isActive: true,
      });
      setDocumentTemplates(prev => prev.map(t => t.id === selectedDocId ? updated : t));
      setDocTemplateDirty(false);
      setPageMsg(`Template "${updated.name}" saved successfully.`);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to save template');
    } finally {
      setSavingDocTemplate(false);
    }
  }, [selectedDocId, editedDocContent, editedDocName]);

  const handleResetDocTemplate = useCallback(async () => {
    if (!selectedDocId) return;
    setConfirmModalConfig({
      isOpen: true,
      title: 'Reset Document Template?',
      message: 'Reset this document template content? Unsaved changes will be discarded.',
      confirmText: 'Reset Content',
      cancelText: 'Cancel',
      variant: 'warning',
      onConfirm: () => {
        const tmpl = documentTemplates.find(t => t.id === selectedDocId);
        if (tmpl) {
          setEditedDocContent(tmpl.content);
          setEditedDocName(tmpl.name);
          setDocTemplateDirty(false);
          setPageMsg('Document template reset to saved state.');
        }
      },
    });
  }, [selectedDocId, documentTemplates]);

  const handleCreateNewDocTemplate = useCallback(async (type: 'NDA' | 'MNDA' | 'ANY_OTHER') => {
    const name = newDocName.trim();
    if (!name) return;
    setSavingDocTemplate(true);
    setPageMsg(null);
    try {
      const created = await companySettingsService.createDocumentTemplate(type, {
        name,
        content: `<h1>${name}</h1><p>Template for ${DOC_TEMPLATE_LABELS[type]}.</p>`,
        isActive: true,
      });
      setDocumentTemplates(prev => [...prev, created]);
      setSelectedDocId(created.id);
      setEditedDocContent(created.content);
      setEditedDocName(created.name);
      setEditingNewDoc(null);
      setNewDocName('');
      setPageMsg(`Document template "${name}" created.`);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to create template');
    } finally {
      setSavingDocTemplate(false);
    }
  }, [newDocName, DOC_TEMPLATE_LABELS]);

  const handleRenameDocTemplate = useCallback(async (id: string) => {
    const newName = renamingDocName.trim();
    if (!newName || newName === documentTemplates.find(t => t.id === id)?.name) {
      setRenamingDocId(null);
      return;
    }
    setSavingDocTemplate(true);
    setPageMsg(null);
    try {
      const tmpl = documentTemplates.find(t => t.id === id);
      if (!tmpl) return;
      const updated = await companySettingsService.updateDocumentTemplateById(id, {
        name: newName,
        content: tmpl.content,
        isActive: tmpl.isActive,
      });
      setDocumentTemplates(prev => prev.map(t => t.id === id ? updated : t));
      if (selectedDocId === id) setEditedDocName(updated.name);
      setRenamingDocId(null);
      setPageMsg(`Template renamed to "${newName}".`);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to rename template');
    } finally {
      setSavingDocTemplate(false);
    }
  }, [renamingDocName, documentTemplates, selectedDocId]);

  const handleDeleteDocTemplate = useCallback(async (id: string) => {
    setDeleteDocIdTarget(id);
  }, []);

  const confirmDeleteDocTemplate = useCallback(async () => {
    const id = deleteDocIdTarget;
    if (!id) return;
    const tmpl = documentTemplates.find(t => t.id === id);
    const label = tmpl?.name || 'Template';
    setSavingDocTemplate(true);
    setPageMsg(null);
    setDeleteDocIdTarget(null);
    try {
      await companySettingsService.deleteDocumentTemplateById(id);
      setDocumentTemplates(prev => prev.filter(t => t.id !== id));
      if (selectedDocId === id) {
        setSelectedDocId(null);
        setEditedDocContent('');
        setEditedDocName('');
      }
      setPageMsg(`Template "${label}" deleted.`);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to delete template');
    } finally {
      setSavingDocTemplate(false);
    }
  }, [deleteDocIdTarget, documentTemplates, selectedDocId]);

  const cancelDeleteDocTemplate = useCallback(() => {
    setDeleteDocIdTarget(null);
  }, []);

  // ── Document OCR Handlers ──
  const handleTriggerDocumentOcr = useCallback(async () => {
    if (!selectedDocTemplate) return;
    const type = selectedDocTemplate.type;
    docOcrPollActiveRef.current = false;

    setDocumentTemplates(prev => prev.map(t =>
      t.id === selectedDocId
        ? { ...t, ocrStatus: 'PROCESSING' }
        : t
    ));
    try {
      await companySettingsService.triggerDocumentOcr(type);
      const idAtTrigger = selectedDocId;
      const MAX_POLL_MS = 180000; // 3 minutes for large scanned documents
      const INTERVAL_MS = 2000;
      const LONG_INTERVAL_MS = 5000;
      const startTime = Date.now();
      docOcrPollActiveRef.current = true;

      const poll = async () => {
        if (!docOcrPollActiveRef.current) return;
        const elapsed = Date.now() - startTime;
        if (elapsed >= MAX_POLL_MS) {
          docOcrPollActiveRef.current = false;
          setDocumentTemplates(prev => prev.map(t =>
            t.id === idAtTrigger ? { ...t, ocrStatus: t.ocrStatus === 'PROCESSING' ? (t.ocrText ? 'COMPLETED' : null) : t.ocrStatus } : t
          ));
          setPageMsg('OCR request timed out. Please check your document and try again.');
          return;
        }
        try {
          const status = await companySettingsService.getDocumentOcrStatus(type);
          if (status.ocrStatus === 'COMPLETED' || status.ocrStatus === 'FAILED') {
            docOcrPollActiveRef.current = false;
            invalidateApiCache('/company-settings/document-templates');
            setDocumentTemplates(prev => prev.map(t =>
              t.id === idAtTrigger
                ? { ...t, ocrText: status.ocrText, ocrStatus: status.ocrStatus, ocrProcessedAt: status.ocrProcessedAt }
                : t
            ));
            if (status.ocrStatus === 'COMPLETED' && status.ocrText) {
              // Convert plain text with layout to HTML for the rich text editor
              setEditedDocContent(textToHtml(status.ocrText));
              setDocTemplateDirty(true);
              setPageMsg('OCR completed! Text extracted and applied as template content.');
            } else if (status.ocrStatus === 'FAILED') {
              setPageMsg(status.ocrText || 'OCR failed. The uploaded file may contain no readable text.');
            }
          } else {
            // Use longer interval if we've already waited a while
            const interval = elapsed >= 60000 ? LONG_INTERVAL_MS : INTERVAL_MS;
            setTimeout(poll, interval);
          }
        } catch {
          // On API error, retry with the appropriate interval
          const interval = elapsed >= 60000 ? LONG_INTERVAL_MS : INTERVAL_MS;
          setTimeout(poll, interval);
        }
      };
      setTimeout(poll, 1000);
    } catch (err) {
      docOcrPollActiveRef.current = false;
      setDocumentTemplates(prev => prev.map(t =>
        t.id === selectedDocId ? { ...t, ocrStatus: null } : t
      ));
      setPageMsg(err instanceof Error ? err.message : 'Failed to trigger OCR');
    }
  }, [selectedDocTemplate, selectedDocId]);

  const handleSaveDocumentOcrText = useCallback(async (text: string) => {
    if (!selectedDocTemplate) return;
    const type = selectedDocTemplate.type;
    try {
      await companySettingsService.saveDocumentOcrText(type, text);
      setDocumentTemplates(prev => prev.map(t =>
        t.id === selectedDocId ? { ...t, ocrText: text } : t
      ));
      setPageMsg('OCR text saved.');
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to save OCR text');
    }
  }, [selectedDocTemplate, selectedDocId]);

  const handleUploadDocumentFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedDocTemplate) return;
    const type = selectedDocTemplate.type;
    setDocFileUploading(true);
    setPageMsg(null);
    try {
      const result = await companySettingsService.uploadDocumentTemplateFile(type, file);
      const extractedText = (result as any).ocrText;
      const layoutModel = (result as any).layoutModel;
      const cleanHtml = (result as any).html || (layoutModel?.pages?.length ? canonicalModelToHtml(layoutModel) : null);
      const ocrStatus = (result as any).ocrStatus || (extractedText ? 'COMPLETED' : null);
      const formattedHtml = cleanHtml || (extractedText ? textToHtml(extractedText) : editedDocContent);

      if (selectedDocId) {
        await companySettingsService.updateDocumentTemplateById(selectedDocId, {
          name: editedDocName.trim(),
          content: formattedHtml,
          isActive: true,
          fileUrl: result.fileUrl,
          fileName: result.fileName,
          fileType: result.fileType,
        });
      }

      setEditedDocContent(formattedHtml);
      setDocTemplateDirty(false);

      setDocumentTemplates(prev => prev.map(t =>
        t.id === selectedDocId
          ? {
              ...t,
              fileUrl: result.fileUrl,
              fileName: result.fileName,
              fileType: result.fileType,
              ocrStatus: ocrStatus,
              ocrText: extractedText || t.ocrText,
              content: formattedHtml,
              ocrProcessedAt: extractedText ? new Date().toISOString() : t.ocrProcessedAt,
            }
          : t
      ));

      setPageMsg(`Document "${file.name}" uploaded and text automatically extracted into editor!`);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setDocFileUploading(false);
      e.target.value = '';
    }
  }, [selectedDocTemplate, selectedDocId, editedDocName, editedDocContent]);

  const handleRemoveDocumentFile = useCallback(async () => {
    if (!selectedDocTemplate) return;
    const type = selectedDocTemplate.type;
    setDocFileUploading(true);
    setPageMsg(null);
    try {
      await companySettingsService.updateDocumentTemplateById(selectedDocId!, {
        name: editedDocName.trim(),
        content: editedDocContent,
        isActive: true,
        fileUrl: null,
        fileName: null,
        fileType: null,
      });
      // Reset OCR data when file is removed
      setDocumentTemplates(prev => prev.map(t =>
        t.id === selectedDocId ? { ...t, fileUrl: null, fileName: null, fileType: null, ocrStatus: null, ocrText: null, ocrProcessedAt: null } : t
      ));
      setPageMsg('Uploaded file removed.');
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to remove file');
    } finally {
      setDocFileUploading(false);
    }
  }, [selectedDocTemplate, selectedDocId, editedDocName, editedDocContent]);

  const anyModalOpen = !!(showDeptModal || showCatModal || showUnitModal || showPositionModal || showPaymentTermModal || deleteTarget || cropFile || confirmModalConfig?.isOpen || showPasscodeModal || showItemClassModal || showSupplierClassModal);
  useBodyScrollLock(anyModalOpen);


  // Editable docs state (for inline editing matching Mandatory Information style)
  const [editableDocs, setEditableDocs] = useState<RequiredDocument[]>([]);
  const [docsDirty, setDocsDirty] = useState(false);
  const [savingDocs, setSavingDocs] = useState(false);

  // ── Form selection & Custom Flexi Fields state ──
  const [selectedFormKey, setSelectedFormKey] = useState<string | null>(null);
  const [formCustomFields, setFormCustomFields] = useState<FormFieldConfig[]>([]);
  const [formFieldsLoading, setFormFieldsLoading] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldType, setNewFieldType] = useState('alphabetical');
  const [newFieldRequired, setNewFieldRequired] = useState(true);
  const [dropdownOptions, setDropdownOptions] = useState<string[]>([]);
  const [newOptionInput, setNewOptionInput] = useState('');
  const [valMinLength, setValMinLength] = useState('');
  const [valMaxLength, setValMaxLength] = useState('');
  const [valAllowSpaces, setValAllowSpaces] = useState(true);
  const [valAllowDecimal, setValAllowDecimal] = useState(false);
  const [valDecimalPlaces, setValDecimalPlaces] = useState('2');
  const [valDateRule, setValDateRule] = useState<'any' | 'past' | 'future' | 'range'>('any');
  const [valMinDate, setValMinDate] = useState('');
  const [valMaxDate, setValMaxDate] = useState('');
  const [valMinSelections, setValMinSelections] = useState('');
  const [valMaxSelections, setValMaxSelections] = useState('');
  const [valAllowedFileTypes, setValAllowedFileTypes] = useState<string[]>([...DEFAULT_FLEXI_ALLOWED_FILE_TYPES]);
  const [valMaxFileSizeMb, setValMaxFileSizeMb] = useState(String(DEFAULT_FLEXI_MAX_FILE_SIZE_MB));
  const [addingFormField, setAddingFormField] = useState(false);
  const [lovs, setLovs] = useState<CompanyLov[]>([]);
  const [lovsLoading, setLovsLoading] = useState(false);

  const fetchLovs = useCallback(async () => {
    setLovsLoading(true);
    try {
      const list = await companySettingsService.listLovs();
      setLovs(list);
    } catch {
      setLovs([]);
    } finally {
      setLovsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'forms') {
      fetchLovs();
    }
  }, [activeTab, fetchLovs]);

  const resetFlexiFieldBuilder = useCallback(() => {
    setEditingFieldId(null);
    setNewFieldName('');
    setNewFieldType('alphabetical');
    setNewFieldRequired(true);
    setDropdownOptions([]);
    setNewOptionInput('');
    setValMinLength('');
    setValMaxLength('');
    setValAllowSpaces(true);
    setValAllowDecimal(false);
    setValDecimalPlaces('2');
    setValDateRule('any');
    setValMinDate('');
    setValMaxDate('');
    setValMinSelections('');
    setValMaxSelections('');
    setValAllowedFileTypes([...DEFAULT_FLEXI_ALLOWED_FILE_TYPES]);
    setValMaxFileSizeMb(String(DEFAULT_FLEXI_MAX_FILE_SIZE_MB));
  }, []);

  const handleFieldTypeChange = (nextType: string) => {
    setNewFieldType(nextType);
    setDropdownOptions([]);
    setNewOptionInput('');
    setValMinLength('');
    setValMaxLength('');
    setValAllowSpaces(true);
    setValAllowDecimal(false);
    setValDecimalPlaces('2');
    setValDateRule('any');
    setValMinDate('');
    setValMaxDate('');
    setValMinSelections('');
    setValMaxSelections('');
    setValAllowedFileTypes([...DEFAULT_FLEXI_ALLOWED_FILE_TYPES]);
    setValMaxFileSizeMb(String(DEFAULT_FLEXI_MAX_FILE_SIZE_MB));
  };

  const handleAddDropdownOption = () => {
    const trimmed = newOptionInput.trim();
    if (!trimmed) return;
    if (dropdownOptions.includes(trimmed)) {
      setPageMsg(newFieldType === 'checkbox' ? 'This checkbox name already exists.' : 'This option already exists.');
      return;
    }
    setDropdownOptions((prev) => [...prev, trimmed]);
    setNewOptionInput('');
  };

  const handleRemoveDropdownOption = (indexToRemove: number) => {
    setDropdownOptions((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const toggleAllowedFilePreset = (extensions: readonly string[]) => {
    setValAllowedFileTypes((prev) => {
      const allSelected = extensions.every((ext) => prev.includes(ext));
      if (allSelected) {
        return prev.filter((ext) => !extensions.includes(ext));
      }
      return Array.from(new Set([...prev, ...extensions]));
    });
  };

  const AVAILABLE_FORMS = [
    { key: 'vendor_onboarding', label: 'Vendor Onboarding Form' },
    { key: 'rfq_information', label: 'RFQ Information Form' },
    { key: 'purchase_requisition', label: 'Purchase Requisition (PR)' },
    { key: 'purchase_order', label: 'Purchase Order (PO)' },
    { key: 'purchase_invoice', label: 'Purchase Invoice (PI)' },
    { key: 'dispatch_note', label: 'Dispatch Note' },
    { key: 'payment_voucher', label: 'Payment Voucher' },
    { key: 'grn', label: 'Goods Received Note (GRN)' },
  ];

  const fetchFormFields = useCallback(async (formKey: string) => {
    setFormFieldsLoading(true);
    try {
      const fields = await companySettingsService.listFormFieldConfigs(formKey);
      const customOnly = fields.filter((f) => f.sectionKey === 'custom_fields' || f.fieldKey.startsWith('cf_'));
      setFormCustomFields(customOnly);
    } catch {
      setFormCustomFields([]);
    } finally {
      setFormFieldsLoading(false);
    }
  }, []);

  const handleSelectForm = useCallback((formKey: string) => {
    setSelectedFormKey(formKey);
    resetFlexiFieldBuilder();
    fetchFormFields(formKey);
  }, [fetchFormFields, resetFlexiFieldBuilder]);

  const handleEditFormField = useCallback((field: FormFieldConfig) => {
    const rules = field.validationRules || {};
    setEditingFieldId(field.id || null);
    setNewFieldName(field.label);
    setNewFieldType(field.fieldType);
    setNewFieldRequired(field.fieldType === 'checkbox' ? rules.required === true : rules.required !== false);
    setDropdownOptions(Array.isArray(field.options) ? [...field.options] : []);
    setNewOptionInput('');
    setValMinLength(rules.minLength !== undefined ? String(rules.minLength) : '');
    setValMaxLength(rules.maxLength !== undefined ? String(rules.maxLength) : '');
    setValAllowSpaces(rules.allowSpaces !== false);
    setValAllowDecimal(Boolean(rules.allowDecimal));
    setValDecimalPlaces(rules.decimalPlaces !== undefined ? String(rules.decimalPlaces) : '2');
    setValDateRule(rules.dateRule || 'any');
    setValMinDate(rules.minDate || '');
    setValMaxDate(rules.maxDate || '');
    setValMinSelections(rules.minSelections !== undefined ? String(rules.minSelections) : '');
    setValMaxSelections(rules.maxSelections !== undefined ? String(rules.maxSelections) : '');
    setValAllowedFileTypes(
      rules.allowedFileTypes && rules.allowedFileTypes.length > 0
        ? [...rules.allowedFileTypes]
        : [...DEFAULT_FLEXI_ALLOWED_FILE_TYPES]
    );
    setValMaxFileSizeMb(
      rules.maxFileSizeMb !== undefined ? String(rules.maxFileSizeMb) : String(DEFAULT_FLEXI_MAX_FILE_SIZE_MB)
    );
  }, []);

  const handleAddCustomField = useCallback(async () => {
    if (!selectedFormKey || !newFieldName.trim()) return;

    // Auto-include pending option/checkbox name if typed in the input box
    const pendingOpt = newOptionInput.trim();
    const effectiveOptions = (newFieldType === 'dropdown' || newFieldType === 'checkbox')
      ? (pendingOpt && !dropdownOptions.includes(pendingOpt) ? [...dropdownOptions, pendingOpt] : dropdownOptions)
      : [];

    if (newFieldType === 'dropdown' && effectiveOptions.length === 0) {
      setPageMsg('Please add at least one option for the dropdown field.');
      return;
    }
    if (newFieldType === 'checkbox' && effectiveOptions.length === 0) {
      setPageMsg('Please enter at least one checkbox name.');
      return;
    }

    const rules: FlexiFieldValidationRules = { required: newFieldRequired };

    if (newFieldType === 'alphabetical' || newFieldType === 'alphanumeric' || newFieldType === 'number') {
      const minL = valMinLength.trim() !== '' ? parseInt(valMinLength, 10) : undefined;
      const maxL = valMaxLength.trim() !== '' ? parseInt(valMaxLength, 10) : undefined;
      if (minL !== undefined && (isNaN(minL) || minL < 0)) {
        setPageMsg('Min string length must be 0 or greater.');
        return;
      }
      if (maxL !== undefined && (isNaN(maxL) || maxL < 1)) {
        setPageMsg('Max string length must be at least 1.');
        return;
      }
      if (minL !== undefined && maxL !== undefined && minL > maxL) {
        setPageMsg('Min string length cannot be greater than max string length.');
        return;
      }
      if (minL !== undefined) rules.minLength = minL;
      if (maxL !== undefined) rules.maxLength = maxL;
    }

    if (newFieldType === 'alphanumeric') {
      rules.allowSpaces = valAllowSpaces;
    }

    if (newFieldType === 'number') {
      rules.allowDecimal = valAllowDecimal;
      if (valAllowDecimal) {
        const dp = valDecimalPlaces.trim() !== '' ? parseInt(valDecimalPlaces, 10) : 2;
        if (isNaN(dp) || dp < 0 || dp > 10) {
          setPageMsg('Decimal places must be between 0 and 10.');
          return;
        }
        rules.decimalPlaces = dp;
      }
    }

    if (newFieldType === 'date') {
      rules.dateRule = valDateRule;
      if (valDateRule === 'range') {
        if (valMinDate) rules.minDate = valMinDate;
        if (valMaxDate) rules.maxDate = valMaxDate;
        if (valMinDate && valMaxDate && valMinDate > valMaxDate) {
          setPageMsg('Min date cannot be after max date.');
          return;
        }
      }
    }

    if (newFieldType === 'checkbox' && effectiveOptions.length > 1) {
      const minS = valMinSelections.trim() !== '' ? parseInt(valMinSelections, 10) : undefined;
      const maxS = valMaxSelections.trim() !== '' ? parseInt(valMaxSelections, 10) : undefined;
      if (minS !== undefined && (isNaN(minS) || minS < 0 || minS > effectiveOptions.length)) {
        setPageMsg(`Min selections must be between 0 and ${effectiveOptions.length}.`);
        return;
      }
      if (maxS !== undefined && (isNaN(maxS) || maxS < 1 || maxS > effectiveOptions.length)) {
        setPageMsg(`Max selections must be between 1 and ${effectiveOptions.length}.`);
        return;
      }
      if (minS !== undefined && maxS !== undefined && minS > maxS) {
        setPageMsg('Min selections cannot exceed max selections.');
        return;
      }
      if (minS !== undefined) rules.minSelections = minS;
      if (maxS !== undefined) rules.maxSelections = maxS;
    }

    if (newFieldType === 'attachment') {
      if (valAllowedFileTypes.length === 0) {
        setPageMsg('Please select at least one allowed file type.');
        return;
      }
      const maxMb = valMaxFileSizeMb.trim() !== '' ? parseFloat(valMaxFileSizeMb) : DEFAULT_FLEXI_MAX_FILE_SIZE_MB;
      if (isNaN(maxMb) || maxMb <= 0 || maxMb > 100) {
        setPageMsg('Max file size must be between 0.1 and 100 MB.');
        return;
      }
      rules.allowedFileTypes = valAllowedFileTypes;
      rules.maxFileSizeMb = maxMb;
    }

    setAddingFormField(true);
    try {
      if (editingFieldId) {
        await companySettingsService.updateFormFieldConfig(editingFieldId, {
          label: newFieldName.trim(),
          fieldType: newFieldType,
          options: effectiveOptions,
          validationRules: rules,
        });
        setPageMsg('Flexi field updated successfully!');
      } else {
        const fieldKey = `cf_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        await companySettingsService.createFormFieldConfig({
          formKey: selectedFormKey,
          fieldKey,
          label: newFieldName.trim(),
          fieldType: newFieldType,
          sectionKey: 'custom_fields',
          sectionLabel: 'Custom Fields',
          sortOrder: formCustomFields.length,
          isVisible: true,
          options: effectiveOptions,
          validationRules: rules,
        });
        setPageMsg('Flexi field created successfully!');
      }
      resetFlexiFieldBuilder();
      await fetchFormFields(selectedFormKey);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to save flexi field');
    } finally {
      setAddingFormField(false);
    }
  }, [
    selectedFormKey,
    editingFieldId,
    newFieldName,
    newFieldType,
    newFieldRequired,
    dropdownOptions,
    newOptionInput,
    valMinLength,
    valMaxLength,
    valAllowSpaces,
    valAllowDecimal,
    valDecimalPlaces,
    valDateRule,
    valMinDate,
    valMaxDate,
    valMinSelections,
    valMaxSelections,
    valAllowedFileTypes,
    valMaxFileSizeMb,
    formCustomFields.length,
    fetchFormFields,
    resetFlexiFieldBuilder,
  ]);

  const handleDeleteFormField = useCallback(async (id: string) => {
    if (!selectedFormKey) return;
    try {
      await companySettingsService.deleteFormFieldConfig(id);
      await fetchFormFields(selectedFormKey);
      setPageMsg('Flexi field deleted.');
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to delete field');
    }
  }, [selectedFormKey, fetchFormFields]);

  const handleToggleFormFieldVisibility = useCallback(async (id: string, currentVisible: boolean) => {
    if (!selectedFormKey) return;
    try {
      await companySettingsService.updateFormFieldConfig(id, { isVisible: !currentVisible });
      await fetchFormFields(selectedFormKey);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to update field');
    }
  }, [selectedFormKey, fetchFormFields]);

  // Sync editable docs from API data when it loads
  useEffect(() => {
    if (requiredDocuments.length > 0 && !docsDirty) {
      setEditableDocs(requiredDocuments);
    }
  }, [requiredDocuments, docsDirty]);

  const DOC_FIELD_TYPES = ['attachment', 'number', 'date', 'alphabetical', 'alphanumeric'] as const;

  const [addDocCategory, setAddDocCategory] = useState<'mandatory' | 'optional'>('mandatory');

  const addDocInline = useCallback((category: 'mandatory' | 'optional') => {
    const newDoc: RequiredDocument = {
      id: `new-${Date.now()}`,
      companyCode: profile?.companyCode || '',
      name: '',
      fieldType: 'attachment',
      documentCategory: category,
      isActive: true,
      expirationAlertDays: 30,
      expirationAlertFrequency: 'DAILY',
      trackIssueDate: true,
      trackExpirationDate: true,
      trackIssuingAuthority: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setEditableDocs(prev => [...prev, newDoc]);
    setDocsDirty(true);
  }, [profile?.companyCode]);

  const removeDocInline = useCallback((id: string) => {
    setEditableDocs(prev => prev.filter(d => d.id !== id));
    setDocsDirty(true);
  }, []);

  const updateDocInline = useCallback((id: string, name: string) => {
    setEditableDocs(prev => prev.map(d => d.id === id ? { ...d, name } : d));
    setDocsDirty(true);
  }, []);

  const updateDocFieldType = useCallback((id: string, fieldType: string) => {
    setEditableDocs(prev => prev.map(d => d.id === id ? { ...d, fieldType } : d));
    setDocsDirty(true);
  }, []);

  const updateDocExpirationAlertDays = useCallback((id: string, days: number) => {
    setEditableDocs(prev => prev.map(d => d.id === id ? { ...d, expirationAlertDays: days } : d));
    setDocsDirty(true);
  }, []);

  const updateDocExpirationAlertFrequency = useCallback((id: string, frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY') => {
    setEditableDocs(prev => prev.map(d => d.id === id ? { ...d, expirationAlertFrequency: frequency } : d));
    setDocsDirty(true);
  }, []);

  const handleSaveDocs = useCallback(async () => {
    if (!canCreateSettings || requiredDocumentErrors(editableDocs).length > 0) return;
    setSavingDocs(true);
    setPageMsg(null);
    try {
      // Determine what was added, removed, and changed
      const originalIds = new Set(requiredDocuments.map(d => d.id));
      const currentIds = new Set(editableDocs.map(d => d.id));

      // Delete removed docs
      const removedIds = [...originalIds].filter(id => id.startsWith('new-') === false && !currentIds.has(id));
      for (const id of removedIds) {
        await companySettingsService.deleteRequiredDocument(id);
      }

      // Upsert: create new docs, update existing
      for (const doc of editableDocs) {
        if (doc.id.startsWith('new-')) {
          // New doc - create
          await companySettingsService.createRequiredDocument(
            doc.name.trim(),
            doc.documentCategory || 'mandatory',
            undefined,
            undefined,
            doc.fieldType || 'attachment',
            doc.expirationAlertDays ?? 30,
            doc.expirationAlertFrequency || 'DAILY',
            doc.trackIssueDate ?? true,
            doc.trackExpirationDate ?? true,
            doc.trackIssuingAuthority ?? true
          );
        } else {
          // Existing doc - update name, isRequired, fieldType, alertDays, alertFrequency
          const original = requiredDocuments.find(d => d.id === doc.id);
          if (original && requiredDocumentChanged(original, doc)) {
            await companySettingsService.updateRequiredDocument(doc.id, requiredDocumentPayload(doc));
          }
        }
      }

      setDocsDirty(false);
      setPageMsg('Required documents updated.');
      await reloadRequiredDocuments();
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to save documents');
    } finally {
      setSavingDocs(false);
    }
  }, [editableDocs, requiredDocuments, reloadRequiredDocuments, canCreateSettings]);

  // ── Item & Supplier Classes CRUD & Lifecycle ──

  const loadItemAndSupplierClasses = useCallback(async () => {
    try {
      const [ic, sc] = await Promise.all([
        companySettingsService.listItemClasses(true),
        companySettingsService.listSupplierClasses(true),
      ]);
      setItemClasses(ic);
      setSupplierClasses(sc);
    } catch {
      // defaults already handled in service
    }
  }, []);

  useEffect(() => {
    loadItemAndSupplierClasses();
    const handleIc = () => {
      companySettingsService.listItemClasses(true).then(setItemClasses).catch(() => {});
    };
    const handleSc = () => {
      companySettingsService.listSupplierClasses(true).then(setSupplierClasses).catch(() => {});
    };
    window.addEventListener('itemClassesChanged', handleIc);
    window.addEventListener('supplierClassesChanged', handleSc);
    return () => {
      window.removeEventListener('itemClassesChanged', handleIc);
      window.removeEventListener('supplierClassesChanged', handleSc);
    };
  }, [loadItemAndSupplierClasses]);

  const openAddItemClass = useCallback(() => {
    setEditingItemClass(null);
    setItemClassName('');
    setItemClassCode('');
    setItemClassDesc('');
    setItemClassSupplierClassId('');
    setItemClassSupplierClassName('');
    setItemClassError(null);
    setShowItemClassModal(true);
  }, []);

  const openEditItemClass = useCallback((ic: ItemClass) => {
    setEditingItemClass(ic);
    setItemClassName(ic.name);
    setItemClassCode(ic.code || '');
    setItemClassDesc(ic.description || '');
    setItemClassSupplierClassId(ic.supplierClassId || '');
    setItemClassSupplierClassName(ic.supplierClassName || '');
    setItemClassError(null);
    setShowItemClassModal(true);
  }, []);

  const handleSaveItemClass = useCallback(async () => {
    if (!canCreateSettings) return;
    const name = itemClassName.trim();
    if (!name) return;
    setActionLoading(true);
    setItemClassError(null);
    try {
      if (editingItemClass) {
        await companySettingsService.updateItemClass(editingItemClass.id, {
          name,
          code: itemClassCode.trim() || undefined,
          description: itemClassDesc.trim() || undefined,
          supplierClassId: itemClassSupplierClassId || null,
          supplierClassName: itemClassSupplierClassName || null,
        });
        setPageMsg(`Item Class "${name}" updated.`);
      } else {
        await companySettingsService.createItemClass({
          name,
          code: itemClassCode.trim() || undefined,
          description: itemClassDesc.trim() || undefined,
          supplierClassId: itemClassSupplierClassId || undefined,
          supplierClassName: itemClassSupplierClassName || undefined,
        });
        setPageMsg(`Item Class "${name}" created.`);
      }
      setShowItemClassModal(false);
      loadItemAndSupplierClasses();
    } catch (err: any) {
      setItemClassError(err?.message || 'Failed to save item class');
    } finally {
      setActionLoading(false);
    }
  }, [canCreateSettings, itemClassName, itemClassCode, itemClassDesc, itemClassSupplierClassId, itemClassSupplierClassName, editingItemClass, loadItemAndSupplierClasses]);

  const toggleItemClassActive = useCallback(async (ic: ItemClass) => {
    if (!canCreateSettings) return;
    try {
      await companySettingsService.updateItemClass(ic.id, { isActive: !ic.isActive });
      loadItemAndSupplierClasses();
    } catch {
      // ignore
    }
  }, [canCreateSettings, loadItemAndSupplierClasses]);

  const handleDeleteItemClass = useCallback((ic: ItemClass) => {
    if (!canCreateSettings) return;
    setDeleteTarget({ type: 'itemClass', id: ic.id, name: ic.name });
  }, [canCreateSettings]);

  const openAddSupplierClass = useCallback(() => {
    setEditingSupplierClass(null);
    setSupplierClassName('');
    setSupplierClassCode('');
    setSupplierClassDesc('');
    setSupplierClassError(null);
    setShowSupplierClassModal(true);
  }, []);

  const openEditSupplierClass = useCallback((sc: SupplierClass) => {
    setEditingSupplierClass(sc);
    setSupplierClassName(sc.name);
    setSupplierClassCode(sc.code || '');
    setSupplierClassDesc(sc.description || '');
    setSupplierClassError(null);
    setShowSupplierClassModal(true);
  }, []);

  const handleSaveSupplierClass = useCallback(async () => {
    if (!canCreateSettings) return;
    const name = supplierClassName.trim();
    if (!name) return;
    setActionLoading(true);
    setSupplierClassError(null);
    try {
      if (editingSupplierClass) {
        await companySettingsService.updateSupplierClass(editingSupplierClass.id, {
          name,
          code: supplierClassCode.trim() || undefined,
          description: supplierClassDesc.trim() || undefined,
        });
        setPageMsg(`Supplier Class "${name}" updated.`);
      } else {
        await companySettingsService.createSupplierClass({
          name,
          code: supplierClassCode.trim() || undefined,
          description: supplierClassDesc.trim() || undefined,
        });
        setPageMsg(`Supplier Class "${name}" created.`);
      }
      setShowSupplierClassModal(false);
      loadItemAndSupplierClasses();
    } catch (err: any) {
      setSupplierClassError(err?.message || 'Failed to save supplier class');
    } finally {
      setActionLoading(false);
    }
  }, [canCreateSettings, supplierClassName, supplierClassCode, supplierClassDesc, editingSupplierClass, loadItemAndSupplierClasses]);

  const toggleSupplierClassActive = useCallback(async (sc: SupplierClass) => {
    if (!canCreateSettings) return;
    try {
      await companySettingsService.updateSupplierClass(sc.id, { isActive: !sc.isActive });
      loadItemAndSupplierClasses();
    } catch {
      // ignore
    }
  }, [canCreateSettings, loadItemAndSupplierClasses]);

  const handleDeleteSupplierClass = useCallback((sc: SupplierClass) => {
    if (!canCreateSettings) return;
    setDeleteTarget({ type: 'supplierClass', id: sc.id, name: sc.name });
  }, [canCreateSettings]);

  // ── Department CRUD ──

  const openAddDept = useCallback(() => {
    setEditingDept(null);
    setDeptName('');
    setDeptDesc('');
    setDeptError(null);
    setShowDeptModal(true);
  }, []);

  const openEditDept = useCallback((dept: Department) => {
    setEditingDept(dept);
    setDeptName(dept.name);
    setDeptDesc(dept.description || '');
    setDeptError(null);
    setShowDeptModal(true);
  }, []);

  const handleSaveDept = useCallback(async () => {
    if (!canCreateSettings) return;
    const trimmed = deptName.trim();
    if (!trimmed) return;
    const exists = departments.some(
      (d) => d.id !== editingDept?.id && d.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      setDeptError(`Department "${trimmed}" already exists.`);
      return;
    }
    setActionLoading(true);
    setDeptError(null);
    setPageMsg(null);
    try {
      if (editingDept) {
        await companySettingsService.updateDepartment(editingDept.id, {
          name: trimmed,
          description: deptDesc.trim() || undefined,
        });
        setPageMsg(`Department "${trimmed}" updated.`);
      } else {
        await companySettingsService.createDepartment(trimmed, deptDesc.trim() || undefined);
        setPageMsg(`Department "${trimmed}" created.`);
      }
      setShowDeptModal(false);
      reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save department';
      if (msg.toLowerCase().includes('already exists') || msg.toLowerCase().includes('duplicate')) {
        setDeptError(`Department "${trimmed}" already exists.`);
      } else {
        setDeptError(msg);
      }
    } finally {
      setActionLoading(false);
    }
  }, [editingDept, deptName, deptDesc, departments, reload, canCreateSettings]);

  // ── Category CRUD ──

  const openAddCat = useCallback((deptId?: string) => {
    setEditingCat(null);
    setCatDeptId(deptId || departments[0]?.id || '');
    setCatName('');
    setCatDesc('');
    setCatError(null);
    setShowCatModal(true);
  }, [departments]);

  const openEditCat = useCallback((cat: Category) => {
    setEditingCat(cat);
    setCatDeptId(String(cat.departmentId));
    setCatName(cat.name);
    setCatDesc(cat.description || '');
    setCatError(null);
    setShowCatModal(true);
  }, []);

  const handleSaveCat = useCallback(async () => {
    if (!canCreateSettings) return;
    const trimmed = catName.trim();
    if (!trimmed || !catDeptId) return;
    const exists = categories.some(
      (c) => c.id !== editingCat?.id && String(c.departmentId) === String(catDeptId) && c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      setCatError(`Category "${trimmed}" already exists in this department.`);
      return;
    }
    setActionLoading(true);
    setCatError(null);
    setPageMsg(null);
    try {
      if (editingCat) {
        await companySettingsService.updateCategory(editingCat.id, {
          departmentId: String(catDeptId),
          name: trimmed,
          description: catDesc.trim() || undefined,
        });
        setPageMsg(`Category "${trimmed}" updated.`);
      } else {
        await companySettingsService.createCategory(String(catDeptId), trimmed, catDesc.trim() || undefined);
        setPageMsg(`Category "${trimmed}" created.`);
      }
      setShowCatModal(false);
      reload();
      reloadCategories();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save category';
      if (msg.toLowerCase().includes('already exists') || msg.toLowerCase().includes('duplicate')) {
        setCatError(`Category "${trimmed}" already exists.`);
      } else {
        setCatError(msg);
      }
    } finally {
      setActionLoading(false);
    }
  }, [editingCat, catDeptId, catName, catDesc, categories, reload, reloadCategories, canCreateSettings]);

  const toggleDeptActive = useCallback(async (dept: Department) => {
    if (!canCreateSettings) return;
    setPageMsg(null);
    try {
      await companySettingsService.updateDepartment(dept.id, { isActive: !dept.isActive });
      setPageMsg(`Department "${dept.name}" ${dept.isActive ? 'deactivated' : 'activated'}.`);
      reload();
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to update department');
    }
  }, [reload, canCreateSettings]);

  // ── Payment Term handlers ──

  const openAddPaymentTerm = useCallback(() => {
    setPaymentTermName('');
    setPaymentTermError(null);
    setShowPaymentTermModal(true);
  }, []);

  const handleSavePaymentTerm = useCallback(async () => {
    const trimmed = paymentTermName.trim();
    if (!trimmed) return;
    const exists = paymentTerms.some(
      (pt) => pt.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      setPaymentTermError(`Payment term "${trimmed}" already exists.`);
      return;
    }
    setActionLoading(true);
    setPaymentTermError(null);
    setPageMsg(null);
    try {
      await companySettingsService.createPaymentTerm(trimmed);
      setPageMsg(`Payment term "${trimmed}" created.`);
      setShowPaymentTermModal(false);
      reloadPaymentTerms();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save payment term';
      if (msg.toLowerCase().includes('already exists') || msg.toLowerCase().includes('duplicate')) {
        setPaymentTermError(`Payment term "${trimmed}" already exists.`);
      } else {
        setPaymentTermError(msg);
      }
    } finally {
      setActionLoading(false);
    }
  }, [paymentTermName, paymentTerms, reloadPaymentTerms]);

  const requestDeletePaymentTerm = useCallback((term: PaymentTerm) => {
    setDeleteTarget({ type: 'paymentTerm', id: term.id, name: term.name });
  }, []);

  // ── Position handlers ──

  const openAddPosition = useCallback(() => {
    setPositionName('');
    setPositionDesc('');
    setPositionError(null);
    setShowPositionModal(true);
  }, []);

  const handleSavePosition = useCallback(async () => {
    const trimmed = positionName.trim();
    if (!trimmed) return;
    const exists = positions.some(
      (pos) => pos.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      setPositionError(`Position "${trimmed}" already exists.`);
      return;
    }
    setActionLoading(true);
    setPositionError(null);
    setPageMsg(null);
    try {
      await companySettingsService.createPosition(trimmed, positionDesc.trim() || undefined);
      setPageMsg(`Position "${trimmed}" created.`);
      setShowPositionModal(false);
      reloadPositions();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save position';
      if (msg.toLowerCase().includes('already exists') || msg.toLowerCase().includes('duplicate')) {
        setPositionError(`Position "${trimmed}" already exists.`);
      } else {
        setPositionError(msg);
      }
    } finally {
      setActionLoading(false);
    }
  }, [positionName, positionDesc, positions, reloadPositions]);

  const requestDeletePosition = useCallback((position: Position) => {
    if (!canCreateSettings) return;
    setConfirmModalConfig({
      isOpen: true,
      title: 'Delete Position',
      message: `Are you sure you want to delete position "${position.name}"? This action cannot be undone.`,
      variant: 'danger',
      confirmText: 'Delete Position',
      cancelText: 'Cancel',
      onConfirm: async () => {
        try {
          await companySettingsService.deletePosition(position.id);
          setPageMsg(`Position "${position.name}" deleted.`);
          reloadPositions();
        } catch (err) {
          setPageMsg(err instanceof Error ? err.message : 'Failed to delete position');
        } finally {
          setConfirmModalConfig(null);
        }
      },
    });
  }, [canCreateSettings, reloadPositions]);

  const requestDeleteWarehouse = useCallback((wh: Warehouse) => {
    if (!canCreateSettings) return;
    setConfirmModalConfig({
      isOpen: true,
      title: 'Delete Warehouse',
      message: `Are you sure you want to delete warehouse "${wh.code} - ${wh.name}"? This action cannot be undone.`,
      variant: 'danger',
      confirmText: 'Delete Warehouse',
      cancelText: 'Cancel',
      onConfirm: async () => {
        try {
          await companySettingsService.deleteWarehouse(wh.id);
          setPageMsg(`Warehouse ${wh.code} deleted.`);
          reloadWarehouses();
        } catch (err) {
          setPageMsg(err instanceof Error ? err.message : 'Failed to delete warehouse');
        } finally {
          setConfirmModalConfig(null);
        }
      },
    });
  }, [canCreateSettings, reloadWarehouses]);

  const openAddUnit = useCallback(() => {
    setUnitName('');
    setSelectedPresetUnit('');
    setUnitError(null);
    setShowUnitModal(true);
  }, []);

  const handleSaveUnit = useCallback(async () => {
    const trimmed = unitName.trim();
    if (!trimmed) return;
    const trimmedLower = trimmed.toLowerCase();

    // 1. Direct name match check
    const nameExists = units.some((u) => u.name.trim().toLowerCase() === trimmedLower);
    if (nameExists) {
      setUnitError(`Unit "${trimmed}" already exists.`);
      return;
    }

    // 2. Synonym & symbol match check (e.g. kg <-> Kilogram)
    const queryGroup = findSynonymGroup(trimmedLower);
    if (queryGroup) {
      const synonymMatch = units.find((u) => {
        const exName = u.name.trim().toLowerCase();
        const exAbbr = u.abbreviation?.trim().toLowerCase();
        return queryGroup.includes(exName) || (exAbbr && queryGroup.includes(exAbbr));
      });
      if (synonymMatch) {
        setUnitError(`"${trimmed}" is equivalent to existing unit "${synonymMatch.name}". Duplicate creation blocked.`);
        return;
      }
    }

    setActionLoading(true);
    setUnitError(null);
    try {
      await companySettingsService.createUnit(trimmed);
      setPageMsg(`Unit "${trimmed}" created.`);
      setShowUnitModal(false);
      reloadUnits();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save unit';
      if (msg.toLowerCase().includes('already exists') || msg.toLowerCase().includes('duplicate')) {
        setUnitError(`Unit "${trimmed}" already exists.`);
      } else {
        setUnitError(msg);
      }
    } finally {
      setActionLoading(false);
    }
  }, [unitName, units, reloadUnits]);

  const requestDeleteUnit = useCallback((unit: Unit) => {
    setDeleteTarget({ type: 'unit', id: unit.id, name: unit.name });
  }, []);

  // ── Delete handlers ──

  // Required document handlers






  const requestDeleteRequiredDoc = useCallback((doc: RequiredDocument) => {
    setDeleteTarget({ type: 'requiredDocument', id: doc.id, name: doc.name });
  }, []);

  const requestDeleteDept = useCallback((dept: Department) => {
    setDeleteTarget({ type: 'department', id: dept.id, name: dept.name });
  }, []);

  const requestDeleteCat = useCallback((cat: Category) => {
    setDeleteTarget({ type: 'category', id: cat.id, name: cat.name });
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!canCreateSettings || !deleteTarget) return;
    setDeleting(true);
    setPageMsg(null);
    try {
      if (deleteTarget.type === 'department') {
        await companySettingsService.deleteDepartment(deleteTarget.id);
        setPageMsg(`Department "${deleteTarget.name}" deleted.`);
        reload();
      } else if (deleteTarget.type === 'category') {
        await companySettingsService.deleteCategory(deleteTarget.id);
        setPageMsg(`Category "${deleteTarget.name}" deleted.`);
        reloadCategories();
      } else if (deleteTarget.type === 'unit') {
        await companySettingsService.deleteUnit(deleteTarget.id);
        setPageMsg(`Unit "${deleteTarget.name}" deleted.`);
        reloadUnits();
      } else if (deleteTarget.type === 'paymentTerm') {
        await companySettingsService.deletePaymentTerm(deleteTarget.id);
        setPageMsg(`Payment term "${deleteTarget.name}" deleted.`);
        reloadPaymentTerms();
      } else if (deleteTarget.type === 'position') {
        await companySettingsService.deletePosition(deleteTarget.id);
        setPageMsg(`Position "${deleteTarget.name}" deleted.`);
        reloadPositions();
      } else if (deleteTarget.type === 'requiredDocument') {
        await companySettingsService.deleteRequiredDocument(deleteTarget.id);
        setPageMsg(`Required document "${deleteTarget.name}" deleted.`);
        reloadRequiredDocuments();
      } else if (deleteTarget.type === 'itemClass') {
        await companySettingsService.deleteItemClass(deleteTarget.id);
        setItemClasses((prev) => prev.filter((x) => x.id !== deleteTarget.id));
        setPageMsg(`Item class "${deleteTarget.name}" deleted.`);
        loadItemAndSupplierClasses();
      } else if (deleteTarget.type === 'supplierClass') {
        await companySettingsService.deleteSupplierClass(deleteTarget.id);
        setSupplierClasses((prev) => prev.filter((x) => x.id !== deleteTarget.id));
        setPageMsg(`Supplier class "${deleteTarget.name}" deleted.`);
        loadItemAndSupplierClasses();
      }
      setDeleteTarget(null);
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, reload, reloadCategories, reloadUnits, reloadPaymentTerms, reloadPositions, reloadRequiredDocuments, loadItemAndSupplierClasses, canCreateSettings]);

  const cancelDelete = useCallback(() => {
    setDeleteTarget(null);
  }, []);

  const toggleCatActive = useCallback(async (cat: Category) => {
    setPageMsg(null);
    try {
      await companySettingsService.updateCategory(cat.id, { isActive: !cat.isActive });
      setPageMsg(`Category "${cat.name}" ${cat.isActive ? 'deactivated' : 'activated'}.`);
      reloadCategories();
    } catch (err) {
      setPageMsg(err instanceof Error ? err.message : 'Failed to update category');
    }
  }, [reloadCategories]);

  // -----------------------------------------------------------
  //  RENDER
  // -----------------------------------------------------------

  // ── Render Documents Tab (extracted for Oxc compatibility) ──



  // Auto-switch to first allowed tab when Branch Admin lands on a restricted tab
  useEffect(() => {
    if (!isSuperAdmin && visibleTabs.length > 0 && !visibleTabs.some((t) => t.key === activeTab)) {
      setActiveTab(visibleTabs[0].key);
    }
  }, [isSuperAdmin, visibleTabs, activeTab]);

  // ── Access Restricted Gate: Super Admin or Branch Admin with >=1 enabled flag ──
  if (!branchFlagsLoaded) {
    return (
      <div className="p-6 w-full">
        <PageSkeleton />
      </div>
    );
  }

  if (!canAccessCompanySettings) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 max-w-lg mx-auto text-center space-y-4">
        <div className="inline-flex p-4 rounded-2xl bg-destructive/10 text-destructive mb-2">
          <ShieldCheck size={40} />
        </div>
        <h2 className="text-2xl font-bold text-foreground">Access Restricted</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          {isBranchAdmin
            ? 'No Company Settings sections have been enabled for your branch yet. Please contact your Super Administrator.'
            : 'Company Settings is managed centrally for the entire organization. Only Super Administrators or authorized Branch Admins can access this area.'}
        </p>
        <Button onClick={() => navigate('/dashboard')}>Go to Dashboard</Button>
      </div>
    );
  }

  // ── Early Return for Passcode Protection Gate ──
  // If user has Create permission and settings are passcode protected, prompt for passcode.
  // View-only users directly view settings in read-only mode without being locked out.
  if (isSuperAdmin && checkingPasscodeStatus && !isUnlocked && hasCreatePermission && !viewOnlyBypass) {
    return (
      <div className="p-6 w-full">
        <PageSkeleton />
      </div>
    );
  }

  if (isPasscodeProtected && !isUnlocked && hasCreatePermission && !viewOnlyBypass) {
    return (
      <div className="settings-workspace cs-lock-overlay">
        <div className="cs-lock-card">
          <div className="cs-lock-badge">
            <Lock size={34} />
          </div>

          <h2 className="cs-lock-title">
            Company Settings Security Lock
          </h2>
          <p className="cs-lock-subtitle">
            Access to modify Company Settings is passcode protected by Super Admin. Please enter your passcode to unlock editing.
          </p>

          {lockError && (
            <div style={{ marginBottom: 18, textAlign: 'left' }}>
              <MessageStrip type="error" compact>
                {lockError}
              </MessageStrip>
            </div>
          )}

          <form onSubmit={handleUnlock} className="cs-lock-form">
            <div className="cs-passcode-input-group">
              <label className="cs-passcode-label" htmlFor="settings-lock-passcode">
                Security Passcode <span className="cs-passcode-label__req">*</span>
              </label>
              <div className="cs-passcode-input-wrapper">
                <Input
                  id="settings-lock-passcode"
                  type={showPasscodeText ? 'text' : 'password'}
                  className="cs-passcode-input"
                  placeholder="Enter passcode"
                  value={lockPasscode}
                  onChange={(e) => setLockPasscode(e.target.value)}
                  autoFocus
                  required
                />
                <button
                  type="button"
                  className="cs-passcode-toggle-btn"
                  onClick={() => setShowPasscodeText(!showPasscodeText)}
                  aria-label="Toggle passcode visibility"
                >
                  {showPasscodeText ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <Button variant="default" size="default"
              type="submit"
              className="settings-action"
              disabled={verifyingLock || !lockPasscode.trim()}
            >
              {verifyingLock ? (
                <span>Verifying Passcode…</span>
              ) : (
                <>
                  <Key size={18} />
                  <span>Unlock Company Settings</span>
                </>
              )}
            </Button>

            <Button
              variant="outline"
              size="default"
              type="button"
              onClick={() => setViewOnlyBypass(true)}
              style={{ marginTop: 10, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Eye size={16} />
              <span>Continue in Read-Only Mode</span>
            </Button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className={`company-settings-page settings-workspace ${!canCreateSettings ? 'is-view-only' : ''}`}>
      {pageMsg && (
        <MessageStrip
          type={inferMessageType(pageMsg)}
          onClose={() => setPageMsg(null)}
          autoHideMs={5000}
          className="sap-message-strip--toast"
        >
          {typeof pageMsg === 'string' ? pageMsg : (typeof pageMsg === 'object' && pageMsg !== null) ? JSON.stringify(pageMsg) : String(pageMsg)}
        </MessageStrip>
      )}
      {loading && <div className="company-settings-page__loading" />}

      {/* ── Page Header ── */}
      <div className="cs-page-header">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1><Settings size={22} /> Company Settings</h1>
            <p>Configure your organization's departments, categories, units, and payment terms</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {isSuperAdmin && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowBranchPermissionsModal(true)}
                className="gap-1.5"
              >
                <ShieldCheck size={16} />
                Branch Permissions
              </Button>
            )}
            {!canCreateSettings && (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 6,
              background: 'rgba(59, 130, 246, 0.1)',
              border: '1px solid rgba(59, 130, 246, 0.3)',
              color: '#2563eb',
              fontSize: 13,
              fontWeight: 600,
            }}>
              <Eye size={16} />
              <span>Read-Only Mode</span>
              {hasCreatePermission && viewOnlyBypass && isPasscodeProtected && (
                <button
                  type="button"
                  onClick={() => setViewOnlyBypass(false)}
                  style={{
                    marginLeft: 8,
                    background: 'transparent',
                    border: 'none',
                    color: '#2563eb',
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  Unlock
                </button>
              )}
            </div>
          )}
          </div>
        </div>
      </div>

      {!canCreateSettings && (
        <div style={{ marginBottom: 16 }}>
          <MessageStrip type="info" compact>
            You have read-only access to Company Settings. All configuration changes, additions, and deletions are disabled.
          </MessageStrip>
        </div>
      )}



      {/* ── Tab Bar ── */}
      <div className="settings-category-tabs">
        <DetailTabs
          id="settings"
          label="Company Settings categories"
          tabs={visibleDetailTabs}
          activeTab={activeTab}
          onChange={handleTabChange}
        />
      </div>
      <DetailTabPanel id="settings" tabId={activeTab} className="settings-category-content">    {/* -------------------------------------------------------
          TAB: General
          ------------------------------------------------------- */}
      {activeTab === 'general' && (
        <div className="cs-tab-panel settings-general-grid">
          {(hasPendingChange || hasTimeLimitChanges || hasPortalNameChange) && <div className="settings-general-save" role="status"><span>Unsaved general settings</span><Button type="button" variant="outline" onClick={handleCurrencyCancel} disabled={savingCurrency}>Discard Changes</Button><Button type="button" onClick={handleSaveGeneralSettings} disabled={savingCurrency || (pendingInvitationExpiry !== null && pendingInvitationExpiry < 1) || (pendingResubmissionDeadline !== null && pendingResubmissionDeadline < 1)}><Save size={16}/>{savingCurrency ? 'Saving…' : 'Save General Settings'}</Button></div>}
          {/* ── Company Settings Passcode Security ── */}
          {hasFlag('general.access_password') && (
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Lock size={17} /> Company Settings Access Passcode</h2>
                <p>Restrict access to the Company Settings tab with a security passcode. Anyone visiting this tab will be prompted for the passcode.</p>
              </div>
            </div>
            <div className="cs-section-body">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 42,
                    height: 42,
                    borderRadius: '50%',
                    background: isPasscodeProtected ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                    border: isPasscodeProtected ? '1px solid #10b981' : '1px solid #f59e0b',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: isPasscodeProtected ? '#10b981' : '#f59e0b',
                  }}>
                    {isPasscodeProtected ? <ShieldCheck size={22} /> : <Lock size={22} />}
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      Status: {isPasscodeProtected ? 'Passcode Protection Active' : 'Passcode Not Set (Open Access)'}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {isPasscodeProtected
                        ? 'Company Settings is secured. Passcode is required every time you visit this tab.'
                        : 'Set a security passcode to lock Company Settings tab from unauthorized access.'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  {isPasscodeProtected ? (
                    <>
                      <Button className="settings-action" variant="outline" size="default"
                        type="button"
                        onClick={() => {
                          setIsUnlocked(false);
                          setViewOnlyBypass(false);
                          setPageMsg('Company Settings locked.');
                        }}
                      >
                        <Lock size={15} />
                        Lock Now
                      </Button>
                      <Button className="settings-action" variant="outline" size="default"
                        type="button"
                        disabled={!canCreateSettings}
                        style={disabledActionStyle}
                        title={!canCreateSettings ? noPermissionTitle : undefined}
                        onClick={() => {
                          if (!canCreateSettings) return;
                          setPasscodeModalMode('change');
                          setPasscodeError(null);
                          setPasscodeCurrent('');
                          setPasscodeNew('');
                          setPasscodeConfirm('');
                          setShowPasscodeModal(true);
                        }}

                      >
                        <Key size={15} />
                        Change Passcode
                      </Button>
                      <Button className="settings-action" variant="destructive" size="default"
                        type="button"
                        disabled={!canCreateSettings}
                        style={disabledActionStyle}
                        title={!canCreateSettings ? noPermissionTitle : undefined}
                        onClick={() => {
                          if (!canCreateSettings) return;
                          setPasscodeModalMode('remove');
                          setPasscodeError(null);
                          setPasscodeCurrent('');
                          setShowPasscodeModal(true);
                        }}

                      >
                        <Unlock size={15} />
                        Disable Passcode
                      </Button>
                    </>
                  ) : (
                    <Button className="settings-action" variant="default" size="default"
                      type="button"
                      disabled={!canCreateSettings}
                      style={disabledActionStyle}
                      title={!canCreateSettings ? noPermissionTitle : undefined}
                      onClick={() => {
                        if (!canCreateSettings) return;
                        setPasscodeModalMode('set');
                        setPasscodeError(null);
                        setPasscodeCurrent('');
                        setPasscodeNew('');
                        setPasscodeConfirm('');
                        setShowPasscodeModal(true);
                      }}

                    >
                      <Lock size={15} />
                      Set Security Passcode
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
          )}

          {hasFlag('general.currency_exchange') && (
          <CurrencyExchangeWorkspace
            displayCurrency={displayCurrency}
            onSelectDefaultCurrency={handleCurrencySelect}
            profile={profile}
            onProfileUpdated={setProfile}
            canEdit={canCreateSettings}
          />
          )}

          {/* ── System Language & Localization ── */}
          {hasFlag('general.language') && (
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Globe size={17} /> {t('settings.language_title', 'Language & Localization')}</h2>
                <p>{t('settings.language_desc', 'Select your preferred interface language across the entire Procnex portal.')}</p>
              </div>
            </div>
            <div className="cs-section-body">
              <div className="cs-language-selector-grid" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`cs-lang-card ${language === 'en' ? 'cs-lang-card--active' : ''}`}
                  onClick={() => {
                    setLanguage('en');
                    setLangMsg('System language set to English 🇺🇸');
                  }}
                  aria-pressed={language === 'en'}
                  aria-label="English (Default System Language)"
                >
                  <span className="cs-lang-card__flag">🇺🇸</span>
                  <div className="cs-lang-card__content">
                    <div className="cs-lang-card__name">English</div>
                    <div className="cs-lang-card__desc">Default System Language</div>
                  </div>
                </button>

                <button
                  type="button"
                  className={`cs-lang-card ${language === 'fr' ? 'cs-lang-card--active' : ''}`}
                  onClick={() => {
                    setLanguage('fr');
                    setLangMsg('Langue du système changée en Français 🇫🇷');
                  }}
                  aria-pressed={language === 'fr'}
                  aria-label="Français (Langue Française)"
                >
                  <span className="cs-lang-card__flag">🇫🇷</span>
                  <div className="cs-lang-card__content">
                    <div className="cs-lang-card__name">Français</div>
                    <div className="cs-lang-card__desc">Langue Française</div>
                  </div>
                </button>

                <button
                  type="button"
                  className={`cs-lang-card ${language === 'ar' ? 'cs-lang-card--active' : ''}`}
                  onClick={() => {
                    setLanguage('ar');
                    setLangMsg('تم تغيير لغة النظام إلى العربية 🇦🇪');
                  }}
                  aria-pressed={language === 'ar'}
                  aria-label="العربية (اللغة العربية)"
                >
                  <span className="cs-lang-card__flag">🇦🇪</span>
                  <div className="cs-lang-card__content">
                    <div className="cs-lang-card__name">العربية</div>
                    <div className="cs-lang-card__desc">اللغة العربية</div>
                  </div>
                </button>
              </div>

              {langMsg && (
                <div style={{ marginTop: 12 }}>
                  <MessageStrip type="success" compact onClose={() => setLangMsg(null)}>
                    {langMsg}
                  </MessageStrip>
                </div>
              )}
            </div>
          </div>
          )}

          {/* ── Portal Name ── */}
          {hasFlag('general.portal_name') && (
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Settings size={17} /> Portal Name</h2>
                <p>Set the display name for the internal employee portal. This appears on the login page and in branding.</p>
              </div>
            </div>
            <div className="cs-section-body">
              <SettingsField className="company-settings__field">
                <label>Primary Portal Name</label>
                <Input
                  value={pendingPortalName !== null ? pendingPortalName : portalName}
                  onChange={(e) => setPendingPortalName(e.target.value)}
                  placeholder="e.g. Employee"
                  className={pendingPortalName !== null && pendingPortalName !== portalName ? 'cs-input--changed' : ''}
                />
                <span className="cs-field-hint">
                  Shown on the employee login page (e.g. "Employee Sign In"). Default: "Employee".
                  The vendor portal name is fixed as "Vendor".
                </span>
              </SettingsField>


            </div>
          </div>
          )}
          {/* ── User Limit Configuration ── */}
          {hasFlag('general.users_quota') && (
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Users size={17} /> Company Active Users Quota</h2>
                <p>View your organization's maximum active user seat limit allocated by your service provider (Procnex).</p>
              </div>
            </div>
            <div className="cs-section-body">
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 20px',
                borderRadius: '8px',
                background: 'var(--surface-hover)',
                border: '1px solid var(--border)',
                flexWrap: 'wrap',
                gap: 16
              }}>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Current User Seat Limit: <span style={{ color: 'var(--primary-500)', fontSize: 19, fontWeight: 800 }}>{profile?.maxUsers ?? 50} Active Users</span>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Managed by Platform Provider (Procnex). User creation is blocked when this limit is reached.
                  </div>
                </div>

              </div>
            </div>
          </div>
          )}

          {/* ── Time Limits ── */}
          {hasFlag('general.vendor_time_limits') && (
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Clock size={17} /> Vendor Time Limits</h2>
                <p>Configure time-based rules for vendor onboarding and resubmission. Expired vendors are automatically cleaned up by the scheduler.</p>
              </div>
            </div>
            <div className="cs-section-body">
              <div className="cs-time-limits-grid">
                <div className="cs-time-limit-field">
                  <label htmlFor="settings-invitation-expiry">Invitation Expiry (hours)</label>
                  <div className="cs-time-limit-input-wrap">
                    <Input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={4}
                      id="settings-invitation-expiry" value={pendingInvitationExpiry !== null ? pendingInvitationExpiry : invitationExpiryHours}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/\D/g, '');
                        if (cleaned === '') {
                          setPendingInvitationExpiry(0);
                        } else {
                          setPendingInvitationExpiry(Math.max(1, Math.min(8760, Number(cleaned))));
                        }
                      }}
                      className={pendingInvitationExpiry !== null && pendingInvitationExpiry !== invitationExpiryHours ? 'cs-input--changed' : ''}
                    />
                    <span className="cs-time-limit-hint">
                      {(pendingInvitationExpiry !== null ? pendingInvitationExpiry : invitationExpiryHours) >= 24
                        ? `≈ ${Math.round((pendingInvitationExpiry !== null ? pendingInvitationExpiry : invitationExpiryHours) / 24)} days`
                        : '< 1 day'}
                    </span>
                  </div>
                  <p className="cs-time-limit-desc">
                    How long a vendor has to accept their onboarding invitation before being automatically deleted. Default: 168 hours (7 days).
                  </p>
                </div>
                <div className="cs-time-limit-field">
                  <label htmlFor="settings-resubmission-deadline">Resubmission Deadline (hours)</label>
                  <div className="cs-time-limit-input-wrap">
                    <Input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={4}
                      id="settings-resubmission-deadline" value={pendingResubmissionDeadline !== null ? pendingResubmissionDeadline : resubmissionDeadlineHours}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/\D/g, '');
                        if (cleaned === '') {
                          setPendingResubmissionDeadline(0);
                        } else {
                          setPendingResubmissionDeadline(Math.max(1, Math.min(8760, Number(cleaned))));
                        }
                      }}
                      className={pendingResubmissionDeadline !== null && pendingResubmissionDeadline !== resubmissionDeadlineHours ? 'cs-input--changed' : ''}
                    />
                    <span className="cs-time-limit-hint">
                      {(pendingResubmissionDeadline !== null ? pendingResubmissionDeadline : resubmissionDeadlineHours) >= 24
                        ? `≈ ${Math.round((pendingResubmissionDeadline !== null ? pendingResubmissionDeadline : resubmissionDeadlineHours) / 24)} days`
                        : '< 1 day'}
                    </span>
                  </div>
                  <p className="cs-time-limit-desc">
                    How long a rejected vendor has to correct their information and resubmit before being automatically deleted. Default: 72 hours (3 days).
                  </p>
                </div>
              </div>


            </div>
          </div>
          )}

          {/* ── Payment Terms ── */}
          {hasFlag('general.payment_terms') && (
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><CreditCard size={17} /> Payment Terms</h2>
                <p>Manage payment term options for vendor quotations (e.g. Net 15, Net 30, Net 45, Advance)</p>
              </div>
              <div className="cs-section-header__actions">
                <Button type="button" variant="default" size="default" className="settings-action" onClick={openAddPaymentTerm}>
                  <Plus size={16} /> Add Payment Term
                </Button>
              </div>
            </div>
            <div className="cs-section-body">
              {paymentTerms.length === 0 ? (
                <div className="cs-empty">
                  <div className="cs-empty__icon"><CreditCard size={28} /></div>
                  <p>No payment terms yet. Add your first payment term to get started.</p>
                  <Button type="button" variant="default" size="default" className="settings-action" onClick={openAddPaymentTerm}>
                    <Plus size={16} /> Add Payment Term
                  </Button>
                </div>
              ) : (
                <div className="cs-item-list">
                  {paymentTerms.map((term) => (
                    <div key={term.id} className={`cs-item ${!term.isActive ? 'cs-item--inactive' : ''}`}>
                      <div className="cs-item__info">
                        <span className="cs-item__name">{term.name}</span>
                      </div>
                      <div className="cs-item__actions">
                        <span className={`company-settings__badge company-settings__badge--sm ${term.isActive ? 'company-settings__badge--active' : 'company-settings__badge--inactive'}`}>
                          {term.isActive ? <><CheckCircle2 size={12}/>Active</> : <><EyeOff size={12}/>Inactive</>}
                        </span>
                        <Button aria-label="Delete payment term" type="button" variant="ghost" size="icon-sm" className="settings-action settings-icon--danger" onClick={() => requestDeletePaymentTerm(term)} title="Delete payment term">
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          )}

          {/* ── Units of Measure ── */}
          {hasFlag('general.units') && (
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Ruler size={17} /> Units of Measure</h2>
                <p>Manage units used for line items in RFQs (e.g. Pcs, Kg, Ltr, Mtr)</p>
              </div>
              <div className="cs-section-header__actions">
                <Button type="button" variant="default" size="default" className="settings-action" onClick={openAddUnit}>
                  <Plus size={16} /> Add Unit
                </Button>
              </div>
            </div>
            <div className="cs-section-body">
              {units.length === 0 ? (
                <div className="cs-empty">
                  <div className="cs-empty__icon"><Ruler size={28} /></div>
                  <p>No units yet. Add your first unit to get started.</p>
                  <Button type="button" variant="default" size="default" className="settings-action" onClick={openAddUnit}>
                    <Plus size={16} /> Add Unit
                  </Button>
                </div>
              ) : (
                <div className="cs-item-list">
                  {units.map((unit) => (
                    <div key={unit.id} className={`cs-item ${!unit.isActive ? 'cs-item--inactive' : ''}`}>
                      <div className="cs-item__info">
                        <span className="cs-item__name">{unit.name}</span>
                        {unit.abbreviation && (
                          <span className="cs-item__unit-abbr" title="Abbreviation / Symbol">{unit.abbreviation}</span>
                        )}
                        {unit.aliases && <span className="cs-item__aliases">{unit.aliases}</span>}
                      </div>
                      <div className="cs-item__actions">
                        <span className={`company-settings__badge company-settings__badge--sm ${unit.isActive ? 'company-settings__badge--active' : 'company-settings__badge--inactive'}`}>
                          {unit.isActive ? <><CheckCircle2 size={12}/>Active</> : <><EyeOff size={12}/>Inactive</>}
                        </span>
                        <Button aria-label="Delete unit" type="button" variant="ghost" size="icon-sm" className="settings-action settings-icon--danger" onClick={() => requestDeleteUnit(unit)} title="Delete unit">
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </div>
                  ))}                    </div>

                  )}

            </div>
          </div>
          )}
        </div>
      )}

      {/* -------------------------------------------------------
          TAB: Branding / White Label
          ------------------------------------------------------- */}
      {activeTab === 'branding' && (
        <div className="cs-tab-panel">
          {hasFlag('branding.white_label') && (
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Palette size={17} /> White Label Branding</h2>
                <p>Customize the platform appearance for your clients - logo, colors, company name, and more. Save your changes to update the application.</p>
              </div>
            </div>
            <div className="cs-section-body">
              <div className="cs-branding-form">
                {/* Company Name */}
                <SettingsField className="company-settings__field">
                  <label>Company Name</label>
                  <Input
                    value={brandingName}
                    onChange={(e) => { setBrandingName(e.target.value); markBrandingDirty(); }}
                    placeholder="e.g. Acme Corp"
                  />
                  <span className="cs-field-hint">Used throughout the app - sidebar, login page, browser title, and emails</span>
                </SettingsField>

                {/* Primary Color */}
                <SettingsField className="company-settings__field">
                  <label>Primary Color</label>
                  <div className="cs-color-row">
                    <input
                      type="color"
                      value={brandingColor}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBrandingColor(val);
                        setContextPrimaryColor(val);
                        markBrandingDirty();
                      }}
                      aria-label="Primary color picker" className="cs-color-picker"
                    />
                    <Input
                      type="text"
                      value={brandingColor}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (/^#[0-9a-fA-F]{0,6}$/.test(v)) {
                          setBrandingColor(v);
                          if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                            setContextPrimaryColor(v);
                          }
                          markBrandingDirty();
                        }
                      }}
                      placeholder="#0a6ed1"
                      aria-label="Primary color hex value" className="cs-color-hex"
                      maxLength={7}
                    />
                    <Button variant="outline" size="default"
                      type="button"
                      className="settings-action"
                      onClick={() => {
                        setBrandingColor('#0a6ed1');
                        setContextPrimaryColor('#0a6ed1');
                        markBrandingDirty();
                      }}
                      title="Reset to default color"
                    >
                      <RotateCcw size={14} /> Reset
                    </Button>
                  </div>
                  <span className="cs-field-hint">Applied to buttons, links, highlights, and sidebar accent. Default: #0a6ed1</span>
                </SettingsField>

                {/* Logo Upload */}
                <SettingsField className="company-settings__field">
                  <label>Logo</label>
                  <div className="cs-upload-row">
                    {brandingLogoUrl && (
                      <div className="cs-logo-preview cs-logo-preview--uploaded">
                        <img src={brandingLogoUrl} alt="Logo" crossOrigin="anonymous" referrerPolicy="no-referrer" className="cs-logo-preview__img" />
                      </div>
                    )}
                    <label
                      className="cs-upload-btn"
                      style={!canCreateSettings ? { opacity: 0.6, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
                      title={!canCreateSettings ? noPermissionTitle : undefined}
                      onClick={(e) => {
                        if (!canCreateSettings) {
                          e.preventDefault();
                          e.stopPropagation();
                        }
                      }}
                    >
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                        onChange={(e) => {
                          if (!canCreateSettings) return;
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setCropType('logo');
                          setCropFile(file);
                          e.target.value = '';
                        }}
                        disabled={!canCreateSettings}
                        style={{ display: 'none' }}
                        id="logo-upload-input"
                      />
                      <span className="cs-upload-btn__label">
                        <Image size={16} />
                        {uploadingLogo ? 'Uploading…' : 'Choose Logo'}
                      </span>
                    </label>
                    {brandingLogoUrl && (
                      <Button aria-label={!canCreateSettings ? noPermissionTitle : "Remove logo"} type="button" variant="ghost" size="icon-sm"
                        className="settings-action settings-icon--danger"
                        disabled={!canCreateSettings}

                        onClick={async () => {
                          if (!canCreateSettings) return;
                          try {
                            setRemovingLogo(true);
                            const updated = await companySettingsService.updateCompanyProfile({ logoUrl: '', faviconUrl: '' });
                            setBrandingLogoUrl('');
                            setBrandingFaviconUrl('');
                            setProfile(updated);
                            setPageMsg('Logo removed');
                            const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
                            if (link) {
                              link.type = 'image/jpeg';
                              link.href = '/Procnex-logo.jpeg';
                            }
                            refreshBranding();
                          } catch (err) {
                            setPageMsg(err instanceof Error ? err.message : 'Failed to remove logo');
                          } finally {
                            setRemovingLogo(false);
                          }
                        }}
                        title={!canCreateSettings ? noPermissionTitle : "Remove logo"}
                      >
                        <Trash2 size={14} />
                      </Button>
                    )}
                  </div>
                  <span className="cs-field-hint">Recommended: 200×60px PNG with transparent background. Max 2MB. (This logo will also be used as the website favicon)</span>
                </SettingsField>

                {/* Login Text */}
                <SettingsField className="company-settings__field">
                  <label>Login Page Text</label>
                  <Input
                    value={brandingLoginText}
                    onChange={(e) => { setBrandingLoginText(e.target.value); markBrandingDirty(); }}
                    placeholder="Digital Procurement & RFQ Workflow Platform"
                  />
                  <span className="cs-field-hint">Subtitle shown on the login page below the company name</span>
                </SettingsField>

                {/* Support Email */}
                <SettingsField className="company-settings__field">
                  <label>Support Email</label>
                  <Input
                    type="email"
                    value={brandingSupportEmail}
                    onChange={(e) => { setBrandingSupportEmail(e.target.value); markBrandingDirty(); }}
                    placeholder="support@example.com"
                  />
                  <span className="cs-field-hint">Shown in the app footer and login page footer</span>
                </SettingsField>

                {/* Company Phone */}
                <SettingsField className="company-settings__field">
                  <label>Company Phone</label>
                  <Input
                    type="tel"
                    value={brandingCompanyPhone}
                    onChange={(e) => { setBrandingCompanyPhone(e.target.value); markBrandingDirty(); }}
                    placeholder="+91 1234567890"
                  />
                  <span className="cs-field-hint">Shown on Purchase Order documents and contract templates</span>
                </SettingsField>

                {/* Company Email */}
                <SettingsField className="company-settings__field">
                  <label>Company Email</label>
                  <Input
                    type="email"
                    value={brandingCompanyEmail}
                    onChange={(e) => { setBrandingCompanyEmail(e.target.value); markBrandingDirty(); }}
                    placeholder="info@example.com"
                  />
                  <span className="cs-field-hint">Shown on Purchase Order documents and contract templates</span>
                </SettingsField>

                {/* Company Website */}
                <SettingsField className="company-settings__field">
                  <label>Company Website</label>
                  <Input
                    type="url"
                    value={brandingCompanyWebsite}
                    onChange={(e) => { setBrandingCompanyWebsite(e.target.value); markBrandingDirty(); }}
                    placeholder="https://www.example.com"
                  />
                  <span className="cs-field-hint">Official organization website printed on PO headers and invoices</span>
                </SettingsField>

                {/* Company Address */}
                <SettingsField className="company-settings__field cs-branding-field--full" style={{ gridColumn: '1 / -1' }}>
                  <label>Company Address / Headquarters (Employee Side)</label>
                  <Input
                    value={brandingCompanyAddress}
                    onChange={(e) => { setBrandingCompanyAddress(e.target.value); markBrandingDirty(); }}
                    placeholder="e.g. Building 4, Enterprise Business Park, Sector 62"
                  />
                  <span className="cs-field-hint">Primary registered office street address for the employee company / organization (rendered on POs, RFQs, Invoices & Agreements)</span>
                </SettingsField>

                {/* City */}
                <SettingsField className="company-settings__field">
                  <label>Company City</label>
                  <Input
                    value={brandingCompanyCity}
                    onChange={(e) => { setBrandingCompanyCity(e.target.value); markBrandingDirty(); }}
                    placeholder="e.g. Nairobi / Mumbai"
                  />
                  <span className="cs-field-hint">City of the registered company office</span>
                </SettingsField>

                {/* State / Province */}
                <SettingsField className="company-settings__field">
                  <label>Company State / Province</label>
                  <Input
                    value={brandingCompanyState}
                    onChange={(e) => { setBrandingCompanyState(e.target.value); markBrandingDirty(); }}
                    placeholder="e.g. Nairobi County / Maharashtra"
                  />
                  <span className="cs-field-hint">State or province of the registered company office</span>
                </SettingsField>

                {/* Country */}
                <SettingsField className="company-settings__field">
                  <label>Company Country</label>
                  <Input
                    value={brandingCompanyCountry}
                    onChange={(e) => { setBrandingCompanyCountry(e.target.value); markBrandingDirty(); }}
                    placeholder="e.g. Kenya / India"
                  />
                  <span className="cs-field-hint">Country for legal and billing jurisdiction</span>
                </SettingsField>

                {/* Bank Name */}
                <SettingsField className="company-settings__field">
                  <label>Disbursement Bank Name</label>
                  <Input
                    value={brandingBankName}
                    onChange={(e) => { setBrandingBankName(e.target.value); markBrandingDirty(); }}
                    placeholder="e.g. Standard Chartered Bank / HDFC Bank"
                  />
                  <span className="cs-field-hint">Remitter bank name printed on Bank Payment Vouchers</span>
                </SettingsField>

                {/* Values To be Shown on QR (Yes / No) */}
                <SettingsField className="company-settings__field cs-branding-field--full" style={{ gridColumn: '1 / -1' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    <ShieldCheck size={16} className="text-blue-600" />
                    Values To be Shown on QR (Document Verification)
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 8 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem', fontWeight: 500 }}>
                      <input
                        type="radio"
                        name="qrShowValues"
                        value="yes"
                        checked={brandingShowValuesOnVerification === true}
                        onChange={() => { setBrandingShowValuesOnVerification(true); markBrandingDirty(); }}
                        style={{ cursor: 'pointer', width: 16, height: 16 }}
                      />
                      <span><strong>Yes</strong> — Show financial figures & amounts on QR scan landing page</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem', fontWeight: 500 }}>
                      <input
                        type="radio"
                        name="qrShowValues"
                        value="no"
                        checked={brandingShowValuesOnVerification === false}
                        onChange={() => { setBrandingShowValuesOnVerification(false); markBrandingDirty(); }}
                        style={{ cursor: 'pointer', width: 16, height: 16 }}
                      />
                      <span><strong>No</strong> — Mask financial figures as Confidential (Hide from public scan)</span>
                    </label>
                  </div>
                  <span className="cs-field-hint">
                    Controls whether financial amounts (Total PO / Invoice / Payment Voucher amount) are displayed when external parties scan the printed document QR code. If set to <strong>No</strong>, ledger figures are masked while authenticity and approval signatures are still fully validated.
                  </span>
                </SettingsField>

                {/* Show Branch on Documents (Yes / No) */}
                <SettingsField className="company-settings__field cs-branding-field--full" style={{ gridColumn: '1 / -1' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    <Building2 size={16} className="text-blue-600" />
                    Show Originating Branch on Printed Documents (PO, Invoice, Payment Voucher)
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 8 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem', fontWeight: 500 }}>
                      <input
                        type="radio"
                        name="docShowBranch"
                        value="yes"
                        checked={brandingShowBranchOnDocuments === true}
                        onChange={() => { setBrandingShowBranchOnDocuments(true); markBrandingDirty(); }}
                        style={{ cursor: 'pointer', width: 16, height: 16 }}
                      />
                      <span><strong>Yes</strong> — Print the originating branch where the document was created</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem', fontWeight: 500 }}>
                      <input
                        type="radio"
                        name="docShowBranch"
                        value="no"
                        checked={brandingShowBranchOnDocuments === false}
                        onChange={() => { setBrandingShowBranchOnDocuments(false); markBrandingDirty(); }}
                        style={{ cursor: 'pointer', width: 16, height: 16 }}
                      />
                      <span><strong>No</strong> — Hide branch name on printed documents</span>
                    </label>
                  </div>
                  <span className="cs-field-hint">
                    Controls whether the originating company branch/office is displayed on official Purchase Orders, Tax Invoices, and Bank Payment Vouchers.
                  </span>
                </SettingsField>

                {/* Show Approver Branch on Documents (Yes / No) */}
                <SettingsField className="company-settings__field cs-branding-field--full" style={{ gridColumn: '1 / -1' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    <Users size={16} className="text-blue-600" />
                    Show Approvers' Branch in Document Signatures & Stamps
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 8 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem', fontWeight: 500 }}>
                      <input
                        type="radio"
                        name="docShowApproverBranch"
                        value="yes"
                        checked={brandingShowApproverBranchOnDocs === true}
                        onChange={() => { setBrandingShowApproverBranchOnDocs(true); markBrandingDirty(); }}
                        style={{ cursor: 'pointer', width: 16, height: 16 }}
                      />
                      <span><strong>Yes</strong> — Show which branch each approver belongs to in authorization stamps</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem', fontWeight: 500 }}>
                      <input
                        type="radio"
                        name="docShowApproverBranch"
                        value="no"
                        checked={brandingShowApproverBranchOnDocs === false}
                        onChange={() => { setBrandingShowApproverBranchOnDocs(false); markBrandingDirty(); }}
                        style={{ cursor: 'pointer', width: 16, height: 16 }}
                      />
                      <span><strong>No</strong> — Hide approver branch details in authorization stamps</span>
                    </label>
                  </div>
                  <span className="cs-field-hint">
                    Displays each approver's assigned branch in the approval hierarchy and signature stamps on official documents.
                  </span>
                </SettingsField>

                {/* Show Branch ID / Code on Documents (Yes / No) */}
                <SettingsField className="company-settings__field cs-branding-field--full" style={{ gridColumn: '1 / -1' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    <Hash size={16} className="text-blue-600" />
                    Display Branch ID / Code on Documents
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 8 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem', fontWeight: 500 }}>
                      <input
                        type="radio"
                        name="docShowBranchId"
                        value="yes"
                        checked={brandingShowBranchIdOnDocuments === true}
                        onChange={() => { setBrandingShowBranchIdOnDocuments(true); markBrandingDirty(); }}
                        style={{ cursor: 'pointer', width: 16, height: 16 }}
                      />
                      <span><strong>Yes</strong> — Show Branch ID / Code alongside Branch Name (e.g. Nairobi HQ (BR-001))</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.9rem', fontWeight: 500 }}>
                      <input
                        type="radio"
                        name="docShowBranchId"
                        value="no"
                        checked={brandingShowBranchIdOnDocuments === false}
                        onChange={() => { setBrandingShowBranchIdOnDocuments(false); markBrandingDirty(); }}
                        style={{ cursor: 'pointer', width: 16, height: 16 }}
                      />
                      <span><strong>No</strong> — Show Branch Name only without Branch ID</span>
                    </label>
                  </div>
                  <span className="cs-field-hint">
                    Controls whether system Branch ID / Code (e.g. BR-001) is displayed alongside the Branch Name on printed documents and approver stamps.
                  </span>
                </SettingsField>

                {/* Save Button */}
                {brandingDirty && (
                  <div className="cs-branding-actions">
                    <Button type="button" variant="default" size="default"
                      className="settings-action"
                      onClick={handleSaveBranding}
                      disabled={savingBranding}
                    >
                      <Save size={16} /> {savingBranding ? 'Saving…' : 'Save Branding'}
                    </Button>
                    <Button type="button" variant="outline" size="default"
                      className="settings-action"
                      onClick={() => {
                        brandingInitialized.current = false;
                        setBrandingDirty(false);
                        if (profile) {
                          setBrandingName(profile.companyName || '');
                          setBrandingLogoUrl(profile.logoUrl || '');
                          setBrandingFaviconUrl(profile.faviconUrl || '');
                          setBrandingColor(profile.primaryColor || '#0a6ed1');
                          setBrandingLoginText(profile.loginText || '');
                          setBrandingSupportEmail(profile.supportEmail || '');
                          setBrandingCompanyPhone(profile.companyPhone || '');
                          setBrandingCompanyEmail(profile.companyEmail || '');
                          setBrandingCompanyWebsite(profile.companyWebsite || '');
                          setBrandingCompanyAddress(profile.companyAddress || '');
                          setBrandingCompanyCity(profile.companyCity || '');
                          setBrandingCompanyState(profile.companyState || '');
                          setBrandingCompanyCountry(profile.companyCountry || '');
                          setBrandingBankName(profile.bankName || '');
                          setBrandingShowValuesOnVerification(profile.showValuesOnVerification !== false);
                          setBrandingShowBranchOnDocuments(profile.showBranchOnDocuments !== false);
                          setBrandingShowApproverBranchOnDocs(profile.showApproverBranchOnDocs !== false);
                          setBrandingShowBranchIdOnDocuments(profile.showBranchIdOnDocuments !== false);
                        }
                      }}
                    >
                      <X size={16} /> Discard
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
          )}

          {/* ── Multi-Tenant Email & Domain Branding Setup Card ──────── */}
          {hasFlag('branding.email_domain') && (
          <div className="cs-section-card" style={{ marginTop: '24px' }}>
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Mail size={17} /> Email Sender & Domain Branding</h2>
                <p>Configure how RFQs, Purchase Orders, and vendor invitations appear in your suppliers' inboxes and where vendor replies are routed.</p>
              </div>
            </div>
            <div className="cs-section-body">
              {/* Step 1: Identity & Reply-To */}
              <div style={{ marginBottom: '24px' }}>
                <h3 className="cs-email-step-title">
                  <Sparkles size={16} className="text-primary" /> Step 1: Outgoing Email Identity & Vendor Reply Routing
                </h3>
                <div className="cs-branding-form">
                  <SettingsField className="company-settings__field">
                    <label>Sender Display Name</label>
                    <Input
                      value={brandingSenderDisplayName}
                      onChange={(e) => { setBrandingSenderDisplayName(e.target.value); markEmailSettingsDirty(); }}
                      placeholder={brandingName ? `e.g. ${brandingName}` : "e.g. Acme Procurement"}
                    />
                    <span className="cs-field-hint">Name shown in supplier's inbox (e.g. "Acme Corp" or "Procurement Dept")</span>
                  </SettingsField>

                  <SettingsField className="company-settings__field">
                    <label>Official Sender Email Address</label>
                    <Input
                      type="email"
                      value={brandingSenderEmail}
                      onChange={(e) => { setBrandingSenderEmail(e.target.value); markEmailSettingsDirty(); }}
                      placeholder={profile?.customDomain ? `e.g. orders@${profile.customDomain}` : "e.g. orders@yourcompany.com"}
                    />
                    <span className="cs-field-hint">
                      {profile?.customDomain
                        ? `Address used as sender (e.g. orders@${profile.customDomain}) once verified`
                        : "Email address used as sender identity"}
                    </span>
                  </SettingsField>

                  <SettingsField className="company-settings__field">
                    <label>Vendor Reply-To Email</label>
                    <Input
                      type="email"
                      value={brandingReplyToEmail}
                      onChange={(e) => { setBrandingReplyToEmail(e.target.value); markEmailSettingsDirty(); }}
                      placeholder={brandingCompanyEmail ? `e.g. ${brandingCompanyEmail}` : "e.g. procurement@yourcompany.com"}
                    />
                    <span className="cs-field-hint">When a vendor clicks "Reply" in Outlook or Gmail, their response goes directly to this email</span>
                  </SettingsField>
                </div>

                {/* Save Email Settings Action Bar */}
                <div className="cs-email-save-bar">
                  <div className="cs-email-save-bar__left">
                    {emailSaveFeedback ? (
                      <span className={`cs-email-save-feedback ${emailSaveFeedback.startsWith('Error') ? 'cs-email-save-feedback--error' : 'cs-email-save-feedback--success'}`}>
                        {emailSaveFeedback.startsWith('Error') ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
                        {emailSaveFeedback}
                      </span>
                    ) : emailSettingsDirty ? (
                      <span className="cs-email-save-feedback cs-email-save-feedback--pending">
                        <AlertTriangle size={15} /> You have unsaved changes in email sender details
                      </span>
                    ) : (
                      <span className="cs-email-save-feedback cs-email-save-feedback--saved">
                        <Check size={14} /> Email sender identity details are up to date
                      </span>
                    )}
                  </div>
                  <div className="cs-email-save-bar__actions">
                    {emailSettingsDirty && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={savingEmailSettings}
                        onClick={() => {
                          if (profile) {
                            setBrandingSenderDisplayName(profile.senderDisplayName || '');
                            setBrandingSenderEmail(profile.senderEmail || '');
                            setBrandingReplyToEmail(profile.replyToEmail || '');
                            setEmailSettingsDirty(false);
                            setEmailSaveFeedback(null);
                          }
                        }}
                      >
                        <X size={14} /> Discard
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="default"
                      size="default"
                      disabled={savingEmailSettings || !canCreateSettings}
                      title={!canCreateSettings ? noPermissionTitle : undefined}
                      style={!canCreateSettings ? disabledActionStyle : undefined}
                      onClick={handleSaveEmailSettings}
                    >
                      {savingEmailSettings ? (
                        <>
                          <Loader2 size={15} className="animate-spin" /> Saving Settings…
                        </>
                      ) : (
                        <>
                          <Save size={15} /> Save Email Settings
                        </>
                      )}
                    </Button>
                  </div>
                </div>

                {/* Delivery Mode Status Badge */}
                <div className={`cs-email-status-banner ${profile?.domainStatus === 'VERIFIED' ? 'cs-email-status-banner--verified' : 'cs-email-status-banner--platform'}`}>
                  {profile?.domainStatus === 'VERIFIED' ? (
                    <>
                      <CheckCircle2 size={20} style={{ color: '#10b981', flexShrink: 0 }} />
                      <div>
                        <strong className="cs-email-status-title cs-email-status-title--verified">Verified Enterprise Domain Active ({profile.customDomain})</strong>
                        <span className="cs-email-status-subtitle">Emails are sent natively from your corporate domain with full DKIM authentication.</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <Info size={20} style={{ color: 'var(--primary-500, #0a6ed1)', flexShrink: 0 }} />
                      <div>
                        <strong className="cs-email-status-title">Zero-Setup Platform Delivery Active</strong>
                        <span className="cs-email-status-subtitle">
                          Emails are delivered securely via Procnex servers with your custom sender name <strong>({brandingSenderDisplayName || brandingName || 'Your Company'})</strong> and all vendor replies route to <strong>({brandingReplyToEmail || brandingCompanyEmail || 'your email'})</strong>.
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <hr className="cs-email-section-divider" />

              {/* Step 2: Custom Domain Verification */}
              <div style={{ marginBottom: '24px' }}>
                <h3 className="cs-email-step-title">
                  <Globe size={16} className="text-primary" /> Step 2: Connect Custom Corporate Domain (Optional - For Enterprises)
                </h3>
                <p className="cs-email-step-desc">
                  Want emails to come 100% from your domain (e.g. <code>orders@{customDomainInput || 'company.com'}</code>)? Register your domain and add the DKIM/SPF DNS records.
                </p>

                {!profile?.customDomain ? (
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', maxWidth: '600px' }}>
                    <Input
                      value={customDomainInput}
                      onChange={(e) => setCustomDomainInput(e.target.value)}
                      placeholder="e.g. yourcompany.com or procurement.yourcompany.com"
                      disabled={registeringDomain}
                    />
                    <Button
                      type="button"
                      variant="default"
                      onClick={handleRegisterDomain}
                      disabled={registeringDomain || !customDomainInput.trim()}
                    >
                      {registeringDomain ? <><Loader2 size={14} className="animate-spin" /> Registering…</> : <><Globe size={14} /> Connect Domain</>}
                    </Button>
                  </div>
                ) : (
                  <div>
                    <div className="cs-domain-card">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <Globe size={18} style={{ color: 'var(--primary-500, #0a6ed1)' }} />
                        <div>
                          <strong className="cs-domain-name">{profile.customDomain}</strong>
                          <span className={`cs-domain-badge ${profile.domainStatus === 'VERIFIED' ? 'cs-domain-badge--verified' : 'cs-domain-badge--pending'}`}>
                            {profile.domainStatus === 'VERIFIED' ? <><CheckCircle2 size={12} /> Verified</> : <><Clock size={12} /> Pending DNS Verification</>}
                          </span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '8px' }}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleVerifyDomain}
                          disabled={verifyingDomain}
                        >
                          {verifyingDomain ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Check DNS Status
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleRemoveDomain}
                          disabled={removingDomain}
                          style={{ color: '#ef4444' }}
                        >
                          <Trash2 size={13} /> Disconnect
                        </Button>
                      </div>
                    </div>

                    {/* DNS Records Table */}
                    {profile.domainDnsRecords && profile.domainDnsRecords.length > 0 && (
                      <div className="cs-dns-table-container">
                        <table className="cs-dns-table">
                          <thead>
                            <tr>
                              <th>Type</th>
                              <th>Host / Name</th>
                              <th>Value</th>
                              <th style={{ textAlign: 'center' }}>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {profile.domainDnsRecords.map((rec, idx) => (
                              <tr key={idx}>
                                <td style={{ fontWeight: 600 }}>{rec.type}</td>
                                <td style={{ fontFamily: 'monospace' }}>{rec.name}</td>
                                <td style={{ fontFamily: 'monospace', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={rec.value}>
                                  {rec.value}
                                </td>
                                <td style={{ textAlign: 'center' }}>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => copyToClipboard(rec.value, `dns-${idx}`)}
                                  >
                                    {copiedRecordKey === `dns-${idx}` ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy</>}
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <hr className="cs-email-section-divider" />

              {/* Step 3: Send Test Email */}
              <div>
                <h3 className="cs-email-step-title">
                  <Send size={16} className="text-primary" /> Test Your Email Delivery
                </h3>
                <p className="cs-email-step-desc">
                  Send a verification test email to any inbox to confirm the sender display name and verify the Reply-To header.
                </p>

                <div style={{ display: 'flex', gap: '12px', maxWidth: '600px', alignItems: 'flex-start' }}>
                  <Input
                    type="email"
                    value={testEmailRecipient}
                    onChange={(e) => setTestEmailRecipient(e.target.value)}
                    placeholder={user?.email ? `e.g. ${user.email}` : "e.g. test@yourcompany.com"}
                    disabled={sendingTestEmail}
                  />
                  <Button
                    type="button"
                    variant="default"
                    onClick={handleSendTestEmail}
                    disabled={sendingTestEmail}
                  >
                    {sendingTestEmail ? <><Loader2 size={14} className="animate-spin" /> Sending…</> : <><Send size={14} /> Send Test</>}
                  </Button>
                </div>

                {testEmailFeedback && (
                  <div className={`cs-test-email-feedback ${testEmailFeedback.ok ? 'cs-test-email-feedback--success' : 'cs-test-email-feedback--error'}`}>
                    {testEmailFeedback.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                    {testEmailFeedback.msg}
                  </div>
                )}
              </div>
            </div>
          </div>
          )}
        </div>
      )}

      {/* -------------------------------------------------------
          TAB: Departments & Categories
          ------------------------------------------------------- */}
      {activeTab === 'departments' && (
        <div className="cs-tab-panel">
          {hasFlag('departments.departments') && (
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Building2 size={17} /> Departments</h2>
                <p>Manage organizational and procurement departments</p>
              </div>
              <div className="cs-section-header__actions">
                <Button type="button" variant="default" size="default" className="settings-action" onClick={openAddDept}>
                  <Plus size={16} /> Add Department
                </Button>
              </div>
            </div>
            <div className="cs-section-body">
              {/* Search */}
              <div className="cs-dept-search">
                <Search size={16} />
                <Input
                  type="text"
                  placeholder="Search departments..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              {/* Department List */}
              {filtered.length === 0 ? (
                <div className="cs-empty">
                  <div className="cs-empty__icon"><Building2 size={28} /></div>
                  <p>No departments found. Add your first department to get started.</p>
                  <Button type="button" variant="default" size="default" className="settings-action" onClick={openAddDept}>
                    <Plus size={16} /> Add Department
                  </Button>
                </div>
              ) : (
                <div className="cs-dept-list">
                  {filtered.map((dept) => (
                    <div key={dept.id} className={`cs-dept ${!dept.isActive ? 'cs-dept--inactive' : ''}`}>
                      {/* Department Row */}
                      <div className="cs-dept__row">
                        <Building2 size={18} className="cs-dept__icon" />
                        <div className="cs-dept__info">
                          <span className="cs-dept__name">{dept.name}</span>
                          {dept.description && <span className="cs-dept__desc">{dept.description}</span>}
                        </div>
                        <div className="cs-dept__actions">
                          <button
                            className={`company-settings__badge ${dept.isActive ? 'company-settings__badge--active' : 'company-settings__badge--inactive'}`}
                            onClick={() => toggleDeptActive(dept)}
                            title={dept.isActive ? 'Deactivate' : 'Activate'}
                          >
                            {dept.isActive ? <><CheckCircle2 size={12}/>Active</> : <><EyeOff size={12}/>Inactive</>}
                          </button>
                          <Button aria-label="Edit department" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => openEditDept(dept)} title="Edit department">
                            <Edit3 size={14} />
                          </Button>
                          <Button aria-label="Delete department" type="button" variant="ghost" size="icon-sm" className="settings-action settings-icon--danger" onClick={() => requestDeleteDept(dept)} title="Delete department">
                            <Trash2 size={14} />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          )}

          {/* ── Item Classes (Product Demand Classifications) ── */}
          {hasFlag('departments.item_classes') && (
          <div className="cs-section-card" style={{ marginTop: 24 }}>
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Boxes size={17} /> Item Classes (Product Demand Classifications)</h2>
                <p>Manage product demand categories for purchase requisitions, RFQs, and cross-department aggregation</p>
              </div>
              <div className="cs-section-header__actions">
                <Button type="button" variant="default" size="default" className="settings-action" onClick={openAddItemClass}>
                  <Plus size={16} /> Add Item Class
                </Button>
              </div>
            </div>
            <div className="cs-section-body">
              {/* Search */}
              <div className="cs-dept-search">
                <Search size={16} />
                <Input
                  type="text"
                  placeholder="Search item classes..."
                  value={itemClassSearch}
                  onChange={(e) => setItemClassSearch(e.target.value)}
                />
              </div>

              {filteredItemClasses.length === 0 ? (
                <div className="cs-empty">
                  <div className="cs-empty__icon"><Boxes size={28} /></div>
                  <p>No item classes found. Add your first item class to get started.</p>
                  <Button type="button" variant="default" size="default" className="settings-action" onClick={openAddItemClass}>
                    <Plus size={16} /> Add Item Class
                  </Button>
                </div>
              ) : (
                <div className="cs-class-grid">
                  {filteredItemClasses.map((ic) => (
                    <div key={ic.id} className={`cs-class-card ${!ic.isActive ? 'cs-class-card--inactive' : ''}`}>
                      <div className="cs-class-card__header">
                        <div className="cs-class-card__title-row">
                          <div className="cs-class-card__icon-wrap">
                            <Boxes size={16} />
                          </div>
                          <div className="cs-class-card__headings">
                            <div className="cs-class-card__name-wrap">
                              <span className="cs-class-card__name">{ic.name}</span>
                              {ic.code && (
                                <span className="cs-class-card__code" title={`Code: ${ic.code}`}>{ic.code}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="cs-class-card__actions">
                          <button
                            className={`company-settings__badge company-settings__badge--sm ${ic.isActive ? 'company-settings__badge--active' : 'company-settings__badge--inactive'}`}
                            onClick={() => toggleItemClassActive(ic)}
                            title={ic.isActive ? 'Deactivate' : 'Activate'}
                          >
                            {ic.isActive ? <><CheckCircle2 size={12}/>Active</> : <><EyeOff size={12}/>Inactive</>}
                          </button>
                          <Button aria-label="Edit item class" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => openEditItemClass(ic)} title="Edit item class">
                            <Edit3 size={13} />
                          </Button>
                          <Button aria-label="Delete item class" type="button" variant="ghost" size="icon-sm" className="settings-action settings-icon--danger" onClick={() => handleDeleteItemClass(ic)} title="Delete item class">
                            <Trash2 size={13} />
                          </Button>
                        </div>
                      </div>

                      {ic.supplierClassName ? (
                        <div className="cs-class-card__link-row">
                          <span className="cs-class-card__link-badge cs-class-card__link-badge--linked" title={`Linked to Supplier Class: ${ic.supplierClassName}`}>
                            <Truck size={12} className="shrink-0" />
                            <span className="cs-class-card__link-label">Linked Supplier:</span>
                            <strong>{ic.supplierClassName}</strong>
                          </span>
                        </div>
                      ) : (
                        <div className="cs-class-card__link-row">
                          <span className="cs-class-card__link-badge cs-class-card__link-badge--unlinked" title="Not linked to any Supplier Class yet">
                            <Truck size={12} className="shrink-0 opacity-60" />
                            <span className="cs-class-card__link-label">No supplier class linked</span>
                          </span>
                        </div>
                      )}

                      {ic.description && (
                        <p className="cs-class-card__desc" title={ic.description}>
                          {ic.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          )}

          {/* ── Supplier Classes (Vendor Classifications) ── */}
          {hasFlag('departments.supplier_classes') && (
          <div className="cs-section-card" style={{ marginTop: 24 }}>
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Truck size={17} /> Supplier Classes (Vendor Classifications)</h2>
                <p>Configure vendor tier classifications and supplier segments (e.g. Manufacturer / OEM, Authorized Distributor, Tier 1)</p>
              </div>
              <div className="cs-section-header__actions">
                <Button type="button" variant="default" size="default" className="settings-action" onClick={openAddSupplierClass}>
                  <Plus size={16} /> Add Supplier Class
                </Button>
              </div>
            </div>
            <div className="cs-section-body">
              {/* Search */}
              <div className="cs-dept-search">
                <Search size={16} />
                <Input
                  type="text"
                  placeholder="Search supplier classes..."
                  value={supplierClassSearch}
                  onChange={(e) => setSupplierClassSearch(e.target.value)}
                />
              </div>

              {filteredSupplierClasses.length === 0 ? (
                <div className="cs-empty">
                  <div className="cs-empty__icon"><Truck size={28} /></div>
                  <p>No supplier classes found. Add your first supplier class to get started.</p>
                  <Button type="button" variant="default" size="default" className="settings-action" onClick={openAddSupplierClass}>
                    <Plus size={16} /> Add Supplier Class
                  </Button>
                </div>
              ) : (
                <div className="cs-class-grid">
                  {filteredSupplierClasses.map((sc) => (
                    <div key={sc.id} className={`cs-class-card ${!sc.isActive ? 'cs-class-card--inactive' : ''}`}>
                      <div className="cs-class-card__header">
                        <div className="cs-class-card__title-row">
                          <div className="cs-class-card__icon-wrap cs-class-card__icon-wrap--supplier">
                            <Truck size={16} />
                          </div>
                          <div className="cs-class-card__headings">
                            <div className="cs-class-card__name-wrap">
                              <span className="cs-class-card__name">{sc.name}</span>
                              {sc.code && (
                                <span className="cs-class-card__code" title={`Code: ${sc.code}`}>{sc.code}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="cs-class-card__actions">
                          <button
                            className={`company-settings__badge company-settings__badge--sm ${sc.isActive ? 'company-settings__badge--active' : 'company-settings__badge--inactive'}`}
                            onClick={() => toggleSupplierClassActive(sc)}
                            title={sc.isActive ? 'Deactivate' : 'Activate'}
                          >
                            {sc.isActive ? <><CheckCircle2 size={12}/>Active</> : <><EyeOff size={12}/>Inactive</>}
                          </button>
                          <Button aria-label="Edit supplier class" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => openEditSupplierClass(sc)} title="Edit supplier class">
                            <Edit3 size={13} />
                          </Button>
                          <Button aria-label="Delete supplier class" type="button" variant="ghost" size="icon-sm" className="settings-action settings-icon--danger" onClick={() => handleDeleteSupplierClass(sc)} title="Delete supplier class">
                            <Trash2 size={13} />
                          </Button>
                        </div>
                      </div>

                      {sc.description && (
                        <p className="cs-class-card__desc" title={sc.description}>
                          {sc.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          )}
        </div>
      )}



      {/* -------------------------------------------------------
          TAB: Warehouses (SRM Logistics & Ship-To Locations)
          ------------------------------------------------------- */}
      {activeTab === 'warehouses' && (
        <div className="cs-tab-panel">
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Building2 size={17} /> Warehouse Master (Shipping &amp; Receiving Locations)</h2>
                <p>Manage central warehouses, regional hubs, site stores, and ship-to locations for PRs, POs, and GRNs.</p>
              </div>
              <div className="cs-section-header__actions">
                <Button type="button" variant="default" size="default"
                  className="settings-action"
                  onClick={() => openWarehouseModal(null)}
                  disabled={!canCreateSettings}

                  title={canCreateSettings ? undefined : noPermissionTitle}
                >
                  <Plus size={16} /> Add Warehouse
                </Button>
              </div>
            </div>
            <div className="cs-section-body">
              {/* Filter & Search Bar */}
              <div className="cs-wh-toolbar">
                <div className="cs-wh-search">
                  <Search size={15} />
                  <Input
                    type="text"
                    placeholder="Search by Code, Name, Address, City or Manager..."
                    value={warehouseSearch}
                    onChange={(e) => setWarehouseSearch(e.target.value)}
                  />
                  {warehouseSearch && (
                    <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action settings-search-clear" onClick={() => setWarehouseSearch('')}>
                      <X size={14} />
                    </Button>
                  )}
                </div>
                <div className="cs-wh-filters">
                  <Select
                    value={warehouseTypeFilter}
                    onChange={(e) => setWarehouseTypeFilter(e.target.value)}
                    className="cs-wh-select" aria-label="Warehouse type filter"
                  >
                    <option value="ALL">All Types</option>
                    <option value="Central Warehouse">Central Warehouse</option>
                    <option value="Regional Hub">Regional Hub</option>
                    <option value="Site Store">Site Store</option>
                    <option value="Transit Center">Transit Center</option>
                  </Select>
                </div>
              </div>

              {filteredWarehouses.length === 0 ? (
                <div className="cs-empty">
                  <div className="cs-empty__icon"><Building2 size={28} /></div>
                  <p>{warehouses.length === 0 ? 'No warehouses defined yet. Add your first warehouse location.' : 'No matching warehouses found.'}</p>
                  {warehouses.length === 0 && (
                    <Button type="button" variant="default" size="default"
                      className="settings-action"
                      onClick={() => openWarehouseModal(null)}
                      disabled={!canCreateSettings}

                      title={canCreateSettings ? undefined : noPermissionTitle}
                    >
                      <Plus size={16} /> Add Warehouse
                    </Button>
                  )}
                </div>
              ) : (
                <div className="cs-wh-table-wrap">
                  <LandingTable key="settings-warehouses" preferenceKey="settings-warehouses" columns={WAREHOUSES_COLUMNS} className="cs-wh-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Name &amp; Type</th>
                        <th>Address / City</th>
                        <th>Manager / Contact</th>
                        <th>Ship-To Default</th>
                        <th>Status</th>
                        <th style={{ textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredWarehouses.map((wh) => (
                        <tr key={wh.id} className={!wh.isActive ? 'cs-wh-tr--inactive' : ''}>
                          <td>
                            <span className="cs-wh-code-badge">{wh.code}</span>
                          </td>
                          <td>
                            <div className="cs-wh-name-cell">
                              <span className="cs-wh-title">{wh.name}</span>
                              <span className="cs-wh-type">{wh.type}</span>
                            </div>
                          </td>
                          <td>
                            <div className="cs-wh-sub-text">
                              {wh.address ? `${wh.address}${wh.city ? `, ${wh.city}` : ''}` : (wh.city || '—')}
                              {wh.country && <span className="cs-wh-country"> ({wh.country})</span>}
                            </div>
                          </td>
                          <td>
                            <div className="cs-wh-contact-cell">
                              {wh.contactPerson && <span className="cs-wh-contact-name">{wh.contactPerson}</span>}
                              {wh.phone && <span className="cs-wh-contact-sub"><Phone size={12} /> {wh.phone}</span>}
                              {wh.email && <span className="cs-wh-contact-sub"><Mail size={12} /> {wh.email}</span>}
                              {!wh.contactPerson && !wh.phone && !wh.email && '—'}
                            </div>
                          </td>
                          <td>
                            {wh.isDefault ? (
                              <span className="cs-wh-badge cs-wh-badge--default">
                                <CheckCircle2 size={12} /> Default Ship-To
                              </span>
                            ) : (
                              <Button variant="outline" size="default"
                                type="button"
                                className="settings-action"
                                onClick={() => handleSetDefaultWarehouse(wh.id)}
                                disabled={!canCreateSettings}

                              >
                                Set Default
                              </Button>
                            )}
                          </td>
                          <td>
                            <span className={`company-settings__badge company-settings__badge--sm ${wh.isActive ? 'company-settings__badge--active' : 'company-settings__badge--inactive'}`}>
                              {wh.isActive ? <><CheckCircle2 size={12}/>Active</> : <><EyeOff size={12}/>Inactive</>}
                            </span>
                          </td>
                          <td>
                            <div className="cs-wh-actions">
                              <Button aria-label="Edit Warehouse" type="button" variant="ghost" size="icon-sm"
                                className="settings-action"
                                onClick={() => openWarehouseModal(wh)}
                                title="Edit Warehouse"
                                disabled={!canCreateSettings}

                              >
                                <Edit3 size={14} />
                              </Button>
                              <Button aria-label="Delete Warehouse" type="button" variant="ghost" size="icon-sm"
                                className="settings-action settings-icon--danger"
                                onClick={() => requestDeleteWarehouse(wh)}
                                title="Delete Warehouse"
                                disabled={!canCreateSettings}

                              >
                                <Trash2 size={14} />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </LandingTable>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------
          TAB: Forms Settings
          ------------------------------------------------------- */}
      {activeTab === 'forms' && (
        <div className="cs-tab-panel cs-mandatory-section">
          {/* ── Form Selector ── */}
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><FileText size={17} /> Forms Settings</h2>
                <p>Select a form or data entry page below to configure its custom flexi fields and settings.</p>
              </div>
            </div>
            <div className="cs-section-body">
              <div className="cs-form-selector" style={{ marginBottom: 24 }}>
                <Select
                  className="cs-form-select" aria-label="Form to configure"
                  value={selectedFormKey || ''}
                  onChange={(e) => {
                    if (e.target.value) handleSelectForm(e.target.value);
                  }}
                >
                  <option value="" disabled>- Select a form -</option>
                  {AVAILABLE_FORMS.map(form => (
                    <option key={form.key} value={form.key}>{form.label}</option>
                  ))}
                </Select>
                <ChevronDown size={14} className="cs-form-selector__arrow" />
              </div>

              {!selectedFormKey ? (
                <div className="cs-empty">
                  <div className="cs-empty__icon"><FileText size={28} /></div>
                  <p>Select a form above to configure its flexi fields.</p>
                </div>
              ) : (
                <div className="cs-flexi-fields-section" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <div className="settings-flexi-create">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}>
                      <h3 style={{ fontSize: 16, fontWeight: 600, margin: 0, color: 'var(--text-primary, #1e293b)' }}>
                        {editingFieldId ? 'Edit Custom Flexi Field' : `Add New Custom Flexi Field for ${AVAILABLE_FORMS.find(f => f.key === selectedFormKey)?.label}`}
                      </h3>
                      {editingFieldId && (
                        <Button type="button" variant="outline" size="sm" onClick={resetFlexiFieldBuilder}>
                          <X size={13} /> Cancel Edit
                        </Button>
                      )}
                    </div>
                    <p style={{ fontSize: 14, color: 'var(--text-secondary, #64748b)', marginBottom: 14 }}>
                      Pre-define custom fields and their corresponding validation rules so transaction screens enforce consistent data entry.
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                      <SettingsField className="company-settings__field" style={{ flex: '1 1 200px' }}>
                        <label>Field Name</label>
                        <Input
                          type="text"
                          placeholder="e.g. Emergency Contact / Project Code"
                          value={newFieldName}
                          onChange={(e) => setNewFieldName(e.target.value)}
                        />
                      </SettingsField>
                      <SettingsField className="company-settings__field" style={{ width: 180 }}>
                        <label>Type</label>
                        <Select
                          value={newFieldType}
                          onChange={(e) => handleFieldTypeChange(e.target.value)}
                        >
                          <option value="alphabetical">Alphabetic</option>
                          <option value="alphanumeric">Alphanumeric</option>
                          <option value="number">Number</option>
                          <option value="date">Date</option>
                          <option value="dropdown">Dropdown</option>
                          <option value="checkbox">Checkbox</option>
                          <option value="attachment">Attachment</option>
                        </Select>
                      </SettingsField>
                      <label style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        height: 38,
                        padding: '0 10px',
                        fontSize: 13,
                        fontWeight: 500,
                        color: 'var(--text-primary, #1e293b)',
                        cursor: 'pointer',
                        userSelect: 'none',
                      }}>
                        <input
                          type="checkbox"
                          checked={newFieldRequired}
                          onChange={(e) => setNewFieldRequired(e.target.checked)}
                          style={{ width: 16, height: 16, cursor: 'pointer' }}
                        />
                        Required
                      </label>
                      <div>
                        <Button variant="default" size="default"
                          type="button"
                          className="settings-action"
                          onClick={handleAddCustomField}
                          disabled={
                            addingFormField ||
                            !newFieldName.trim() ||
                            (newFieldType === 'dropdown' && dropdownOptions.length === 0 && !newOptionInput.trim()) ||
                            (newFieldType === 'checkbox' && dropdownOptions.length === 0 && !newOptionInput.trim())
                          }
                        >
                          {editingFieldId ? <Save size={14} /> : <Plus size={14} />}
                          {addingFormField ? 'Saving...' : (editingFieldId ? 'Save Changes' : 'Add Field')}
                        </Button>
                      </div>
                    </div>

                    {/* ── Corresponding Validation Rules per Field Type ── */}
                    {(newFieldType === 'alphabetical' || newFieldType === 'alphanumeric') && (
                      <div style={{
                        marginTop: 14,
                        padding: '14px 16px',
                        background: 'var(--surface-elevated, #f8fafc)',
                        borderRadius: 8,
                        border: '1px solid var(--border, #e2e8f0)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                          {newFieldType === 'alphabetical' ? 'Alphabetic String Length Validation' : 'Alphanumeric String Length & Format Validation'}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                          <SettingsField className="company-settings__field" style={{ width: 160 }}>
                            <label>Min String Length</label>
                            <Input
                              type="number"
                              min={0}
                              max={5000}
                              placeholder="e.g. 2"
                              value={valMinLength}
                              onChange={(e) => setValMinLength(e.target.value)}
                            />
                          </SettingsField>
                          <SettingsField className="company-settings__field" style={{ width: 160 }}>
                            <label>Max String Length</label>
                            <Input
                              type="number"
                              min={1}
                              max={5000}
                              placeholder="e.g. 50"
                              value={valMaxLength}
                              onChange={(e) => setValMaxLength(e.target.value)}
                            />
                          </SettingsField>
                          {newFieldType === 'alphanumeric' && (
                            <label style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 8,
                              height: 38,
                              fontSize: 13,
                              fontWeight: 500,
                              color: 'var(--text-primary, #1e293b)',
                              cursor: 'pointer',
                            }}>
                              <input
                                type="checkbox"
                                checked={valAllowSpaces}
                                onChange={(e) => setValAllowSpaces(e.target.checked)}
                                style={{ width: 16, height: 16, cursor: 'pointer' }}
                              />
                              Allow Spaces
                            </label>
                          )}
                        </div>
                      </div>
                    )}

                    {newFieldType === 'number' && (
                      <div style={{
                        marginTop: 14,
                        padding: '14px 16px',
                        background: 'var(--surface-elevated, #f8fafc)',
                        borderRadius: 8,
                        border: '1px solid var(--border, #e2e8f0)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                          Numerical Validation (Decimal &amp; String Length)
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                          <label style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            height: 38,
                            paddingRight: 8,
                            fontSize: 13,
                            fontWeight: 500,
                            color: 'var(--text-primary, #1e293b)',
                            cursor: 'pointer',
                          }}>
                            <input
                              type="checkbox"
                              checked={valAllowDecimal}
                              onChange={(e) => setValAllowDecimal(e.target.checked)}
                              style={{ width: 16, height: 16, cursor: 'pointer' }}
                            />
                            Allow Decimal
                          </label>
                          {valAllowDecimal && (
                            <SettingsField className="company-settings__field" style={{ width: 160 }}>
                              <label>Decimal Places</label>
                              <Input
                                type="number"
                                min={0}
                                max={10}
                                placeholder="e.g. 2"
                                value={valDecimalPlaces}
                                onChange={(e) => setValDecimalPlaces(e.target.value)}
                              />
                            </SettingsField>
                          )}
                          <SettingsField className="company-settings__field" style={{ width: 170 }}>
                            <label>Min String Length</label>
                            <Input
                              type="number"
                              min={0}
                              max={5000}
                              placeholder="e.g. 1"
                              value={valMinLength}
                              onChange={(e) => setValMinLength(e.target.value)}
                            />
                          </SettingsField>
                          <SettingsField className="company-settings__field" style={{ width: 170 }}>
                            <label>Max String Length</label>
                            <Input
                              type="number"
                              min={1}
                              max={5000}
                              placeholder="e.g. 12"
                              value={valMaxLength}
                              onChange={(e) => setValMaxLength(e.target.value)}
                            />
                          </SettingsField>
                        </div>
                      </div>
                    )}

                    {newFieldType === 'date' && (
                      <div style={{
                        marginTop: 14,
                        padding: '14px 16px',
                        background: 'var(--surface-elevated, #f8fafc)',
                        borderRadius: 8,
                        border: '1px solid var(--border, #e2e8f0)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                          Date Validation Rules
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                          <SettingsField className="company-settings__field" style={{ width: 210 }}>
                            <label>Allowed Dates</label>
                            <Select
                              value={valDateRule}
                              onChange={(e) => setValDateRule(e.target.value as 'any' | 'past' | 'future' | 'range')}
                            >
                              <option value="any">Any Date</option>
                              <option value="past">Past / Today Only</option>
                              <option value="future">Future / Today Only</option>
                              <option value="range">Custom Date Range</option>
                            </Select>
                          </SettingsField>
                          {valDateRule === 'range' && (
                            <>
                              <SettingsField className="company-settings__field" style={{ width: 170 }}>
                                <label>Min Date</label>
                                <Input
                                  type="date"
                                  value={valMinDate}
                                  onChange={(e) => setValMinDate(e.target.value)}
                                />
                              </SettingsField>
                              <SettingsField className="company-settings__field" style={{ width: 170 }}>
                                <label>Max Date</label>
                                <Input
                                  type="date"
                                  value={valMaxDate}
                                  onChange={(e) => setValMaxDate(e.target.value)}
                                />
                              </SettingsField>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {(newFieldType === 'dropdown' || newFieldType === 'checkbox') && (
                      <div style={{
                        marginTop: 14,
                        padding: '14px 16px',
                        background: 'var(--surface-elevated, #f8fafc)',
                        borderRadius: 8,
                        border: '1px solid var(--border, #e2e8f0)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                          {newFieldType === 'checkbox' ? 'Checkbox Name(s) / Label(s)' : 'Dropdown Options'} <span style={{ color: '#dc2626' }}>*</span>
                          <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-secondary, #64748b)', marginLeft: 8 }}>
                            {newFieldType === 'checkbox'
                              ? 'Add the checkbox label (or multiple checkbox names for a group)'
                              : 'Add the selectable options for this dropdown'}
                          </span>
                        </div>
                        {lovs.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary, #64748b)' }}>
                              Load from LOV:
                            </span>
                            <Select
                              aria-label="Load options from LOV"
                              value=""
                              onChange={(e) => {
                                const selectedLov = lovs.find((l) => l.id === e.target.value);
                                if (!selectedLov) return;
                                setDropdownOptions((prev) => {
                                  const seen = new Set(prev.map((v) => v.toLowerCase()));
                                  const next = [...prev];
                                  for (const val of selectedLov.values) {
                                    if (!seen.has(val.toLowerCase())) {
                                      seen.add(val.toLowerCase());
                                      next.push(val);
                                    }
                                  }
                                  return next;
                                });
                              }}
                              style={{ width: 220 }}
                            >
                              <option value="">-- Select LOV (e.g. Colors) --</option>
                              {lovs.map((lov) => (
                                <option key={lov.id} value={lov.id}>
                                  {lov.name} ({lov.values.length})
                                </option>
                              ))}
                            </Select>
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <Input
                            type="text"
                            placeholder={
                              newFieldType === 'checkbox'
                                ? 'Type a checkbox name and press Add (e.g. I agree to terms, or ISO 9001)'
                                : 'Type an option and press Add (e.g. Regular, Express)'
                            }
                            value={newOptionInput}
                            onChange={(e) => setNewOptionInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddDropdownOption();
                              }
                            }}
                            style={{ flex: 1 }}
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={handleAddDropdownOption}
                            disabled={!newOptionInput.trim()}
                          >
                            <Plus size={13} /> {newFieldType === 'checkbox' ? 'Add Checkbox' : 'Add Option'}
                          </Button>
                        </div>
                        {dropdownOptions.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                            {dropdownOptions.map((opt, idx) => (
                              <span
                                key={idx}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.1)',
                                  color: 'var(--primary-500, #0a6ed1)',
                                  border: '1px solid rgba(var(--primary-rgb, 10, 110, 209), 0.25)',
                                  padding: '4px 10px',
                                  borderRadius: 16,
                                  fontSize: 13,
                                  fontWeight: 500,
                                }}
                              >
                                {opt}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveDropdownOption(idx)}
                                  style={{
                                    border: 'none',
                                    background: 'transparent',
                                    color: 'inherit',
                                    cursor: 'pointer',
                                    padding: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                  }}
                                  title={newFieldType === 'checkbox' ? 'Remove checkbox' : 'Remove option'}
                                >
                                  <X size={12} />
                                </button>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div style={{ fontSize: 12, color: '#dc2626' }}>
                            {newFieldType === 'checkbox'
                              ? 'At least one checkbox name is required.'
                              : 'At least one option is required to create a dropdown field.'}
                          </div>
                        )}
                        {newFieldType === 'checkbox' && dropdownOptions.length > 1 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 4 }}>
                            <SettingsField className="company-settings__field" style={{ width: 160 }}>
                              <label>Min Selections</label>
                              <Input
                                type="number"
                                min={0}
                                max={dropdownOptions.length}
                                placeholder="e.g. 1"
                                value={valMinSelections}
                                onChange={(e) => setValMinSelections(e.target.value)}
                              />
                            </SettingsField>
                            <SettingsField className="company-settings__field" style={{ width: 160 }}>
                              <label>Max Selections</label>
                              <Input
                                type="number"
                                min={1}
                                max={dropdownOptions.length}
                                placeholder={`e.g. ${dropdownOptions.length}`}
                                value={valMaxSelections}
                                onChange={(e) => setValMaxSelections(e.target.value)}
                              />
                            </SettingsField>
                          </div>
                        )}
                      </div>
                    )}

                    {newFieldType === 'attachment' && (
                      <div style={{
                        marginTop: 14,
                        padding: '14px 16px',
                        background: 'var(--surface-elevated, #f8fafc)',
                        borderRadius: 8,
                        border: '1px solid var(--border, #e2e8f0)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                          Attachment Validation Rules
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
                          {FLEXI_FILE_TYPE_PRESETS.map((preset) => {
                            const checked = preset.extensions.every((ext) => valAllowedFileTypes.includes(ext));
                            return (
                              <label
                                key={preset.id}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  fontSize: 13,
                                  color: 'var(--text-primary, #1e293b)',
                                  cursor: 'pointer',
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleAllowedFilePreset(preset.extensions)}
                                  style={{ width: 15, height: 15, cursor: 'pointer' }}
                                />
                                {preset.label}
                              </label>
                            );
                          })}
                        </div>
                        <SettingsField className="company-settings__field" style={{ width: 180 }}>
                          <label>Max File Size (MB)</label>
                          <Input
                            type="number"
                            min={1}
                            max={100}
                            step="0.5"
                            placeholder="e.g. 10"
                            value={valMaxFileSizeMb}
                            onChange={(e) => setValMaxFileSizeMb(e.target.value)}
                          />
                        </SettingsField>
                      </div>
                    )}
                  </div>

                  {/* ── Flexi Fields List ── */}
                  <div className="settings-flexi-list">
                    <div className="settings-flexi-list-header" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: 12, alignItems: 'center' }}>
                      <div>Field Name</div>
                      <div>Type</div>
                      <div>Status</div>
                      <div style={{ width: 96, textAlign: 'right' }}>Actions</div>
                    </div>

                    {formFieldsLoading ? (
                      <TableSkeleton rows={3} />
                    ) : formCustomFields.length === 0 ? (
                      <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary, #64748b)', fontSize: 15 }}>
                        No flexi fields configured for this form yet. Add one above.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        {formCustomFields.map((field) => {
                          const validationBadges = formatFlexiValidationSummary(
                            field.fieldType,
                            field.validationRules,
                            field.options
                          );
                          return (
                            <div
                              key={field.id}
                              style={{
                                padding: '12px 16px',
                                borderBottom: '1px solid var(--border, #e2e8f0)',
                                display: 'grid',
                                gridTemplateColumns: '2fr 1fr 1fr auto',
                                gap: 12,
                                alignItems: 'center',
                                fontSize: 15,
                                background: editingFieldId === field.id ? 'rgba(var(--primary-rgb, 10, 110, 209), 0.04)' : 'var(--surface-card, #fff)',
                                color: 'var(--text-primary, #1e293b)'
                              }}
                            >
                              <div style={{ fontWeight: 500, color: 'var(--text-primary, #1e293b)' }}>
                                {field.label}
                                <span style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>Key: {field.fieldKey}</span>
                                {(field.fieldType === 'dropdown' || field.fieldType === 'checkbox') && field.options && field.options.length > 0 && (
                                  <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                                    <span style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)', fontWeight: 600 }}>
                                      {field.fieldType === 'checkbox' ? 'Checkboxes:' : 'Options:'}
                                    </span>
                                    {field.options.map((opt, optIdx) => (
                                      <span
                                        key={optIdx}
                                        style={{
                                          fontSize: 11,
                                          background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.08)',
                                          border: '1px solid rgba(var(--primary-rgb, 10, 110, 209), 0.2)',
                                          color: 'var(--primary-500, #0a6ed1)',
                                          padding: '1px 6px',
                                          borderRadius: 8,
                                          fontWeight: 500,
                                        }}
                                      >
                                        {opt}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {validationBadges.length > 0 && (
                                  <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                                    {validationBadges.map((badge, bIdx) => (
                                      <span
                                        key={bIdx}
                                        style={{
                                          fontSize: 11,
                                          background: 'var(--muted, #f1f5f9)',
                                          border: '1px solid var(--border, #e2e8f0)',
                                          color: 'var(--text-secondary, #475569)',
                                          padding: '1px 7px',
                                          borderRadius: 8,
                                          fontWeight: 500,
                                        }}
                                      >
                                        {badge}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                              <div>
                                <span className="settings-field-type" style={{
                                  textTransform: 'capitalize',
                                  padding: '3px 10px',
                                  borderRadius: 12,
                                  background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.15)',
                                  color: 'var(--primary-500, #0a6ed1)',
                                  fontSize: 13,
                                  fontWeight: 600,
                                  display: 'inline-block'
                                }}>
                                  {field.fieldType}
                                </span>
                              </div>
                              <div>
                                <Button className={`settings-action settings-field-visibility ${field.isVisible ? 'is-active' : ''}`} variant="outline" size="sm"
                                  type="button"
                                  onClick={() => field.id && handleToggleFormFieldVisibility(field.id, field.isVisible)}
                                >
                                  {field.isVisible ? <><CheckCircle2 size={14}/>Active</> : <><EyeOff size={14}/>Hidden</>}
                                </Button>
                              </div>
                              <div style={{ width: 96, textAlign: 'right', display: 'inline-flex', justifyContent: 'flex-end', gap: 4 }}>
                                <Button
                                  aria-label="Edit field"
                                  variant="ghost"
                                  size="icon-sm"
                                  type="button"
                                  className="settings-action"
                                  onClick={() => handleEditFormField(field)}
                                  title="Edit field & validations"
                                >
                                  <Edit3 size={14} />
                                </Button>
                                <Button aria-label="Delete field" variant="ghost" size="icon-sm"
                                  type="button"
                                  className="settings-action settings-icon--danger"
                                  onClick={() => field.id && handleDeleteFormField(field.id)}
                                  title="Delete field"
                                >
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
              )}
            </div>
          </div>

          {/* ── LOV (List of Values) — Define New Values ── */}
          <FormLovManager
            lovs={lovs}
            loading={lovsLoading}
            onRefresh={fetchLovs}
            onMessage={setPageMsg}
          />
        </div>
      )}

      {/* -------------------------------------------------------
          TAB: Required Documents
          ------------------------------------------------------- */}
      {activeTab === 'form-documents' && (
        <div className="cs-tab-panel cs-mandatory-section">
          <div className="cs-section-card">
            <div className="cs-section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="cs-section-header__left">
                <h2><FileCheck size={17} /> Required Documents</h2>
                <p style={{ marginTop: 4 }}>
                  Configure document types for the vendor onboarding form. Choose Mandatory, Optional, or Any Other for each document.
                </p>
              </div>
              <Button type="button" variant="default" size="default"
                className="settings-action"
                onClick={() => addDocInline('mandatory')}
              >
                <Plus size={14} /> Add Document
              </Button>
            </div>
            <div className="cs-section-body">
              {requiredDocsLoading ? (
                <TableSkeleton rows={4} />
              ) : editableDocs.length === 0 ? (
                <div className="cs-mandatory-custom-empty">
                  <FileText size={20} />
                  <p>No documents configured. Click "Add Document" to add one.</p>
                </div>
              ) : (
                <div className="cs-mandatory-custom-container" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Table Column Headers */}
                  <div className="cs-doc-grid-header">
                    <div>Doc Label</div>
                    <div>Document Name</div>
                    <div>Date of Issue</div>
                    <div>Date of Exp.</div>
                    <div>Issuing Auth.</div>
                    <div>Alert (Days)</div>
                    <div>Frequency</div>
                    <div>Category</div>
                    <div></div>
                  </div>

                  <div className="cs-mandatory-custom-list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {editableDocs.map((doc, idx) => (
                      <div key={doc.id} className="cs-mandatory-custom-item--doc-row">
                        <div className="cs-mandatory-item-label" style={{ fontWeight: 700, fontSize: 14.5 }}>
                          Document {idx + 1}
                        </div>
                        <SettingsField className="company-settings__field">
                          <Input
                            aria-label={`Document ${idx + 1} name`}
                            value={doc.name}
                            onChange={(e) => updateDocInline(doc.id, e.target.value)}
                            placeholder="e.g. Emirates ID / Trade License"
                            style={{ fontSize: 16.5, fontWeight: 700 }}
                          />
                        </SettingsField>
                        <div>
                          <span className="settings-document-field-label">Date of Issue</span>
                          <label className={`cs-doc-toggle-pill ${(doc.trackIssueDate ?? true) ? 'cs-doc-toggle-pill--active' : ''}`}>
                            <input
                              type="checkbox"
                              aria-label={`Track issue date for ${doc.name || `Document ${idx + 1}`}`}
                              checked={doc.trackIssueDate ?? true}
                              onChange={(e) => {
                                setEditableDocs(prev => prev.map(d => d.id === doc.id ? { ...d, trackIssueDate: e.target.checked } : d));
                                setDocsDirty(true);
                              }}
                            />
                            {(doc.trackIssueDate ?? true) ? 'Enabled' : 'Disabled'}
                          </label>
                        </div>
                        <div>
                          <span className="settings-document-field-label">Date of Expiration</span>
                          <label className={`cs-doc-toggle-pill ${(doc.trackExpirationDate ?? true) ? 'cs-doc-toggle-pill--active' : ''}`}>
                            <input
                              type="checkbox"
                              aria-label={`Track expiration date for ${doc.name || `Document ${idx + 1}`}`}
                              checked={doc.trackExpirationDate ?? true}
                              onChange={(e) => {
                                setEditableDocs(prev => prev.map(d => d.id === doc.id ? { ...d, trackExpirationDate: e.target.checked } : d));
                                setDocsDirty(true);
                              }}
                            />
                            {(doc.trackExpirationDate ?? true) ? 'Enabled' : 'Disabled'}
                          </label>
                        </div>
                        <div>
                          <span className="settings-document-field-label">Issuing Authority</span>
                          <label className={`cs-doc-toggle-pill ${(doc.trackIssuingAuthority ?? true) ? 'cs-doc-toggle-pill--active' : ''}`}>
                            <input
                              type="checkbox"
                              aria-label={`Track issuing authority for ${doc.name || `Document ${idx + 1}`}`}
                              checked={doc.trackIssuingAuthority ?? true}
                              onChange={(e) => {
                                setEditableDocs(prev => prev.map(d => d.id === doc.id ? { ...d, trackIssuingAuthority: e.target.checked } : d));
                                setDocsDirty(true);
                              }}
                            />
                            {(doc.trackIssuingAuthority ?? true) ? 'Enabled' : 'Disabled'}
                          </label>
                        </div>
                        <div>
                          <span className="settings-document-field-label">Alert (Days)</span>
                          <Input
                            type="number"
                            min={0}
                            max={365}
                            className="cs-doc-number-input" aria-label={`Alert (Days) for ${doc.name || `Document ${idx + 1}`}`}
                            value={doc.expirationAlertDays ?? 30}
                            onChange={(e) => updateDocExpirationAlertDays(doc.id, Number(e.target.value))}
                            placeholder="e.g. 30"
                          />
                        </div>
                        <div>
                          <span className="settings-document-field-label">Frequency</span>
                          <Select
                            className="cs-doc-field-type" aria-label={`Frequency for ${doc.name || `Document ${idx + 1}`}`}
                            value={doc.expirationAlertFrequency || 'DAILY'}
                            onChange={(e) => updateDocExpirationAlertFrequency(doc.id, e.target.value as 'DAILY' | 'WEEKLY' | 'MONTHLY')}
                            style={{ width: '100%', fontSize: 15.5, fontWeight: 600 }}
                          >
                            <option value="DAILY">Daily</option>
                            <option value="WEEKLY">Weekly</option>
                            <option value="MONTHLY">Monthly</option>
                          </Select>
                        </div>
                        <div>
                          <span className="settings-document-field-label">Category</span>
                          <Select
                            className="cs-doc-category-select" aria-label={`Category for ${doc.name || `Document ${idx + 1}`}`}
                            value={doc.documentCategory || 'mandatory'}
                            onChange={(e) => {
                              setEditableDocs(prev => prev.map(d => d.id === doc.id ? { ...d, documentCategory: e.target.value as 'mandatory' | 'optional' } : d));
                              setDocsDirty(true);
                            }}
                            style={{ width: '100%', fontSize: 15.5, fontWeight: 600 }}
                          >
                            <option value="mandatory">Mandatory</option>
                            <option value="optional">Optional</option>
                            <option value="any_other">Any Other</option>
                          </Select>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <Button aria-label="Remove document" type="button" variant="ghost" size="icon-sm"
                            className="settings-action settings-icon--danger"
                            onClick={() => removeDocInline(doc.id)}
                            title="Remove document"
                          >
                            <Trash2 size={14} />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* -- Save Documents -- */}
              {docsDirty && requiredDocumentErrors(editableDocs).length > 0 && <MessageStrip type="error">{requiredDocumentErrors(editableDocs).join(' ')}</MessageStrip>}
              {docsDirty && (
                <div className="cs-mandatory-actions" style={{ marginTop: 24 }}>
                  <Button type="button" variant="default" size="default"
                    className="settings-action"
                    onClick={handleSaveDocs}
                    disabled={savingDocs || requiredDocumentErrors(editableDocs).length > 0}
                  >
                    <Save size={16} /> {savingDocs ? 'Saving...' : 'Save Changes'}
                  </Button>
                  <Button type="button" variant="outline" size="default"
                    className="settings-action"
                    onClick={() => {
                      setDocsDirty(false);
                      setEditableDocs(requiredDocuments);
                    }}
                  >
                    <X size={16} /> Discard
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------
          TAB: Email Templates
          ------------------------------------------------------- */}
      {activeTab === 'email-templates' && (
        <div className="cs-tab-panel">
          <div className="cs-section-card">
            <div className="cs-section-header">
              <div className="cs-section-header__left">
                <h2><Mail size={17} /> Email Templates</h2>
                <p>Customize the paragraph content of all emails sent by the system. The format and structure will remain the same.</p>
              </div>
            </div>
            <div className="cs-section-body">
              {emailTemplatesLoading ? (
                <TableSkeleton rows={4} />
              ) : !selectedTemplateKey ? (
                /* ─── LIST VIEW: ENTERPRISE DATA TABLE ─────────── */
                <div className="cs-dt-table-wrapper">
                  <div className="cs-dt-toolbar">
                    <div className="cs-dt-toolbar__left">
                      <div className="cs-dt-type-tabs" role="group" aria-label="Filter email templates">
                        <button
                          type="button"
                          className={`cs-dt-type-tab ${emailFilterType === 'ALL' ? 'cs-dt-type-tab--active' : ''}`}
                          aria-pressed={emailFilterType === 'ALL'}
                          onClick={() => setEmailFilterType('ALL')}
                        >
                          All ({EMAIL_TEMPLATE_KEYS.length})
                        </button>
                        <button
                          type="button"
                          className={`cs-dt-type-tab ${emailFilterType === 'CUSTOMIZED' ? 'cs-dt-type-tab--active' : ''}`}
                          aria-pressed={emailFilterType === 'CUSTOMIZED'}
                          onClick={() => setEmailFilterType('CUSTOMIZED')}
                        >
                          Customized
                        </button>
                        <button
                          type="button"
                          className={`cs-dt-type-tab ${emailFilterType === 'DEFAULT' ? 'cs-dt-type-tab--active' : ''}`}
                          aria-pressed={emailFilterType === 'DEFAULT'}
                          onClick={() => setEmailFilterType('DEFAULT')}
                        >
                          Default
                        </button>
                      </div>

                      <div className="cs-dt-search-box">
                        <Search size={14} className="cs-dt-search-icon" />
                        <Input
                          type="text"
                          placeholder="Search email templates…"
                          value={emailSearchQuery}
                          onChange={(e) => setEmailSearchQuery(e.target.value)}
                          className="cs-dt-search-input"
                        />
                        {emailSearchQuery && (
                          <Button aria-label="Close" variant="ghost" size="icon-sm" type="button" className="settings-action settings-search-clear" onClick={() => setEmailSearchQuery('')}>
                            <X size={12} />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="cs-dt-table-container">
                    <LandingTable key="settings-email-templates" preferenceKey="settings-email-templates" columns={EMAIL_TEMPLATES_COLUMNS} className="cs-dt-table">
                      <thead>
                        <tr>
                          <th style={{ width: 100, textAlign: 'center' }}>Actions</th>
                          <th>Template Name</th>
                          <th>Template Key</th>
                          <th className="cs-dt-th--right" style={{ width: 160 }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredEmailTemplateKeys.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="cs-dt-table-empty">
                              <Mail size={28} className="cs-dt-table-empty__icon" />
                              <p>No email templates found</p>
                            </td>
                          </tr>
                        ) : (
                          filteredEmailTemplateKeys.map(key => {
                            const saved = emailTemplates.find(t => t.templateKey === key);
                            const isCustom = !!saved && saved.bodyHtml !== '' && saved.bodyHtml !== undefined;
                            const label = EMAIL_TEMPLATE_LABELS[key] || key;

                            return (
                              <tr key={key} className="cs-dt-table-row">
                                <td className="cs-dt-table-cell cs-dt-table-cell--actions">
                                  <div className="cs-dt-action-btns">
                                    <Button aria-label="Edit Email Template" variant="ghost" size="icon-sm"
                                      type="button"
                                      className="settings-action"
                                      onClick={() => handleSelectTemplate(key)}
                                      title="Edit Email Template"
                                    >
                                      <Edit3 size={13} />
                                    </Button>
                                  </div>
                                </td>

                                <td className="cs-dt-table-cell">
                                  <div
                                    className="cs-dt-name-wrapper"
                                    onClick={() => handleSelectTemplate(key)}
                                  >
                                    <Mail size={16} className="cs-dt-doc-icon" />
                                    <span className="cs-dt-template-title">{label}</span>
                                  </div>
                                </td>

                                <td className="cs-dt-table-cell">
                                  <span className="cs-dt-pill-badge">{key}</span>
                                </td>

                                <td className="cs-dt-table-cell cs-dt-td--right">
                                  <span className={`cs-dt-status-badge ${isCustom ? 'cs-dt-status-badge--custom' : 'cs-dt-status-badge--default'}`}>
                                    {isCustom ? 'Customized' : 'Default'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </LandingTable>
                  </div>
                </div>
              ) : (
                /* ─── DETAIL VIEW: EDITOR ───────────────────────── */
                <ErrorBoundary>
                  <div className="cs-dt-detail">
                    <div className="cs-dt-detail__topbar">
                      <div className="cs-dt-detail__topbar-left">
                        <Button variant="outline" size="sm"
                          type="button"
                          className="cs-dt-detail__back-btn"
                          onClick={() => {
                            if (templateDirty) {
                              setConfirmModalConfig({
                                isOpen: true,
                                title: 'Unsaved Changes',
                                message: 'Discard unsaved changes?',
                                confirmText: 'Discard',
                                cancelText: 'Cancel',
                                variant: 'warning',
                                onConfirm: () => {
                                  setSelectedTemplateKey(null);
                                  setEditedBodyHtml('');
                                  setTemplateDirty(false);
                                },
                              });
                            } else {
                              setSelectedTemplateKey(null);
                              setEditedBodyHtml('');
                              setTemplateDirty(false);
                            }
                          }}
                        >
                          <ArrowLeft size={14} />
                          Back
                        </Button>

                        <div className="cs-dt-detail__divider" />

                        <div className="cs-dt-detail__title-wrap">
                          <span className="cs-dt-detail__title">
                            {EMAIL_TEMPLATE_LABELS[selectedTemplateKey] || selectedTemplateKey}
                          </span>
                          <span className="cs-dt-detail__badge cs-dt-detail__badge--type">
                            Email
                          </span>
                        </div>

                        <span className={`cs-dt-status-badge ${templateDirty ? 'is-dirty' : 'is-clean'}`}>
                          {templateDirty ? (
                            <>
                              <span className="cs-dt-pulse-dot" />
                              Unsaved changes
                            </>
                          ) : (
                            isDefaultTemplate ? 'Default' : 'Customized'
                          )}
                        </span>
                      </div>
                      <div className="cs-dt-detail__actions">
                        <Button variant="outline" size="sm"
                          type="button"
                          className="cs-dt-action-btn"
                          onClick={handleResetTemplate}
                          disabled={savingTemplate}
                        >
                          <RotateCcw size={14} /> Reset
                        </Button>
                        <Button variant="default" size="sm"
                          type="button"
                          className="cs-dt-action-btn cs-dt-action-btn--primary"
                          onClick={handleSaveTemplate}
                          disabled={savingTemplate || !templateDirty}
                        >
                          {savingTemplate ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                          {savingTemplate ? 'Saving…' : 'Save'}
                        </Button>
                      </div>
                    </div>

                    <div className="cs-dt-detail__body">
                      <div className="cs-dt-detail__editor-col">
                        <div className="cs-dt-detail__editor-wrap">
                          <div className="cs-dt-detail__editor-label">
                            <Mail size={14} /> Email Body Content
                          </div>
                          <RichTextEditor
                            key={selectedTemplateKey}
                            value={editedBodyHtml}
                            onChange={handleBodyChange}
                            placeholder="Write email template content here..."
                            minHeight={320}
                          />
                        </div>

                        <div className="cs-doc-placeholders">
                          <div className="cs-doc-placeholders__title">Available Placeholders</div>
                          <div className="cs-doc-placeholders__list">
                            {Object.entries(EMAIL_PLACEHOLDERS).map(([code, desc]) => (
                              <span key={code} className="cs-doc-placeholders__item">
                                <code className="cs-doc-placeholders__code">{code}</code>
                                {' - '}{desc}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </ErrorBoundary>
              )}
            </div>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------
          TAB: Documents & Contracts (Merged Tab)
          ------------------------------------------------------- */}
      {activeTab === 'documents-contracts' && (
        <div className="cs-tab-panel">

          {/* ── Sub-Navigation Pill Bar ── */}
          <DetailTabs
            id="settings-templates"
            label="Template category"
            activeTab={
              docContractSubTab === 'contracts' && !hasFlag('documents_contracts.contract_templates') && hasFlag('documents_contracts.document_templates')
                ? 'doc-templates'
                : docContractSubTab === 'doc-templates' && !hasFlag('documents_contracts.document_templates') && hasFlag('documents_contracts.contract_templates')
                ? 'contracts'
                : docContractSubTab
            }
            onChange={value=>setDocContractSubTab(value as 'contracts'|'doc-templates')}
            tabs={[
              ...(hasFlag('documents_contracts.contract_templates') ? [{id:'contracts', label:'Contract Templates', icon:FileText, count:contractTemplates.length}] : []),
              ...(hasFlag('documents_contracts.document_templates') ? [{id:'doc-templates', label:'Document Templates', icon:FileSignature, count:documentTemplates.length}] : []),
            ]}
          />

          {/* ── Sub-Tab 1: Contract Templates ── */}
          {docContractSubTab === 'contracts' && (
            <div className="cs-section-card" role="tabpanel" id="settings-templates-panel-contracts" aria-labelledby="settings-templates-tab-contracts">
              <div className="cs-section-header">
                <div className="cs-section-header__left">
                  <h2><FileText size={17} /> Contract Templates</h2>
                  <p>Manage contract templates used when generating vendor contracts after RFQ final approval. Templates are selected by the final approver - not created per contract.</p>
                </div>
              </div>
              <div className="cs-section-body">
                {contractTemplatesLoading ? (
                  <TableSkeleton rows={3} />
                ) : !selectedContractType ? (
                  /* ─── LIST VIEW: ENTERPRISE DATA TABLE ─────────── */
                  <div className="cs-dt-table-wrapper">
                    <div className="cs-dt-toolbar">
                      <div className="cs-dt-toolbar__left">
                        <div className="cs-dt-type-tabs">
                          <button
                            type="button"
                            className={`cs-dt-type-tab ${contractFilterType === 'ALL' ? 'cs-dt-type-tab--active' : ''}`}
                            onClick={() => setContractFilterType('ALL')}
                          >
                            All ({contractTemplates.length})
                          </button>
                        </div>

                        <div className="cs-dt-search-box">
                          <Search size={14} className="cs-dt-search-icon" />
                          <Input
                            type="text"
                            placeholder="Search contract templates…"
                            value={contractSearchQuery}
                            onChange={(e) => setContractSearchQuery(e.target.value)}
                            className="cs-dt-search-input"
                          />
                          {contractSearchQuery && (
                            <Button aria-label="Close" variant="ghost" size="icon-sm" type="button" className="settings-action settings-search-clear" onClick={() => setContractSearchQuery('')}>
                              <X size={12} />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="cs-dt-toolbar__right">
                        {editingNewContractType ? (
                          <div className="cs-dt-new-inline-form">
                            <Input
                              type="text"
                              placeholder="Contract Type Name (e.g. Lease Contract)"
                              value={newContractTypeName}
                              onChange={(e) => setNewContractTypeName(e.target.value)}
                              className="cs-dt-new-input"
                              autoFocus
                            />
                            <Button variant="default" size="default"
                              type="button"
                              className="settings-action"
                              onClick={handleCreateNewContractType}
                              disabled={!newContractTypeName.trim() || savingContractTemplate}

                            >
                              {savingContractTemplate ? 'Adding…' : 'Add'}
                            </Button>
                            <Button aria-label="Close" variant="ghost" size="icon-sm"
                              type="button"
                              className="settings-action"
                              onClick={() => { setEditingNewContractType(false); setNewContractTypeName(''); }}

                            >
                              <X size={13} />
                            </Button>
                          </div>
                        ) : (
                          <Button variant="default" size="default"
                            type="button"
                            className="settings-action"
                            onClick={() => setEditingNewContractType(true)}

                          >
                            <Plus size={14} /> New Contract Template
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="cs-dt-table-container">
                      <LandingTable key="settings-contract-templates" preferenceKey="settings-contract-templates" columns={CONTRACT_TEMPLATES_COLUMNS} className="cs-dt-table">
                        <thead>
                          <tr>
                            <th style={{ width: 100, textAlign: 'center' }}>Actions</th>
                            <th>Template Name</th>
                            <th className="cs-dt-th--right" style={{ width: 140 }}>Status</th>
                            <th className="cs-dt-th--right" style={{ width: 240 }}>Source Format</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredContractTemplates.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="cs-dt-table-empty">
                                <FileText size={28} className="cs-dt-table-empty__icon" />
                                <p>No contract templates found</p>
                              </td>
                            </tr>
                          ) : (
                            filteredContractTemplates.map(t => (
                              <tr key={t.type} className="cs-dt-table-row">
                                <td className="cs-dt-table-cell cs-dt-table-cell--actions">
                                  <div className="cs-dt-action-btns">
                                    <Button aria-label="Edit Template" variant="ghost" size="icon-sm"
                                      type="button"
                                      className="settings-action"
                                      onClick={() => handleSelectContractType(t.type)}
                                      title="Edit Template"
                                    >
                                      <Edit3 size={13} />
                                    </Button>
                                    <Button aria-label="Rename" variant="ghost" size="icon-sm"
                                      type="button"
                                      className="settings-action"
                                      onClick={() => { setRenamingContractType(t.type); setRenamingContractTypeName(t.name); }}
                                      title="Rename"
                                    >
                                      <FileText size={13} />
                                    </Button>
                                    <Button aria-label="Delete" variant="ghost" size="icon-sm"
                                      type="button"
                                      className="settings-action settings-icon--danger"
                                      onClick={() => handleDeleteContractType(t.type)}
                                      title="Delete"
                                    >
                                      <Trash2 size={13} />
                                    </Button>
                                  </div>
                                </td>

                                <td className="cs-dt-table-cell">
                                  {renamingContractType === t.type ? (
                                    <div className="cs-dt-inline-rename">
                                      <Input
                                        type="text"
                                        value={renamingContractTypeName}
                                        onChange={(e) => setRenamingContractTypeName(e.target.value)}
                                        className="cs-dt-inline-rename-input" aria-label="Template name"
                                        autoFocus
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') handleRenameContractType(t.type, renamingContractTypeName);
                                          if (e.key === 'Escape') setRenamingContractType(null);
                                        }}
                                      />
                                      <Button variant="default" size="default"
                                        type="button"
                                        className="settings-action"
                                        onClick={() => handleRenameContractType(t.type, renamingContractTypeName)}

                                      >
                                        Save
                                      </Button>
                                      <Button aria-label="Close" variant="ghost" size="icon-sm"
                                        type="button"
                                        className="settings-action"
                                        onClick={() => setRenamingContractType(null)}

                                      >
                                        <X size={11} />
                                      </Button>
                                    </div>
                                  ) : (
                                    <div
                                      className="cs-dt-name-wrapper"
                                      onClick={() => handleSelectContractType(t.type)}
                                    >
                                      <FileText size={16} className="cs-dt-doc-icon" />
                                      <span className="cs-dt-template-title">{t.name}</span>
                                    </div>
                                  )}
                                </td>

                                <td className="cs-dt-table-cell cs-dt-td--right">
                                  <span className={`cs-dt-status-badge ${t.version > 1 ? 'cs-dt-status-badge--custom' : 'cs-dt-status-badge--default'}`}>
                                    {t.version > 1 ? `Custom (v${t.version})` : 'Default'}
                                  </span>
                                </td>

                                <td className="cs-dt-table-cell cs-dt-td--right">
                                  {t.fileUrl ? (
                                    <a
                                      href={resolveDocumentUrl(t.fileUrl)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="cs-dt-source-badge cs-dt-source-badge--pdf cs-dt-source-link"
                                      title={t.fileName || formatSourceFileName(t.fileName, t.fileUrl)}
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <FileText size={13} className="shrink-0" />
                                      <span className="cs-dt-source-link__text">
                                        {formatSourceFileName(t.fileName, t.fileUrl)}
                                      </span>
                                      <ExternalLink size={11} className="shrink-0" />
                                    </a>
                                  ) : (
                                    <button
                                      type="button"
                                      className="cs-dt-source-badge cs-dt-source-link cs-dt-source-link--html"
                                      onClick={() => handleSelectContractType(t.type)}
                                      title="Open HTML Editor"
                                    >
                                      <span className="cs-dt-source-link__text">HTML Editor</span>
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </LandingTable>
                    </div>
                  </div>
                ) : (
                  /* ─── DETAIL VIEW: EDITOR ───────────────────────── */
                  <ErrorBoundary>
                    <div className="cs-dt-detail">
                      <div className="cs-dt-detail__topbar">
                        <div className="cs-dt-detail__topbar-left">
                          <Button variant="outline" size="sm"
                            type="button"
                            className="cs-dt-detail__back-btn"
                            onClick={() => {
                              if (contractTemplateDirty) {
                                setConfirmModalConfig({
                                  isOpen: true,
                                  title: 'Unsaved Changes',
                                  message: 'Discard unsaved changes?',
                                  confirmText: 'Discard',
                                  cancelText: 'Cancel',
                                  variant: 'warning',
                                  onConfirm: () => {
                                    setSelectedContractType(null);
                                    setEditedContractContent('');
                                    setEditedContractName('');
                                    setContractTemplateDirty(false);
                                  },
                                });
                              } else {
                                setSelectedContractType(null);
                                setEditedContractContent('');
                                setEditedContractName('');
                                setContractTemplateDirty(false);
                              }
                            }}
                          >
                            <ArrowLeft size={14} />
                            Back
                          </Button>

                          <div className="cs-dt-detail__divider" />

                          <div className="cs-dt-detail__title-wrap">
                            <span className="cs-dt-detail__title">
                              {editedContractName || selectedContractTemplate?.name || 'Contract Template'}
                            </span>
                            <span className="cs-dt-detail__badge cs-dt-detail__badge--type">
                              {selectedContractTemplate?.type || 'Contract'}
                            </span>
                          </div>

                          <button
                            type="button"
                            className={`cs-dt-status-pill ${editedContractIsActive ? 'is-active' : 'is-inactive'}`}
                            onClick={() => {
                              setEditedContractIsActive(!editedContractIsActive);
                              setContractTemplateDirty(true);
                            }}
                            title={editedContractIsActive ? 'Click to deactivate' : 'Click to activate'}
                          >
                            <span className="cs-dt-status-dot" />
                            <span>{editedContractIsActive ? 'Active' : 'Inactive'}</span>
                          </button>

                          <span className={`cs-dt-status-badge ${contractTemplateDirty ? 'is-dirty' : 'is-clean'}`}>
                            {contractTemplateDirty ? (
                              <>
                                <span className="cs-dt-pulse-dot" />
                                Unsaved changes
                              </>
                            ) : (
                              contractTemplateIsDefault ? 'Default' : 'Customized'
                            )}
                          </span>
                        </div>
                        <div className="cs-dt-detail__actions">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="cs-dt-action-btn"
                            onClick={() => setContractPreviewOpen(true)}
                            disabled={!editedContractContent}
                          >
                            <Eye size={14} /> Preview
                          </Button>
                          <Button variant="outline" size="sm"
                            type="button"
                            className="cs-dt-action-btn"
                            onClick={handleResetContractTemplate}
                            disabled={savingContractTemplate || contractTemplateIsDefault}
                          >
                            <RotateCcw size={14} /> Reset
                          </Button>
                          <Button variant="default" size="sm"
                            type="button"
                            className="cs-dt-action-btn cs-dt-action-btn--primary"
                            onClick={handleSaveContractTemplate}
                            disabled={savingContractTemplate || !contractTemplateDirty}
                          >
                            {savingContractTemplate ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                            {savingContractTemplate ? 'Saving…' : 'Save'}
                          </Button>
                        </div>
                      </div>

                      <div className="cs-dt-detail__body">
                        <div className="cs-dt-detail__editor-col">

                          <div className="cs-dt-upload-strip">
                            <div className="cs-dt-upload-strip__left">
                              <FileText size={16} className="cs-dt-upload-strip__icon" />
                              <div>
                                <div className="cs-dt-upload-strip__label">Contract Document / Image (PDF, DOC, PNG, JPG) (optional)</div>
                                <div className="cs-dt-upload-strip__desc">Upload any document or image to automatically run OCR, reconstruct tables, and load into editor</div>
                              </div>
                            </div>
                            <div className="cs-dt-upload-strip__right">
                              {selectedContractTemplate?.fileUrl ? (
                                <div className="cs-dt-upload-strip__file">
                                  <FileText size={13} />
                                  <span>{selectedContractTemplate.fileName || 'Uploaded document'}</span>
                                  <a href={resolveDocumentUrl(selectedContractTemplate.fileUrl)} target="_blank" rel="noopener noreferrer" className="cs-dt-upload-strip__view">View</a>
                                  <Button aria-label="Remove" variant="ghost" size="icon-sm"
                                    type="button"
                                    className="settings-action"
                                    onClick={async () => {
                                      if (!selectedContractType) return;
                                      try {
                                        await companySettingsService.saveContractTemplate(selectedContractType, {
                                          name: (editedContractName || selectedContractTemplate?.name || selectedContractType).trim(),
                                          content: editedContractContent || ' ',
                                          description: editedContractDescription || null,
                                          isActive: editedContractIsActive,
                                          fileUrl: null,
                                          fileName: null,
                                          fileType: null,
                                          layoutModel: null,
                                        });
                                        setContractViewMode('editor');
                                        setContractTemplateDirty(false);
                                        await fetchContractTemplates();
                                        setContractTemplates(prev => prev.map(t =>
                                          t.type === selectedContractType ? {
                                            ...t,
                                            fileUrl: null,
                                            fileName: null,
                                            fileType: null,
                                            ocrStatus: null,
                                            ocrText: null,
                                            layoutModel: null,
                                          } : t
                                        ));
                                        setPageMsg('Uploaded document removed from template.');
                                      } catch (err) {
                                        setPageMsg(err instanceof Error ? err.message : 'Failed to remove document');
                                      }
                                    }}
                                    disabled={contractFileUploading}
                                    title="Remove"
                                  >
                                    <Trash2 size={12} />
                                  </Button>
                                </div>
                              ) : (
                                <label className="cs-dt-upload-strip__btn">
                                  <input
                                    type="file"
                                    accept={ALLOWED_CONTRACT_UPLOAD_EXTENSIONS}
                                    style={{ display: 'none' }}
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0];
                                      if (!file || !selectedContractType) return;
                                      setContractFileUploading(true);
                                      try {
                                        const result = await companySettingsService.uploadContractTemplateFile(selectedContractType, file);
                                        const extractedText = (result as any).ocrText;
                                        const layoutModel = (result as any).layoutModel;
                                        const cleanHtml = layoutModel?.pages?.length ? canonicalModelToHtml(layoutModel) : (result as any).html;
                                        const contentToSave = cleanHtml || (extractedText ? textToHtml(extractedText) : editedContractContent || ' ');

                                        setEditedContractContent(contentToSave);
                                        setContractViewMode('side-by-side');

                                        await companySettingsService.saveContractTemplate(selectedContractType, {
                                          name: (editedContractName || selectedContractTemplate?.name || selectedContractType).trim(),
                                          content: contentToSave || ' ',
                                          description: editedContractDescription || null,
                                          isActive: editedContractIsActive,
                                          fileUrl: result.fileUrl,
                                          fileName: result.fileName,
                                          fileType: result.fileType,
                                          layoutModel: layoutModel || null,
                                        });
                                        setContractTemplateDirty(false);
                                        await fetchContractTemplates();
                                        setContractTemplates(prev => prev.map(t =>
                                          t.type === selectedContractType ? {
                                            ...t,
                                            fileUrl: result.fileUrl,
                                            fileName: result.fileName,
                                            fileType: result.fileType,
                                            ocrStatus: extractedText ? 'COMPLETED' : null,
                                            ocrText: extractedText || t.ocrText,
                                            content: contentToSave,
                                            layoutModel: layoutModel || null,
                                            ocrProcessedAt: extractedText ? new Date().toISOString() : t.ocrProcessedAt,
                                          } : t
                                        ));
                                        if (cleanHtml || extractedText) {
                                          setPageMsg(`Document "${file.name}" uploaded and text converted into editor!`);
                                        } else {
                                          setPageMsg(`Document "${file.name}" uploaded and attached to template.`);
                                        }
                                      } catch (err) {
                                        setPageMsg(err instanceof Error ? err.message : 'Upload failed');
                                      } finally {
                                        setContractFileUploading(false);
                                      }
                                      e.target.value = '';
                                    }}
                                  />
                                  {contractFileUploading ? <><Loader2 size={13} className="cs-spin" /> Uploading…</> : <><Upload size={13} /> Choose File</>}
                                </label>
                              )}
                            </div>
                          </div>

                          <div className={isContractFullscreen ? "fixed inset-0 z-[100] bg-slate-950 p-4 md:p-6 flex flex-col w-screen h-screen overflow-hidden animate-in fade-in duration-150" : "cs-dt-detail__editor-wrap"}>
                            <div className="flex items-center justify-between gap-3 mb-3 flex-wrap shrink-0">
                              <div className="cs-dt-detail__editor-label flex items-center gap-2">
                                <FileSignature size={14} /> Contract Template Content
                                {isContractFullscreen && (
                                  <span className="text-[11px] font-normal px-2 py-0.5 rounded bg-blue-500/20 text-blue-400 border border-blue-500/30">
                                    Full Screen Mode
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2 flex-wrap">
                                {selectedContractTemplate?.fileUrl && (
                                  <div className="flex items-center gap-1.5 bg-slate-900/90 p-1 rounded-lg border border-slate-800">
                                    <button
                                      type="button"
                                      onClick={() => setContractViewMode('side-by-side')}
                                      className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 ${
                                        contractViewMode === 'side-by-side'
                                          ? 'bg-blue-600 text-white shadow-sm'
                                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                                      }`}
                                      title="Side-by-side view comparing original document with editable rich text"
                                    >
                                      <Columns size={13} />
                                      Side-by-Side (PDF + Editor)
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setContractViewMode('editor')}
                                      className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 ${
                                        contractViewMode === 'editor'
                                          ? 'bg-blue-600 text-white shadow-sm'
                                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                                      }`}
                                      title="Full-width rich text editor"
                                    >
                                      <Maximize2 size={13} />
                                      Full Editor
                                    </button>
                                  </div>
                                )}

                                {/* Full Screen Toggle */}
                                <button
                                  type="button"
                                  onClick={() => setIsContractFullscreen(prev => !prev)}
                                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 border ${
                                    isContractFullscreen
                                      ? 'bg-amber-600 text-white border-amber-500 shadow-sm'
                                      : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:text-white hover:bg-slate-800/80'
                                  }`}
                                  title={isContractFullscreen ? "Exit full screen view (Esc)" : "Expand editor & PDF to full screen workspace"}
                                >
                                  {isContractFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                                  {isContractFullscreen ? 'Exit Full Screen' : 'Full Screen'}
                                </button>

                                {isContractFullscreen && (
                                  <Button
                                    variant="default"
                                    size="sm"
                                    type="button"
                                    className="cs-dt-action-btn cs-dt-action-btn--primary !h-7 !px-3 !text-xs"
                                    onClick={handleSaveContractTemplate}
                                    disabled={savingContractTemplate || !contractTemplateDirty}
                                  >
                                    {savingContractTemplate ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                                    {savingContractTemplate ? 'Saving…' : 'Save'}
                                  </Button>
                                )}
                              </div>
                            </div>

                            {contractViewMode === 'side-by-side' && selectedContractTemplate?.fileUrl ? (
                              <div className={`grid grid-cols-1 xl:grid-cols-2 gap-4 items-start ${isContractFullscreen ? 'flex-1 h-[calc(100vh-90px)] overflow-hidden' : ''}`}>
                                {/* Left: Original Document */}
                                <div
                                  className="flex flex-col rounded-lg border border-slate-800 bg-slate-900/60 overflow-hidden"
                                  style={{
                                    minHeight: isContractFullscreen ? '100%' : '680px',
                                    height: isContractFullscreen ? '100%' : '680px',
                                  }}
                                >
                                  <div className="flex items-center justify-between px-3 py-2 bg-slate-800/80 border-b border-slate-700/60 text-xs text-slate-300 shrink-0">
                                    <div className="flex items-center gap-2 truncate font-medium">
                                      <FileText size={14} className="text-blue-400 shrink-0" />
                                      <span className="truncate">{selectedContractTemplate.fileName || 'Original Document'}</span>
                                    </div>
                                    <a
                                      href={resolveDocumentUrl(selectedContractTemplate.fileUrl)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-blue-400 hover:text-blue-300 hover:underline flex items-center gap-1 font-medium text-[11px] shrink-0"
                                    >
                                      <Eye size={12} /> View Full
                                    </a>
                                  </div>
                                  <div className="flex-1 w-full bg-slate-950 flex items-center justify-center p-0 overflow-hidden relative">
                                    {selectedContractTemplate.fileType === 'pdf' || (selectedContractTemplate.fileUrl && selectedContractTemplate.fileUrl.toLowerCase().includes('.pdf')) ? (
                                      <iframe
                                        src={`${resolveDocumentUrl(selectedContractTemplate.fileUrl)}#toolbar=0&navpanes=0`}
                                        className="w-full h-full border-0 bg-white"
                                        style={{ minHeight: isContractFullscreen ? '100%' : '640px', height: '100%' }}
                                        title="Original Document PDF"
                                      />
                                    ) : (
                                      <div className="w-full h-full p-4 overflow-auto flex items-center justify-center bg-slate-900/40">
                                        <img
                                          src={resolveDocumentUrl(selectedContractTemplate.fileUrl)}
                                          alt="Original Document Preview"
                                          className="max-w-full max-h-[640px] object-contain shadow-lg rounded"
                                        />
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Right: Source-aligned contract editor */}
                                <div
                                  className="flex flex-col rounded-lg border border-slate-800 bg-slate-900/60 overflow-hidden"
                                  style={{
                                    minHeight: isContractFullscreen ? '100%' : '680px',
                                    height: isContractFullscreen ? '100%' : '680px',
                                  }}
                                >
                                  <div className="flex items-center justify-between px-3 py-2 bg-slate-800/80 border-b border-slate-700/60 text-xs text-slate-300 shrink-0">
                                    <div className="flex items-center gap-2 font-medium">
                                      <Edit3 size={14} className="text-emerald-400" />
                                      <span>Editable Contract Template</span>
                                    </div>
                                    <button
                                      type="button"
                                      className="text-[11px] font-medium text-blue-300 hover:text-blue-200 disabled:opacity-50"
                                      disabled={selectedContractTemplate.ocrStatus === 'PROCESSING'}
                                      onClick={() => setConfirmModalConfig({
                                        isOpen: true,
                                        title: 'Rebuild from source?',
                                        message: 'This replaces the content currently in the editor. Click Save after reviewing the rebuilt template.',
                                        confirmText: 'Rebuild layout',
                                        cancelText: 'Cancel',
                                        variant: 'warning',
                                        onConfirm: () => { void handleTriggerContractOcr(); },
                                      })}
                                    >
                                      {selectedContractTemplate.ocrStatus === 'PROCESSING' ? 'Rebuilding layout…' : 'Rebuild layout'}
                                    </button>
                                  </div>
                                  {(() => {
                                    const lm = selectedContractTemplate.layoutModel as any;
                                    const ci = lm?.contractIntelligence;
                                    const sigCount = Array.isArray(lm?.signatureAnchors) ? lm.signatureAnchors.length : 0;
                                    if (!ci && sigCount === 0) return null;
                                    const placeholders: Array<{ original: string; tag: string }> = ci?.suggestedPlaceholders || [];
                                    const clausesCount = Array.isArray(ci?.clauses) ? ci.clauses.length : 0;
                                    const terms = ci?.keyTerms || {};
                                    const applyAutoTags = () => {
                                      if (!placeholders.length) return;
                                      let nextHtml = editedContractContent;
                                      for (const p of placeholders) {
                                        if (p.original && p.tag) {
                                          nextHtml = nextHtml.split(p.original).join(
                                            `<span style="background: rgba(59, 130, 246, 0.14); color: #1d4ed8; padding: 1px 4px; border-radius: 3px; font-weight: 600;">${p.tag}</span>`
                                          );
                                        }
                                      }
                                      setEditedContractContent(nextHtml);
                                      setContractTemplateDirty(true);
                                      setPageMsg(`Applied ${placeholders.length} smart template placeholder(s). Review and click Save.`);
                                    };
                                    return (
                                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-slate-900/90 border-b border-slate-800 text-[11px] text-slate-300 shrink-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                          {clausesCount > 0 && (
                                            <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                                              {clausesCount} Clauses
                                            </span>
                                          )}
                                          {sigCount > 0 && (
                                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                                              {sigCount} Sig Anchor{sigCount > 1 ? 's' : ''}
                                            </span>
                                          )}
                                          {terms.governingLaw && (
                                            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700" title="Governing Law">
                                              Law: {terms.governingLaw}
                                            </span>
                                          )}
                                          {terms.terminationNotice && (
                                            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25" title="Termination Notice">
                                              Notice: {terms.terminationNotice}
                                            </span>
                                          )}
                                          {Array.isArray(terms.insuranceMinimums) && terms.insuranceMinimums.length > 0 && (
                                            <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/25" title="Insurance Minimums">
                                              {terms.insuranceMinimums[0]}
                                            </span>
                                          )}
                                        </div>
                                        {placeholders.length > 0 && (
                                          <button
                                            type="button"
                                            onClick={applyAutoTags}
                                            className="px-2 py-0.5 rounded bg-blue-600/25 hover:bg-blue-600/40 text-blue-200 border border-blue-500/40 font-medium transition-colors"
                                          >
                                            Auto-Tag {placeholders.length} Placeholder{placeholders.length > 1 ? 's' : ''}
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })()}
                                  <div className="flex-1 overflow-auto">
                                      <RichTextEditor
                                        ref={contractEditorRef}
                                        key={selectedContractType ?? 'none'}
                                        value={editedContractContent}
                                        onChange={handleContractContentChange}
                                        placeholder="Write or edit contract template content here..."
                                        minHeight={isContractFullscreen ? 800 : 630}
                                      />
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div
                                className={`flex flex-col rounded-lg border border-slate-800 bg-slate-900/60 overflow-hidden ${isContractFullscreen ? 'flex-1 h-[calc(100vh-90px)]' : ''}`}
                              >
                                <RichTextEditor
                                  ref={contractEditorRef}
                                  key={selectedContractType ?? 'none'}
                                  value={editedContractContent}
                                  onChange={handleContractContentChange}
                                  placeholder="Write or edit contract template content here..."
                                  minHeight={isContractFullscreen ? 850 : 650}
                                />
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Right Sidebar Column: Interactive Placeholders & Company Signature */}
                        <div className="cs-dt-detail__sidebar-col">
                          <div className="cs-doc-placeholders">
                            <div className="cs-doc-placeholders__header">
                              <div className="cs-doc-placeholders__title">
                                <Tag size={14} className="text-blue-500" /> Click-to-Insert Placeholders
                              </div>
                              <div className="cs-doc-placeholders__sub">
                                Click any tag to insert it into your editor.
                              </div>
                            </div>

                            {/* Category Filter Tabs */}
                            <div className="cs-doc-placeholders__tabs">
                              {PLACEHOLDER_CATEGORIES.map((cat) => (
                                <button
                                  key={cat.id}
                                  type="button"
                                  className={`cs-doc-placeholders__tab ${selectedPlaceholderCategory === cat.id ? 'cs-doc-placeholders__tab--active' : ''}`}
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => setSelectedPlaceholderCategory(cat.id)}
                                >
                                  {(() => { const Icon = ({company:Building2,vendor:Users,contract:FileText,commercial:CreditCard,signature:FileSignature,all:Tag} as const)[cat.id]; return <><Icon size={13}/>{cat.id === 'all' ? cat.label : cat.label.substring(cat.label.indexOf(' ') + 1)}</>; })()}
                                </button>
                              ))}
                            </div>

                            {/* Interactive Clickable Tags */}
                            <div className="cs-doc-placeholders__grid">
                              {ALL_PLACEHOLDERS.filter((ph) => selectedPlaceholderCategory === 'all' || ph.category === selectedPlaceholderCategory).map((ph) => (
                                <button
                                  key={ph.code}
                                  type="button"
                                  className="cs-doc-placeholders__chip"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => handleInsertPlaceholderTag(ph.code)}
                                  title={`Click to insert ${ph.code} (${ph.description})`}
                                >
                                  <code className="cs-doc-placeholders__chip-code">{ph.code}</code>
                                  <span className="cs-doc-placeholders__chip-desc">{ph.label}</span>
                                  <Plus size={12} className="cs-doc-placeholders__chip-add" />
                                </button>
                              ))}
                            </div>

                            {insertedPlaceholderNotice && (
                              <div className="cs-doc-placeholders__notice">
                                <CheckCircle2 size={13} className="text-emerald-500" />
                                <span>Inserted <strong>{insertedPlaceholderNotice}</strong>!</span>
                              </div>
                            )}
                          </div>

                          <div className="cs-dt-signature-block">
                            <div className="cs-dt-signature-block__header">
                              <FileSignature size={16} />
                              <h3>Company Signature Configuration</h3>
                            </div>
                            <p className="cs-dt-signature-block__desc">
                              Draw or upload your official company signature below. It will automatically embed in generated contract agreements.
                            </p>
                            <div className="cs-dt-signature-block__content">
                              <SignatureSection onInsertIntoDocument={handleInsertSignatureIntoContract} />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </ErrorBoundary>
                )}
              </div>
            </div>
          )}

          {/* ── Sub-Tab 2: Document Templates (NDA/MNDA) ── */}
          {docContractSubTab === 'doc-templates' && (
            <div className="cs-section-card" role="tabpanel" id="settings-templates-panel-doc-templates" aria-labelledby="settings-templates-tab-doc-templates">
              <div className="cs-section-header">
                <div className="cs-section-header__left">
                  <h2><FileSignature size={17} /> Document Templates (NDA & MNDA)</h2>
                  <p>Manage NDA and MNDA templates used during vendor onboarding. Create multiple templates per type, add, rename, and delete them as needed.</p>
                </div>
              </div>
              <div className="cs-section-body">
                {docTemplatesLoading ? (
                  <TableSkeleton rows={3} />
                ) : selectedDocId ? (
                  /* ─── DETAIL VIEW ───────────────────────────────── */
                  <ErrorBoundary>
                    <div className="cs-dt-detail">
                      <div className="cs-dt-detail__topbar">
                        <div className="cs-dt-detail__topbar-left">
                          <Button variant="outline" size="sm"
                            type="button"
                            className="cs-dt-detail__back-btn"
                            onClick={() => {
                              if (docTemplateDirty) {
                                setConfirmModalConfig({
                                  isOpen: true,
                                  title: 'Unsaved Changes',
                                  message: 'Discard unsaved changes?',
                                  confirmText: 'Discard',
                                  cancelText: 'Cancel',
                                  variant: 'warning',
                                  onConfirm: () => {
                                    setSelectedDocId(null);
                                    setEditedDocContent('');
                                    setEditedDocName('');
                                    setDocTemplateDirty(false);
                                  },
                                });
                              } else {
                                setSelectedDocId(null);
                                setEditedDocContent('');
                                setEditedDocName('');
                                setDocTemplateDirty(false);
                              }
                            }}
                          >
                            <ArrowLeft size={14} />
                            Back
                          </Button>

                          <div className="cs-dt-detail__divider" />

                          <div className="cs-dt-detail__title-wrap">
                            <span className="cs-dt-detail__title">
                              {editedDocName || selectedDocTemplate?.name || 'Document Template'}
                            </span>
                            <span className="cs-dt-detail__badge cs-dt-detail__badge--type">
                              {selectedDocTemplate?.type || 'NDA'}
                            </span>
                          </div>

                          <span className={`cs-dt-status-badge ${docTemplateDirty ? 'is-dirty' : 'is-clean'}`}>
                            {docTemplateDirty ? (
                              <>
                                <span className="cs-dt-pulse-dot" />
                                Unsaved changes
                              </>
                            ) : (
                              docTemplateIsDefault ? 'Default' : 'Customized'
                            )}
                          </span>
                        </div>
                        <div className="cs-dt-detail__actions">
                          <Button variant="outline" size="sm"
                            type="button"
                            className="cs-dt-action-btn"
                            onClick={handleResetDocTemplate}
                            disabled={savingDocTemplate}
                          >
                            <RotateCcw size={14} /> Reset
                          </Button>
                          <Button variant="default" size="sm"
                            type="button"
                            className="cs-dt-action-btn cs-dt-action-btn--primary"
                            onClick={handleSaveDocTemplate}
                            disabled={savingDocTemplate || !docTemplateDirty}
                          >
                            {savingDocTemplate ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                            {savingDocTemplate ? 'Saving…' : 'Save'}
                          </Button>
                        </div>
                      </div>

                      <div className="cs-dt-detail__body">
                        <div className="cs-dt-detail__editor-col">
                          <div className="cs-dt-detail__name-row">
                            <label className="cs-dt-detail__name-label">Template Name</label>
                            <Input
                              value={editedDocName || ''}
                              onChange={(e) => handleDocNameChange(e.target.value)}
                              placeholder="Template Name"
                              className="cs-dt-detail__name-input"
                            />
                          </div>

                          <div className="cs-dt-upload-strip">
                            <div className="cs-dt-upload-strip__left">
                                      <FileText size={16} className="cs-dt-upload-strip__icon" />
                              <div>
                                <div className="cs-dt-upload-strip__label">Upload Document / Image (PDF, DOC, PNG, JPG) (optional)</div>
                                <div className="cs-dt-upload-strip__desc">Upload any document or image to automatically run OCR, extract text, and load into editor</div>
                              </div>
                            </div>
                            <div className="cs-dt-upload-strip__right">
                              {selectedDocTemplate?.fileUrl ? (
                                <div className="cs-dt-upload-strip__file">
                                  <FileText size={13} />
                                  <span>{selectedDocTemplate.fileName || 'Uploaded document'}</span>
                                  <a href={selectedDocTemplate.fileUrl} target="_blank" rel="noopener noreferrer" className="cs-dt-upload-strip__view">View</a>
                                  <Button aria-label="Remove" variant="ghost" size="icon-sm" type="button" className="settings-action" onClick={handleRemoveDocumentFile} disabled={docFileUploading || !canCreateSettings} title="Remove">
                                    <Trash2 size={12} />
                                  </Button>
                                </div>
                              ) : (
                                <label className="cs-dt-upload-strip__btn">
                                  <input type="file" accept={ALLOWED_CONTRACT_UPLOAD_EXTENSIONS} style={{ display: 'none' }} onChange={handleUploadDocumentFile} />
                                  {docFileUploading ? <><Loader2 size={13} className="cs-spin" /> Uploading & Extracting…</> : <><Upload size={13} /> Choose File</>}
                                </label>
                              )}
                            </div>
                          </div>

                          <div className="cs-dt-detail__editor-wrap">
                            <div className="cs-dt-detail__editor-label">
                              <FileSignature size={14} /> Template Content
                            </div>
                            <RichTextEditor
                              ref={docEditorRef}
                              key={selectedDocId ?? 'none'}
                              value={editedDocContent}
                              onChange={handleDocContentChange}
                              placeholder="Write template content here… use {{companyName}}, {{vendorName}}, {{currentDate}}, etc."
                              minHeight={360}
                            />
                          </div>

                          {/* Placeholders Banner */}
                          <div className="cs-doc-placeholders">
                            <div className="cs-doc-placeholders__header">
                              <div className="cs-doc-placeholders__title">
                                <Tag size={14} className="text-blue-500" /> Click-to-Insert Placeholders
                              </div>
                              <div className="cs-doc-placeholders__sub">
                                Click any tag to insert it into the template editor at your cursor position.
                              </div>
                            </div>

                            <div className="cs-doc-placeholders__tabs">
                              {PLACEHOLDER_CATEGORIES.map((cat) => (
                                <button
                                  key={cat.id}
                                  type="button"
                                  className={`cs-doc-placeholders__tab ${selectedDocPlaceholderCategory === cat.id ? 'cs-doc-placeholders__tab--active' : ''}`}
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => setSelectedDocPlaceholderCategory(cat.id)}
                                >
                                  {(() => { const Icon = ({company:Building2,vendor:Users,contract:FileText,commercial:CreditCard,signature:FileSignature,all:Tag} as const)[cat.id]; return <><Icon size={13}/>{cat.id === 'all' ? cat.label : cat.label.substring(cat.label.indexOf(' ') + 1)}</>; })()}
                                </button>
                              ))}
                            </div>

                            <div className="cs-doc-placeholders__grid" style={{ maxHeight: '180px' }}>
                              {ALL_PLACEHOLDERS.filter((ph) => selectedDocPlaceholderCategory === 'all' || ph.category === selectedDocPlaceholderCategory).map((ph) => (
                                <button
                                  key={ph.code}
                                  type="button"
                                  className="cs-doc-placeholders__chip"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => handleInsertDocPlaceholderTag(ph.code)}
                                  title={`Click to insert ${ph.code} (${ph.description})`}
                                >
                                  <code className="cs-doc-placeholders__chip-code">{ph.code}</code>
                                  <span className="cs-doc-placeholders__chip-desc">{ph.label}</span>
                                  <Plus size={12} className="cs-doc-placeholders__chip-add" />
                                </button>
                              ))}
                            </div>

                            {insertedDocPlaceholderNotice && (
                              <div className="cs-doc-placeholders__notice">
                                <CheckCircle2 size={13} className="text-emerald-500" />
                                <span>Inserted <strong>{insertedDocPlaceholderNotice}</strong>!</span>
                              </div>
                            )}
                          </div>

                          {/* Company Signature Configuration */}
                          <div className="cs-dt-signature-block">
                            <div className="cs-dt-signature-block__header">
                              <FileSignature size={16} />
                              <h3>Company Signature Configuration</h3>
                            </div>
                            <p className="cs-dt-signature-block__desc">
                              Draw or upload your official company signature below. It will automatically embed in generated agreements.
                            </p>
                            <div className="cs-dt-signature-block__content">
                              <SignatureSection onInsertIntoDocument={handleInsertSignatureIntoDoc} />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </ErrorBoundary>
                ) : (
                  /* ─── LIST VIEW ─── */
                  <div className="cs-dt-table-wrapper">
                    {/* ── Toolbar / Controls Bar ── */}
                    <div className="cs-dt-toolbar">
                      <div className="cs-dt-toolbar__left">
                        <div className="cs-dt-type-tabs">
                          <button
                            type="button"
                            className={`cs-dt-type-tab ${docTypeFilter === 'ALL' ? 'cs-dt-type-tab--active' : ''}`}
                            onClick={() => setDocTypeFilter('ALL')}
                          >
                            All ({documentTemplates.length})
                          </button>
                          {DOC_TEMPLATE_TYPES.map(type => {
                            const count = documentTemplates.filter(t => t.type === type).length;
                            const label = type === 'ANY_OTHER' ? 'Any Other' : type;
                            return (
                              <button
                                key={type}
                                type="button"
                                className={`cs-dt-type-tab ${docTypeFilter === type ? 'cs-dt-type-tab--active' : ''}`}
                                onClick={() => setDocTypeFilter(type)}
                              >
                                {label} ({count})
                              </button>
                            );
                          })}
                        </div>

                        <div className="cs-dt-search-box">
                          <Search size={14} className="cs-dt-search-icon" />
                          <Input
                            type="text"
                            value={docSearchQuery}
                            onChange={(e) => setDocSearchQuery(e.target.value)}
                            placeholder="Search templates by name..."
                            className="cs-dt-search-input"
                          />
                          {docSearchQuery && (
                            <Button aria-label="Close" variant="ghost" size="icon-sm" type="button" className="settings-action settings-search-clear" onClick={() => setDocSearchQuery('')}>
                              <X size={12} />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="cs-dt-toolbar__right">
                        {editingNewDoc ? (
                          <div className="cs-dt-new-inline-form">
                            <Select
                              value={editingNewDoc}
                              onChange={(e) => setEditingNewDoc(e.target.value as 'NDA' | 'MNDA' | 'ANY_OTHER')}
                              className="cs-dt-new-select" aria-label="New document type"
                            >
                              <option value="NDA">NDA</option>
                              <option value="MNDA">MNDA</option>
                              <option value="ANY_OTHER">Any Other Document</option>
                            </Select>
                            <Input
                              type="text"
                              value={newDocName}
                              onChange={(e) => setNewDocName(e.target.value)}
                              placeholder={`New ${editingNewDoc} template name...`}
                              className="cs-dt-new-input"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleCreateNewDocTemplate(editingNewDoc);
                                if (e.key === 'Escape') { setEditingNewDoc(null); setNewDocName(''); }
                              }}
                            />
                            <Button variant="default" size="default"
                              type="button"
                              className="settings-action"
                              onClick={() => handleCreateNewDocTemplate(editingNewDoc)}
                              disabled={!newDocName.trim() || savingDocTemplate}

                            >
                              <Plus size={13} /> {savingDocTemplate ? 'Creating…' : 'Create'}
                            </Button>
                            <Button variant="outline" size="default"
                              type="button"
                              className="settings-action"
                              onClick={() => { setEditingNewDoc(null); setNewDocName(''); }}

                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button variant="default" size="default"
                            type="button"
                            className="settings-action"
                            onClick={() => { setEditingNewDoc('NDA'); setNewDocName(''); }}
                          >
                            <Plus size={15} /> Add Document
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* ── Data Table ── */}
                    <div className="cs-dt-table-container">
                      <LandingTable key="settings-document-templates" preferenceKey="settings-document-templates" columns={DOCUMENT_TEMPLATES_COLUMNS} className="cs-dt-table">
                        <thead>
                          <tr>
                            <th style={{ width: 110, textAlign: 'center' }}>Actions</th>
                            <th>Template Name</th>
                            <th style={{ width: 100 }}>Type</th>
                            <th className="cs-dt-th--right" style={{ width: 140 }}>Status</th>
                            <th className="cs-dt-th--right" style={{ width: 240 }}>Source Format</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredDocTemplates.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="cs-dt-table-empty">
                                <FileSignature size={28} className="cs-dt-table-empty__icon" />
                                <p>No document templates found</p>
                              </td>
                            </tr>
                          ) : (
                            filteredDocTemplates.map((tmpl) => (
                              <tr key={tmpl.id} className="cs-dt-table-row">
                                <td className="cs-dt-table-cell cs-dt-table-cell--actions">
                                  <div className="cs-dt-action-btns">
                                    <Button aria-label="Edit Template" variant="ghost" size="icon-sm"
                                      type="button"
                                      className="settings-action"
                                      onClick={() => handleSelectDocTemplate(tmpl.id)}
                                      title="Edit Template"
                                    >
                                      <Edit3 size={13} />
                                    </Button>
                                    <Button aria-label="Rename" variant="ghost" size="icon-sm"
                                      type="button"
                                      className="settings-action"
                                      onClick={() => { setRenamingDocId(tmpl.id); setRenamingDocName(tmpl.name); }}
                                      title="Rename"
                                    >
                                      <FileText size={13} />
                                    </Button>
                                    <Button aria-label="Delete" variant="ghost" size="icon-sm"
                                      type="button"
                                      className="settings-action settings-icon--danger"
                                      onClick={() => handleDeleteDocTemplate(tmpl.id)}
                                      title="Delete"
                                    >
                                      <Trash2 size={13} />
                                    </Button>
                                  </div>
                                </td>
                                <td className="cs-dt-table-cell">
                                  {renamingDocId === tmpl.id ? (
                                    <div className="cs-dt-inline-rename">
                                      <Input
                                        type="text"
                                        value={renamingDocName}
                                        onChange={(e) => setRenamingDocName(e.target.value)}
                                        className="cs-dt-inline-rename-input" aria-label="Template name"
                                        autoFocus
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') handleRenameDocTemplate(tmpl.id);
                                          if (e.key === 'Escape') setRenamingDocId(null);
                                        }}
                                      />
                                      <Button variant="default" size="default"
                                        type="button"
                                        className="settings-action"
                                        onClick={() => handleRenameDocTemplate(tmpl.id)}

                                      >
                                        Save
                                      </Button>
                                      <Button aria-label="Close" variant="ghost" size="icon-sm"
                                        type="button"
                                        className="settings-action"
                                        onClick={() => setRenamingDocId(null)}

                                      >
                                        <X size={11} />
                                      </Button>
                                    </div>
                                  ) : (
                                    <div
                                      className="cs-dt-name-wrapper"
                                      onClick={() => handleSelectDocTemplate(tmpl.id)}
                                    >
                                      <FileText size={16} className="cs-dt-doc-icon" />
                                      <span className="cs-dt-template-title">{tmpl.name}</span>
                                    </div>
                                  )}
                                </td>
                                <td className="cs-dt-table-cell">
                                  <span className={`cs-dt-type-badge cs-dt-type-badge--${tmpl.type.toLowerCase()}`}>
                                    {tmpl.type}
                                  </span>
                                </td>
                                <td className="cs-dt-table-cell cs-dt-td--right">
                                  <span className={`cs-dt-status-badge ${tmpl.version > 1 ? 'cs-dt-status-badge--custom' : 'cs-dt-status-badge--default'}`}>
                                    {tmpl.version > 1 ? `v${tmpl.version} Customized` : 'Default'}
                                  </span>
                                </td>
                                <td className="cs-dt-table-cell cs-dt-td--right">
                                  {tmpl.fileUrl ? (
                                    <span className="cs-dt-source-badge cs-dt-source-badge--pdf">
                                      <FileText size={12} /> PDF Document
                                    </span>
                                  ) : (
                                    <span className="cs-dt-source-badge cs-dt-source-badge--html">
                                      <FileSignature size={12} /> Rich HTML
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </LandingTable>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}



        </div>
      )}
      {activeTab === 'doc-serialization' && <SerializationWorkspace
        sequences={sequences} edits={seqEdits} loading={seqLoading} saving={seqSaving} error={seqErrMsg}
        canManage={canCreateSettings} assigning={isBackfilling} onChange={handleSeqFieldChange}
        onSave={handleSeqSave} onAssignSuppliers={handleBackfillSuppliers} onRetry={fetchSequences}
        onDiscard={entityType=>setSeqEdits(previous=>({...previous,[entityType]:{...sequences.find(row=>row.entityType===entityType)}}))}
      />}
      {activeTab === 'budget-logic' && (
        <BudgetLogicWorkspace
          canManage={canCreateSettings}
          defaultCurrency={profile?.defaultCurrency || ctxDefaultCurrency || 'KES'}
        />
      )}
      </DetailTabPanel>
      {/* ---- MODALS ------ */}

      {/* ── Contract Template Preview ── */}
      {contractPreviewOpen && (
        <SettingsModal className="settings-dialog--wide" onClose={() => setContractPreviewOpen(false)}>
          <div className="company-settings__modal company-settings__modal--wide" onClick={(e) => e.stopPropagation()}>
            <div className="company-settings__modal-header">
              <span><Eye size={18} /> Template Preview - {editedContractName}</span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => setContractPreviewOpen(false)}><X size={18} /></Button>
            </div>
            <div className="company-settings__modal-body">
              <DocumentPreview html={editedContractContent} title={`Template preview: ${editedContractName}`} />
            </div>
          </div>
        </SettingsModal>
      )}

      {/* ── Department Modal ── */}
      {showDeptModal && (
        <SettingsModal className="settings-dialog--default" onClose={() => !actionLoading && setShowDeptModal(false)}>
          <div className="company-settings__modal" onClick={(e) => e.stopPropagation()}>
            <div className="company-settings__modal-header">
              <span><Building2 size={18} /> {editingDept ? 'Edit Department' : 'Add Department'}</span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => setShowDeptModal(false)}><X size={18} /></Button>
            </div>
            <div className="company-settings__modal-body">
              {deptError && (
                <div className="cs-modal-error" style={{ marginBottom: 12 }}>
                  <MessageStrip type="error" compact>{deptError}</MessageStrip>
                </div>
              )}
              <SettingsField className="company-settings__field">
                <label>Department Name <span className="settings-required">*</span></label>
                <Input
                  value={deptName}
                  onChange={(e) => { setDeptName(e.target.value); setDeptError(null); }}
                  placeholder="e.g. R&D"
                  className={deptError ? 'cs-input--error' : ''}
                />
                <PredictiveMatchCard
                  query={deptName}
                  items={departments}
                  excludeId={editingDept?.id}
                  labelName="Department"
                />
              </SettingsField>
              <SettingsField className="company-settings__field">
                <label>Description</label>
                <Textarea value={deptDesc} onChange={(e) => setDeptDesc(e.target.value)} placeholder="Optional description" rows={3} />
              </SettingsField>
            </div>
            <div className="company-settings__modal-footer">
              <Button type="button" variant="outline" size="default" className="settings-action" onClick={() => setShowDeptModal(false)}>Cancel</Button>
              <Button type="button" variant="default" size="default" className="settings-action" disabled={!deptName.trim() || actionLoading} onClick={handleSaveDept}>
                <Save size={16} /> {actionLoading ? 'Saving…' : editingDept ? 'Update' : 'Create'}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}

      {/* ── Item Class Modal ── */}
      {showItemClassModal && (
        <SettingsModal className="settings-dialog--default" onClose={() => !actionLoading && setShowItemClassModal(false)}>
          <div className="company-settings__modal" onClick={(e) => e.stopPropagation()}>
            <div className="company-settings__modal-header">
              <span><Boxes size={18} /> {editingItemClass ? 'Edit Item Class' : 'Add Item Class'}</span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => setShowItemClassModal(false)}><X size={18} /></Button>
            </div>
            <div className="company-settings__modal-body">
              {itemClassError && (
                <div className="cs-modal-error" style={{ marginBottom: 12 }}>
                  <MessageStrip type="error" compact>{itemClassError}</MessageStrip>
                </div>
              )}
              <SettingsField className="company-settings__field">
                <label>Item Class Name <span className="settings-required">*</span></label>
                <Input
                  value={itemClassName}
                  onChange={(e) => { setItemClassName(e.target.value); setItemClassError(null); }}
                  placeholder="e.g. IT Hardware, Networking, Furniture"
                  className={itemClassError ? 'cs-input--error' : ''}
                />
              </SettingsField>
              <SettingsField className="company-settings__field">
                <label>Code / Identifier (Optional)</label>
                <Input
                  value={itemClassCode}
                  onChange={(e) => setItemClassCode(e.target.value)}
                  placeholder="e.g. IT-HW, NET, FURN"
                />
              </SettingsField>
              <SettingsField className="company-settings__field">
                <label>Description (Optional)</label>
                <Textarea
                  value={itemClassDesc}
                  onChange={(e) => setItemClassDesc(e.target.value)}
                  placeholder="Describe what items belong to this classification"
                  rows={3}
                />
              </SettingsField>
              <SettingsField className="company-settings__field">
                <label>Linked Supplier Class (Optional)</label>
                <Select
                  value={itemClassSupplierClassId}
                  onChange={(e) => {
                    const scId = e.target.value;
                    setItemClassSupplierClassId(scId);
                    const found = supplierClasses.find((sc) => sc.id === scId);
                    setItemClassSupplierClassName(found ? found.name : '');
                  }}
                >
                  <option value="">No linked supplier class (Unlinked)</option>
                  {supplierClasses.filter((sc) => sc.isActive).map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}{sc.code ? ` (${sc.code})` : ''}
                    </option>
                  ))}
                </Select>
                <span className="cs-field__hint text-xs text-muted-foreground mt-1">
                  Connects this Item Class to a Supplier Class for auto-shortlisting matching vendors in RFQs.
                </span>
              </SettingsField>
            </div>
            <div className="company-settings__modal-footer">
              <Button type="button" variant="outline" size="default" className="settings-action" onClick={() => setShowItemClassModal(false)}>Cancel</Button>
              <Button type="button" variant="default" size="default" className="settings-action" disabled={!itemClassName.trim() || actionLoading} onClick={handleSaveItemClass}>
                <Save size={16} /> {actionLoading ? 'Saving…' : editingItemClass ? 'Update' : 'Create'}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}

      {/* ── Supplier Class Modal ── */}
      {showSupplierClassModal && (
        <SettingsModal className="settings-dialog--default" onClose={() => !actionLoading && setShowSupplierClassModal(false)}>
          <div className="company-settings__modal" onClick={(e) => e.stopPropagation()}>
            <div className="company-settings__modal-header">
              <span><Truck size={18} /> {editingSupplierClass ? 'Edit Supplier Class' : 'Add Supplier Class'}</span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => setShowSupplierClassModal(false)}><X size={18} /></Button>
            </div>
            <div className="company-settings__modal-body">
              {supplierClassError && (
                <div className="cs-modal-error" style={{ marginBottom: 12 }}>
                  <MessageStrip type="error" compact>{supplierClassError}</MessageStrip>
                </div>
              )}
              <SettingsField className="company-settings__field">
                <label>Supplier Class Name <span className="settings-required">*</span></label>
                <Input
                  value={supplierClassName}
                  onChange={(e) => { setSupplierClassName(e.target.value); setSupplierClassError(null); }}
                  placeholder="e.g. Manufacturer / OEM, Authorized Distributor"
                  className={supplierClassError ? 'cs-input--error' : ''}
                />
              </SettingsField>
              <SettingsField className="company-settings__field">
                <label>Code / Tier (Optional)</label>
                <Input
                  value={supplierClassCode}
                  onChange={(e) => setSupplierClassCode(e.target.value)}
                  placeholder="e.g. OEM, DIST, TIER-1"
                />
              </SettingsField>
              <SettingsField className="company-settings__field">
                <label>Description (Optional)</label>
                <Textarea
                  value={supplierClassDesc}
                  onChange={(e) => setSupplierClassDesc(e.target.value)}
                  placeholder="Describe requirements or qualifications for this vendor tier"
                  rows={3}
                />
              </SettingsField>
            </div>
            <div className="company-settings__modal-footer">
              <Button type="button" variant="outline" size="default" className="settings-action" onClick={() => setShowSupplierClassModal(false)}>Cancel</Button>
              <Button type="button" variant="default" size="default" className="settings-action" disabled={!supplierClassName.trim() || actionLoading} onClick={handleSaveSupplierClass}>
                <Save size={16} /> {actionLoading ? 'Saving…' : editingSupplierClass ? 'Update' : 'Create'}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}

      {/* ── Delete Confirmation Modal ── */}
      {/* ── Delete Contract Type Confirmation Modal ── */}
      {deleteContractTypeTarget && (
        <SettingsModal className="settings-dialog--default" onClose={cancelDeleteContractType}>
          <div className="company-settings__modal" onClick={(e) => e.stopPropagation()}>
            <div className="company-settings__modal-header">
              <span><Trash2 size={18} style={{ color: 'var(--danger-500)' }} /> Delete Contract Type?</span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={cancelDeleteContractType}><X size={18} /></Button>
            </div>
            <div className="company-settings__modal-body">
              <p style={{ margin: 0, fontSize: '1.0125rem' }}>
                Permanently delete <strong>{contractTemplates.find(t => t.type === deleteContractTypeTarget)?.name || deleteContractTypeTarget}</strong>?
              </p>
              <p style={{ margin: '12px 0 0', fontSize: '0.9125rem', color: 'var(--text-secondary)' }}>
                This contract type and its template will be permanently removed from the system. Existing contracts using this type will not be affected. This action cannot be undone.
              </p>
            </div>
            <div className="company-settings__modal-footer">
              <Button type="button" variant="outline" size="default" className="settings-action" onClick={cancelDeleteContractType}>Cancel</Button>
              <Button type="button" variant="destructive" size="default"
                className="settings-action"
                disabled={savingContractTemplate}
                onClick={handleDeleteContractTypeConfirm}
              >
                <Trash2 size={16} /> {savingContractTemplate ? 'Deleting…' : 'Delete'}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}

      {deleteDocIdTarget && (
        <SettingsModal className="settings-dialog--default" onClose={cancelDeleteDocTemplate}>
          <div className="company-settings__modal" onClick={(e) => e.stopPropagation()}>
            <div className="company-settings__modal-header">
              <span><Trash2 size={18} style={{ color: 'var(--danger-500)' }} /> Delete Document Template?</span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={cancelDeleteDocTemplate}><X size={18} /></Button>
            </div>
            <div className="company-settings__modal-body">
              <p style={{ margin: 0, fontSize: '1.0125rem' }}>
                Permanently delete <strong>{documentTemplates.find(t => t.id === deleteDocIdTarget)?.name || 'this template'}</strong>?
              </p>
              <p style={{ margin: '12px 0 0', fontSize: '0.9125rem', color: 'var(--text-secondary)' }}>
                This template will be permanently removed. Existing onboarding documents using this template will not be affected. This action cannot be undone.
              </p>
            </div>
            <div className="company-settings__modal-footer">
              <Button type="button" variant="outline" size="default" className="settings-action" onClick={cancelDeleteDocTemplate}>Cancel</Button>
              <Button type="button" variant="destructive" size="default"
                className="settings-action"
                disabled={savingDocTemplate}
                onClick={confirmDeleteDocTemplate}
              >
                <Trash2 size={16} /> {savingDocTemplate ? 'Deleting…' : 'Delete'}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}

      {deleteTarget && (
        <SettingsModal className="settings-dialog--default" onClose={cancelDelete}>
          <div className="company-settings__modal" onClick={(e) => e.stopPropagation()}>
            <div className="company-settings__modal-header">
              <span><Trash2 size={18} style={{ color: 'var(--danger-500)' }} /> Delete {deleteTarget.type === 'department' ? 'Department' : deleteTarget.type === 'category' ? 'Category' : deleteTarget.type === 'unit' ? 'Unit' : deleteTarget.type === 'paymentTerm' ? 'Payment Term' : deleteTarget.type === 'requiredDocument' ? 'Required Document' : deleteTarget.type === 'itemClass' ? 'Item Class' : deleteTarget.type === 'supplierClass' ? 'Supplier Class' : 'Position'}?</span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={cancelDelete}><X size={18} /></Button>
            </div>
            <div className="company-settings__modal-body">
              <p style={{ margin: 0, fontSize: '1.0125rem' }}>
                Permanently delete <strong>{deleteTarget.name}</strong>{deleteTarget.type === 'department' ? ' and all its categories' : ''}?
              </p>
              <p style={{ margin: '12px 0 0', fontSize: '0.9125rem', color: 'var(--text-secondary)' }}>
                {deleteTarget.type === 'department'
                  ? 'All categories under this department will also be deleted. Vendors assigned to these categories will keep their profile but lose the category link. This action cannot be undone.'
                  : deleteTarget.type === 'category'
                    ? 'Vendors currently assigned to this category will keep their profile but lose the category link. This action cannot be undone.'
                    : deleteTarget.type === 'unit'
                      ? 'This unit will be removed from the system. Existing RFQ line items using this unit will not be affected. This action cannot be undone.'
                      : deleteTarget.type === 'paymentTerm'
                        ? 'This payment term will be removed. Existing quotations already using this term will not be affected. This action cannot be undone.'
                        : deleteTarget.type === 'requiredDocument'
                          ? 'This required document will be removed from the vendor onboarding form. Existing vendor documents of this type will not be affected. This action cannot be undone.'
                          : deleteTarget.type === 'itemClass'
                            ? 'This item class will be permanently removed. This action cannot be undone.'
                            : deleteTarget.type === 'supplierClass'
                              ? 'This supplier class will be permanently removed. This action cannot be undone.'
                              : 'This position will be removed from the system. Existing users assigned to this position will not be affected. This action cannot be undone.'}
              </p>
            </div>
            <div className="company-settings__modal-footer">
              <Button type="button" variant="outline" size="default" className="settings-action" onClick={cancelDelete}>Cancel</Button>
              <Button type="button" variant="destructive" size="default"
                className="settings-action"
                disabled={deleting}
                onClick={confirmDelete}
              >
                <Trash2 size={16} /> {deleting ? 'Deleting…' : 'Delete'}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}

      {/* ── Custom Confirmation Modal ── */}
      {confirmModalConfig && confirmModalConfig.isOpen && (
        <SettingsModal className="settings-dialog--default" onClose={() => setConfirmModalConfig(null)}>
          <div className="company-settings__modal" onClick={(e) => e.stopPropagation()}>
            <div className="company-settings__modal-header">
              <span>
                {confirmModalConfig.variant === 'danger' ? (
                  <Trash2 size={18} style={{ color: 'var(--danger-500)' }} />
                ) : confirmModalConfig.variant === 'warning' ? (
                  <AlertTriangle size={18} style={{ color: 'var(--warning-500)', marginRight: 8, verticalAlign: 'middle' }} />
                ) : (
                  <Info size={18} style={{ color: 'var(--primary-500)', marginRight: 8, verticalAlign: 'middle' }} />
                )}
                {confirmModalConfig.title}
              </span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => setConfirmModalConfig(null)}>
                <X size={18} />
              </Button>
            </div>
            <div className="company-settings__modal-body">
              <p style={{ margin: 0, fontSize: '1.0125rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                {typeof confirmModalConfig.message === 'string' ? confirmModalConfig.message : (typeof confirmModalConfig.message === 'object' && confirmModalConfig.message !== null) ? JSON.stringify(confirmModalConfig.message) : String(confirmModalConfig.message)}
              </p>
            </div>
            <div className="company-settings__modal-footer">
              <Button variant="outline" size="default"
                type="button"
                className="settings-action"
                onClick={() => setConfirmModalConfig(null)}
              >
                {confirmModalConfig.cancelText || 'Cancel'}
              </Button>
              <Button variant="destructive" size="default"
                type="button"
                className="settings-action"
                onClick={() => {
                  const action = confirmModalConfig.onConfirm;
                  setConfirmModalConfig(null);
                  action();
                }}
              >
                {confirmModalConfig.confirmText || 'Confirm'}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}

      {/* ── Backfill Success Modal ── */}
      {showBackfillSuccess && backfillResult !== null && (
        <SettingsModal className="settings-dialog--default" onClose={() => setShowBackfillSuccess(false)}>
          <div
            className="company-settings__modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 420, textAlign: 'center', padding: 0, overflow: 'hidden' }}
          >
            {/* Top gradient bar */}
            <div style={{ height: 5, background: 'linear-gradient(90deg, var(--primary-500, #0a6ed1), var(--primary-400, #4795e8))' }} />

            <div style={{ padding: '32px 32px 24px' }}>
              {/* Animated checkmark circle */}
              <div style={{
                width: 72, height: 72, borderRadius: '50%',
                background: 'linear-gradient(135deg, #e8f5e9, #c8e6c9)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 20px',
                boxShadow: '0 4px 16px rgba(46,125,50,0.18)',
              }}>
                <CheckCircle2 size={36} color="#2e7d32" />
              </div>

              <h3 style={{ margin: '0 0 8px', fontSize: 21, fontWeight: 700, color: 'var(--text-primary)' }}>
                {backfillResult.updated > 0 ? 'Codes Assigned!' : 'Already Up to Date'}
              </h3>
              <p style={{ margin: '0 0 24px', fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {backfillResult.updated > 0
                  ? `Sequential supplier codes have been successfully assigned to ${backfillResult.updated} existing vendor(s).`
                  : 'All existing vendors already have a supplier code assigned. No changes were made.'}
              </p>

              {/* Stats */}
              <div style={{
                display: 'flex', gap: 12, marginBottom: 24,
              }}>
                <div style={{
                  flex: 1, background: 'var(--surface-elevated, #f8fafc)',
                  border: '1px solid var(--border, #e2e8f0)',
                  borderRadius: 10, padding: '14px 12px',
                }}>
                  <div style={{ fontSize: 29, fontWeight: 800, color: 'var(--primary-500, #0a6ed1)', lineHeight: 1 }}>
                    {backfillResult.updated}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Vendors Updated
                  </div>
                </div>
                <div style={{
                  flex: 1, background: 'var(--surface-elevated, #f8fafc)',
                  border: '1px solid var(--border, #e2e8f0)',
                  borderRadius: 10, padding: '14px 12px',
                }}>
                  <div style={{ fontSize: 29, fontWeight: 800, color: '#107e3e', lineHeight: 1 }}>
                    {backfillResult.nextCounter}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Next Counter
                  </div>
                </div>
              </div>

              <Button type="button" variant="default" size="default"
                className="settings-action"

                onClick={() => setShowBackfillSuccess(false)}
              >
                Done
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}

      {/* ── Unit Modal ── */}
      {showUnitModal && (
        <SettingsModal className="settings-dialog--default" onClose={() => !actionLoading && setShowUnitModal(false)}>
          <div className="company-settings__modal" onClick={(e) => e.stopPropagation()}>
            <div className="company-settings__modal-header">
              <span>Add Unit</span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => setShowUnitModal(false)}><X size={18} /></Button>
            </div>
            <div className="company-settings__modal-body">
              {unitError && (
                <div className="cs-modal-error" style={{ marginBottom: 12 }}>
                  <MessageStrip type="error" compact>{unitError}</MessageStrip>
                </div>
              )}

              {/* Standard Embedded Units Dropdown */}
              <SettingsField className="company-settings__field">
                <label>Standard Units Preset</label>
                <Select
                  value={selectedPresetUnit}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedPresetUnit(val);
                    if (val) {
                      setUnitName(val);
                      setUnitError(null);
                    }
                  }}
                  className="cs-select"
                >
                  <option value="">-- Select from Standard Units (or enter custom unit below) --</option>
                  {Array.from(new Set(EMBEDDED_STANDARD_UNITS.map((u) => u.category))).map((cat) => (
                    <optgroup key={cat} label={cat}>
                      {EMBEDDED_STANDARD_UNITS.filter((u) => u.category === cat).map((u) => {
                        const isAdded = units.some((existing) => {
                          const exLower = existing.name.trim().toLowerCase();
                          if (exLower === u.name.toLowerCase()) return true;
                          const group = findSynonymGroup(u.name);
                          return group ? group.includes(exLower) : false;
                        });
                        return (
                          <option key={u.name} value={u.name}>
                            {u.name} {isAdded ? '✓ (Already added)' : ''}
                          </option>
                        );
                      })}
                    </optgroup>
                  ))}
                </Select>
                <span className="cs-field-hint">
                  Pick a standard embedded unit to auto-fill, or enter any custom unit below.
                </span>
              </SettingsField>

              {/* Unit Name Input & Predictive Analysis */}
              <SettingsField className="company-settings__field">
                <label>Unit Name <span className="settings-required">*</span></label>
                <Input
                  value={unitName}
                  onChange={(e) => {
                    setUnitName(e.target.value);
                    setSelectedPresetUnit('');
                    setUnitError(null);
                  }}
                  placeholder="e.g. Kilogram, Gram, Litre, Metre, Piece"
                  className={unitError ? 'cs-input--error' : ''}
                />
                <PredictiveMatchCard
                  query={unitName}
                  items={units}
                  labelName="Unit"
                />
              </SettingsField>
            </div>
            <div className="company-settings__modal-footer">
              <Button type="button" variant="outline" size="default" className="settings-action" onClick={() => setShowUnitModal(false)}>Cancel</Button>
              <Button type="button" variant="default" size="default" className="settings-action" disabled={!unitName.trim() || actionLoading} onClick={handleSaveUnit}>
                <Save size={16} /> {actionLoading ? 'Saving…' : 'Create'}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}



      {/* ── Warehouse Modal ── */}
      {showWarehouseModal && (
        <SettingsModal className="settings-dialog--default" onClose={() => !actionLoading && setShowWarehouseModal(false)}>
          <div className="company-settings__modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 600, width: '100%', overflowX: 'hidden' }}>
            <div className="company-settings__modal-header">
              <span>{editingWarehouse ? `Edit Warehouse #${editingWarehouse.code}` : 'Add New Warehouse Location'}</span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => setShowWarehouseModal(false)}>
                <X size={18} />
              </Button>
            </div>
            <div className="company-settings__modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
                <SettingsField className="company-settings__field">
                  <label>Warehouse Code <span className="settings-required">*</span></label>
                  <Input
                    type="text"
                    placeholder="e.g. WH-001"
                    value={whCode}
                    onChange={(e) => setWhCode(e.target.value.toUpperCase())}
                  />
                </SettingsField>
                <SettingsField className="company-settings__field">
                  <label>Warehouse Name <span className="settings-required">*</span></label>
                  <Input
                    type="text"
                    placeholder="e.g. Central Depot & Logistics Hub"
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                  />
                </SettingsField>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <SettingsField className="company-settings__field">
                  <label>Warehouse Type</label>
                  <Select
                    value={whType}
                    onChange={(e) => setWhType(e.target.value)}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-card)', color: 'var(--text-primary)', outline: 'none' }}
                  >
                    <option value="Central Warehouse">Central Warehouse</option>
                    <option value="Regional Hub">Regional Hub</option>
                    <option value="Site Store">Site Store</option>
                    <option value="Transit Center">Transit Center / Cross-Dock</option>
                  </Select>
                </SettingsField>
                <SettingsField className="company-settings__field">
                  <label>City / Location</label>
                  <Input
                    type="text"
                    placeholder="e.g. Nairobi / Mumbai"
                    value={whCity}
                    onChange={(e) => setWhCity(e.target.value)}
                  />
                </SettingsField>
              </div>

              <SettingsField className="company-settings__field">
                <label>Full Shipping Address</label>
                <Textarea
                  rows={2}
                  placeholder="Plot No. 12, Industrial Area, Depot Road"
                  value={whAddress}
                  onChange={(e) => setWhAddress(e.target.value)}
                />
              </SettingsField>

              <SettingsField className="company-settings__field">
                <label>Contact Manager</label>
                <Input
                  type="text"
                  placeholder="Storekeeper Name"
                  value={whContactPerson}
                  onChange={(e) => setWhContactPerson(e.target.value)}
                />
              </SettingsField>

              <div className="settings-two-fields">
              <SettingsField className="company-settings__field">
                <label>Phone Number</label>
                <PhoneInput portalWithinDialog
                  countryCode={whCountryCode}
                  onCountryCodeChange={setWhCountryCode}
                  value={whPhone}
                  onChange={setWhPhone}
                  placeholder="8272811866"
                />
              </SettingsField>

              <SettingsField className="company-settings__field">
                <label>Manager Email</label>
                <Input
                  type="email"
                  placeholder="warehouse@company.com"
                  value={whEmail}
                  onChange={(e) => setWhEmail(e.target.value)}
                />
              </SettingsField>
              </div>

              <div style={{ display: 'flex', gap: 24, marginTop: 4 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={whIsDefault}
                    onChange={(e) => setWhIsDefault(e.target.checked)}
                  />
                  Set as Default Ship-To Location
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={whIsActive}
                    onChange={(e) => setWhIsActive(e.target.checked)}
                  />
                  Active Status
                </label>
              </div>
            </div>
            <div className="company-settings__modal-footer">
              <Button type="button" variant="outline" size="default" className="settings-action" onClick={() => setShowWarehouseModal(false)}>
                Cancel
              </Button>
              <Button type="button" variant="default" size="default"
                className="settings-action"
                onClick={handleSaveWarehouse}
                disabled={actionLoading || !whCode.trim() || !whName.trim()}
              >
                <Save size={16} /> {actionLoading ? 'Saving...' : (editingWarehouse ? 'Update Warehouse' : 'Save Warehouse')}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}

      {/* ── Payment Term Modal ── */}
      {showPaymentTermModal && (
        <SettingsModal className="settings-dialog--default" onClose={() => !actionLoading && setShowPaymentTermModal(false)}>
          <div className="company-settings__modal" onClick={(e) => e.stopPropagation()}>
            <div className="company-settings__modal-header">
              <span>Add Payment Term</span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => setShowPaymentTermModal(false)}><X size={18} /></Button>
            </div>
            <div className="company-settings__modal-body">
              {paymentTermError && (
                <div className="cs-modal-error" style={{ marginBottom: 12 }}>
                  <MessageStrip type="error" compact>{paymentTermError}</MessageStrip>
                </div>
              )}
              <SettingsField className="company-settings__field">
                <label>Payment Term Name <span className="settings-required">*</span></label>
                <Input
                  value={paymentTermName}
                  onChange={(e) => { setPaymentTermName(e.target.value); setPaymentTermError(null); }}
                  placeholder="e.g. Net 30, Net 45, Advance"
                  className={paymentTermError ? 'cs-input--error' : ''}
                />
                <PredictiveMatchCard
                  query={paymentTermName}
                  items={paymentTerms}
                  labelName="Payment term"
                />
              </SettingsField>
            </div>
            <div className="company-settings__modal-footer">
              <Button type="button" variant="outline" size="default" className="settings-action" onClick={() => setShowPaymentTermModal(false)}>Cancel</Button>
              <Button type="button" variant="default" size="default" className="settings-action" disabled={!paymentTermName.trim() || paymentTerms.some(term => term.name.trim().toLowerCase() === paymentTermName.trim().toLowerCase()) || actionLoading} onClick={handleSavePaymentTerm}>
                <Save size={16} /> {actionLoading ? 'Saving…' : 'Create'}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}

      {/* ── Category Modal ── */}
      {showCatModal && (
        <SettingsModal className="settings-dialog--default" onClose={() => !actionLoading && setShowCatModal(false)}>
          <div className="company-settings__modal" onClick={(e) => e.stopPropagation()}>
            <div className="company-settings__modal-header">
              <span><Tag size={18} /> {editingCat ? 'Edit Category' : 'Add Category'}</span>
              <Button aria-label="Close" type="button" variant="ghost" size="icon-sm" className="settings-action" onClick={() => setShowCatModal(false)}><X size={18} /></Button>
            </div>
            <div className="company-settings__modal-body">
              {catError && (
                <div className="cs-modal-error" style={{ marginBottom: 12 }}>
                  <MessageStrip type="error" compact>{catError}</MessageStrip>
                </div>
              )}
              <SettingsField className="company-settings__field">
                <label>Department <span className="settings-required">*</span></label>
                <Select value={catDeptId} onChange={(e) => setCatDeptId(e.target.value)}>
                  <option value="">Select department</option>
                  {departments.filter((d) => d.isActive).map((d) => (
                    <option key={d.id} value={String(d.id)}>{d.name}</option>
                  ))}
                </Select>
              </SettingsField>
              <SettingsField className="company-settings__field">
                <label>Category Name <span className="settings-required">*</span></label>
                <Input
                  value={catName}
                  onChange={(e) => { setCatName(e.target.value); setCatError(null); }}
                  placeholder="e.g. Precision Tools"
                  className={catError ? 'cs-input--error' : ''}
                />
                <PredictiveMatchCard
                  query={catName}
                  items={categories.filter(c => String(c.departmentId) === String(catDeptId))}
                  excludeId={editingCat?.id}
                  labelName="Category"
                />
              </SettingsField>
              <SettingsField className="company-settings__field">
                <label>Description</label>
                <Textarea value={catDesc} onChange={(e) => setCatDesc(e.target.value)} placeholder="Optional description" rows={3} />
              </SettingsField>
            </div>
            <div className="company-settings__modal-footer">
              <Button type="button" variant="outline" size="default" className="settings-action" onClick={() => setShowCatModal(false)}>Cancel</Button>
              <Button type="button" variant="default" size="default" className="settings-action" disabled={!catName.trim() || !catDeptId || actionLoading} onClick={handleSaveCat}>
                <Save size={16} /> {actionLoading ? 'Saving…' : editingCat ? 'Update' : 'Create'}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}


      {/* ── Document Serialization: Save Success Modal ── */}
      {seqSuccessInfo && (
        <SettingsModal
          className="settings-dialog--default"
          onClose={() => setSeqSuccessInfo(null)}
        >
          <div
            className="cs-seq-success-modal"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Icon */}
            <div className="cs-seq-success-modal__icon-wrap">
              <CheckCircle2 size={40} className="cs-seq-success-modal__icon" />
            </div>

            {/* Heading */}
            <h2 className="cs-seq-success-modal__title">Sequence Saved</h2>
            <p className="cs-seq-success-modal__subtitle">
              <strong>{seqSuccessInfo.label}</strong> settings have been updated successfully.
            </p>

            {/* Preview pill */}
            <div className="cs-seq-success-modal__preview-box">
              <span className="cs-seq-success-modal__preview-label">Next Generated Code</span>
              <span className="cs-seq-success-modal__preview-val">{seqSuccessInfo.preview}</span>
            </div>

            {/* OK button */}
            <Button type="button"
              className="settings-action"
              onClick={() => setSeqSuccessInfo(null)}
              autoFocus
            >
              OK
            </Button>
          </div>
        </SettingsModal>
      )}


      {cropFile && (
        <ImageCropperModal
          file={cropFile}
          cropAspectWidth={1}
          cropAspectHeight={1}
          onCrop={handleCropAndUpload}
          onClose={() => setCropFile(null)}
        />
      )}



      {/* ── Passcode Configuration Modal ── */}
      {/* ── Passcode Configuration Modal ── */}
      {showPasscodeModal && (
        <SettingsModal className="settings-dialog--passcode" onClose={() => setShowPasscodeModal(false)}>
          <div className="cs-passcode-modal-box" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="cs-passcode-modal-header">
              <div className="cs-passcode-modal-header__title">
                <div className="cs-passcode-modal-header__icon">
                  <Lock size={20} />
                </div>
                <div className="cs-passcode-modal-header__text">
                  <h3>
                    {passcodeModalMode === 'set' && 'Set Security Passcode'}
                    {passcodeModalMode === 'change' && 'Change Security Passcode'}
                    {passcodeModalMode === 'remove' && 'Disable Passcode Protection'}
                  </h3>
                  <p>
                    {passcodeModalMode === 'set' && 'Protect Company Settings from unauthorized access'}
                    {passcodeModalMode === 'change' && 'Update your existing Company Settings passcode'}
                    {passcodeModalMode === 'remove' && 'Remove security lock from Company Settings'}
                  </p>
                </div>
              </div>
              <Button variant="ghost" size="icon-sm"
                type="button"
                className="settings-action"
                onClick={() => setShowPasscodeModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </Button>
            </div>

            {/* Body */}
            <div className="cs-passcode-modal-body">
              {passcodeError && (
                <MessageStrip type="error" compact>
                  {passcodeError}
                </MessageStrip>
              )}

              {passcodeModalMode === 'remove' ? (
                <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text-secondary, #94a3b8)', lineHeight: 1.6 }}>
                  Are you sure you want to disable passcode protection? Anyone with Admin permissions will be able to access Company Settings directly without entering a passcode.
                </p>
              ) : null}

              {isPasscodeProtected && (passcodeModalMode === 'change' || passcodeModalMode === 'remove') && (
                <div className="cs-passcode-input-group">
                  <label className="cs-passcode-label" htmlFor="settings-current-passcode">
                    Current Security Passcode <span className="cs-passcode-label__req">*</span>
                  </label>
                  <div className="cs-passcode-input-wrapper">
                    <Input
                      type={showCurrentPasscodeText ? 'text' : 'password'}
                      className="cs-passcode-input"
                      id="settings-current-passcode" placeholder="Enter current passcode"
                      value={passcodeCurrent}
                      onChange={(e) => setPasscodeCurrent(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="cs-passcode-toggle-btn"
                      onClick={() => setShowCurrentPasscodeText(!showCurrentPasscodeText)}
                      aria-label="Toggle passcode visibility"
                    >
                      {showCurrentPasscodeText ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              )}

              {passcodeModalMode !== 'remove' && (
                <>
                  <div className="cs-passcode-input-group">
                    <label className="cs-passcode-label" htmlFor="settings-new-passcode">
                      New Security Passcode <span className="cs-passcode-label__req">*</span>
                    </label>
                    <div className="cs-passcode-input-wrapper">
                      <Input
                        type={showPasscodeText ? 'text' : 'password'}
                        className="cs-passcode-input"
                        id="settings-new-passcode" placeholder="Min 4 characters"
                        value={passcodeNew}
                        onChange={(e) => setPasscodeNew(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        className="cs-passcode-toggle-btn"
                        onClick={() => setShowPasscodeText(!showPasscodeText)}
                        aria-label="Toggle passcode visibility"
                      >
                        {showPasscodeText ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div className="cs-passcode-input-group">
                    <label className="cs-passcode-label" htmlFor="settings-confirm-passcode">
                      Confirm New Security Passcode <span className="cs-passcode-label__req">*</span>
                    </label>
                    <div className="cs-passcode-input-wrapper">
                      <Input
                        type={showPasscodeText ? 'text' : 'password'}
                        className="cs-passcode-input"
                        id="settings-confirm-passcode" placeholder="Re-enter new passcode"
                        value={passcodeConfirm}
                        onChange={(e) => setPasscodeConfirm(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="cs-passcode-modal-footer">
              <Button variant="outline" size="default"
                type="button"
                className="settings-action"
                onClick={() => setShowPasscodeModal(false)}
                disabled={passcodeSaving}
              >
                Cancel
              </Button>
              <Button variant={passcodeModalMode === 'remove' ? 'destructive' : 'default'} size="default"
                type="button"
                className="settings-action"
                onClick={handleSavePasscode}
                disabled={passcodeSaving || (isPasscodeProtected && !passcodeCurrent.trim()) || (passcodeModalMode !== 'remove' && (passcodeNew.trim().length < 4 || passcodeNew !== passcodeConfirm))}
              >
                {passcodeSaving ? (
                  <span>Saving…</span>
                ) : (
                  <>
                    <Check size={16} />
                    <span>
                      {passcodeModalMode === 'set' && 'Set Passcode'}
                      {passcodeModalMode === 'change' && 'Update Passcode'}
                      {passcodeModalMode === 'remove' && 'Disable Passcode'}
                    </span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </SettingsModal>
      )}

      {isSuperAdmin && (
        <BranchSettingsPermissionsModal
          isOpen={showBranchPermissionsModal}
          onClose={() => setShowBranchPermissionsModal(false)}
        />
      )}

    </div>
  );
}

const WAREHOUSES_COLUMNS: LandingColumn[] = [
  { key: 'code', label: 'Code', defaultVisible: true, required: true },
  { key: 'name', label: 'Name & Type', defaultVisible: true },
  { key: 'address', label: 'Address / City', defaultVisible: true },
  { key: 'manager', label: 'Manager / Contact', defaultVisible: true },
  { key: 'default', label: 'Ship-To Default', defaultVisible: true },
  { key: 'status', label: 'Status', defaultVisible: true },
  { key: 'actions', label: 'Actions', defaultVisible: true, pinned: 'end' },
];

const EMAIL_TEMPLATES_COLUMNS: LandingColumn[] = [
  { key: 'actions', label: 'Actions', defaultVisible: true, pinned: 'end' },
  { key: 'name', label: 'Template name', defaultVisible: true, required: true },
  { key: 'key', label: 'Template key', defaultVisible: true },
  { key: 'status', label: 'Status', defaultVisible: true },
];

const CONTRACT_TEMPLATES_COLUMNS: LandingColumn[] = [
  { key: 'actions', label: 'Actions', defaultVisible: true, pinned: 'end' },
  { key: 'name', label: 'Template name', defaultVisible: true, required: true },
  { key: 'status', label: 'Status', defaultVisible: true },
  { key: 'format', label: 'Source format', defaultVisible: true },
];

const DOCUMENT_TEMPLATES_COLUMNS: LandingColumn[] = [
  { key: 'actions', label: 'Actions', defaultVisible: true, pinned: 'end' },
  { key: 'name', label: 'Template name', defaultVisible: true, required: true },
  { key: 'type', label: 'Type', defaultVisible: true },
  { key: 'status', label: 'Status', defaultVisible: true },
  { key: 'format', label: 'Source format', defaultVisible: true },
];
