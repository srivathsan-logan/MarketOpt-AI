import * as XLSX from 'xlsx';
import type { MarketingRow } from '../src/types';

function normalizeHeader(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const COLUMN_MATCHERS: Array<{ field: keyof MarketingRow; aliases: string[] }> = [
  { field: 'date', aliases: ['date', 'week', 'weekdate', 'period', 'timestamp', 'weekstart'] },
  { field: 'region', aliases: ['region', 'city', 'market', 'location', 'geography', 'zone', 'state'] },
  { field: 'tvSpend', aliases: ['tvspend', 'tv', 'television', 'tvadvertising', 'tvadspend'] },
  { field: 'digitalSpend', aliases: ['digitalspend', 'digital', 'online', 'search', 'digitalads', 'digitaladspend'] },
  { field: 'socialMediaSpend', aliases: ['socialmediaspend', 'socialmedia', 'social', 'socialads', 'smspend'] },
  { field: 'promotionSpend', aliases: ['promotionspend', 'promotion', 'promotions', 'promo', 'promospend', 'offers'] },
  { field: 'sales', aliases: ['sales', 'revenue', 'totalsales', 'weeklysales', 'turnover'] },
];

function parseNumeric(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  const str = String(val).trim();
  if (!str || str.toLowerCase() === 'nan' || str.toLowerCase() === 'null' || str === '-' || str === 'N/A' || str === 'na') {
    return null;
  }
  // Remove currency symbols, commas, spaces
  const cleaned = str.replace(/[₹$,\s]/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseDateValue(val: unknown, fallbackIndex: number): string {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'number' && val > 20000 && val < 80000) {
    // Excel serial date
    const utcMs = Math.round((val - 25569) * 86400 * 1000);
    return new Date(utcMs).toISOString().slice(0, 10);
  }
  const raw = String(val ?? '').trim();
  if (!raw) {
    const dt = new Date('2025-01-06T00:00:00Z');
    dt.setUTCDate(dt.getUTCDate() + fallbackIndex * 7);
    return dt.toISOString().slice(0, 10);
  }
  // Handle Week numbers like "W1", "Week 1", "1"
  const weekMatch = raw.match(/^(?:w|week\s*)?(\d{1,3})$/i);
  if (weekMatch) {
    const weekNum = Math.max(1, parseInt(weekMatch[1], 10));
    const dt = new Date('2025-01-06T00:00:00Z');
    dt.setUTCDate(dt.getUTCDate() + (weekNum - 1) * 7);
    return dt.toISOString().slice(0, 10);
  }
  // Handle DD/MM/YYYY or DD-MM-YYYY
  const dmy = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const d = parseInt(dmy[1], 10);
    const m = parseInt(dmy[2], 10);
    const y = parseInt(dmy[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y.toString().padStart(4, '0')}-${m.toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
    }
  }
  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return raw;
}

export function parseUploadedSpreadsheet(buffer: Buffer, filename: string): {
  rows: MarketingRow[];
  mappedColumns: Record<string, string>;
} {
  const lower = filename.toLowerCase();
  if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
    throw new Error('Unsupported file format. Please upload a .csv, .xlsx, or .xls file.');
  }

  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('The uploaded file contains no readable sheets.');
  }
  const sheet = workbook.Sheets[sheetName];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: null,
    raw: true,
  });

  if (!rawObjects || rawObjects.length === 0) {
    throw new Error('The uploaded file contains no data rows.');
  }

  if (rawObjects.length > 10000) {
    throw new Error('Dataset exceeds the 10,000 row limit for interactive browser modeling.');
  }

  const headers = Object.keys(rawObjects[0]);
  const mappedHeaders: Partial<Record<keyof MarketingRow, string>> = {};

  for (const matcher of COLUMN_MATCHERS) {
    for (const h of headers) {
      const norm = normalizeHeader(h);
      if (matcher.aliases.includes(norm)) {
        mappedHeaders[matcher.field] = h;
        break;
      }
    }
  }

  // Validate required columns
  const missingCols: string[] = [];
  const labelMap: Record<string, string> = {
    date: 'Date / Week',
    region: 'Region',
    tvSpend: 'TV Spend',
    digitalSpend: 'Digital Spend',
    socialMediaSpend: 'Social Media Spend',
    promotionSpend: 'Promotion Spend',
    sales: 'Sales',
  };

  for (const matcher of COLUMN_MATCHERS) {
    if (!mappedHeaders[matcher.field]) {
      missingCols.push(labelMap[matcher.field] ?? matcher.field);
    }
  }

  if (missingCols.length > 0) {
    throw new Error(
      `Missing required column(s): ${missingCols.join(', ')}. Detected columns: ${headers.join(', ')}`
    );
  }

  const rows: MarketingRow[] = rawObjects
    .filter((obj) => Object.values(obj).some((v) => v !== null && String(v).trim() !== ''))
    .map((obj, idx) => {
      const regionRaw = String(obj[mappedHeaders.region!] ?? '').trim();
      const region = regionRaw
        ? regionRaw
            .split(/\s+/)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .join(' ')
        : 'Unknown';

      return {
        id: idx + 1,
        date: parseDateValue(obj[mappedHeaders.date!], idx),
        weekIndex: idx + 1,
        region,
        tvSpend: parseNumeric(obj[mappedHeaders.tvSpend!]),
        digitalSpend: parseNumeric(obj[mappedHeaders.digitalSpend!]),
        socialMediaSpend: parseNumeric(obj[mappedHeaders.socialMediaSpend!]),
        promotionSpend: parseNumeric(obj[mappedHeaders.promotionSpend!]),
        sales: parseNumeric(obj[mappedHeaders.sales!]),
      };
    });

  if (rows.length < 15) {
    throw new Error(
      `Dataset must contain at least 15 observations for reliable modeling (found ${rows.length}).`
    );
  }

  // Chronological sort and compute weekIndex per sorted distinct date
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.region.localeCompare(b.region));
  const uniqueDates = Array.from(new Set(rows.map((r) => r.date))).sort();
  const dateIdx = new Map<string, number>();
  uniqueDates.forEach((d, i) => dateIdx.set(d, i + 1));

  const finalRows = rows.map((r, i) => ({
    ...r,
    id: i + 1,
    weekIndex: dateIdx.get(r.date) ?? i + 1,
  }));

  const mappedColumns: Record<string, string> = {};
  for (const [k, v] of Object.entries(mappedHeaders)) {
    if (v) mappedColumns[k] = v;
  }

  return { rows: finalRows, mappedColumns };
}
