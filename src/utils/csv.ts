// ============================================================
// utils/csv.ts
// RFC-4180 compliant CSV/TSV parser, UTF-8 BOM Blob exporter,
// and reusable field validation helpers.
// ============================================================

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n\t]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(csvCell).join(',');
  const dataLines = rows.map((row) =>
    headers.map((_, idx) => csvCell(row[idx] ?? '')).join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

export function exportCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  const content = buildCsvContent(headers, rows);
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Parse RFC-4180 CSV or TSV text into normalized header/row records.
 * Strips UTF-8 BOM, supports quoted commas/newlines and escaped quotes ("").
 */
export function parseCsvText(
  rawText: string,
  forcedDelimiter?: ',' | '\t'
): { headers: string[]; rows: Record<string, string>[] } {
  const text = rawText.replace(/^\uFEFF/, '');
  if (!text.trim()) {
    return { headers: [], rows: [] };
  }

  const firstNewline = text.search(/\r?\n/);
  const firstLine = firstNewline === -1 ? text : text.slice(0, firstNewline);
  const delimiter: ',' | '\t' =
    forcedDelimiter ??
    (firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',');

  const records: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        records.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        records.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell !== '')) {
    records.push(currentRow);
  }

  if (records.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = records[0].map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let r = 1; r < records.length; r += 1) {
    const rawCells = records[r];
    if (!rawCells.some((c) => c !== '')) continue;
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      if (header) {
        record[header] = (rawCells[idx] ?? '').trim();
      }
    });
    rows.push(record);
  }

  return { headers, rows };
}

/** Case-insensitive field lookup on a parsed CSV row. */
export function getCsvValue(row: Record<string, string>, headerName: string): string {
  if (headerName in row) return (row[headerName] ?? '').trim();
  const target = headerName.trim().toLowerCase();
  for (const key of Object.keys(row)) {
    if (key.trim().toLowerCase() === target) {
      return (row[key] ?? '').trim();
    }
  }
  return '';
}

export function isValidEmailFormat(value: string): boolean {
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value.trim());
}

export function isValidPhoneFormat(value: string): boolean {
  const cleaned = value.trim();
  if (!cleaned) return true;
  return /^\+?[0-9\s\-().]{7,20}$/.test(cleaned);
}

export function isValidIsoDateFormat(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const d = new Date(`${trimmed}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === trimmed;
}

export function parseNonNegativeNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function parsePercentageValue(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > 100) return null;
  return num;
}

export function parseBooleanLike(value: string, defaultValue = false): boolean {
  const norm = value.trim().toLowerCase();
  if (!norm) return defaultValue;
  if (['true', 'yes', '1', 'y', 'active', 'enabled'].includes(norm)) return true;
  if (['false', 'no', '0', 'n', 'inactive', 'disabled'].includes(norm)) return false;
  return defaultValue;
}
