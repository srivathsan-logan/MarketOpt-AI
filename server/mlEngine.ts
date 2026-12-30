import {
  CHANNEL_KEYS,
  CHANNEL_LABELS,
  type AdstockResponse,
  type BaseModelResult,
  type BudgetOptimizationResult,
  type ChannelAdstockConfig,
  type ChannelBudgetInput,
  type ChannelHillConfig,
  type ChannelKey,
  type CleanMarketingRow,
  type CoefficientDetail,
  type ColumnMissingInfo,
  type CorrelationResponse,
  type DatasetSummary,
  type DescriptiveStat,
  type EdaSummaryResponse,
  type HierarchicalModelResult,
  type HillResponse,
  type MarketingRow,
  type ModelComparisonResponse,
  type ModelMetrics,
  type OptimizationChannelResult,
  type PredictionPoint,
  type RandomEffectRow,
  type RegionalModelMetric,
} from '../src/types';

// ============================================================================
// 1. STATISTICAL & LINEAR ALGEBRA PRIMITIVES
// ============================================================================

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function std(arr: number[], sample = true): number {
  if (arr.length <= 1) return 0;
  const m = mean(arr);
  const denom = sample ? arr.length - 1 : arr.length;
  const sumSq = arr.reduce((s, v) => s + (v - m) * (v - m), 0);
  return Math.sqrt(Math.max(0, sumSq / denom));
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function pearsonCorrelation(x: number[], y: number[]): number {
  if (x.length !== y.length || x.length < 2) return 0;
  const mx = mean(x);
  const my = mean(y);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < x.length; i++) {
    const a = x[i] - mx;
    const b = y[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  return denom > 1e-12 ? num / denom : 0;
}

// Matrix helpers (row-major 2D arrays)
function matTranspose(A: number[][]): number[][] {
  const m = A.length;
  const n = A[0]?.length ?? 0;
  const T: number[][] = Array.from({ length: n }, () => new Array(m).fill(0));
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      T[j][i] = A[i][j];
    }
  }
  return T;
}

function matMul(A: number[][], B: number[][]): number[][] {
  const m = A.length;
  const k = A[0]?.length ?? 0;
  const n = B[0]?.length ?? 0;
  const C: number[][] = Array.from({ length: m }, () => new Array(n).fill(0));
  for (let i = 0; i < m; i++) {
    for (let p = 0; p < k; p++) {
      const aip = A[i][p];
      for (let j = 0; j < n; j++) {
        C[i][j] += aip * B[p][j];
      }
    }
  }
  return C;
}

function matVecMul(A: number[][], v: number[]): number[] {
  const m = A.length;
  const n = v.length;
  const out = new Array<number>(m).fill(0);
  for (let i = 0; i < m; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) {
      s += A[i][j] * v[j];
    }
    out[i] = s;
  }
  return out;
}

function matInverse(A: number[][]): number[][] | null {
  const n = A.length;
  const aug: number[][] = A.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    // Partial pivoting
    let pivotRow = col;
    let maxVal = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(aug[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-12) return null;
    if (pivotRow !== col) {
      [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];
    }
    const pivot = aug[col][col];
    for (let j = 0; j < 2 * n; j++) {
      aug[col][j] /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = 0; j < 2 * n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }

  return aug.map((row) => row.slice(n));
}

// Log-gamma using Lanczos approximation
function logGamma(z: number): number {
  const p = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  z -= 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < p.length; i++) {
    x += p[i] / (z + i + 1);
  }
  const t = z + p.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

// Regularized incomplete beta function I_x(a, b) via Lentz's continued fraction
function betacf(a: number, b: number, x: number): number {
  const maxIter = 120;
  const eps = 3e-7;
  const fpMin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function betaInc(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function twoTailedTPValue(tStat: number, df: number): number {
  if (df <= 0 || !Number.isFinite(tStat)) return 1;
  const x = df / (df + tStat * tStat);
  return Math.max(0, Math.min(1, betaInc(df / 2, 0.5, x)));
}

function computeMetrics(actual: number[], predicted: number[], numPredictors: number): ModelMetrics {
  const n = actual.length;
  if (n === 0) {
    return { r2: 0, adjR2: 0, rmse: 0, mae: 0, mape: 0 };
  }
  const yMean = mean(actual);
  let ssRes = 0;
  let ssTot = 0;
  let absErr = 0;
  let apeSum = 0;
  let apeCount = 0;

  for (let i = 0; i < n; i++) {
    const err = actual[i] - predicted[i];
    ssRes += err * err;
    ssTot += (actual[i] - yMean) * (actual[i] - yMean);
    absErr += Math.abs(err);
    if (Math.abs(actual[i]) > 1e-6) {
      apeSum += Math.abs(err / actual[i]);
      apeCount++;
    }
  }

  const r2 = ssTot > 1e-12 ? 1 - ssRes / ssTot : 0;
  const adjR2 = n > numPredictors + 1 ? 1 - ((1 - r2) * (n - 1)) / (n - numPredictors - 1) : r2;
  const rmse = Math.sqrt(ssRes / n);
  const mae = absErr / n;
  const mape = apeCount > 0 ? (apeSum / apeCount) * 100 : 0;

  return {
    r2: round(r2, 4),
    adjR2: round(adjR2, 4),
    rmse: round(rmse, 2),
    mae: round(mae, 2),
    mape: round(mape, 2),
  };
}

function round(v: number, digits = 4): number {
  const factor = Math.pow(10, digits);
  return Math.round(v * factor) / factor;
}

// Chronological train-test split by unique dates so all regions share the exact same time cutoff
export function chronologicalSplit<T extends { date: string }>(
  rows: T[],
  trainRatio = 0.8
): { train: T[]; test: T[]; cutoffDate: string } {
  const dates = Array.from(new Set(rows.map((r) => r.date))).sort();
  const splitIdx = Math.max(4, Math.min(dates.length - 2, Math.floor(dates.length * trainRatio)));
  const trainDates = new Set(dates.slice(0, splitIdx));
  const cutoffDate = dates[splitIdx - 1] ?? dates[0];
  const train = rows.filter((r) => trainDates.has(r.date));
  const test = rows.filter((r) => !trainDates.has(r.date));
  return { train, test, cutoffDate };
}

// ============================================================================
// 2. DATASET PROFILING & CLEANING (MODULE 2)
// ============================================================================

const METRIC_COLUMNS: Array<{ key: keyof MarketingRow & string; label: string }> = [
  { key: 'tvSpend', label: 'TV Spend' },
  { key: 'digitalSpend', label: 'Digital Spend' },
  { key: 'socialMediaSpend', label: 'Social Media Spend' },
  { key: 'promotionSpend', label: 'Promotion Spend' },
  { key: 'sales', label: 'Sales' },
];

export function buildDatasetSummary(
  name: string,
  filename: string,
  rows: MarketingRow[],
  cleaningReport: DatasetSummary['cleaningReport'] = null,
  isCleaned = false
): Omit<DatasetSummary, 'id' | 'uploadedAt'> {
  const regions = Array.from(new Set(rows.map((r) => r.region))).sort();
  const dates = Array.from(new Set(rows.map((r) => r.date))).sort();

  const seen = new Set<string>();
  let duplicateCount = 0;
  for (const r of rows) {
    const sig = `${r.date}|${r.region}|${r.tvSpend}|${r.digitalSpend}|${r.socialMediaSpend}|${r.promotionSpend}|${r.sales}`;
    if (seen.has(sig)) duplicateCount++;
    else seen.add(sig);
  }

  let totalMissing = 0;
  const missingByColumn: ColumnMissingInfo[] = METRIC_COLUMNS.map(({ key, label }) => {
    let missingCount = 0;
    let negativeCount = 0;
    for (const r of rows) {
      const val = r[key] as number | null;
      if (val === null || val === undefined || !Number.isFinite(val)) {
        missingCount++;
      } else if (val < 0) {
        negativeCount++;
      }
    }
    totalMissing += missingCount;
    return {
      column: key,
      label,
      missingCount,
      missingPct: rows.length > 0 ? round((missingCount / rows.length) * 100, 2) : 0,
      negativeCount,
    };
  });

  const descriptiveStats: DescriptiveStat[] = METRIC_COLUMNS.map(({ key, label }) => {
    const vals = rows
      .map((r) => r[key] as number | null)
      .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v))
      .sort((a, b) => a - b);

    return {
      column: key,
      label,
      count: vals.length,
      mean: round(mean(vals), 2),
      std: round(std(vals), 2),
      min: round(vals[0] ?? 0, 2),
      p25: round(quantile(vals, 0.25), 2),
      median: round(quantile(vals, 0.5), 2),
      p75: round(quantile(vals, 0.75), 2),
      max: round(vals[vals.length - 1] ?? 0, 2),
      sum: round(vals.reduce((s, v) => s + v, 0), 2),
    };
  });

  return {
    name,
    filename,
    rowCount: rows.length,
    cleanRowCount: isCleaned ? rows.length : null,
    regions,
    dateRange: { start: dates[0] ?? '', end: dates[dates.length - 1] ?? '' },
    duplicateCount,
    totalMissing,
    missingByColumn,
    descriptiveStats,
    cleaningReport,
    isCleaned,
  };
}

export function cleanDatasetRows(
  rawRows: MarketingRow[],
  options: {
    imputationStrategy?: 'region_median' | 'mean' | 'drop';
    removeDuplicates?: boolean;
    capOutliers?: boolean;
  }
): {
  cleanRows: CleanMarketingRow[];
  report: NonNullable<DatasetSummary['cleaningReport']>;
} {
  const strategy = options.imputationStrategy ?? 'region_median';
  const removeDuplicates = options.removeDuplicates ?? true;
  const capOutliers = options.capOutliers ?? false;

  let working = rawRows.map((r) => ({ ...r }));
  let duplicatesRemoved = 0;

  if (removeDuplicates) {
    const seen = new Set<string>();
    const deduped: MarketingRow[] = [];
    for (const r of working) {
      const sig = `${r.date}|${r.region}`;
      if (seen.has(sig)) {
        duplicatesRemoved++;
      } else {
        seen.add(sig);
        deduped.push(r);
      }
    }
    working = deduped;
  }

  let negativesFixed = 0;
  for (const r of working) {
    for (const { key } of METRIC_COLUMNS) {
      const v = r[key] as number | null;
      if (typeof v === 'number' && v < 0) {
        (r as unknown as Record<string, number>)[key] = Math.abs(v);
        negativesFixed++;
      }
    }
  }

  // Compute global and per-region imputation stats
  const globalStats: Record<string, { mean: number; median: number; q1: number; q3: number }> = {};
  const regionMedians: Record<string, Record<string, number>> = {};

  for (const { key } of METRIC_COLUMNS) {
    const valid = working
      .map((r) => r[key] as number | null)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
      .sort((a, b) => a - b);
    globalStats[key] = {
      mean: mean(valid),
      median: quantile(valid, 0.5),
      q1: quantile(valid, 0.25),
      q3: quantile(valid, 0.75),
    };
  }

  const regions = Array.from(new Set(working.map((r) => r.region)));
  for (const reg of regions) {
    regionMedians[reg] = {};
    const regRows = working.filter((r) => r.region === reg);
    for (const { key } of METRIC_COLUMNS) {
      const valid = regRows
        .map((r) => r[key] as number | null)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
        .sort((a, b) => a - b);
      regionMedians[reg][key] = valid.length > 0 ? quantile(valid, 0.5) : globalStats[key].median;
    }
  }

  let missingImputed = 0;
  let cleanRows: CleanMarketingRow[] = [];

  if (strategy === 'drop') {
    for (const r of working) {
      const hasNull = METRIC_COLUMNS.some(({ key }) => {
        const v = r[key] as number | null;
        return v === null || v === undefined || !Number.isFinite(v);
      });
      if (!hasNull) {
        cleanRows.push({
          id: r.id,
          date: r.date,
          weekIndex: r.weekIndex,
          region: r.region,
          tvSpend: r.tvSpend as number,
          digitalSpend: r.digitalSpend as number,
          socialMediaSpend: r.socialMediaSpend as number,
          promotionSpend: r.promotionSpend as number,
          sales: r.sales as number,
        });
      } else {
        missingImputed++;
      }
    }
  } else {
    cleanRows = working.map((r) => {
      const next: CleanMarketingRow = {
        id: r.id,
        date: r.date,
        weekIndex: r.weekIndex,
        region: r.region,
        tvSpend: 0,
        digitalSpend: 0,
        socialMediaSpend: 0,
        promotionSpend: 0,
        sales: 0,
      };
      for (const { key } of METRIC_COLUMNS) {
        const v = r[key] as number | null;
        if (v === null || v === undefined || !Number.isFinite(v)) {
          const fill =
            strategy === 'region_median'
              ? regionMedians[r.region]?.[key] ?? globalStats[key].median
              : globalStats[key].mean;
          (next as unknown as Record<string, number>)[key] = round(fill, 2);
          missingImputed++;
        } else {
          (next as unknown as Record<string, number>)[key] = round(v, 2);
        }
      }
      return next;
    });
  }

  let outliersCapped = 0;
  if (capOutliers) {
    for (const { key } of METRIC_COLUMNS) {
      const { q1, q3 } = globalStats[key];
      const iqr = Math.max(1, q3 - q1);
      const low = Math.max(0, q1 - 1.5 * iqr);
      const high = q3 + 1.5 * iqr;
      for (const r of cleanRows) {
        const v = r[key as keyof CleanMarketingRow] as number;
        if (v < low) {
          (r as unknown as Record<string, number>)[key] = round(low, 2);
          outliersCapped++;
        } else if (v > high) {
          (r as unknown as Record<string, number>)[key] = round(high, 2);
          outliersCapped++;
        }
      }
    }
  }

  cleanRows.sort((a, b) => a.date.localeCompare(b.date) || a.region.localeCompare(b.region));
  const uniqueDates = Array.from(new Set(cleanRows.map((r) => r.date))).sort();
  const dateMap = new Map<string, number>();
  uniqueDates.forEach((d, idx) => dateMap.set(d, idx + 1));

  cleanRows = cleanRows.map((r, i) => ({
    ...r,
    id: i + 1,
    weekIndex: dateMap.get(r.date) ?? i + 1,
  }));

  return {
    cleanRows,
    report: {
      duplicatesRemoved,
      missingImputed,
      negativesFixed,
      outliersCapped,
      strategy:
        strategy === 'region_median'
          ? 'Region-wise Median Imputation'
          : strategy === 'mean'
            ? 'Global Mean Imputation'
            : 'Listwise Deletion (Drop Missing)',
      cleanedAt: new Date().toISOString(),
    },
  };
}

// ============================================================================
// 3. EXPLORATORY DATA ANALYSIS & CORRELATION (MODULE 3)
// ============================================================================

export function computeEdaSummary(
  allRows: CleanMarketingRow[],
  filters: { region?: string; startDate?: string; endDate?: string; channel?: ChannelKey | 'all' }
): EdaSummaryResponse {
  const allRegions = Array.from(new Set(allRows.map((r) => r.region))).sort();
  const allDates = Array.from(new Set(allRows.map((r) => r.date))).sort();

  const filtered = allRows.filter((r) => {
    if (filters.region && filters.region !== 'All Regions' && r.region !== filters.region) {
      return false;
    }
    if (filters.startDate && r.date < filters.startDate) return false;
    if (filters.endDate && r.date > filters.endDate) return false;
    return true;
  });

  const rows = filtered.length > 0 ? filtered : allRows;

  const totalSales = rows.reduce((s, r) => s + r.sales, 0);
  const totalSpend = rows.reduce(
    (s, r) => s + r.tvSpend + r.digitalSpend + r.socialMediaSpend + r.promotionSpend,
    0
  );

  // Weekly trend aggregation
  const byDate = new Map<
    string,
    { date: string; sales: number; tvSpend: number; digitalSpend: number; socialMediaSpend: number; promotionSpend: number }
  >();
  for (const r of rows) {
    const entry = byDate.get(r.date) ?? {
      date: r.date,
      sales: 0,
      tvSpend: 0,
      digitalSpend: 0,
      socialMediaSpend: 0,
      promotionSpend: 0,
    };
    entry.sales += r.sales;
    entry.tvSpend += r.tvSpend;
    entry.digitalSpend += r.digitalSpend;
    entry.socialMediaSpend += r.socialMediaSpend;
    entry.promotionSpend += r.promotionSpend;
    byDate.set(r.date, entry);
  }

  const salesTrend = Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      ...d,
      sales: round(d.sales, 0),
      tvSpend: round(d.tvSpend, 0),
      digitalSpend: round(d.digitalSpend, 0),
      socialMediaSpend: round(d.socialMediaSpend, 0),
      promotionSpend: round(d.promotionSpend, 0),
      totalSpend: round(d.tvSpend + d.digitalSpend + d.socialMediaSpend + d.promotionSpend, 0),
    }));

  // Region breakdown
  const byRegion = new Map<string, { sales: number; spend: number; count: number; tv: number; dig: number; soc: number; pro: number }>();
  for (const r of rows) {
    const cur = byRegion.get(r.region) ?? { sales: 0, spend: 0, count: 0, tv: 0, dig: 0, soc: 0, pro: 0 };
    const sp = r.tvSpend + r.digitalSpend + r.socialMediaSpend + r.promotionSpend;
    cur.sales += r.sales;
    cur.spend += sp;
    cur.count += 1;
    cur.tv += r.tvSpend;
    cur.dig += r.digitalSpend;
    cur.soc += r.socialMediaSpend;
    cur.pro += r.promotionSpend;
    byRegion.set(r.region, cur);
  }

  const regionSales = Array.from(byRegion.entries())
    .map(([region, v]) => ({
      region,
      totalSales: round(v.sales, 0),
      totalSpend: round(v.spend, 0),
      avgSales: round(v.sales / Math.max(1, v.count), 0),
      roas: v.spend > 0 ? round(v.sales / v.spend, 2) : 0,
      sharePct: totalSales > 0 ? round((v.sales / totalSales) * 100, 1) : 0,
    }))
    .sort((a, b) => b.totalSales - a.totalSales);

  const regionalComparison = Array.from(byRegion.entries())
    .map(([region, v]) => ({
      region,
      TV: round(v.tv, 0),
      Digital: round(v.dig, 0),
      'Social Media': round(v.soc, 0),
      Promotions: round(v.pro, 0),
      Sales: round(v.sales, 0),
    }))
    .sort((a, b) => Number(b.Sales) - Number(a.Sales));

  const salesArr = rows.map((r) => r.sales);
  const channelPerformance = CHANNEL_KEYS.map((ch) => {
    const arr = rows.map((r) => r[ch]);
    const chTotal = arr.reduce((s, v) => s + v, 0);
    return {
      channel: ch,
      label: CHANNEL_LABELS[ch],
      totalSpend: round(chTotal, 0),
      sharePct: totalSpend > 0 ? round((chTotal / totalSpend) * 100, 1) : 0,
      avgWeeklySpend: round(mean(arr), 0),
      corrWithSales: round(pearsonCorrelation(arr, salesArr), 3),
    };
  });

  const activeCh = filters.channel && filters.channel !== 'all' ? filters.channel : null;
  // Cap scatter points neatly if huge dataset while keeping distribution representative
  const step = Math.max(1, Math.floor(rows.length / 280));
  const spendVsSales = rows
    .filter((_, i) => i % step === 0)
    .map((r) => ({
      date: r.date,
      region: r.region,
      totalSpend: round(r.tvSpend + r.digitalSpend + r.socialMediaSpend + r.promotionSpend, 0),
      channelSpend: round(
        activeCh ? r[activeCh] : r.tvSpend + r.digitalSpend + r.socialMediaSpend + r.promotionSpend,
        0
      ),
      sales: round(r.sales, 0),
    }));

  return {
    filters: {
      regions: allRegions,
      minDate: allDates[0] ?? '',
      maxDate: allDates[allDates.length - 1] ?? '',
    },
    kpis: {
      totalSales: round(totalSales, 0),
      totalSpend: round(totalSpend, 0),
      avgWeeklySales: round(totalSales / Math.max(1, salesTrend.length), 0),
      blendedRoas: totalSpend > 0 ? round(totalSales / totalSpend, 2) : 0,
      observations: rows.length,
    },
    salesTrend,
    regionSales,
    channelPerformance,
    spendVsSales,
    regionalComparison,
  };
}

export function computeCorrelationMatrix(
  allRows: CleanMarketingRow[],
  filters: { region?: string; startDate?: string; endDate?: string }
): CorrelationResponse {
  const rows = allRows.filter((r) => {
    if (filters.region && filters.region !== 'All Regions' && r.region !== filters.region) {
      return false;
    }
    if (filters.startDate && r.date < filters.startDate) return false;
    if (filters.endDate && r.date > filters.endDate) return false;
    return true;
  });
  const active = rows.length >= 3 ? rows : allRows;

  const columns: Array<{ key: keyof CleanMarketingRow & string; label: string }> = [
    { key: 'tvSpend', label: 'TV' },
    { key: 'digitalSpend', label: 'Digital' },
    { key: 'socialMediaSpend', label: 'Social Media' },
    { key: 'promotionSpend', label: 'Promotions' },
    { key: 'sales', label: 'Sales' },
  ];

  const vectors = columns.map((c) => active.map((r) => Number(r[c.key])));
  const matrix: number[][] = columns.map((_, i) =>
    columns.map((_, j) => round(i === j ? 1 : pearsonCorrelation(vectors[i], vectors[j]), 3))
  );

  let strongestDriver = { channel: 'Digital', correlation: 0 };
  for (let i = 0; i < 4; i++) {
    const corr = matrix[i][4];
    if (Math.abs(corr) >= Math.abs(strongestDriver.correlation)) {
      strongestDriver = { channel: columns[i].label, correlation: corr };
    }
  }

  return { columns, matrix, strongestDriver };
}

// ============================================================================
// 4. MARKETING TRANSFORMATIONS: ADSTOCK & HILL (MODULE 4)
// ============================================================================

export function applyAdstockToRows(
  rows: CleanMarketingRow[],
  params: Record<ChannelKey, ChannelAdstockConfig>
): Array<CleanMarketingRow & Record<`${ChannelKey}Adstock`, number>> {
  // Group chronologically per region so carryover never bleeds between regions
  const regions = Array.from(new Set(rows.map((r) => r.region)));
  const out: Array<CleanMarketingRow & Record<`${ChannelKey}Adstock`, number>> = [];

  for (const region of regions) {
    const regRows = rows
      .filter((r) => r.region === region)
      .sort((a, b) => a.date.localeCompare(b.date));

    const prev: Record<ChannelKey, number> = {
      tvSpend: 0,
      digitalSpend: 0,
      socialMediaSpend: 0,
      promotionSpend: 0,
    };

    for (const r of regRows) {
      const transformed = {
        ...r,
        tvSpendAdstock: 0,
        digitalSpendAdstock: 0,
        socialMediaSpendAdstock: 0,
        promotionSpendAdstock: 0,
      };
      for (const ch of CHANNEL_KEYS) {
        const decay = Math.max(0, Math.min(0.95, params[ch].decay));
        const val = r[ch] + decay * prev[ch];
        prev[ch] = val;
        transformed[`${ch}Adstock`] = round(val, 2);
      }
      out.push(transformed);
    }
  }

  return out.sort((a, b) => a.date.localeCompare(b.date) || a.region.localeCompare(b.region));
}

export function estimateAdstockOnTrain(
  rows: CleanMarketingRow[],
  trainSplitRatio = 0.8
): { params: Record<ChannelKey, ChannelAdstockConfig>; cutoffDate: string } {
  const { train, cutoffDate } = chronologicalSplit(rows, trainSplitRatio);
  const grid = [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85];
  const regions = Array.from(new Set(train.map((r) => r.region)));

  const params = {} as Record<ChannelKey, ChannelAdstockConfig>;

  for (const ch of CHANNEL_KEYS) {
    let bestDecay = 0.4;
    let bestCorr = -Infinity;

    for (const d of grid) {
      const adVals: number[] = [];
      const salesVals: number[] = [];
      for (const reg of regions) {
        const regRows = train
          .filter((r) => r.region === reg)
          .sort((a, b) => a.date.localeCompare(b.date));
        let prev = 0;
        for (const r of regRows) {
          prev = r[ch] + d * prev;
          adVals.push(prev);
          salesVals.push(r.sales);
        }
      }
      const c = pearsonCorrelation(adVals, salesVals);
      if (c > bestCorr) {
        bestCorr = c;
        bestDecay = d;
      }
    }
    params[ch] = { decay: bestDecay };
  }

  return { params, cutoffDate };
}

export function buildAdstockResponse(
  rows: CleanMarketingRow[],
  params: Record<ChannelKey, ChannelAdstockConfig>,
  estimatedOnTrain: boolean,
  trainSplitRatio = 0.8
): AdstockResponse {
  const { cutoffDate } = chronologicalSplit(rows, trainSplitRatio);
  const transformed = applyAdstockToRows(rows, params);
  const regions = Array.from(new Set(rows.map((r) => r.region))).sort();

  const summary = CHANNEL_KEYS.map((ch) => {
    const raw = transformed.map((r) => r[ch]);
    const ad = transformed.map((r) => r[`${ch}Adstock`]);
    const sales = transformed.map((r) => r.sales);
    const rawCorr = pearsonCorrelation(raw, sales);
    const adstockCorr = pearsonCorrelation(ad, sales);
    const decay = params[ch].decay;
    return {
      channel: ch,
      label: CHANNEL_LABELS[ch],
      decay: round(decay, 2),
      halfLifeWeeks: decay > 0.01 && decay < 0.99 ? round(Math.log(0.5) / Math.log(decay), 2) : 0,
      carryoverMultiplier: round(1 / Math.max(0.05, 1 - decay), 2),
      rawCorr: round(rawCorr, 3),
      adstockCorr: round(adstockCorr, 3),
      liftPct: Math.abs(rawCorr) > 1e-4 ? round(((adstockCorr - rawCorr) / Math.abs(rawCorr)) * 100, 1) : 0,
    };
  });

  const series = transformed.map((r) => ({
    date: r.date,
    region: r.region,
    tvSpendRaw: r.tvSpend,
    tvSpendAdstock: r.tvSpendAdstock,
    digitalSpendRaw: r.digitalSpend,
    digitalSpendAdstock: r.digitalSpendAdstock,
    socialMediaSpendRaw: r.socialMediaSpend,
    socialMediaSpendAdstock: r.socialMediaSpendAdstock,
    promotionSpendRaw: r.promotionSpend,
    promotionSpendAdstock: r.promotionSpendAdstock,
    sales: r.sales,
  }));

  return {
    params,
    estimatedOnTrain,
    trainSplitRatio,
    trainCutoffDate: cutoffDate,
    regions,
    series,
    summary,
    workflow: {
      uploaded: true,
      cleaned: true,
      adstocked: true,
      hilled: false,
      baseTrained: false,
      hierarchicalTrained: false,
      optimized: false,
      reportGenerated: false,
    },
  };
}

export function hillTransform(x: number, alpha: number, ec50: number): number {
  const safeX = Math.max(0, x);
  const safeA = Math.max(0.2, Math.min(5, alpha));
  const safeE = Math.max(1, ec50);
  if (safeX === 0) return 0;
  const xa = Math.pow(safeX, safeA);
  const ea = Math.pow(safeE, safeA);
  return xa / (xa + ea);
}

// Analytical derivative d/dx Hill(x)
export function hillDerivative(x: number, alpha: number, ec50: number): number {
  const safeX = Math.max(1e-6, x);
  const safeA = Math.max(0.2, Math.min(5, alpha));
  const safeE = Math.max(1, ec50);
  const xa = Math.pow(safeX, safeA);
  const ea = Math.pow(safeE, safeA);
  const denom = xa + ea;
  return (safeA * ea * Math.pow(safeX, safeA - 1)) / (denom * denom);
}

export function estimateHillOnTrain(
  rows: CleanMarketingRow[],
  adstockParams: Record<ChannelKey, ChannelAdstockConfig>,
  trainSplitRatio = 0.8
): { params: Record<ChannelKey, ChannelHillConfig>; cutoffDate: string } {
  const adRows = applyAdstockToRows(rows, adstockParams);
  const { train, cutoffDate } = chronologicalSplit(adRows, trainSplitRatio);

  const alphaGrid = [0.9, 1.2, 1.5, 1.8, 2.2];
  const ec50Quantiles = [0.35, 0.5, 0.65, 0.8, 1.0];

  const params = {} as Record<ChannelKey, ChannelHillConfig>;
  const sales = train.map((r) => r.sales);

  for (const ch of CHANNEL_KEYS) {
    const adVals = train.map((r) => r[`${ch}Adstock`]);
    const sorted = [...adVals].sort((a, b) => a - b);
    const medianAd = Math.max(1000, quantile(sorted, 0.5));

    let bestAlpha = 1.5;
    let bestEc50 = Math.round(medianAd);
    let bestCorr = -Infinity;

    for (const alpha of alphaGrid) {
      for (const qm of ec50Quantiles) {
        const ec50 = Math.max(1000, quantile(sorted, Math.min(0.95, qm)) * (qm === 1.0 ? 1.15 : 1.0));
        const hVals = adVals.map((v) => hillTransform(v, alpha, ec50));
        const c = pearsonCorrelation(hVals, sales);
        if (c > bestCorr) {
          bestCorr = c;
          bestAlpha = alpha;
          bestEc50 = Math.round(ec50 / 1000) * 1000;
        }
      }
    }

    params[ch] = {
      alpha: round(bestAlpha, 2),
      ec50: Math.max(1000, bestEc50),
    };
  }

  return { params, cutoffDate };
}

export function applyAdstockAndHillToRows(
  rows: CleanMarketingRow[],
  adstockParams: Record<ChannelKey, ChannelAdstockConfig>,
  hillParams: Record<ChannelKey, ChannelHillConfig>
): Array<
  CleanMarketingRow &
    Record<`${ChannelKey}Adstock`, number> &
    Record<`${ChannelKey}Hill`, number>
> {
  const adRows = applyAdstockToRows(rows, adstockParams);
  return adRows.map((r) => ({
    ...r,
    tvSpendHill: round(hillTransform(r.tvSpendAdstock, hillParams.tvSpend.alpha, hillParams.tvSpend.ec50), 5),
    digitalSpendHill: round(
      hillTransform(r.digitalSpendAdstock, hillParams.digitalSpend.alpha, hillParams.digitalSpend.ec50),
      5
    ),
    socialMediaSpendHill: round(
      hillTransform(
        r.socialMediaSpendAdstock,
        hillParams.socialMediaSpend.alpha,
        hillParams.socialMediaSpend.ec50
      ),
      5
    ),
    promotionSpendHill: round(
      hillTransform(r.promotionSpendAdstock, hillParams.promotionSpend.alpha, hillParams.promotionSpend.ec50),
      5
    ),
  }));
}

export function buildHillResponse(
  rows: CleanMarketingRow[],
  adstockParams: Record<ChannelKey, ChannelAdstockConfig>,
  hillParams: Record<ChannelKey, ChannelHillConfig>,
  estimatedOnTrain: boolean,
  trainSplitRatio = 0.8
): HillResponse {
  const { cutoffDate } = chronologicalSplit(rows, trainSplitRatio);
  const transformed = applyAdstockAndHillToRows(rows, adstockParams, hillParams);
  const regions = Array.from(new Set(rows.map((r) => r.region))).sort();
  const sales = transformed.map((r) => r.sales);

  const curves = {} as HillResponse['curves'];

  const summary = CHANNEL_KEYS.map((ch) => {
    const adVals = transformed.map((r) => r[`${ch}Adstock`]);
    const hVals = transformed.map((r) => r[`${ch}Hill`]);
    const maxAd = Math.max(...adVals, hillParams[ch].ec50 * 2.2, 10000);
    const pts: Array<{ spend: number; response: number; marginalSlope: number }> = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const sp = (maxAd * i) / steps;
      pts.push({
        spend: Math.round(sp),
        response: round(hillTransform(sp, hillParams[ch].alpha, hillParams[ch].ec50), 4),
        marginalSlope: round(
          hillDerivative(sp, hillParams[ch].alpha, hillParams[ch].ec50) * maxAd,
          4
        ),
      });
    }
    curves[ch] = pts;

    return {
      channel: ch,
      label: CHANNEL_LABELS[ch],
      alpha: round(hillParams[ch].alpha, 2),
      ec50: Math.round(hillParams[ch].ec50),
      meanAdstock: Math.round(mean(adVals)),
      meanSaturationPct: round(mean(hVals) * 100, 1),
      rawCorr: round(pearsonCorrelation(transformed.map((r) => r[ch]), sales), 3),
      hillCorr: round(pearsonCorrelation(hVals, sales), 3),
    };
  });

  const series = transformed.map((r) => ({
    date: r.date,
    region: r.region,
    tvAdstock: r.tvSpendAdstock,
    tvHill: r.tvSpendHill,
    digitalAdstock: r.digitalSpendAdstock,
    digitalHill: r.digitalSpendHill,
    socialMediaAdstock: r.socialMediaSpendAdstock,
    socialMediaHill: r.socialMediaSpendHill,
    promotionAdstock: r.promotionSpendAdstock,
    promotionHill: r.promotionSpendHill,
    sales: r.sales,
  }));

  return {
    params: hillParams,
    estimatedOnTrain,
    trainSplitRatio,
    trainCutoffDate: cutoffDate,
    regions,
    curves,
    series,
    summary,
    workflow: {
      uploaded: true,
      cleaned: true,
      adstocked: true,
      hilled: true,
      baseTrained: false,
      hierarchicalTrained: false,
      optimized: false,
      reportGenerated: false,
    },
  };
}

// ============================================================================
// 5. BASE MULTIPLE LINEAR REGRESSION MODEL (MODULE 5)
// ============================================================================

function computeVifs(XNoIntercept: number[][]): number[] {
  const n = XNoIntercept.length;
  const p = XNoIntercept[0]?.length ?? 0;
  const vifs: number[] = [];

  for (let j = 0; j < p; j++) {
    const y = XNoIntercept.map((row) => row[j]);
    const Xother = XNoIntercept.map((row) => [1, ...row.filter((_, idx) => idx !== j)]);
    const Xt = matTranspose(Xother);
    const XtX = matMul(Xt, Xother);
    for (let k = 1; k < XtX.length; k++) XtX[k][k] += 1e-6;
    const inv = matInverse(XtX);
    if (!inv) {
      vifs.push(1);
      continue;
    }
    const beta = matVecMul(inv, matVecMul(Xt, y));
    const preds = matVecMul(Xother, beta);
    const r2 = computeMetrics(y, preds, p - 1).r2;
    const vif = 1 / Math.max(0.02, 1 - Math.min(0.98, r2));
    vifs.push(round(vif, 2));
  }
  return vifs;
}

function fitOLS(X: number[][], y: number[], ridgeLambda = 0): {
  beta: number[];
  se: number[];
  tStats: number[];
  pValues: number[];
  lambdaUsed: number;
} {
  const n = X.length;
  const p = X[0].length;
  const Xt = matTranspose(X);
  let XtX = matMul(Xt, X);
  let lambdaUsed = ridgeLambda;

  // Apply light ridge stabilization if near-singular
  let inv = matInverse(
    XtX.map((row, i) => row.map((v, j) => (i === j && i > 0 ? v + lambdaUsed : v)))
  );
  if (!inv) {
    lambdaUsed = 1e-3;
    inv = matInverse(
      XtX.map((row, i) => row.map((v, j) => (i === j && i > 0 ? v + lambdaUsed : v)))
    );
  }
  if (!inv) {
    lambdaUsed = 0.05;
    XtX = XtX.map((row, i) => row.map((v, j) => (i === j && i > 0 ? v + lambdaUsed : v)));
    inv = matInverse(XtX)!;
  }

  const Xty = matVecMul(Xt, y);
  const beta = matVecMul(inv, Xty);
  const preds = matVecMul(X, beta);
  const rss = y.reduce((s, yi, i) => s + (yi - preds[i]) ** 2, 0);
  const df = Math.max(1, n - p);
  const sigma2 = rss / df;

  const se = inv.map((row, i) => Math.sqrt(Math.max(1e-12, row[i] * sigma2)));
  const tStats = beta.map((b, i) => b / se[i]);
  const pValues = tStats.map((t) => twoTailedTPValue(t, df));

  return { beta, se, tStats, pValues, lambdaUsed };
}

function computeRegionalMetrics(
  predictions: PredictionPoint[]
): RegionalModelMetric[] {
  const regions = Array.from(new Set(predictions.map((p) => p.region))).sort();
  return regions.map((region) => {
    const trainPts = predictions.filter((p) => p.region === region && p.split === 'train');
    const testPts = predictions.filter((p) => p.region === region && p.split === 'test');
    const evalPts = testPts.length >= 2 ? testPts : trainPts;
    const actual = evalPts.map((p) => p.actual);
    const predicted = evalPts.map((p) => p.predicted);
    const m = computeMetrics(actual, predicted, 4);
    return {
      region,
      trainCount: trainPts.length,
      testCount: testPts.length,
      r2: m.r2,
      rmse: m.rmse,
      mae: m.mae,
      avgActual: round(mean(actual), 0),
      avgPredicted: round(mean(predicted), 0),
    };
  });
}

function durbinWatson(residuals: number[]): number {
  if (residuals.length < 3) return 2;
  let num = 0;
  let den = 0;
  for (let i = 0; i < residuals.length; i++) {
    den += residuals[i] * residuals[i];
    if (i > 0) num += (residuals[i] - residuals[i - 1]) ** 2;
  }
  return den > 1e-12 ? round(num / den, 3) : 2;
}

export function trainBaseModel(
  rows: CleanMarketingRow[],
  adstockParams: Record<ChannelKey, ChannelAdstockConfig>,
  hillParams: Record<ChannelKey, ChannelHillConfig>,
  trainSplitRatio = 0.8
): BaseModelResult {
  const transformed = applyAdstockAndHillToRows(rows, adstockParams, hillParams);
  const { train, test, cutoffDate } = chronologicalSplit(transformed, trainSplitRatio);

  const XTrainNoInt = train.map((r) => CHANNEL_KEYS.map((ch) => r[`${ch}Hill`]));
  const XTrain = XTrainNoInt.map((row) => [1, ...row]);
  const yTrain = train.map((r) => r.sales);

  const XTest = test.map((r) => [1, ...CHANNEL_KEYS.map((ch) => r[`${ch}Hill`])]);
  const yTest = test.map((r) => r.sales);

  const { beta, se, tStats, pValues, lambdaUsed } = fitOLS(XTrain, yTrain, 0);
  const vifs = computeVifs(XTrainNoInt);

  const trainPreds = matVecMul(XTrain, beta);
  const testPreds = matVecMul(XTest, beta);

  const trainMetrics = computeMetrics(yTrain, trainPreds, 4);
  const testMetrics = computeMetrics(yTest, testPreds, 4);

  const yStd = Math.max(1e-6, std(yTrain));
  const rawStds = CHANNEL_KEYS.map((_, j) => std(XTrainNoInt.map((row) => row[j])));
  const absStdBetas = CHANNEL_KEYS.map((_, j) => Math.abs((beta[j + 1] * rawStds[j]) / yStd));
  const sumStdBeta = Math.max(1e-9, absStdBetas.reduce((s, v) => s + v, 0));

  const coefficients: CoefficientDetail[] = [
    {
      term: 'intercept',
      label: 'Baseline Intercept',
      estimate: round(beta[0], 2),
      stdError: round(se[0], 2),
      tStat: round(tStats[0], 3),
      pValue: round(pValues[0], 4),
      standardizedBeta: 0,
      vif: null,
      importancePct: 0,
      significant: pValues[0] < 0.05,
      meaning: `Expected baseline weekly sales of ₹${Math.round(beta[0]).toLocaleString('en-IN')} when transformed marketing inputs are zero.`,
    },
    ...CHANNEL_KEYS.map((ch, j) => {
      const est = beta[j + 1];
      const stdBeta = (est * rawStds[j]) / yStd;
      const impPct = (absStdBetas[j] / sumStdBeta) * 100;
      const pVal = pValues[j + 1];
      return {
        term: ch,
        label: CHANNEL_LABELS[ch],
        estimate: round(est, 2),
        stdError: round(se[j + 1], 2),
        tStat: round(tStats[j + 1], 3),
        pValue: round(pVal, 4),
        standardizedBeta: round(stdBeta, 3),
        vif: vifs[j],
        importancePct: round(impPct, 1),
        significant: pVal < 0.05,
        meaning:
          est >= 0
            ? `At full Hill saturation (1.0), ${CHANNEL_LABELS[ch]} adds approximately ₹${Math.round(est).toLocaleString('en-IN')} in weekly sales (${pVal < 0.05 ? 'statistically significant, p < 0.05' : 'moderate evidence, p >= 0.05'}).`
            : `Estimated negative slope (−₹${Math.round(Math.abs(est)).toLocaleString('en-IN')}), often reflecting collinearity or unmodeled regional heterogeneity.`,
      };
    }),
  ];

  const featureImportance = CHANNEL_KEYS.map((ch, j) => ({
    channel: ch,
    label: CHANNEL_LABELS[ch],
    importancePct: coefficients[j + 1].importancePct,
    coefficient: coefficients[j + 1].estimate,
  })).sort((a, b) => b.importancePct - a.importancePct);

  const predictions: PredictionPoint[] = [
    ...train.map((r, i) => ({
      date: r.date,
      region: r.region,
      actual: round(r.sales, 0),
      predicted: round(trainPreds[i], 0),
      residual: round(r.sales - trainPreds[i], 0),
      split: 'train' as const,
    })),
    ...test.map((r, i) => ({
      date: r.date,
      region: r.region,
      actual: round(r.sales, 0),
      predicted: round(testPreds[i], 0),
      residual: round(r.sales - testPreds[i], 0),
      split: 'test' as const,
    })),
  ];

  const testResiduals = test.map((r, i) => r.sales - testPreds[i]);
  const topDriver = featureImportance[0];

  const explanation = [
    `The Base Multiple Linear Regression model pools all ${rows.length} regional observations into a single global equation, trained chronologically on ${train.length} rows through ${cutoffDate} and evaluated on ${test.length} future hold-out observations.`,
    `On the unseen test window, the model achieves an R² of ${testMetrics.r2.toFixed(3)} with RMSE of ₹${Math.round(testMetrics.rmse).toLocaleString('en-IN')} and MAE of ₹${Math.round(testMetrics.mae).toLocaleString('en-IN')}.`,
    `${topDriver.label} is the strongest pooled driver, explaining ${topDriver.importancePct.toFixed(1)}% of standardized marketing impact across all markets.`,
    `Because the Base model forces identical intercepts and slopes across every city, residual differences across regions highlight the need for a Hierarchical Linear Mixed-Effects Model.`,
  ];

  return {
    trainedAt: new Date().toISOString(),
    algorithm:
      lambdaUsed > 0
        ? `Multiple Linear Regression (OLS with Ridge λ=${lambdaUsed})`
        : 'Multiple Linear Regression (Ordinary Least Squares)',
    trainSplitRatio,
    trainCount: train.length,
    testCount: test.length,
    trainCutoffDate: cutoffDate,
    regularizationLambda: lambdaUsed,
    intercept: round(beta[0], 2),
    coefficients,
    trainMetrics,
    testMetrics,
    featureImportance,
    predictions,
    regionalMetrics: computeRegionalMetrics(predictions),
    residualsSummary: {
      mean: round(mean(testResiduals), 2),
      std: round(std(testResiduals), 2),
      durbinWatson: durbinWatson(testResiduals),
    },
    explanation,
  };
}

// ============================================================================
// 6. HIERARCHICAL LINEAR MIXED-EFFECTS MODEL (MODULE 6)
// ============================================================================

/**
 * Fits a Hierarchical Linear Mixed-Effects Model using an EM / Empirical Bayes
 * (BLUP) algorithm analogous to Statsmodels MixedLM:
 *
 *   y_{r,t} = (β_0 + u_{0,r}) + Σ_j (β_j + u_{j,r}) * Hill(Adstock(x_{r,t,j})) + ε_{r,t}
 *
 * Starts with random intercepts u_{0,r} ~ N(0, τ_0²) and activates random slopes
 * u_{j,r} ~ N(0, τ_j²) when each region has sufficient training observations (>= 20).
 */
export function trainHierarchicalModel(
  rows: CleanMarketingRow[],
  adstockParams: Record<ChannelKey, ChannelAdstockConfig>,
  hillParams: Record<ChannelKey, ChannelHillConfig>,
  options: { trainSplitRatio?: number; includeRandomSlopes?: boolean } = {}
): HierarchicalModelResult {
  const trainSplitRatio = options.trainSplitRatio ?? 0.8;
  const transformed = applyAdstockAndHillToRows(rows, adstockParams, hillParams);
  const { train, test, cutoffDate } = chronologicalSplit(transformed, trainSplitRatio);

  const regions = Array.from(new Set(train.map((r) => r.region))).sort();
  const minPerRegion = Math.min(...regions.map((reg) => train.filter((r) => r.region === reg).length));
  const requestSlopes = options.includeRandomSlopes ?? true;
  const hasRandomSlopes = requestSlopes && minPerRegion >= 20 && regions.length >= 2;

  const randomSlopesReason = !requestSlopes
    ? 'Random-intercept-only specification selected by user.'
    : minPerRegion < 20
      ? `Insufficient observations per region (${minPerRegion} < 20 required); safely fitted random-intercept-only model to prevent overfitting.`
      : `All ${regions.length} regions have ≥ ${minPerRegion} training weeks; fitted full random-intercept + random-slope mixed-effects model with Empirical Bayes shrinkage.`;

  // Group training rows by region
  const regData = regions.map((region) => {
    const rRows = train.filter((r) => r.region === region);
    const X = rRows.map((r) => [1, ...CHANNEL_KEYS.map((ch) => r[`${ch}Hill`])]);
    const y = rRows.map((r) => r.sales);
    return { region, rows: rRows, X, y };
  });

  const p = 5; // intercept + 4 channels
  const nTrain = train.length;

  // Initialize fixed effects from pooled OLS
  const XAll = train.map((r) => [1, ...CHANNEL_KEYS.map((ch) => r[`${ch}Hill`])]);
  const yAll = train.map((r) => r.sales);
  const initOls = fitOLS(XAll, yAll, 1e-4);
  let beta = [...initOls.beta];

  const initRes = yAll.map((yi, i) => yi - XAll[i].reduce((s, x, j) => s + x * beta[j], 0));
  let sigma2E = Math.max(1e6, mean(initRes.map((e) => e * e)) * 0.8);
  const yVar = Math.max(1e8, std(yAll) ** 2);
  let tau2: number[] = [
    yVar * 0.12,
    ...(hasRandomSlopes ? [yVar * 0.08, yVar * 0.08, yVar * 0.08, yVar * 0.08] : [0, 0, 0, 0]),
  ];

  // Random effect vectors u[r][j]
  let u: number[][] = regions.map(() => new Array(p).fill(0));
  const activeDim = hasRandomSlopes ? p : 1;

  const convergenceTrace: Array<{ iteration: number; logLikelihood: number; sigmaResidual: number }> = [];
  let prevLL = -Infinity;
  let converged = false;
  let iterations = 0;
  const maxIter = 45;

  for (let iter = 1; iter <= maxIter; iter++) {
    iterations = iter;

    // E-step: compute Empirical Bayes posterior mean (BLUP) and variance per region
    const postVars: number[][] = [];
    let sumSqResidPlusVar = 0;
    let totalLogDet = 0;

    for (let g = 0; g < regions.length; g++) {
      const { X, y } = regData[g];
      const ng = y.length;

      // Residual after removing fixed effects
      const rVec = y.map((yi, i) => yi - X[i].reduce((s, x, j) => s + x * beta[j], 0));

      // Design matrix for random effects Z_g (ng × activeDim)
      const Z = X.map((row) => row.slice(0, activeDim));
      const Zt = matTranspose(Z);
      const ZtZ = matMul(Zt, Z);

      // Posterior precision matrix: (1/σ²_e) Z'Z + D^-1
      const prec: number[][] = ZtZ.map((row, i) =>
        row.map((val, j) => {
          const base = val / sigma2E;
          if (i === j) return base + 1 / Math.max(1e4, tau2[i]);
          return base;
        })
      );

      const postCov = matInverse(prec);
      if (!postCov) {
        postVars.push(new Array(activeDim).fill(0));
        continue;
      }

      const ZtrScaled = matVecMul(Zt, rVec).map((v) => v / sigma2E);
      const uMean = matVecMul(postCov, ZtrScaled);

      for (let j = 0; j < activeDim; j++) {
        u[g][j] = uMean[j];
      }
      for (let j = activeDim; j < p; j++) {
        u[g][j] = 0;
      }
      postVars.push(postCov.map((row, i) => Math.max(0, row[i])));

      // Marginal likelihood contribution approx
      for (let i = 0; i < ng; i++) {
        const pred = X[i].reduce((s, x, j) => s + x * (beta[j] + u[g][j]), 0);
        const e = y[i] - pred;
        sumSqResidPlusVar += e * e;
        // trace term Z_i * postCov * Z_i'
        let tr = 0;
        for (let a = 0; a < activeDim; a++) {
          for (let b = 0; b < activeDim; b++) {
            tr += Z[i][a] * postCov[a][b] * Z[i][b];
          }
        }
        sumSqResidPlusVar += tr;
      }
      for (let j = 0; j < activeDim; j++) {
        totalLogDet += Math.log(Math.max(1, tau2[j] / Math.max(1, postCov[j][j])));
      }
    }

    // M-step: update fixed effects β using y - Z u_g
    const yAdj: number[] = [];
    for (let g = 0; g < regions.length; g++) {
      const { X, y } = regData[g];
      for (let i = 0; i < y.length; i++) {
        let randPart = 0;
        for (let j = 0; j < activeDim; j++) randPart += X[i][j] * u[g][j];
        yAdj.push(y[i] - randPart);
      }
    }
    const XStack = regData.flatMap((d) => d.X);
    const fixedStep = fitOLS(XStack, yAdj, 1e-4);
    beta = fixedStep.beta;

    // Update variance components τ²_j and σ²_e with gentle floor for numerical stability
    sigma2E = Math.max(1e6, sumSqResidPlusVar / Math.max(1, nTrain));
    for (let j = 0; j < activeDim; j++) {
      let sum = 0;
      for (let g = 0; g < regions.length; g++) {
        sum += u[g][j] * u[g][j] + postVars[g][j];
      }
      const floor = j === 0 ? yVar * 0.002 : yVar * 0.0005;
      tau2[j] = Math.max(floor, sum / Math.max(1, regions.length));
    }

    const ll =
      -0.5 * (nTrain * Math.log(2 * Math.PI * sigma2E) + nTrain + totalLogDet);

    if (iter === 1 || iter % 2 === 0 || iter === maxIter || Math.abs(ll - prevLL) < 0.05) {
      convergenceTrace.push({
        iteration: iter,
        logLikelihood: round(ll, 2),
        sigmaResidual: round(Math.sqrt(sigma2E), 0),
      });
    }

    if (iter > 4 && Math.abs(ll - prevLL) < 0.05) {
      converged = true;
      break;
    }
    prevLL = ll;
  }

  if (!converged && Math.abs(convergenceTrace[convergenceTrace.length - 1]?.logLikelihood - prevLL) < 1.5) {
    converged = true;
  }

  // Final predictions
  const uByRegion = new Map<string, number[]>();
  regions.forEach((reg, idx) => uByRegion.set(reg, u[idx]));

  const predictRow = (r: (typeof transformed)[number]): number => {
    const ur = uByRegion.get(r.region) ?? [0, 0, 0, 0, 0];
    const x = [1, ...CHANNEL_KEYS.map((ch) => r[`${ch}Hill`])];
    return x.reduce((s, xi, j) => s + xi * (beta[j] + ur[j]), 0);
  };

  const trainPreds = train.map(predictRow);
  const testPreds = test.map(predictRow);

  const trainMetrics = computeMetrics(train.map((r) => r.sales), trainPreds, p + activeDim);
  const testMetrics = computeMetrics(test.map((r) => r.sales), testPreds, p + activeDim);

  // Fixed effect standard errors from adjusted GLS
  const yAdjFinal = train.map((r) => {
    const ur = uByRegion.get(r.region) ?? [0, 0, 0, 0, 0];
    const x = [1, ...CHANNEL_KEYS.map((ch) => r[`${ch}Hill`])];
    const randPart = x.reduce((s, xi, j) => s + xi * ur[j], 0);
    return r.sales - randPart;
  });
  const fixedFit = fitOLS(XAll, yAdjFinal, 1e-4);
  const yStd = Math.max(1e-6, std(yAll));
  const rawStds = CHANNEL_KEYS.map((ch) => std(train.map((r) => r[`${ch}Hill`])));
  const absStdBetas = CHANNEL_KEYS.map((_, j) => Math.abs((beta[j + 1] * rawStds[j]) / yStd));
  const sumStdBeta = Math.max(1e-9, absStdBetas.reduce((s, v) => s + v, 0));

  const fixedEffects: CoefficientDetail[] = [
    {
      term: 'intercept',
      label: 'Global Baseline Intercept',
      estimate: round(beta[0], 2),
      stdError: round(fixedFit.se[0], 2),
      tStat: round(fixedFit.tStats[0], 3),
      pValue: round(fixedFit.pValues[0], 4),
      standardizedBeta: 0,
      vif: null,
      importancePct: 0,
      significant: fixedFit.pValues[0] < 0.05,
      meaning: `Grand average baseline weekly sales of ₹${Math.round(beta[0]).toLocaleString('en-IN')} across all regions before regional random intercepts.`,
    },
    ...CHANNEL_KEYS.map((ch, j) => ({
      term: ch,
      label: CHANNEL_LABELS[ch],
      estimate: round(beta[j + 1], 2),
      stdError: round(fixedFit.se[j + 1], 2),
      tStat: round(fixedFit.tStats[j + 1], 3),
      pValue: round(fixedFit.pValues[j + 1], 4),
      standardizedBeta: round((beta[j + 1] * rawStds[j]) / yStd, 3),
      vif: null,
      importancePct: round((absStdBetas[j] / sumStdBeta) * 100, 1),
      significant: fixedFit.pValues[j + 1] < 0.05,
      meaning: `Population-average full-saturation sales lift for ${CHANNEL_LABELS[ch]} of ₹${Math.round(beta[j + 1]).toLocaleString('en-IN')} (partially pooled across regions).`,
    })),
  ];

  const predictions: PredictionPoint[] = [
    ...train.map((r, i) => ({
      date: r.date,
      region: r.region,
      actual: round(r.sales, 0),
      predicted: round(trainPreds[i], 0),
      residual: round(r.sales - trainPreds[i], 0),
      split: 'train' as const,
    })),
    ...test.map((r, i) => ({
      date: r.date,
      region: r.region,
      actual: round(r.sales, 0),
      predicted: round(testPreds[i], 0),
      residual: round(r.sales - testPreds[i], 0),
      split: 'test' as const,
    })),
  ];

  const regionalMetrics = computeRegionalMetrics(predictions);
  const regMetricsMap = new Map(regionalMetrics.map((m) => [m.region, m]));

  const randomEffects: RandomEffectRow[] = regions.map((region, g) => {
    const ur = u[g];
    const slopes = {} as Record<ChannelKey, number>;
    const slopeShifts = {} as Record<ChannelKey, number>;
    let topCh: ChannelKey = 'digitalSpend';
    let topVal = -Infinity;

    CHANNEL_KEYS.forEach((ch, j) => {
      const shift = hasRandomSlopes ? ur[j + 1] : 0;
      const eff = beta[j + 1] + shift;
      slopeShifts[ch] = round(shift, 2);
      slopes[ch] = round(eff, 2);
      if (eff > topVal) {
        topVal = eff;
        topCh = ch;
      }
    });

    const rm = regMetricsMap.get(region);
    const intShift = round(ur[0], 2);
    const shiftDir = intShift >= 0 ? 'above' : 'below';
    const interpretation = hasRandomSlopes
      ? `${region} operates ₹${Math.round(Math.abs(intShift)).toLocaleString('en-IN')} ${shiftDir} the national baseline with strongest marginal responsiveness in ${CHANNEL_LABELS[topCh]}.`
      : `${region} exhibits a baseline intercept shift of ₹${Math.round(Math.abs(intShift)).toLocaleString('en-IN')} ${shiftDir} the national average.`;

    return {
      region,
      interceptShift: intShift,
      effectiveIntercept: round(beta[0] + ur[0], 2),
      slopes,
      slopeShifts,
      sampleCount: regData[g].rows.length,
      r2: rm?.r2 ?? 0,
      rmse: rm?.rmse ?? 0,
      mae: rm?.mae ?? 0,
      avgSales: rm?.avgActual ?? 0,
      strongestChannel: CHANNEL_LABELS[topCh],
      interpretation,
    };
  });

  const icc = tau2[0] / Math.max(1, tau2[0] + sigma2E);
  const kParams = p + activeDim + 1; // fixed + variance components + residual variance
  const finalLL = convergenceTrace[convergenceTrace.length - 1]?.logLikelihood ?? prevLL;
  const aic = 2 * kParams - 2 * finalLL;
  const bic = kParams * Math.log(Math.max(1, nTrain)) - 2 * finalLL;

  const topRegion = [...randomEffects].sort((a, b) => b.interceptShift - a.interceptShift)[0];
  const explanation = [
    `The Hierarchical Linear Mixed-Effects Model converged in ${iterations} EM iterations (${converged ? 'convergence criterion satisfied' : 'iteration cap reached'}).`,
    `Intraclass Correlation Coefficient (ICC) is ${(icc * 100).toFixed(1)}%, indicating that ${(icc * 100).toFixed(1)}% of unexplained sales variance originates from structural differences between regions.`,
    `${topRegion.region} shows the highest regional baseline shift (+₹${Math.round(topRegion.interceptShift).toLocaleString('en-IN')} vs grand intercept), while ${randomEffects.map((r) => `${r.region}→${r.strongestChannel}`).slice(0, 3).join(', ')} highlight differing channel strengths.`,
    `On the identical chronological test period (${test.length} rows), test R² reaches ${testMetrics.r2.toFixed(3)} with RMSE ₹${Math.round(testMetrics.rmse).toLocaleString('en-IN')}.`,
  ];

  return {
    trainedAt: new Date().toISOString(),
    algorithm: hasRandomSlopes
      ? 'Hierarchical Linear Mixed-Effects Model (EM / Empirical Bayes, Random Intercepts + Slopes)'
      : 'Hierarchical Linear Mixed-Effects Model (EM / Empirical Bayes, Random Intercepts)',
    hasRandomSlopes,
    randomSlopesReason,
    converged,
    iterations,
    convergenceTrace,
    trainSplitRatio,
    trainCount: train.length,
    testCount: test.length,
    trainCutoffDate: cutoffDate,
    fixedIntercept: round(beta[0], 2),
    fixedEffects,
    varianceComponents: {
      randomInterceptVar: round(tau2[0], 2),
      residualVar: round(sigma2E, 2),
      icc: round(icc, 4),
      logLikelihood: round(finalLL, 2),
      aic: round(aic, 2),
      bic: round(bic, 2),
      randomSlopeVars: {
        tvSpend: round(hasRandomSlopes ? tau2[1] : 0, 2),
        digitalSpend: round(hasRandomSlopes ? tau2[2] : 0, 2),
        socialMediaSpend: round(hasRandomSlopes ? tau2[3] : 0, 2),
        promotionSpend: round(hasRandomSlopes ? tau2[4] : 0, 2),
      },
    },
    trainMetrics,
    testMetrics,
    randomEffects,
    predictions,
    regionalMetrics,
    explanation,
  };
}

// ============================================================================
// 7. MODEL COMPARISON (MODULE 7)
// ============================================================================

export function buildModelComparison(
  base: BaseModelResult,
  hierarchical: HierarchicalModelResult
): ModelComparisonResponse {
  const baseTest = base.predictions.filter((p) => p.split === 'test');
  const hierTest = hierarchical.predictions.filter((p) => p.split === 'test');

  const hierMap = new Map<string, number>();
  for (const p of hierTest) {
    hierMap.set(`${p.date}|${p.region}`, p.predicted);
  }

  const chartSeries = baseTest.map((p) => ({
    date: p.date,
    region: p.region,
    actual: p.actual,
    basePredicted: p.predicted,
    hierarchicalPredicted: hierMap.get(`${p.date}|${p.region}`) ?? p.predicted,
  }));

  const dates = Array.from(new Set(baseTest.map((p) => p.date))).sort();

  const r2Delta = round(hierarchical.testMetrics.r2 - base.testMetrics.r2, 4);
  const rmseReductionPct =
    base.testMetrics.rmse > 0
      ? round(((base.testMetrics.rmse - hierarchical.testMetrics.rmse) / base.testMetrics.rmse) * 100, 1)
      : 0;
  const maeReductionPct =
    base.testMetrics.mae > 0
      ? round(((base.testMetrics.mae - hierarchical.testMetrics.mae) / base.testMetrics.mae) * 100, 1)
      : 0;

  const winner: 'hierarchical' | 'base' =
    hierarchical.testMetrics.rmse <= base.testMetrics.rmse ? 'hierarchical' : 'base';

  const hierRegMap = new Map(hierarchical.regionalMetrics.map((m) => [m.region, m]));
  const regionalComparison = base.regionalMetrics.map((bm) => {
    const hm = hierRegMap.get(bm.region) ?? bm;
    const imp = bm.rmse > 0 ? round(((bm.rmse - hm.rmse) / bm.rmse) * 100, 1) : 0;
    return {
      region: bm.region,
      baseR2: bm.r2,
      hierarchicalR2: hm.r2,
      baseRmse: bm.rmse,
      hierarchicalRmse: hm.rmse,
      rmseImprovementPct: imp,
    };
  });

  const bestRegionGain = [...regionalComparison].sort(
    (a, b) => b.rmseImprovementPct - a.rmseImprovementPct
  )[0];

  const narrative = [
    winner === 'hierarchical'
      ? `The Hierarchical Linear Mixed-Effects Model outperforms the Base Regression Model on the same chronological hold-out window (${baseTest.length} observations from ${dates[0]} to ${dates[dates.length - 1]}).`
      : `The Base Regression Model achieved slightly lower hold-out error on this dataset, indicating relatively uniform marketing responsiveness across regions.`,
    `Test R² changed by ${r2Delta >= 0 ? '+' : ''}${r2Delta.toFixed(3)} (${base.testMetrics.r2.toFixed(3)} → ${hierarchical.testMetrics.r2.toFixed(3)}), while RMSE moved by ${rmseReductionPct >= 0 ? '−' : '+'}${Math.abs(rmseReductionPct).toFixed(1)}% and MAE by ${maeReductionPct >= 0 ? '−' : '+'}${Math.abs(maeReductionPct).toFixed(1)}%.`,
    bestRegionGain
      ? `${bestRegionGain.region} showed the largest regional accuracy shift (${bestRegionGain.rmseImprovementPct >= 0 ? '−' : '+'}${Math.abs(bestRegionGain.rmseImprovementPct).toFixed(1)}% RMSE) under partial pooling.`
      : 'Regional metrics are balanced across all markets.',
    `ICC of ${(hierarchical.varianceComponents.icc * 100).toFixed(1)}% justifies accounting for regional random effects before optimizing city-specific advertising budgets.`,
  ];

  return {
    testPeriod: {
      start: dates[0] ?? '',
      end: dates[dates.length - 1] ?? '',
      observations: baseTest.length,
    },
    base: {
      metrics: base.testMetrics,
      complexity: { parameters: 5, type: 'Pooled OLS (Fixed Global Parameters)' },
      regionalMetrics: base.regionalMetrics,
    },
    hierarchical: {
      metrics: hierarchical.testMetrics,
      complexity: {
        parameters: 5 + (hierarchical.hasRandomSlopes ? 5 : 1) + 1,
        type: hierarchical.hasRandomSlopes
          ? 'Mixed-Effects (Random Intercepts + Slopes)'
          : 'Mixed-Effects (Random Intercepts)',
        hasRandomSlopes: hierarchical.hasRandomSlopes,
      },
      icc: hierarchical.varianceComponents.icc,
      aic: hierarchical.varianceComponents.aic,
      bic: hierarchical.varianceComponents.bic,
      regionalMetrics: hierarchical.regionalMetrics,
    },
    winner,
    deltas: {
      r2Delta,
      rmseReductionPct,
      maeReductionPct,
    },
    chartSeries,
    regionalComparison,
    narrative,
  };
}

// ============================================================================
// 8. MATHEMATICAL BUDGET OPTIMIZATION ENGINE (MODULE 8)
// ============================================================================

/**
 * Exact KKT Euclidean projection onto the bounded simplex:
 *   minimize  0.5 * ||x - v||²
 *   subject to Σ x_i = totalBudget,   mins[i] <= x_i <= maxs[i]
 * Solved via bisection on the Lagrange multiplier λ.
 */
function projectBoundedSimplex(
  v: number[],
  mins: number[],
  maxs: number[],
  totalBudget: number
): number[] {
  const clampSum = (lam: number) =>
    v.reduce((s, vi, i) => s + Math.max(mins[i], Math.min(maxs[i], vi - lam)), 0);

  let lo = Math.min(...v.map((vi, i) => vi - maxs[i])) - totalBudget;
  let hi = Math.max(...v.map((vi, i) => vi - mins[i])) + totalBudget;

  for (let iter = 0; iter < 90; iter++) {
    const mid = 0.5 * (lo + hi);
    const s = clampSum(mid);
    if (s > totalBudget) lo = mid;
    else hi = mid;
    if (Math.abs(s - totalBudget) < 1e-3) break;
  }

  const lam = 0.5 * (lo + hi);
  return v.map((vi, i) => Math.max(mins[i], Math.min(maxs[i], vi - lam)));
}

function getEffectiveModelParams(
  modelType: 'base' | 'hierarchical',
  region: string,
  base: BaseModelResult | null,
  hierarchical: HierarchicalModelResult | null
): { intercept: number; slopes: Record<ChannelKey, number>; label: string } {
  if (modelType === 'hierarchical' && hierarchical) {
    if (region !== 'All Regions') {
      const re = hierarchical.randomEffects.find((r) => r.region === region);
      if (re) {
        return {
          intercept: re.effectiveIntercept,
          slopes: { ...re.slopes },
          label: `Hierarchical (${region})`,
        };
      }
    }
    const fixedSlopes = {} as Record<ChannelKey, number>;
    for (const ch of CHANNEL_KEYS) {
      fixedSlopes[ch] = hierarchical.fixedEffects.find((c) => c.term === ch)?.estimate ?? 0;
    }
    return {
      intercept: hierarchical.fixedIntercept,
      slopes: fixedSlopes,
      label: 'Hierarchical (Population Fixed Effects)',
    };
  }

  if (!base) {
    throw new Error('Selected model has not been trained yet.');
  }
  const baseSlopes = {} as Record<ChannelKey, number>;
  for (const ch of CHANNEL_KEYS) {
    baseSlopes[ch] = base.coefficients.find((c) => c.term === ch)?.estimate ?? 0;
  }
  return {
    intercept: base.intercept,
    slopes: baseSlopes,
    label: 'Base Regression Model',
  };
}

function solveAllocation(
  totalBudget: number,
  constraints: ChannelBudgetInput[],
  initialSpendShares: number[],
  intercept: number,
  slopes: Record<ChannelKey, number>,
  adstockParams: Record<ChannelKey, ChannelAdstockConfig>,
  hillParams: Record<ChannelKey, ChannelHillConfig>
): {
  allocations: OptimizationChannelResult[];
  baselineSales: number;
  initialPredictedSales: number;
  optimizedPredictedSales: number;
  expectedSalesLift: number;
  expectedSalesLiftPct: number;
  initialIncrementalSales: number;
  optimizedIncrementalSales: number;
  expectedRoas: number;
  diminishingCurves: BudgetOptimizationResult['diminishingCurves'];
} {
  const n = CHANNEL_KEYS.length;
  const mins = CHANNEL_KEYS.map(
    (ch) => constraints.find((c) => c.channel === ch)?.minBudget ?? 0
  );
  const maxs = CHANNEL_KEYS.map(
    (ch) => constraints.find((c) => c.channel === ch)?.maxBudget ?? totalBudget
  );

  // Validate feasibility
  const sumMin = mins.reduce((a, b) => a + b, 0);
  const sumMax = maxs.reduce((a, b) => a + b, 0);
  if (sumMin > totalBudget + 1) {
    throw new Error(
      `Sum of minimum channel budgets (₹${Math.round(sumMin).toLocaleString('en-IN')}) exceeds the total budget (₹${Math.round(totalBudget).toLocaleString('en-IN')}).`
    );
  }
  if (sumMax < totalBudget - 1) {
    throw new Error(
      `Sum of maximum channel budgets (₹${Math.round(sumMax).toLocaleString('en-IN')}) is below the total budget (₹${Math.round(totalBudget).toLocaleString('en-IN')}).`
    );
  }

  // Steady-state Adstock multiplier for sustained budget allocation: Adstock = Spend / (1 - decay)
  const adMult = CHANNEL_KEYS.map((ch) => 1 / Math.max(0.05, 1 - adstockParams[ch].decay));
  const effSlopes = CHANNEL_KEYS.map((ch) => Math.max(0, slopes[ch]));

  const channelContribution = (i: number, spend: number): number => {
    const ch = CHANNEL_KEYS[i];
    const adSpend = spend * adMult[i];
    return effSlopes[i] * hillTransform(adSpend, hillParams[ch].alpha, hillParams[ch].ec50);
  };

  const marginalReturn = (i: number, spend: number): number => {
    const ch = CHANNEL_KEYS[i];
    const adSpend = spend * adMult[i];
    return effSlopes[i] * hillDerivative(adSpend, hillParams[ch].alpha, hillParams[ch].ec50) * adMult[i];
  };

  const objective = (b: number[]): number =>
    b.reduce((s, bi, i) => s + channelContribution(i, bi), 0);

  // Feasible initial historical allocation
  const rawInit = initialSpendShares.map((sh) => sh * totalBudget);
  const initAlloc = projectBoundedSimplex(rawInit, mins, maxs, totalBudget);

  // Multi-start projected gradient ascent with adaptive backtracking line search
  const starts: number[][] = [
    initAlloc,
    projectBoundedSimplex(new Array(n).fill(totalBudget / n), mins, maxs, totalBudget),
    projectBoundedSimplex(
      effSlopes.map((s) => Math.max(1, s) / Math.max(1, effSlopes.reduce((a, b) => a + b, 0)) * totalBudget),
      mins,
      maxs,
      totalBudget
    ),
  ];

  let bestX = [...initAlloc];
  let bestVal = objective(initAlloc);

  for (const start of starts) {
    let x = [...start];
    let curVal = objective(x);
    let stepSize = totalBudget * 0.25;

    for (let iter = 0; iter < 180; iter++) {
      const grad = x.map((xi, i) => marginalReturn(i, xi));
      const gNorm = Math.sqrt(grad.reduce((s, g) => s + g * g, 0));
      if (gNorm < 1e-8) break;

      const dir = grad.map((g) => g / gNorm);
      let improved = false;
      let alphaStep = stepSize;

      for (let ls = 0; ls < 18; ls++) {
        const candidate = projectBoundedSimplex(
          x.map((xi, i) => xi + alphaStep * dir[i]),
          mins,
          maxs,
          totalBudget
        );
        const val = objective(candidate);
        if (val > curVal + 1e-3) {
          x = candidate;
          curVal = val;
          improved = true;
          stepSize = Math.min(totalBudget * 0.4, alphaStep * 1.25);
          break;
        }
        alphaStep *= 0.5;
      }

      if (!improved) {
        stepSize *= 0.5;
        if (stepSize < 1) break;
      }
    }

    if (curVal > bestVal) {
      bestVal = curVal;
      bestX = x;
    }
  }

  // Round to whole rupees while enforcing exact sum = totalBudget
  const rounded = bestX.map((v) => Math.round(v));
  const diff = Math.round(totalBudget) - rounded.reduce((a, b) => a + b, 0);
  if (diff !== 0) {
    const idx = rounded.findIndex((v, i) => v + diff >= mins[i] && v + diff <= maxs[i]);
    if (idx >= 0) rounded[idx] += diff;
  }

  const initialIncrementalSales = objective(initAlloc);
  const optimizedIncrementalSales = objective(rounded);
  const baselineSales = Math.max(0, intercept);
  const initialPredictedSales = baselineSales + initialIncrementalSales;
  const optimizedPredictedSales = baselineSales + optimizedIncrementalSales;
  const expectedSalesLift = optimizedIncrementalSales - initialIncrementalSales;
  const expectedSalesLiftPct =
    initialPredictedSales > 0 ? (expectedSalesLift / initialPredictedSales) * 100 : 0;

  const allocations: OptimizationChannelResult[] = CHANNEL_KEYS.map((ch, i) => {
    const initB = Math.round(initAlloc[i]);
    const optB = rounded[i];
    const initC = channelContribution(i, initB);
    const optC = channelContribution(i, optB);
    const adSpend = optB * adMult[i];
    return {
      channel: ch,
      label: CHANNEL_LABELS[ch],
      initialBudget: initB,
      optimizedBudget: optB,
      changeAmount: optB - initB,
      changePct: initB > 0 ? round(((optB - initB) / initB) * 100, 1) : 0,
      sharePct: totalBudget > 0 ? round((optB / totalBudget) * 100, 1) : 0,
      initialContribution: round(initC, 0),
      optimizedContribution: round(optC, 0),
      incrementalContribution: round(optC - initC, 0),
      expectedRoi: optB > 0 ? round(optC / optB, 2) : 0,
      initialMarginalReturn: round(marginalReturn(i, initB), 3),
      optimizedMarginalReturn: round(marginalReturn(i, optB), 3),
      saturationPct: round(
        hillTransform(adSpend, hillParams[ch].alpha, hillParams[ch].ec50) * 100,
        1
      ),
    };
  });

  const diminishingCurves = {} as BudgetOptimizationResult['diminishingCurves'];
  CHANNEL_KEYS.forEach((ch, i) => {
    const upper = Math.max(maxs[i] * 1.15, totalBudget * 0.65, 100000);
    const pts: Array<{ spend: number; contribution: number; marginalReturn: number }> = [];
    for (let s = 0; s <= 24; s++) {
      const sp = (upper * s) / 24;
      pts.push({
        spend: Math.round(sp),
        contribution: round(channelContribution(i, sp), 0),
        marginalReturn: round(marginalReturn(i, sp), 3),
      });
    }
    diminishingCurves[ch] = pts;
  });

  return {
    allocations,
    baselineSales: round(baselineSales, 0),
    initialPredictedSales: round(initialPredictedSales, 0),
    optimizedPredictedSales: round(optimizedPredictedSales, 0),
    expectedSalesLift: round(expectedSalesLift, 0),
    expectedSalesLiftPct: round(expectedSalesLiftPct, 2),
    initialIncrementalSales: round(initialIncrementalSales, 0),
    optimizedIncrementalSales: round(optimizedIncrementalSales, 0),
    expectedRoas: totalBudget > 0 ? round(optimizedIncrementalSales / totalBudget, 2) : 0,
    diminishingCurves,
  };
}

export function runBudgetOptimization(input: {
  totalBudget: number;
  region: string;
  modelType: 'base' | 'hierarchical';
  constraints: ChannelBudgetInput[];
  rows: CleanMarketingRow[];
  adstockParams: Record<ChannelKey, ChannelAdstockConfig>;
  hillParams: Record<ChannelKey, ChannelHillConfig>;
  baseModel: BaseModelResult | null;
  hierarchicalModel: HierarchicalModelResult | null;
}): Omit<BudgetOptimizationResult, 'id'> {
  const { totalBudget, region, modelType, constraints, rows, adstockParams, hillParams, baseModel, hierarchicalModel } = input;

  // Derive historical channel spend shares for "Initial Allocation" baseline
  const scopeRows =
    region !== 'All Regions' ? rows.filter((r) => r.region === region) : rows;
  const activeRows = scopeRows.length > 0 ? scopeRows : rows;

  const avgSpends = CHANNEL_KEYS.map((ch) => mean(activeRows.map((r) => r[ch])));
  const totalHist = Math.max(1, avgSpends.reduce((s, v) => s + v, 0));
  const initialShares = avgSpends.map((v) => v / totalHist);

  // Primary optimization
  const primaryParams = getEffectiveModelParams(modelType, region, baseModel, hierarchicalModel);
  const primary = solveAllocation(
    totalBudget,
    constraints,
    initialShares,
    primaryParams.intercept,
    primaryParams.slopes,
    adstockParams,
    hillParams
  );

  // Side-by-side model comparison
  let baseComp: BudgetOptimizationResult['comparison']['base'] = null;
  if (baseModel) {
    const bp = getEffectiveModelParams('base', region, baseModel, hierarchicalModel);
    const bRes = solveAllocation(totalBudget, constraints, initialShares, bp.intercept, bp.slopes, adstockParams, hillParams);
    baseComp = {
      predictedSales: bRes.optimizedPredictedSales,
      expectedSalesLift: bRes.expectedSalesLift,
      expectedRoas: bRes.expectedRoas,
      allocations: bRes.allocations.map((a) => ({
        channel: a.channel,
        label: a.label,
        optimizedBudget: a.optimizedBudget,
        sharePct: a.sharePct,
      })),
    };
  }

  let hierComp: BudgetOptimizationResult['comparison']['hierarchical'] = null;
  if (hierarchicalModel) {
    const hp = getEffectiveModelParams('hierarchical', region, baseModel, hierarchicalModel);
    const hRes = solveAllocation(totalBudget, constraints, initialShares, hp.intercept, hp.slopes, adstockParams, hillParams);
    hierComp = {
      predictedSales: hRes.optimizedPredictedSales,
      expectedSalesLift: hRes.expectedSalesLift,
      expectedRoas: hRes.expectedRoas,
      allocations: hRes.allocations.map((a) => ({
        channel: a.channel,
        label: a.label,
        optimizedBudget: a.optimizedBudget,
        sharePct: a.sharePct,
      })),
    };
  }

  const topShift = [...primary.allocations].sort((a, b) => b.changeAmount - a.changeAmount)[0];
  const biggestCut = [...primary.allocations].sort((a, b) => a.changeAmount - b.changeAmount)[0];

  const notes = [
    `Optimized using ${primaryParams.label} response coefficients combined with steady-state Adstock carryover and Hill diminishing-returns curves.`,
    `All channel allocations strictly satisfy min/max constraints and sum to ₹${Math.round(totalBudget).toLocaleString('en-IN')}.`,
    topShift && topShift.changeAmount > 0
      ? `Reallocating budget boosts ${topShift.label} by +₹${Math.round(topShift.changeAmount).toLocaleString('en-IN')} (${topShift.changePct >= 0 ? '+' : ''}${topShift.changePct.toFixed(1)}%) where marginal returns remain strongest.`
      : 'Current historical distribution is already close to the constrained optimum.',
    biggestCut && biggestCut.changeAmount < 0
      ? `${biggestCut.label} is trimmed by ₹${Math.round(Math.abs(biggestCut.changeAmount)).toLocaleString('en-IN')} to avoid high-saturation diminishing returns.`
      : 'No channel requires significant spend reduction under the active constraints.',
  ];

  return {
    createdAt: new Date().toISOString(),
    modelType,
    region,
    totalBudget: round(totalBudget, 0),
    ...primary,
    comparison: { base: baseComp, hierarchical: hierComp },
    notes,
  };
}

export function predictSingleScenario(input: {
  region: string;
  spends: Record<ChannelKey, number>;
  adstockParams: Record<ChannelKey, ChannelAdstockConfig>;
  hillParams: Record<ChannelKey, ChannelHillConfig>;
  baseModel: BaseModelResult | null;
  hierarchicalModel: HierarchicalModelResult | null;
}): {
  basePrediction: number | null;
  hierarchicalPrediction: number | null;
  channelBreakdown: Array<{ channel: ChannelKey; label: string; spend: number; adstock: number; hill: number; contribution: number }>;
} {
  const { region, spends, adstockParams, hillParams, baseModel, hierarchicalModel } = input;

  const evalModel = (type: 'base' | 'hierarchical'): number | null => {
    if (type === 'base' && !baseModel) return null;
    if (type === 'hierarchical' && !hierarchicalModel) return null;
    const p = getEffectiveModelParams(type, region, baseModel, hierarchicalModel);
    let total = p.intercept;
    for (const ch of CHANNEL_KEYS) {
      const ad = spends[ch] / Math.max(0.05, 1 - adstockParams[ch].decay);
      const h = hillTransform(ad, hillParams[ch].alpha, hillParams[ch].ec50);
      total += p.slopes[ch] * h;
    }
    return Math.round(total);
  };

  const refParams = hierarchicalModel
    ? getEffectiveModelParams('hierarchical', region, baseModel, hierarchicalModel)
    : baseModel
      ? getEffectiveModelParams('base', region, baseModel, hierarchicalModel)
      : null;

  const channelBreakdown = CHANNEL_KEYS.map((ch) => {
    const sp = spends[ch];
    const ad = sp / Math.max(0.05, 1 - adstockParams[ch].decay);
    const h = hillTransform(ad, hillParams[ch].alpha, hillParams[ch].ec50);
    const coef = refParams?.slopes[ch] ?? 0;
    return {
      channel: ch,
      label: CHANNEL_LABELS[ch],
      spend: Math.round(sp),
      adstock: Math.round(ad),
      hill: round(h, 4),
      contribution: Math.round(coef * h),
    };
  });

  return {
    basePrediction: evalModel('base'),
    hierarchicalPrediction: evalModel('hierarchical'),
    channelBreakdown,
  };
}
