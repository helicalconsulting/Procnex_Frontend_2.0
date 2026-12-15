import { useState, useEffect, useMemo, useCallback, useRef, createContext, useContext, type ReactNode } from 'react';
import { Search, Banknote, ChevronDown, RefreshCw, Globe, Check } from 'lucide-react';
import { API_BASE, authHeaders, invalidateApiCache } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { sseClient } from '../../services/sseClient';
import {
  exchangeRateService,
  type DocumentExchangeRateRecord,
  type ExchangeRateMode,
} from '../../services/exchangeRateService';
import FloatingMenu from './FloatingMenu';
import './CurrencyMaster.css';

// ─── Types ──────────────────────────────────────────────────

export interface CurrencyInfo {
  code: string;
  name: string;
  symbol: string;
  countryCode: string; // ISO 3166-1 alpha-2 for flag emoji
  countryName?: string; // For search purposes
}

export interface CurrencyRates {
  base: string;
  date: string;
  rates: Record<string, number>;
  source?: string;
  xeConfigured?: boolean;
  xeError?: string | null;
  mode?: ExchangeRateMode;
  xeLastSyncedAt?: string | null;
}

export interface DocumentConversionContext {
  documentType?: string;
  documentId?: string;
}

const DEFAULT_CURRENCY = 'KES';

/** Convert a 2-letter country code to a flag emoji */
function getFlagEmoji(countryCode: string): string {
  if (!countryCode || countryCode.length !== 2) return '';
  const codePoints = countryCode
    .toUpperCase()
    .split('')
    .map((ch) => 0x1F1E6 + ch.charCodeAt(0) - 65);
  return String.fromCodePoint(...codePoints);
}

/** Mapping from currency code → country code for flag display */
const CURRENCY_COUNTRY_MAP: Record<string, { countryCode: string; countryName: string }> = {
  AED: { countryCode: 'AE', countryName: 'United Arab Emirates' },
  AFN: { countryCode: 'AF', countryName: 'Afghanistan' },
  ALL: { countryCode: 'AL', countryName: 'Albania' },
  AMD: { countryCode: 'AM', countryName: 'Armenia' },
  ANG: { countryCode: 'CW', countryName: 'Curaçao' },
  AOA: { countryCode: 'AO', countryName: 'Angola' },
  ARS: { countryCode: 'AR', countryName: 'Argentina' },
  AUD: { countryCode: 'AU', countryName: 'Australia' },
  AWG: { countryCode: 'AW', countryName: 'Aruba' },
  AZN: { countryCode: 'AZ', countryName: 'Azerbaijan' },
  BAM: { countryCode: 'BA', countryName: 'Bosnia & Herzegovina' },
  BBD: { countryCode: 'BB', countryName: 'Barbados' },
  BDT: { countryCode: 'BD', countryName: 'Bangladesh' },
  BGN: { countryCode: 'BG', countryName: 'Bulgaria' },
  BHD: { countryCode: 'BH', countryName: 'Bahrain' },
  BIF: { countryCode: 'BI', countryName: 'Burundi' },
  BMD: { countryCode: 'BM', countryName: 'Bermuda' },
  BND: { countryCode: 'BN', countryName: 'Brunei' },
  BOB: { countryCode: 'BO', countryName: 'Bolivia' },
  BRL: { countryCode: 'BR', countryName: 'Brazil' },
  BSD: { countryCode: 'BS', countryName: 'Bahamas' },
  BTN: { countryCode: 'BT', countryName: 'Bhutan' },
  BWP: { countryCode: 'BW', countryName: 'Botswana' },
  BYN: { countryCode: 'BY', countryName: 'Belarus' },
  BZD: { countryCode: 'BZ', countryName: 'Belize' },
  CAD: { countryCode: 'CA', countryName: 'Canada' },
  CDF: { countryCode: 'CD', countryName: 'DR Congo' },
  CHF: { countryCode: 'CH', countryName: 'Switzerland' },
  CLP: { countryCode: 'CL', countryName: 'Chile' },
  CNY: { countryCode: 'CN', countryName: 'China' },
  COP: { countryCode: 'CO', countryName: 'Colombia' },
  CRC: { countryCode: 'CR', countryName: 'Costa Rica' },
  CUP: { countryCode: 'CU', countryName: 'Cuba' },
  CVE: { countryCode: 'CV', countryName: 'Cape Verde' },
  CZK: { countryCode: 'CZ', countryName: 'Czech Republic' },
  DJF: { countryCode: 'DJ', countryName: 'Djibouti' },
  DKK: { countryCode: 'DK', countryName: 'Denmark' },
  DOP: { countryCode: 'DO', countryName: 'Dominican Republic' },
  DZD: { countryCode: 'DZ', countryName: 'Algeria' },
  EGP: { countryCode: 'EG', countryName: 'Egypt' },
  ERN: { countryCode: 'ER', countryName: 'Eritrea' },
  ETB: { countryCode: 'ET', countryName: 'Ethiopia' },
  EUR: { countryCode: 'EU', countryName: 'European Union' },
  FJD: { countryCode: 'FJ', countryName: 'Fiji' },
  FKP: { countryCode: 'FK', countryName: 'Falkland Islands' },
  FOK: { countryCode: 'FO', countryName: 'Faroe Islands' },
  GBP: { countryCode: 'GB', countryName: 'United Kingdom' },
  GEL: { countryCode: 'GE', countryName: 'Georgia' },
  GGP: { countryCode: 'GG', countryName: 'Guernsey' },
  GHS: { countryCode: 'GH', countryName: 'Ghana' },
  GIP: { countryCode: 'GI', countryName: 'Gibraltar' },
  GMD: { countryCode: 'GM', countryName: 'Gambia' },
  GNF: { countryCode: 'GN', countryName: 'Guinea' },
  GTQ: { countryCode: 'GT', countryName: 'Guatemala' },
  GYD: { countryCode: 'GY', countryName: 'Guyana' },
  HKD: { countryCode: 'HK', countryName: 'Hong Kong' },
  HNL: { countryCode: 'HN', countryName: 'Honduras' },
  HRK: { countryCode: 'HR', countryName: 'Croatia' },
  HTG: { countryCode: 'HT', countryName: 'Haiti' },
  HUF: { countryCode: 'HU', countryName: 'Hungary' },
  IDR: { countryCode: 'ID', countryName: 'Indonesia' },
  ILS: { countryCode: 'IL', countryName: 'Israel' },
  IMP: { countryCode: 'IM', countryName: 'Isle of Man' },
  INR: { countryCode: 'IN', countryName: 'India' },
  IQD: { countryCode: 'IQ', countryName: 'Iraq' },
  IRR: { countryCode: 'IR', countryName: 'Iran' },
  ISK: { countryCode: 'IS', countryName: 'Iceland' },
  JEP: { countryCode: 'JE', countryName: 'Jersey' },
  JMD: { countryCode: 'JM', countryName: 'Jamaica' },
  JOD: { countryCode: 'JO', countryName: 'Jordan' },
  JPY: { countryCode: 'JP', countryName: 'Japan' },
  KES: { countryCode: 'KE', countryName: 'Kenya' },
  KGS: { countryCode: 'KG', countryName: 'Kyrgyzstan' },
  KHR: { countryCode: 'KH', countryName: 'Cambodia' },
  KID: { countryCode: 'KI', countryName: 'Kiribati' },
  KMF: { countryCode: 'KM', countryName: 'Comoros' },
  KRW: { countryCode: 'KR', countryName: 'South Korea' },
  KWD: { countryCode: 'KW', countryName: 'Kuwait' },
  KYD: { countryCode: 'KY', countryName: 'Cayman Islands' },
  KZT: { countryCode: 'KZ', countryName: 'Kazakhstan' },
  LAK: { countryCode: 'LA', countryName: 'Laos' },
  LBP: { countryCode: 'LB', countryName: 'Lebanon' },
  LKR: { countryCode: 'LK', countryName: 'Sri Lanka' },
  LRD: { countryCode: 'LR', countryName: 'Liberia' },
  LSL: { countryCode: 'LS', countryName: 'Lesotho' },
  LYD: { countryCode: 'LY', countryName: 'Libya' },
  MAD: { countryCode: 'MA', countryName: 'Morocco' },
  MDL: { countryCode: 'MD', countryName: 'Moldova' },
  MGA: { countryCode: 'MG', countryName: 'Madagascar' },
  MKD: { countryCode: 'MK', countryName: 'North Macedonia' },
  MMK: { countryCode: 'MM', countryName: 'Myanmar' },
  MNT: { countryCode: 'MN', countryName: 'Mongolia' },
  MOP: { countryCode: 'MO', countryName: 'Macau' },
  MRU: { countryCode: 'MR', countryName: 'Mauritania' },
  MUR: { countryCode: 'MU', countryName: 'Mauritius' },
  MVR: { countryCode: 'MV', countryName: 'Maldives' },
  MWK: { countryCode: 'MW', countryName: 'Malawi' },
  MXN: { countryCode: 'MX', countryName: 'Mexico' },
  MYR: { countryCode: 'MY', countryName: 'Malaysia' },
  MZN: { countryCode: 'MZ', countryName: 'Mozambique' },
  NAD: { countryCode: 'NA', countryName: 'Namibia' },
  NGN: { countryCode: 'NG', countryName: 'Nigeria' },
  NIO: { countryCode: 'NI', countryName: 'Nicaragua' },
  NOK: { countryCode: 'NO', countryName: 'Norway' },
  NPR: { countryCode: 'NP', countryName: 'Nepal' },
  NZD: { countryCode: 'NZ', countryName: 'New Zealand' },
  OMR: { countryCode: 'OM', countryName: 'Oman' },
  PAB: { countryCode: 'PA', countryName: 'Panama' },
  PEN: { countryCode: 'PE', countryName: 'Peru' },
  PGK: { countryCode: 'PG', countryName: 'Papua New Guinea' },
  PHP: { countryCode: 'PH', countryName: 'Philippines' },
  PKR: { countryCode: 'PK', countryName: 'Pakistan' },
  PLN: { countryCode: 'PL', countryName: 'Poland' },
  PYG: { countryCode: 'PY', countryName: 'Paraguay' },
  QAR: { countryCode: 'QA', countryName: 'Qatar' },
  RON: { countryCode: 'RO', countryName: 'Romania' },
  RSD: { countryCode: 'RS', countryName: 'Serbia' },
  RUB: { countryCode: 'RU', countryName: 'Russia' },
  RWF: { countryCode: 'RW', countryName: 'Rwanda' },
  SAR: { countryCode: 'SA', countryName: 'Saudi Arabia' },
  SBD: { countryCode: 'SB', countryName: 'Solomon Islands' },
  SCR: { countryCode: 'SC', countryName: 'Seychelles' },
  SDG: { countryCode: 'SD', countryName: 'Sudan' },
  SEK: { countryCode: 'SE', countryName: 'Sweden' },
  SGD: { countryCode: 'SG', countryName: 'Singapore' },
  SHP: { countryCode: 'SH', countryName: 'St Helena' },
  SLL: { countryCode: 'SL', countryName: 'Sierra Leone' },
  SOS: { countryCode: 'SO', countryName: 'Somalia' },
  SPL: { countryCode: 'SPL', countryName: 'Seborga' },
  SRD: { countryCode: 'SR', countryName: 'Suriname' },
  STN: { countryCode: 'ST', countryName: 'São Tomé & Príncipe' },
  SVC: { countryCode: 'SV', countryName: 'El Salvador' },
  SYP: { countryCode: 'SY', countryName: 'Syria' },
  SZL: { countryCode: 'SZ', countryName: 'Eswatini' },
  THB: { countryCode: 'TH', countryName: 'Thailand' },
  TJS: { countryCode: 'TJ', countryName: 'Tajikistan' },
  TMT: { countryCode: 'TM', countryName: 'Turkmenistan' },
  TND: { countryCode: 'TN', countryName: 'Tunisia' },
  TOP: { countryCode: 'TO', countryName: 'Tonga' },
  TRY: { countryCode: 'TR', countryName: 'Turkey' },
  TTD: { countryCode: 'TT', countryName: 'Trinidad & Tobago' },
  TVD: { countryCode: 'TV', countryName: 'Tuvalu' },
  TWD: { countryCode: 'TW', countryName: 'Taiwan' },
  TZS: { countryCode: 'TZ', countryName: 'Tanzania' },
  UAH: { countryCode: 'UA', countryName: 'Ukraine' },
  UGX: { countryCode: 'UG', countryName: 'Uganda' },
  USD: { countryCode: 'US', countryName: 'United States' },
  UYU: { countryCode: 'UY', countryName: 'Uruguay' },
  UZS: { countryCode: 'UZ', countryName: 'Uzbekistan' },
  VES: { countryCode: 'VE', countryName: 'Venezuela' },
  VND: { countryCode: 'VN', countryName: 'Vietnam' },
  VUV: { countryCode: 'VU', countryName: 'Vanuatu' },
  WST: { countryCode: 'WS', countryName: 'Samoa' },
  XAF: { countryCode: 'CM', countryName: 'Central Africa (CFA)' },
  XCD: { countryCode: 'AG', countryName: 'East Caribbean' },
  XDR: { countryCode: 'IMF', countryName: 'IMF SDR' },
  XOF: { countryCode: 'CI', countryName: 'West Africa (CFA)' },
  XPF: { countryCode: 'PF', countryName: 'French Polynesia' },
  YER: { countryCode: 'YE', countryName: 'Yemen' },
  ZAR: { countryCode: 'ZA', countryName: 'South Africa' },
  ZMW: { countryCode: 'ZM', countryName: 'Zambia' },
  ZWL: { countryCode: 'ZW', countryName: 'Zimbabwe' },
};

/**
 * Common currency symbols, names, and country data for display
 * Full list fetched from Frankfurter API, but we provide a fallback
 * in case the API is unavailable.
 */
const FALLBACK_CURRENCIES: CurrencyInfo[] = [
  // East African (defaults)
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh', countryCode: 'KE', countryName: 'Kenya' },
  { code: 'UGX', name: 'Ugandan Shilling', symbol: 'USh', countryCode: 'UG', countryName: 'Uganda' },
  { code: 'TZS', name: 'Tanzanian Shilling', symbol: 'TSh', countryCode: 'TZ', countryName: 'Tanzania' },
  { code: 'RWF', name: 'Rwandan Franc', symbol: 'FRw', countryCode: 'RW', countryName: 'Rwanda' },
  { code: 'BIF', name: 'Burundian Franc', symbol: 'FBu', countryCode: 'BI', countryName: 'Burundi' },
  { code: 'ETB', name: 'Ethiopian Birr', symbol: 'Br', countryCode: 'ET', countryName: 'Ethiopia' },
  { code: 'SOS', name: 'Somali Shilling', symbol: 'S', countryCode: 'SO', countryName: 'Somalia' },
  { code: 'DJF', name: 'Djiboutian Franc', symbol: 'Fdj', countryCode: 'DJ', countryName: 'Djibouti' },
  // West African
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', countryCode: 'NG', countryName: 'Nigeria' },
  { code: 'GHS', name: 'Ghanaian Cedi', symbol: '₵', countryCode: 'GH', countryName: 'Ghana' },
  { code: 'XOF', name: 'West African CFA Franc', symbol: 'CFA', countryCode: 'CI', countryName: 'West Africa (CFA)' },
  { code: 'GMD', name: 'Gambian Dalasi', symbol: 'D', countryCode: 'GM', countryName: 'Gambia' },
  { code: 'SLL', name: 'Sierra Leonean Leone', symbol: 'Le', countryCode: 'SL', countryName: 'Sierra Leone' },
  { code: 'LRD', name: 'Liberian Dollar', symbol: 'L$', countryCode: 'LR', countryName: 'Liberia' },
  // Southern African
  { code: 'ZAR', name: 'South African Rand', symbol: 'R', countryCode: 'ZA', countryName: 'South Africa' },
  { code: 'NAD', name: 'Namibian Dollar', symbol: 'N$', countryCode: 'NA', countryName: 'Namibia' },
  { code: 'BWP', name: 'Botswana Pula', symbol: 'P', countryCode: 'BW', countryName: 'Botswana' },
  { code: 'ZMW', name: 'Zambian Kwacha', symbol: 'ZK', countryCode: 'ZM', countryName: 'Zambia' },
  { code: 'MWK', name: 'Malawian Kwacha', symbol: 'MK', countryCode: 'MW', countryName: 'Malawi' },
  { code: 'MZN', name: 'Mozambican Metical', symbol: 'MT', countryCode: 'MZ', countryName: 'Mozambique' },
  { code: 'ZWL', name: 'Zimbabwean Dollar', symbol: 'Z$', countryCode: 'ZW', countryName: 'Zimbabwe' },
  { code: 'SZL', name: 'Eswatini Lilangeni', symbol: 'E', countryCode: 'SZ', countryName: 'Eswatini' },
  { code: 'LSL', name: 'Lesotho Loti', symbol: 'L', countryCode: 'LS', countryName: 'Lesotho' },
  { code: 'AOA', name: 'Angolan Kwanza', symbol: 'Kz', countryCode: 'AO', countryName: 'Angola' },
  { code: 'CDF', name: 'Congolese Franc', symbol: 'FC', countryCode: 'CD', countryName: 'DR Congo' },
  // North African & Middle Eastern
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED', countryCode: 'AE', countryName: 'United Arab Emirates' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR', countryCode: 'SA', countryName: 'Saudi Arabia' },
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'EGP', countryCode: 'EG', countryName: 'Egypt' },
  { code: 'MAD', name: 'Moroccan Dirham', symbol: 'MAD', countryCode: 'MA', countryName: 'Morocco' },
  { code: 'TND', name: 'Tunisian Dinar', symbol: 'TND', countryCode: 'TN', countryName: 'Tunisia' },
  { code: 'DZD', name: 'Algerian Dinar', symbol: 'DZD', countryCode: 'DZ', countryName: 'Algeria' },
  { code: 'LYD', name: 'Libyan Dinar', symbol: 'LYD', countryCode: 'LY', countryName: 'Libya' },
  { code: 'SDG', name: 'Sudanese Pound', symbol: 'SDG', countryCode: 'SD', countryName: 'Sudan' },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'QAR', countryCode: 'QA', countryName: 'Qatar' },
  { code: 'OMR', name: 'Omani Rial', symbol: 'OMR', countryCode: 'OM', countryName: 'Oman' },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KWD', countryCode: 'KW', countryName: 'Kuwait' },
  { code: 'BHD', name: 'Bahraini Dinar', symbol: 'BHD', countryCode: 'BH', countryName: 'Bahrain' },
  { code: 'JOD', name: 'Jordanian Dinar', symbol: 'JOD', countryCode: 'JO', countryName: 'Jordan' },
  { code: 'IQD', name: 'Iraqi Dinar', symbol: 'IQD', countryCode: 'IQ', countryName: 'Iraq' },
  { code: 'ILS', name: 'Israeli Shekel', symbol: 'ILS', countryCode: 'IL', countryName: 'Israel' },
  { code: 'TRY', name: 'Turkish Lira', symbol: 'TRY', countryCode: 'TR', countryName: 'Turkey' },
  { code: 'IRR', name: 'Iranian Rial', symbol: 'IRR', countryCode: 'IR', countryName: 'Iran' },
  // Major Global
  { code: 'USD', name: 'US Dollar', symbol: '$', countryCode: 'US', countryName: 'United States' },
  { code: 'EUR', name: 'Euro', symbol: '€', countryCode: 'EU', countryName: 'European Union' },
  { code: 'GBP', name: 'British Pound', symbol: '£', countryCode: 'GB', countryName: 'United Kingdom' },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', countryCode: 'IN', countryName: 'India' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', countryCode: 'JP', countryName: 'Japan' },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', countryCode: 'CN', countryName: 'China' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'Fr', countryCode: 'CH', countryName: 'Switzerland' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', countryCode: 'AU', countryName: 'Australia' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$', countryCode: 'CA', countryName: 'Canada' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', countryCode: 'SG', countryName: 'Singapore' },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', countryCode: 'HK', countryName: 'Hong Kong' },
  // South & Southeast Asian
  { code: 'PKR', name: 'Pakistani Rupee', symbol: '₨', countryCode: 'PK', countryName: 'Pakistan' },
  { code: 'BDT', name: 'Bangladeshi Taka', symbol: '৳', countryCode: 'BD', countryName: 'Bangladesh' },
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'Rs', countryCode: 'LK', countryName: 'Sri Lanka' },
  { code: 'NPR', name: 'Nepalese Rupee', symbol: '₨', countryCode: 'NP', countryName: 'Nepal' },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', countryCode: 'MY', countryName: 'Malaysia' },
  { code: 'THB', name: 'Thai Baht', symbol: '฿', countryCode: 'TH', countryName: 'Thailand' },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', countryCode: 'ID', countryName: 'Indonesia' },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱', countryCode: 'PH', countryName: 'Philippines' },
  { code: 'VND', name: 'Vietnamese Dong', symbol: '₫', countryCode: 'VN', countryName: 'Vietnam' },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩', countryCode: 'KR', countryName: 'South Korea' },
  { code: 'TWD', name: 'Taiwan Dollar', symbol: 'NT$', countryCode: 'TW', countryName: 'Taiwan' },
  { code: 'KHR', name: 'Cambodian Riel', symbol: '៛', countryCode: 'KH', countryName: 'Cambodia' },
  { code: 'MMK', name: 'Myanmar Kyat', symbol: 'K', countryCode: 'MM', countryName: 'Myanmar' },
  { code: 'MNT', name: 'Mongolian Tugrik', symbol: '₮', countryCode: 'MN', countryName: 'Mongolia' },
  { code: 'MVR', name: 'Maldivian Rufiyaa', symbol: 'Rf', countryCode: 'MV', countryName: 'Maldives' },
  { code: 'LAK', name: 'Laotian Kip', symbol: '₭', countryCode: 'LA', countryName: 'Laos' },
  { code: 'MOP', name: 'Macanese Pataca', symbol: 'MOP$', countryCode: 'MO', countryName: 'Macau' },
  // European & Other
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr', countryCode: 'SE', countryName: 'Sweden' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr', countryCode: 'NO', countryName: 'Norway' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr', countryCode: 'DK', countryName: 'Denmark' },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'zł', countryCode: 'PL', countryName: 'Poland' },
  { code: 'CZK', name: 'Czech Koruna', symbol: 'Kč', countryCode: 'CZ', countryName: 'Czech Republic' },
  { code: 'HUF', name: 'Hungarian Forint', symbol: 'Ft', countryCode: 'HU', countryName: 'Hungary' },
  { code: 'RON', name: 'Romanian Leu', symbol: 'lei', countryCode: 'RO', countryName: 'Romania' },
  { code: 'BGN', name: 'Bulgarian Lev', symbol: 'лв', countryCode: 'BG', countryName: 'Bulgaria' },
  { code: 'UAH', name: 'Ukrainian Hryvnia', symbol: '₴', countryCode: 'UA', countryName: 'Ukraine' },
  { code: 'RUB', name: 'Russian Ruble', symbol: '₽', countryCode: 'RU', countryName: 'Russia' },
  { code: 'HRK', name: 'Croatian Kuna', symbol: 'kn', countryCode: 'HR', countryName: 'Croatia' },
  { code: 'RSD', name: 'Serbian Dinar', symbol: 'дин', countryCode: 'RS', countryName: 'Serbia' },
  // Americas
  { code: 'MXN', name: 'Mexican Peso', symbol: 'Mex$', countryCode: 'MX', countryName: 'Mexico' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', countryCode: 'BR', countryName: 'Brazil' },
  { code: 'ARS', name: 'Argentine Peso', symbol: 'AR$', countryCode: 'AR', countryName: 'Argentina' },
  { code: 'CLP', name: 'Chilean Peso', symbol: 'CLP$', countryCode: 'CL', countryName: 'Chile' },
  { code: 'COP', name: 'Colombian Peso', symbol: 'COL$', countryCode: 'CO', countryName: 'Colombia' },
  { code: 'PEN', name: 'Peruvian Sol', symbol: 'S/', countryCode: 'PE', countryName: 'Peru' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', countryCode: 'NZ', countryName: 'New Zealand' },
  { code: 'XAF', name: 'Central African CFA Franc', symbol: 'FCFA', countryCode: 'CM', countryName: 'Central Africa (CFA)' },
];

const BACKEND_RATES_URL = `${API_BASE}/exchange-rates`;

// ─── Context (for sharing rates across app without re-fetching) ─

interface CurrencyContextValue {
  currencies: CurrencyInfo[];
  rates: CurrencyRates | null;
  loading: boolean;
  error: string | null;
  convert: (amount: number, from: string, to: string, docContext?: DocumentConversionContext) => number;
  getExchangeRate: (from: string, to: string, docContext?: DocumentConversionContext) => {
    rate: number;
    source: 'manual' | 'xe.com' | 'live' | 'fallback';
  };
  formatAmount: (amount: number, currency: string) => string;
  getSymbol: (code: string) => string;
  refresh: (forceRefresh?: boolean) => Promise<void>;
  /** Default currency for the current company (from CompanyProfile). Falls back to 'KES'. */
  companyDefaultCurrency: string;
  /** Update the company default currency in real-time (triggers re-render of all consumers). */
  setCompanyDefaultCurrency: (currency: string) => void;
  /** Active exchange rate mode: AUTO (XE.com) or MANUAL (per-document overrides). */
  exchangeRateMode: ExchangeRateMode;
  setExchangeRateMode: (mode: ExchangeRateMode) => void;
  rateSource: string | null;
  xeConfigured: boolean;
  xeError: string | null;
  xeLastSyncedAt: string | null;
  manualDocumentRates: DocumentExchangeRateRecord[];
  refreshManualRates: () => Promise<void>;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

function getSymbol(code: string): string {
  const found = FALLBACK_CURRENCIES.find((c) => c.code === code);
  return found?.symbol || code.slice(0, 2);
}

const LOCALE_BY_CURRENCY: Record<string, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  EUR: 'en-US',
  GBP: 'en-GB',
  JPY: 'ja-JP',
  CNY: 'en-US',
  AUD: 'en-AU',
  CAD: 'en-CA',
  CHF: 'en-US',
  SGD: 'en-SG',
  HKD: 'en-HK',
  AED: 'en-US',
  SAR: 'en-US',
  MYR: 'en-US',
  THB: 'en-US',
  KRW: 'en-US',
  KES: 'en-KE',
  UGX: 'en-UG',
  TZS: 'en-TZ',
  RWF: 'en-RW',
  BIF: 'en-US',
  ETB: 'en-US',
  SOS: 'en-US',
  DJF: 'en-US',
  NGN: 'en-NG',
  GHS: 'en-GH',
  GMD: 'en-US',
  SLL: 'en-US',
  LRD: 'en-US',
  ZAR: 'en-ZA',
  NAD: 'en-US',
  BWP: 'en-US',
  ZMW: 'en-US',
  MWK: 'en-US',
  MZN: 'en-US',
  ZWL: 'en-US',
  SZL: 'en-US',
  LSL: 'en-US',
  AOA: 'en-US',
  CDF: 'en-US',
  XOF: 'en-US',
  XAF: 'en-US',
  EGP: 'en-US',
  MAD: 'en-US',
  TND: 'en-US',
  DZD: 'en-US',
  LYD: 'en-US',
  SDG: 'en-US',
  QAR: 'en-US',
  OMR: 'en-US',
  KWD: 'en-US',
  BHD: 'en-US',
  JOD: 'en-US',
  IQD: 'en-US',
  ILS: 'en-US',
  TRY: 'en-US',
  IRR: 'en-US',
  PKR: 'en-PK',
  BDT: 'en-US',
  LKR: 'en-US',
  NPR: 'en-US',
  IDR: 'en-US',
  PHP: 'en-PH',
  VND: 'en-US',
  TWD: 'en-US',
  KHR: 'en-US',
  MMK: 'en-US',
  MNT: 'en-US',
  MVR: 'en-US',
  LAK: 'en-US',
  MOP: 'en-US',
  SEK: 'en-US',
  NOK: 'en-US',
  DKK: 'en-US',
  PLN: 'en-US',
  CZK: 'en-US',
  HUF: 'en-US',
  RON: 'en-US',
  BGN: 'en-US',
  UAH: 'en-US',
  HRK: 'en-US',
  RSD: 'en-US',
  BRL: 'en-US',
  MXN: 'en-US',
  ARS: 'en-US',
  CLP: 'en-US',
  COP: 'en-US',
  PEN: 'en-US',
  NZD: 'en-NZ',
};

function formatAmount(amount: any, currency?: any): string {
  const safeNum = typeof amount === 'number' && !isNaN(amount) ? amount : (Number(amount) || 0);
  const fallbackCurr = typeof window !== 'undefined'
    ? (localStorage.getItem('company_default_currency') || DEFAULT_CURRENCY)
    : DEFAULT_CURRENCY;
  const safeCurr = typeof currency === 'string' && currency ? currency.toUpperCase().trim() : fallbackCurr;
  try {
    const locale = LOCALE_BY_CURRENCY[safeCurr] || 'en-US';
    const formatted = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: safeCurr,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(safeNum);

    // If formatted string contains Arabic or other RTL script, format cleanly in English
    if (/[\u0600-\u06FF\u0750-\u077F]/.test(formatted)) {
      const sym = getSymbol(safeCurr) || safeCurr;
      const numStr = safeNum.toLocaleString('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      });
      return `${sym} ${numStr}`;
    }

    return formatted;
  } catch {
    const sym = getSymbol(safeCurr);
    return `${sym} ${safeNum.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  }
}

const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1,
  KES: 130.0,
  INR: 86.5,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.67,
  SAR: 3.75,
  UGX: 3750.0,
  TZS: 2600.0,
  RWF: 1350.0,
  NGN: 1500.0,
  GHS: 15.5,
  ZAR: 18.2,
  CAD: 1.38,
  AUD: 1.52,
  SGD: 1.34,
  JPY: 150.0,
  CNY: 7.25,
  CHF: 0.90,
  QAR: 3.64,
  KWD: 0.31,
  BHD: 0.38,
  OMR: 0.38,
  EGP: 48.5,
};

function getRateToUSD(currency: string, rates: CurrencyRates | null): number | undefined {
  if (!currency) return undefined;
  if (currency === 'USD') return 1;
  if (rates?.rates) {
    if (rates.base === 'USD' && rates.rates[currency]) {
      return rates.rates[currency];
    }
    if (rates.base && rates.rates[currency] && rates.rates['USD']) {
      return rates.rates[currency] / rates.rates['USD'];
    }
  }
  return FALLBACK_USD_RATES[currency];
}

function convertAmount(amount: number, from: string, to: string, rates: CurrencyRates | null): number {
  if (!amount || isNaN(amount) || from === to) return amount;
  const fromUsdRate = getRateToUSD(from, rates);
  const toUsdRate = getRateToUSD(to, rates);
  if (fromUsdRate && toUsdRate) {
    return (amount / fromUsdRate) * toUsdRate;
  }
  return amount;
}

// ─── Provider ───────────────────────────────────────────────

interface CurrencyProviderProps {
  children: ReactNode;
}

export function CurrencyProvider({ children }: CurrencyProviderProps) {
  const [currencies] = useState<CurrencyInfo[]>(FALLBACK_CURRENCIES);
  const [rates, setRates] = useState<CurrencyRates | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exchangeRateMode, setExchangeRateModeState] = useState<ExchangeRateMode>('AUTO');
  const [rateSource, setRateSource] = useState<string | null>(null);
  const [xeConfigured, setXeConfigured] = useState<boolean>(false);
  const [xeError, setXeError] = useState<string | null>(null);
  const [xeLastSyncedAt, setXeLastSyncedAt] = useState<string | null>(null);
  const [manualDocumentRates, setManualDocumentRates] = useState<DocumentExchangeRateRecord[]>([]);
  const [companyDefaultCurrency, setCompanyDefaultCurrencyState] = useState<string>(DEFAULT_CURRENCY);

  const setExchangeRateMode = useCallback((mode: ExchangeRateMode) => {
    setExchangeRateModeState(mode);
  }, []);

  const setCompanyDefaultCurrency = useCallback((currency: string) => {
    if (currency) {
      setCompanyDefaultCurrencyState(currency);
    }
  }, []);

  // Fetch the company default currency & manual rate overrides when authenticated
  const { user, isAuthenticated } = useAuth();

  const refreshManualRates = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const data = await exchangeRateService.getSavedManualRates();
      if (data?.mode === 'AUTO' || data?.mode === 'MANUAL') {
        setExchangeRateMode(data.mode);
      }
      if (data?.defaultCurrency) {
        setCompanyDefaultCurrency(data.defaultCurrency);
      }
      if (Array.isArray(data?.rates)) {
        setManualDocumentRates(data.rates);
      }
    } catch {
      // Non-blocking: keep existing state
    }
  }, [isAuthenticated, setExchangeRateMode, setCompanyDefaultCurrency]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    (async () => {
      try {
        const { companySettingsService } = await import('../../services/companySettingsService');
        const currency = await companySettingsService.getDefaultCurrency();
        if (!cancelled && currency) {
          setCompanyDefaultCurrency(currency);
        }
      } catch {
        // Keep default if fetch fails
      }
    })();
    refreshManualRates();
    return () => { cancelled = true; };
  }, [user?.id, isAuthenticated, setCompanyDefaultCurrency, refreshManualRates]);

  /** Fetch with timeout using AbortController */
  const fetchWithTimeout = (url: string, init: RequestInit = {}, timeoutMs = 6000): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
  };

  /** Parse Frankfurter-style API response */
  const parseFrankfurterRates = (raw: any): CurrencyRates | null => {
    if (raw?.rates) {
      return {
        base: raw.base || raw.base_code || 'USD',
        date: raw.date || raw.time_last_update_utc || new Date().toISOString(),
        rates: raw.rates,
      };
    }
    return null;
  };

  const fetchRates = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(null);

    const sources = [
      { url: `${BACKEND_RATES_URL}${forceRefresh ? '?refresh=true' : ''}`, name: 'backend' },
      { url: 'https://open.er-api.com/v6/latest/USD', name: 'open.er-api.com' },
      { url: 'https://api.frankfurter.dev/v1/latest?base=USD', name: 'frankfurter.dev' },
    ];

    let fetched = false;
    for (const source of sources) {
      try {
        const init: RequestInit =
          source.name === 'backend'
            ? { headers: authHeaders(undefined, '/exchange-rates'), cache: 'no-store' }
            : {};
        const res = await fetchWithTimeout(source.url, init);
        if (!res.ok) continue;

        if (source.name === 'backend') {
          const body = await res.json();
          if (body?.data) {
            const d = body.data as CurrencyRates;
            setRates(d);
            setRateSource(d.source || 'xe.com');
            setXeConfigured(Boolean(d.xeConfigured));
            setXeError(d.xeError || null);
            setXeLastSyncedAt(d.xeLastSyncedAt || null);
            if (d.mode === 'AUTO' || d.mode === 'MANUAL') {
              setExchangeRateMode(d.mode);
            }
            fetched = true;
            break;
          }
        } else {
          const raw = await res.json();
          const parsed = parseFrankfurterRates(raw);
          if (parsed) {
            setRates(parsed);
            setRateSource(source.name);
            fetched = true;
            break;
          }
        }
      } catch {
        continue; // Try next source
      }
    }

    if (!fetched) {
      setRates(null);
      setRateSource('fallback');
      setError('Could not fetch live rates. Using defaults.');
    }
    setLoading(false);
  }, [setExchangeRateMode]);

  useEffect(() => {
    fetchRates();
  }, [fetchRates]);

  // Real-time sync across all open Employee & Vendor sessions (tabs, browsers, devices)
  useEffect(() => {
    if (!isAuthenticated) return;
    const unsubscribe = sseClient.on('currency_settings_updated', (raw) => {
      const data = raw as { exchangeRateMode?: string; defaultCurrency?: string } | null;
      if (data?.exchangeRateMode === 'AUTO' || data?.exchangeRateMode === 'MANUAL') {
        setExchangeRateMode(data.exchangeRateMode);
      }
      if (data?.defaultCurrency) {
        setCompanyDefaultCurrency(data.defaultCurrency);
      }
      invalidateApiCache('/exchange-rates');
      invalidateApiCache('/company-settings');
      void refreshManualRates();
      void fetchRates(true);
    });
    return unsubscribe;
  }, [isAuthenticated, setExchangeRateMode, setCompanyDefaultCurrency, refreshManualRates, fetchRates]);

  const findManualRateInList = useCallback(
    (list: DocumentExchangeRateRecord[], f: string, t: string): number | null => {
      const valid = list.filter((r) => r.exchangeRate > 0);
      // Prefer document-type-level defaults (!documentId) before document-specific overrides
      const ordered = [
        ...valid.filter((r) => !r.documentId),
        ...valid.filter((r) => Boolean(r.documentId)),
      ];

      for (const rec of ordered) {
        const mFrom = rec.fromCurrency.trim().toUpperCase();
        const mTo = rec.toCurrency.trim().toUpperCase();
        if (mFrom === f && mTo === t) return rec.exchangeRate;
        if (mFrom === t && mTo === f) {
          return Math.round((1 / rec.exchangeRate) * 1000000) / 1000000;
        }
      }

      // Cross-rate via common target currency (e.g. USD -> KES & EUR -> KES => USD -> EUR)
      const toTarget = new Map<string, { target: string; rate: number }>();
      for (const rec of ordered) {
        const key = rec.fromCurrency.trim().toUpperCase();
        if (!toTarget.has(key)) {
          toTarget.set(key, {
            target: rec.toCurrency.trim().toUpperCase(),
            rate: rec.exchangeRate,
          });
        }
      }
      const fromEntry = toTarget.get(f);
      const toEntry = toTarget.get(t);
      if (fromEntry && toEntry && fromEntry.target === toEntry.target && toEntry.rate > 0) {
        return Math.round((fromEntry.rate / toEntry.rate) * 1000000) / 1000000;
      }

      return null;
    },
    []
  );

  const getExchangeRate = useCallback(
    (
      from: string,
      to: string,
      docContext?: DocumentConversionContext
    ): { rate: number; source: 'manual' | 'xe.com' | 'live' | 'fallback' } => {
      const f = (from || '').trim().toUpperCase();
      const t = (to || '').trim().toUpperCase();
      if (!f || !t || f === t) {
        return { rate: 1, source: exchangeRateMode === 'MANUAL' ? 'manual' : 'xe.com' };
      }

      if (exchangeRateMode === 'MANUAL') {
        if (docContext?.documentType) {
          const docType = docContext.documentType.trim().toUpperCase();
          const typeRates = manualDocumentRates.filter((r) => r.documentType === docType && r.exchangeRate > 0);

          // 1. Specific document override if documentId is provided
          if (docContext.documentId) {
            const docId = docContext.documentId.trim();
            const exactDoc = typeRates.find((r) => r.documentId === docId);
            if (exactDoc) {
              const mFrom = exactDoc.fromCurrency.trim().toUpperCase();
              const mTo = exactDoc.toCurrency.trim().toUpperCase();
              if (mFrom === f && mTo === t) return { rate: exactDoc.exchangeRate, source: 'manual' };
              if (mFrom === t && mTo === f) {
                return { rate: Math.round((1 / exactDoc.exchangeRate) * 1000000) / 1000000, source: 'manual' };
              }
            }
          }

          // 2. Document-type-level manual rate (or cross-rate within this documentType)
          const typeMatch = findManualRateInList(typeRates, f, t);
          if (typeMatch !== null) {
            return { rate: typeMatch, source: 'manual' };
          }
        }

        // 3. Fallback across all saved manual rates (for generic convert() calls or unconfigured docTypes)
        const globalManualMatch = findManualRateInList(manualDocumentRates, f, t);
        if (globalManualMatch !== null) {
          return { rate: globalManualMatch, source: 'manual' };
        }
      }

      const fromUsdRate = getRateToUSD(f, rates);
      const toUsdRate = getRateToUSD(t, rates);
      if (fromUsdRate && toUsdRate) {
        const rate = toUsdRate / fromUsdRate;
        const src =
          rateSource === 'xe.com'
            ? 'xe.com'
            : rates?.rates
              ? 'live'
              : 'fallback';
        return { rate, source: src };
      }
      return { rate: 1, source: 'fallback' };
    },
    [exchangeRateMode, manualDocumentRates, rates, rateSource, findManualRateInList]
  );

  const convert = useCallback(
    (amount: number, from: string, to: string, docContext?: DocumentConversionContext) => {
      if (!amount || isNaN(amount) || from === to) return amount;
      const { rate } = getExchangeRate(from, to, docContext);
      return amount * rate;
    },
    [getExchangeRate]
  );

  const ctxValue = useMemo<CurrencyContextValue>(
    () => ({
      currencies,
      rates,
      loading,
      error,
      convert,
      getExchangeRate,
      formatAmount: (amount, currency) => formatAmount(amount, currency || companyDefaultCurrency),
      getSymbol,
      refresh: fetchRates,
      companyDefaultCurrency,
      setCompanyDefaultCurrency,
      exchangeRateMode,
      setExchangeRateMode,
      rateSource,
      xeConfigured,
      xeError,
      xeLastSyncedAt,
      manualDocumentRates,
      refreshManualRates,
    }),
    [
      currencies,
      rates,
      loading,
      error,
      convert,
      getExchangeRate,
      fetchRates,
      companyDefaultCurrency,
      setCompanyDefaultCurrency,
      exchangeRateMode,
      setExchangeRateMode,
      rateSource,
      xeConfigured,
      xeError,
      xeLastSyncedAt,
      manualDocumentRates,
      refreshManualRates,
    ]
  );

  return <CurrencyContext.Provider value={ctxValue}>{children}</CurrencyContext.Provider>;
}

// ─── Hook ───────────────────────────────────────────────────

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error('useCurrency must be used within a CurrencyProvider');
  return ctx;
}

// ─── Searchable Currency Selector Component ─────────────────

interface CurrencySelectorProps {
  id?: string;
  value: string;
  onChange: (code: string) => void;
  label?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  style?: React.CSSProperties;
  showRefresh?: boolean;
  zIndex?: number;
}

export function CurrencySelector({
  id,
  value,
  onChange,
  label,
  disabled = false,
  size = 'md',
  className = '',
  style,
  showRefresh = false,
  zIndex = 999999,
}: CurrencySelectorProps) {
  const { currencies, loading, refresh } = useCurrency();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [dropdownWidth, setDropdownWidth] = useState<number | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selected = currencies.find((c) => c.code === value);

  // Focus input when opening
  useEffect(() => {
    if (open && inputRef.current) {
      inputRef.current.focus();
    }
  }, [open]);

  // Filter currencies by search query
  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return currencies;
    return currencies.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.countryName && c.countryName.toLowerCase().includes(q))
    );
  }, [currencies, search]);

  const handleSelect = (code: string) => {
    onChange(code);
    setOpen(false);
    setSearch('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setSearch('');
    }
    if (e.key === 'Enter' && filtered.length > 0) {
      handleSelect(filtered[0].code);
    }
  };

  return (
    <div className={`cur-selector cur-selector--${size} ${className}`} style={style}>
      {label && <label htmlFor={id} className="cur-selector__label">{label}</label>}
      <div className="cur-selector__trigger-row">
        {/* Trigger Button */}
        <button
          ref={triggerRef}
          id={id}
          aria-expanded={open}
          type="button"
          className={`cur-selector__trigger ${open ? 'cur-selector__trigger--open' : ''}`}
          onClick={() => {
            if (!disabled) {
              // Measure the trigger button width so the dropdown matches
              // the trigger width exactly — no min-width forcing 300px.
              if (!open && triggerRef.current) {
                setDropdownWidth(triggerRef.current.offsetWidth);
              }
              setOpen(!open);
              setSearch('');
            }
          }}
          disabled={disabled}
        >
          <Globe size={size === 'sm' ? 13 : 15} className="cur-selector__trigger-icon" />
          {selected && (
            <span className="cur-selector__selected">
              {selected.countryCode && (
                <span className="cur-selector__flag">{getFlagEmoji(selected.countryCode)}</span>
              )}
              <span className="cur-selector__selected-code">
                {selected.symbol} {selected.code}
              </span>
              <span className="cur-selector__selected-name">— {selected.countryName || selected.name}</span>
            </span>
          )}
          <span className="cur-selector__chevron-wrap">
            <ChevronDown size={size === 'sm' ? 12 : 14} className={`cur-selector__chevron ${open ? 'cur-selector__chevron--up' : ''}`} />
          </span>
        </button>
        {showRefresh && (
          <button
            type="button"
            className={`cur-selector__refresh ${loading ? 'cur-selector__refresh--spinning' : ''}`}
            onClick={() => refresh(true)}
            title="Refresh exchange rates"
            disabled={loading}
          >
            <RefreshCw size={size === 'sm' ? 11 : 13} />
          </button>
        )}
      </div>

      {/* FloatingMenu renders the dropdown via portal to document.body.
          The dropdown is positioned manually using getBoundingClientRect
          for reliable positioning without any flash. */}
      <FloatingMenu
        open={open}
        onClose={() => { setOpen(false); setSearch(''); }}
        anchorRef={triggerRef}
        className="cur-selector__dropdown"
        width={dropdownWidth}
        minWidth={260}
        offset={4}
        placement="bottom-start"
        preventFlip={true}
        animation="slide"
        zIndex={zIndex}
      >
        <div className="cur-selector__search">
          <Search size={14} className="cur-selector__search-icon" />
          <input
            ref={inputRef}
            type="text"
            className="cur-selector__search-input"
            placeholder="Search currency or country..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </div>
        {loading && (
          <div className="cur-selector__loading-hint">
            <RefreshCw size={12} className="cur-selector__loading-spin" />
            Loading rates...
          </div>
        )}
        <div className="cur-selector__options">
          {filtered.length === 0 ? (
            <div className="cur-selector__no-results">No currencies found</div>
          ) : (
            filtered.map((c) => {
              const isSelected = c.code === value;
              return (
                <button
                  key={c.code}
                  type="button"
                  className={`cur-selector__option ${isSelected ? 'cur-selector__option--selected' : ''}`}
                  onClick={() => handleSelect(c.code)}
                >
                  <span className="cur-selector__option-flag">
                    {c.countryCode ? getFlagEmoji(c.countryCode) : <Globe size={14} />}
                  </span>
                  <span className="cur-selector__option-info">
                    <span className="cur-selector__option-code">{c.code}</span>
                    <span className="cur-selector__option-symbol">{c.symbol}</span>
                    <span className="cur-selector__option-name">{c.countryName || c.name}</span>
                  </span>
                  {isSelected && <Check size={14} className="cur-selector__option-check" />}
                </button>
              );
            })
          )}
        </div>
      </FloatingMenu>
    </div>
  );
}

// ─── Converted Amount Display ───────────────────────────────

interface ConvertedAmountProps {
  amount: number;
  from: string;
  to: string;
  showDirection?: boolean;
  className?: string;
}

export function ConvertedAmount({
  amount,
  from,
  to,
  showDirection = true,
  className = '',
}: ConvertedAmountProps) {
  const { convert, formatAmount, loading } = useCurrency();
  const converted = convert(amount, from, to);

  if (from === to) return null;

  return (
    <span className={`cur-converted ${className}`}>
      {showDirection && (
        <span className="cur-converted__arrow">
          <Banknote size={11} />
        </span>
      )}
      {loading ? (
        <span className="cur-converted__loading">...</span>
      ) : (
        <span className="cur-converted__value" title={`${formatAmount(amount, from)} → ${formatAmount(converted, to)}`}>
          ~{formatAmount(converted, to)}
        </span>
      )}
    </span>
  );
}

// ─── Amount Input with Currency ─────────────────────────────

interface CurrencyAmountInputProps {
  amount: number | '';
  currency: string;
  onAmountChange: (val: number | '') => void;
  onCurrencyChange: (code: string) => void;
  placeholder?: string;
  min?: number;
  disabled?: boolean;
}

export function CurrencyAmountInput({
  amount,
  currency,
  onAmountChange,
  onCurrencyChange,
  placeholder = 'Amount',
  min = 0,
  disabled = false,
}: CurrencyAmountInputProps) {
  const { currencies } = useCurrency();
  const selected = currencies.find((c) => c.code === currency);
  const sym = selected?.symbol || getSymbol(currency);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && inputRef.current) inputRef.current.focus();
  }, [open]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return currencies;
    return currencies.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.countryName && c.countryName.toLowerCase().includes(q))
    );
  }, [currencies, search]);

  const handleSelect = (code: string) => {
    onCurrencyChange(code);
    setOpen(false);
    setSearch('');
  };

  return (
    <div className="cur-amount-input">
      <div ref={triggerRef} className="cur-amount-input__currency" onClick={() => !disabled && setOpen(!open)}>
        {selected?.countryCode ? (
          <span style={{ fontSize: 17, lineHeight: 1 }}>{getFlagEmoji(selected.countryCode)}</span>
        ) : (
          <Globe size={13} />
        )}
        <span className="cur-amount-input__cur-text">{currency}</span>
        <ChevronDown size={12} className={`cur-amount-input__chevron ${open ? 'cur-amount-input__chevron--up' : ''}`} />
      </div>
      <div className="cur-amount-input__amount">
        <span className="cur-amount-input__symbol">{sym}</span>
        <input
          type="number"
          min={min}
          placeholder={placeholder}
          value={amount}
          onChange={(e) => onAmountChange(e.target.value === '' ? '' : Math.max(min, Number(e.target.value)))}
          disabled={disabled}
        />
      </div>
      {/* Dropdown for currency picker — using FloatingMenu */}
      <FloatingMenu
        open={open}
        onClose={() => { setOpen(false); setSearch(''); }}
        anchorRef={triggerRef}
        className="cur-amount-input__dropdown"
        width={260}
        offset={4}
        placement="bottom-start"
        preventFlip={true}
        animation="slide"
      >
        <div className="cur-selector__search">
          <Search size={14} className="cur-selector__search-icon" />
          <input
            ref={inputRef}
            type="text"
            className="cur-selector__search-input"
            placeholder="Search currency..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { setOpen(false); setSearch(''); }
              if (e.key === 'Enter' && filtered.length > 0) { handleSelect(filtered[0].code); }
            }}
          />
        </div>
        <div className="cur-selector__options">
          {filtered.length === 0 ? (
            <div className="cur-selector__no-results">No currencies found</div>
          ) : (
            filtered.map((c) => {
              const isSelected = c.code === currency;
              return (
                <button
                  key={c.code}
                  type="button"
                  className={`cur-selector__option ${isSelected ? 'cur-selector__option--selected' : ''}`}
                  onClick={() => handleSelect(c.code)}
                >
                  <span className="cur-selector__option-flag">
                    {c.countryCode ? getFlagEmoji(c.countryCode) : <Globe size={14} />}
                  </span>
                  <span className="cur-selector__option-info cur-selector__option-info--compact">
                    <span className="cur-selector__option-code">{c.code}</span>
                    <span className="cur-selector__option-name">{c.name}</span>
                  </span>
                  {isSelected && <Check size={14} className="cur-selector__option-check" />}
                </button>
              );
            })
          )}
        </div>
      </FloatingMenu>
    </div>
  );
}

// ─── Format Utils (export for direct use) ───────────────────

export { formatAmount as formatCurrency, getSymbol as getCurrencySymbol, convertAmount as convertCurrency, DEFAULT_CURRENCY };

// ─── Currency Badge ─────────────────────────────────────────

interface CurrencyBadgeProps {
  currency: string;
  className?: string;
  size?: 'sm' | 'md';
  style?: React.CSSProperties;
}

export function CurrencyBadge({ currency, className = '', size = 'sm', style }: CurrencyBadgeProps) {
  const { currencies } = useCurrency();
  const info = currencies.find((c) => c.code === currency);
  const flag = info?.countryCode ? getFlagEmoji(info.countryCode) : '';
  return (
    <span className={`cur-badge cur-badge--${size} ${className}`} title={info?.name || currency} style={style}>
      {flag ? <span className="cur-badge__flag">{flag}</span> : <Banknote size={size === 'sm' ? 11 : 13} />}
      {info?.symbol || getSymbol(currency)} {currency}
    </span>
  );
}

interface DocumentExchangeRateHintProps {
  documentType: string;
  documentId?: string | null;
  currency: string;
}

export function DocumentExchangeRateHint({
  documentType,
  documentId,
  currency,
}: DocumentExchangeRateHintProps) {
  const {
    companyDefaultCurrency,
    exchangeRateMode,
    getExchangeRate,
    manualDocumentRates,
  } = useCurrency();

  const from = (currency || companyDefaultCurrency || 'KES').toUpperCase();
  const to = (companyDefaultCurrency || 'KES').toUpperCase();

  const typeRates = manualDocumentRates.filter(
    (r) => r.documentType === documentType.toUpperCase() && r.exchangeRate > 0
  );
  const manualEntry =
    (documentId ? typeRates.find((r) => r.documentId === documentId) : undefined) ||
    typeRates.find(
      (r) =>
        (r.fromCurrency.toUpperCase() === from && r.toCurrency.toUpperCase() === to) ||
        (r.fromCurrency.toUpperCase() === to && r.toCurrency.toUpperCase() === from)
    ) ||
    typeRates[0];

  if (exchangeRateMode === 'MANUAL') {
    if (manualEntry) {
      return (
        <div style={{ fontSize: 11, color: '#b45309', marginTop: 4, fontWeight: 600 }}>
          Manual Rate (Currency Master): 1 {manualEntry.fromCurrency} = {manualEntry.exchangeRate} {manualEntry.toCurrency}
        </div>
      );
    }
    return (
      <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
        Manual FX Mode active — configure rate in Company Settings &gt; Currency Master
      </div>
    );
  }

  if (from === to) return null;
  const { rate } = getExchangeRate(from, to, {
    documentType,
    documentId: documentId || undefined,
  });

  return (
    <div style={{ fontSize: 11, color: '#0369a1', marginTop: 4, fontWeight: 500 }}>
      Live Auto Rate: 1 {from} = {rate.toFixed(4)} {to}
    </div>
  );
}
