import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import type { CleanMarketingRow, DatasetPreviewResponse, MarketingRow } from '../types';
import { apiJson, formatCompactCurrency, formatCurrency } from '../lib/format';
import {
  ErrorBanner,
  KpiCard,
  LoadingState,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionIntro,
  SuccessNotice,
} from '../components/ui';
import type { NavSectionId } from '../components/Sidebar';

export function DatasetView({
  onWorkflowChanged,
  onNavigate,
}: {
  onWorkflowChanged: () => void;
  onNavigate: (id: NavSectionId) => void;
}) {
  const [preview, setPreview] = useState<DatasetPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Table pagination & filters
  const [page, setPage] = useState(1);
  const [regionFilter, setRegionFilter] = useState('All Regions');
  const [viewMode, setViewMode] = useState<'clean' | 'raw'>('clean');

  // Cleaning options
  const [imputationStrategy, setImputationStrategy] = useState<'region_median' | 'mean' | 'drop'>('region_median');
  const [removeDuplicates, setRemoveDuplicates] = useState(true);
  const [capOutliers, setCapOutliers] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadPreview = async (targetPage = page, reg = regionFilter, mode = viewMode) => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(targetPage),
        pageSize: '12',
        view: mode,
        ...(reg !== 'All Regions' ? { region: reg } : {}),
      });
      const res = await apiJson<DatasetPreviewResponse>(`/api/dataset/preview?${qs.toString()}`);
      setPreview(res);
      if (res.dataset && !res.dataset.isCleaned && mode === 'clean') {
        setViewMode('raw');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dataset preview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPreview(1, 'All Regions', viewMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    setSuccess(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiJson<{ message: string }>('/api/dataset/upload', {
        method: 'POST',
        body: formData,
      });
      setSuccess(`${res.message} Review missing values and click "Validate & Clean Data" to continue.`);
      setPage(1);
      setRegionFilter('All Regions');
      setViewMode('raw');
      await loadPreview(1, 'All Regions', 'raw');
      onWorkflowChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleLoadSample = async () => {
    setUploading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiJson<{ message: string }>('/api/dataset/load-sample', {
        method: 'POST',
        body: JSON.stringify({ weeks: 52, includeDataIssues: true }),
      });
      setSuccess(`${res.message} Sample includes 6 missing entries and 3 duplicates so you can test data cleaning.`);
      setPage(1);
      setRegionFilter('All Regions');
      setViewMode('raw');
      await loadPreview(1, 'All Regions', 'raw');
      onWorkflowChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample data.');
    } finally {
      setUploading(false);
    }
  };

  const handleCleanData = async () => {
    setCleaning(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiJson<{
        cleaningReport: {
          duplicatesRemoved: number;
          missingImputed: number;
          negativesFixed: number;
          outliersCapped: number;
          strategy: string;
        };
      }>('/api/dataset/clean', {
        method: 'POST',
        body: JSON.stringify({
          imputationStrategy,
          removeDuplicates,
          capOutliers,
        }),
      });
      const r = res.cleaningReport;
      setSuccess(
        `Cleaning complete (${r.strategy}): ${r.duplicatesRemoved} duplicates removed, ${r.missingImputed} missing values handled, ${r.negativesFixed} negative values corrected, ${r.outliersCapped} outliers capped.`
      );
      setViewMode('clean');
      setPage(1);
      await loadPreview(1, regionFilter, 'clean');
      onWorkflowChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Data cleaning failed.');
    } finally {
      setCleaning(false);
    }
  };

  const dataset = preview?.dataset ?? null;
  const totalPages = preview ? Math.max(1, Math.ceil(preview.totalRows / preview.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <SectionIntro
        meta="Stage 1 & 2 · Data Ingestion & Validation"
        title="Dataset Management"
        description="Upload CSV or Excel marketing datasets containing Date/Week, Region, TV Spend, Digital Spend, Social Media Spend, Promotion Spend, and Sales."
        actions={
          <>
            <a
              href="/api/dataset/sample"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 text-[#0F1E3A] dark:text-slate-100 text-[13px] font-medium hover:bg-slate-50 dark:bg-slate-800/70 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Download Sample CSV
            </a>
            <PrimaryButton onClick={handleLoadSample} disabled={uploading}>
              <Sparkles className="w-4 h-4" />
              Load 5-Region Sample
            </PrimaryButton>
          </>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {success && <SuccessNotice message={success} onDismiss={() => setSuccess(null)} />}

      {/* Upload dropzone + Required schema */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel className="lg:col-span-2" title="Upload CSV or Excel File" subtitle="Accepted formats: .csv, .xlsx, .xls (up to 10,000 rows)">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleFileUpload(file);
            }}
            className={`border-2 border-dashed rounded-xl px-6 py-9 text-center transition-colors ${
              dragActive
                ? 'border-[#5B21B6] bg-[#EDE9FE]/40 dark:bg-[#5B21B6]/20'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 hover:border-slate-400 dark:hover:border-slate-500'
            }`}
          >
            <UploadCloud className="w-9 h-9 text-[#5B21B6] dark:text-[#C4B5FD] mx-auto mb-3" />
            <p className="text-[14px] font-medium text-[#0F1E3A] dark:text-slate-100">
              {uploading ? 'Processing spreadsheet...' : 'Drag and drop your dataset here'}
            </p>
            <p className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-1">
              or browse files from your computer
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileUpload(file);
                e.target.value = '';
              }}
            />
            <div className="mt-4">
              <SecondaryButton
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                Choose File
              </SecondaryButton>
            </div>
          </div>
        </Panel>

        <Panel title="Required Columns" subtitle="Column headers match case-insensitively">
          <ul className="space-y-2 text-[13px] text-slate-700 dark:text-slate-300">
            {[
              ['Date / Week', 'ISO date, DD/MM/YYYY, or week number'],
              ['Region', 'City or regional market label'],
              ['TV Spend', 'Numeric weekly TV expenditure'],
              ['Digital Spend', 'Numeric weekly digital ad spend'],
              ['Social Media Spend', 'Numeric social platform spend'],
              ['Promotion Spend', 'Numeric trade/promo spend'],
              ['Sales', 'Target weekly revenue or sales'],
            ].map(([col, hint]) => (
              <li key={col} className="border-b border-slate-100 dark:border-slate-800/80 pb-1.5 last:border-b-0">
                <div className="font-medium text-[#0F1E3A] dark:text-slate-100">{col}</div>
                <div className="text-[11.5px] text-slate-500 dark:text-slate-400">{hint}</div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {loading && !preview && <LoadingState label="Inspecting dataset..." />}

      {dataset && (
        <>
          {/* Summary KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Total Observations"
              value={String(dataset.rowCount)}
              subtext={`${dataset.dateRange.start} to ${dataset.dateRange.end}`}
            />
            <KpiCard
              label="Regions Detected"
              value={String(dataset.regions.length)}
              subtext={dataset.regions.join(', ')}
            />
            <KpiCard
              label="Missing Values"
              value={String(dataset.totalMissing)}
              subtext={dataset.totalMissing === 0 ? 'All numeric cells populated' : 'Requires cleaning'}
              accent={dataset.totalMissing > 0 ? 'purple' : 'teal'}
            />
            <KpiCard
              label="Duplicate Records"
              value={String(dataset.duplicateCount)}
              subtext={dataset.isCleaned ? 'Validated & cleaned' : 'Pending validation'}
              accent={dataset.isCleaned ? 'teal' : 'default'}
            />
          </div>

          {/* Data Cleaning & Missing Value Report */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <Panel
              className="lg:col-span-3"
              title="Data Quality Audit"
              subtitle="Missing counts and negative entry checks across numeric fields"
            >
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-[12px]">
                      <th className="py-2 text-left font-medium">Column</th>
                      <th className="py-2 text-right font-medium">Missing</th>
                      <th className="py-2 text-right font-medium">Missing %</th>
                      <th className="py-2 text-right font-medium">Negative</th>
                      <th className="py-2 text-right font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {dataset.missingByColumn.map((m) => (
                      <tr key={m.column}>
                        <td className="py-2 font-medium text-[#0F1E3A] dark:text-slate-100">{m.label}</td>
                        <td className="py-2 text-right font-mono tabular-nums">{m.missingCount}</td>
                        <td className="py-2 text-right font-mono tabular-nums">{m.missingPct.toFixed(2)}%</td>
                        <td className="py-2 text-right font-mono tabular-nums">{m.negativeCount}</td>
                        <td className={`py-2 text-right text-[12px] font-medium ${m.missingCount === 0 && m.negativeCount === 0 ? 'text-[#0F766E] dark:text-[#5EEAD4]' : 'text-amber-700 dark:text-amber-400'}`}>
                          {m.missingCount === 0 && m.negativeCount === 0 ? 'Valid' : 'Needs cleaning'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {dataset.cleaningReport && (
                <p className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-[12.5px] text-slate-600 dark:text-slate-300">
                  Last cleaned using <span className="font-medium text-[#0F1E3A] dark:text-slate-100">{dataset.cleaningReport.strategy}</span> · Duplicates removed: <span className="font-mono tabular-nums">{dataset.cleaningReport.duplicatesRemoved}</span> · Imputed: <span className="font-mono tabular-nums">{dataset.cleaningReport.missingImputed}</span> · Outliers capped: <span className="font-mono tabular-nums">{dataset.cleaningReport.outliersCapped}</span>.
                </p>
              )}
            </Panel>

            <Panel
              className="lg:col-span-2"
              title="Validate & Clean Controls"
              subtitle="Apply preprocessing before EDA and model training"
            >
              <div className="space-y-4">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#0F1E3A] dark:text-slate-100 mb-1.5">
                    Missing value strategy
                  </label>
                  <select
                    value={imputationStrategy}
                    onChange={(e) => setImputationStrategy(e.target.value as 'region_median' | 'mean' | 'drop')}
                    className="w-full px-3 py-2 text-[13px] bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5B21B6]/30"
                  >
                    <option value="region_median">Region-wise median imputation (Recommended)</option>
                    <option value="mean">Global mean imputation</option>
                    <option value="drop">Drop rows with missing values</option>
                  </select>
                </div>

                <label className="flex items-center gap-2.5 text-[13px] text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeDuplicates}
                    onChange={(e) => setRemoveDuplicates(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700 accent-[#5B21B6]"
                  />
                  Remove duplicate date + region observations
                </label>

                <label className="flex items-center gap-2.5 text-[13px] text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={capOutliers}
                    onChange={(e) => setCapOutliers(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700 accent-[#5B21B6]"
                  />
                  Winsorize extreme outliers (1.5 × IQR)
                </label>

                <div className="flex flex-wrap gap-2 pt-2">
                  <PrimaryButton onClick={handleCleanData} disabled={cleaning} className="flex-1">
                    {cleaning ? 'Cleaning...' : 'Validate & Clean Data'}
                  </PrimaryButton>
                  {dataset.isCleaned && (
                    <SecondaryButton onClick={() => onNavigate('eda')}>
                      Explore Data
                      <ArrowRight className="w-4 h-4" />
                    </SecondaryButton>
                  )}
                </div>
              </div>
            </Panel>
          </div>

          {/* Descriptive Statistics */}
          <Panel
            title="Descriptive Statistics"
            subtitle="Summary distribution across the active dataset"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-[12px]">
                    <th className="py-2 text-left font-medium">Variable</th>
                    <th className="py-2 text-right font-medium">Count</th>
                    <th className="py-2 text-right font-medium">Mean</th>
                    <th className="py-2 text-right font-medium">Std Dev</th>
                    <th className="py-2 text-right font-medium">Min</th>
                    <th className="py-2 text-right font-medium">Median</th>
                    <th className="py-2 text-right font-medium">P75</th>
                    <th className="py-2 text-right font-medium">Max</th>
                    <th className="py-2 text-right font-medium">Sum</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                  {dataset.descriptiveStats.map((s) => (
                    <tr key={s.column} className="hover:bg-slate-50/70 dark:bg-slate-900/50">
                      <td className="py-2 font-sans font-medium text-[#0F1E3A] dark:text-slate-100">{s.label}</td>
                      <td className="py-2 text-right">{s.count}</td>
                      <td className="py-2 text-right">{formatCompactCurrency(s.mean)}</td>
                      <td className="py-2 text-right">{formatCompactCurrency(s.std)}</td>
                      <td className="py-2 text-right">{formatCompactCurrency(s.min)}</td>
                      <td className="py-2 text-right">{formatCompactCurrency(s.median)}</td>
                      <td className="py-2 text-right">{formatCompactCurrency(s.p75)}</td>
                      <td className="py-2 text-right">{formatCompactCurrency(s.max)}</td>
                      <td className="py-2 text-right font-medium text-[#0F1E3A] dark:text-slate-100">{formatCompactCurrency(s.sum)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Paginated Preview Grid */}
          <Panel
            title="Dataset Preview"
            subtitle={`Showing ${preview?.rows.length ?? 0} of ${preview?.totalRows ?? 0} records`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                {dataset.isCleaned && (
                  <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[12px]">
                    <button
                      onClick={() => {
                        setViewMode('clean');
                        setPage(1);
                        loadPreview(1, regionFilter, 'clean');
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        viewMode === 'clean' ? 'bg-white dark:bg-[#0F172A] text-[#0F1E3A] dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Cleaned
                    </button>
                    <button
                      onClick={() => {
                        setViewMode('raw');
                        setPage(1);
                        loadPreview(1, regionFilter, 'raw');
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        viewMode === 'raw' ? 'bg-white dark:bg-[#0F172A] text-[#0F1E3A] dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Raw
                    </button>
                  </div>
                )}
                <select
                  value={regionFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRegionFilter(val);
                    setPage(1);
                    loadPreview(1, val, viewMode);
                  }}
                  className="px-2.5 py-1.5 text-[12.5px] border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A]"
                >
                  <option value="All Regions">All Regions</option>
                  {dataset.regions.map((reg) => (
                    <option key={reg} value={reg}>{reg}</option>
                  ))}
                </select>
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-[12px]">
                    <th className="py-2 text-left font-medium">Date</th>
                    <th className="py-2 text-left font-medium">Region</th>
                    <th className="py-2 text-right font-medium">TV Spend</th>
                    <th className="py-2 text-right font-medium">Digital Spend</th>
                    <th className="py-2 text-right font-medium">Social Media</th>
                    <th className="py-2 text-right font-medium">Promotions</th>
                    <th className="py-2 text-right font-medium">Sales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                  {(preview?.rows ?? []).map((row: MarketingRow | CleanMarketingRow) => (
                    <tr key={`${row.id}-${row.date}-${row.region}`} className="hover:bg-slate-50/70 dark:bg-slate-900/50">
                      <td className="py-2 text-slate-700 dark:text-slate-300">{row.date}</td>
                      <td className="py-2 font-sans font-medium text-[#0F1E3A] dark:text-slate-100">{row.region}</td>
                      <td className={`py-2 text-right ${row.tvSpend === null ? 'text-rose-600 dark:text-rose-400 font-sans font-medium' : ''}`}>
                        {row.tvSpend === null ? 'Missing' : formatCurrency(row.tvSpend)}
                      </td>
                      <td className={`py-2 text-right ${row.digitalSpend === null ? 'text-rose-600 dark:text-rose-400 font-sans font-medium' : ''}`}>
                        {row.digitalSpend === null ? 'Missing' : formatCurrency(row.digitalSpend)}
                      </td>
                      <td className={`py-2 text-right ${row.socialMediaSpend === null ? 'text-rose-600 dark:text-rose-400 font-sans font-medium' : ''}`}>
                        {row.socialMediaSpend === null ? 'Missing' : formatCurrency(row.socialMediaSpend)}
                      </td>
                      <td className={`py-2 text-right ${row.promotionSpend === null ? 'text-rose-600 dark:text-rose-400 font-sans font-medium' : ''}`}>
                        {row.promotionSpend === null ? 'Missing' : formatCurrency(row.promotionSpend)}
                      </td>
                      <td className={`py-2 text-right font-medium ${row.sales === null ? 'text-rose-600 dark:text-rose-400 font-sans' : 'text-[#0F1E3A] dark:text-slate-100'}`}>
                        {row.sales === null ? 'Missing' : formatCurrency(row.sales)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[12.5px] text-slate-600 dark:text-slate-300">
              <span className="font-mono tabular-nums">
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <SecondaryButton
                  disabled={page <= 1}
                  onClick={() => {
                    const next = Math.max(1, page - 1);
                    setPage(next);
                    loadPreview(next, regionFilter, viewMode);
                  }}
                >
                  <ChevronLeft className="w-4 h-4" />
                  Prev
                </SecondaryButton>
                <SecondaryButton
                  disabled={page >= totalPages}
                  onClick={() => {
                    const next = Math.min(totalPages, page + 1);
                    setPage(next);
                    loadPreview(next, regionFilter, viewMode);
                  }}
                >
                  Next
                  <ChevronRight className="w-4 h-4" />
                </SecondaryButton>
              </div>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
