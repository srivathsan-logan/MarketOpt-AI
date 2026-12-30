import React, { useEffect, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Download } from 'lucide-react';
import {
  type DashboardSummaryResponse,
} from '../types';
import {
  apiJson,
  formatCompactAxis,
  formatCompactCurrency,
  formatCurrency,
  formatDateShort,
  formatTimestamp,
} from '../lib/format';
import { useChartTheme } from '../context/ThemeContext';
import {
  ErrorBanner,
  KpiCard,
  LoadingState,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionIntro,
} from '../components/ui';
import type { NavSectionId } from '../components/Sidebar';

export function OverviewView({
  onNavigate,
  onDownloadReport,
  refreshKey,
}: {
  onNavigate: (id: NavSectionId) => void;
  onDownloadReport: () => void;
  refreshKey: number;
}) {
  const ct = useChartTheme();
  const [data, setData] = useState<DashboardSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiJson<DashboardSummaryResponse>('/api/dashboard/summary')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  if (loading && !data) return <LoadingState label="Loading marketing dashboard..." />;
  if (error) return <ErrorBanner message={error} />;
  if (!data) return null;

  const { kpis, workflow } = data;
  const hasDataset = workflow.uploaded && workflow.cleaned;

  return (
    <div className="space-y-6">
      <SectionIntro
        meta={data.datasetName ? `Active dataset · ${data.datasetName}` : 'No dataset loaded'}
        title="Executive Marketing Overview"
        description="Unified performance summary connecting media expenditure, predictive regression accuracy, regional effectiveness, and constrained budget optimization."
        actions={
          <>
            <SecondaryButton onClick={() => onNavigate('analyst')}>
              AI Analyst
            </SecondaryButton>
            <SecondaryButton onClick={() => onNavigate('budget')}>
              Optimize Budget
            </SecondaryButton>
            <PrimaryButton onClick={onDownloadReport} disabled={!hasDataset}>
              <Download className="w-4 h-4" />
              Export PDF Report
            </PrimaryButton>
          </>
        }
      />

      {!hasDataset && (
        <Panel
          title="Start your analysis workflow"
          subtitle="Upload a CSV or Excel marketing dataset, or load the 52-week synthetic dataset covering Chennai, Mumbai, Bangalore, Hyderabad, and Delhi."
          action={
            <PrimaryButton onClick={() => onNavigate('dataset')}>
              Go to Dataset Upload
              <ArrowRight className="w-4 h-4" />
            </PrimaryButton>
          }
        >
          <p className="text-[13px] text-slate-600 dark:text-slate-300">
            The analytics pipeline runs chronologically: Upload &rarr; Clean &rarr; Explore &rarr; Adstock &amp; Hill Transforms &rarr; Base &amp; Hierarchical Models &rarr; Compare &rarr; Optimize Budget &rarr; Export PDF.
          </p>
        </Panel>
      )}

      {/* 8 KPI Cards (2 clean rows of 4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total Marketing Spend"
          value={hasDataset ? formatCompactCurrency(kpis.totalMarketingSpend) : '—'}
          subtext={hasDataset ? `${formatCurrency(kpis.totalMarketingSpend)}` : 'Awaiting cleaned dataset'}
        />
        <KpiCard
          label="Total Sales"
          value={hasDataset ? formatCompactCurrency(kpis.totalSales) : '—'}
          subtext={
            hasDataset && kpis.totalMarketingSpend > 0
              ? `Blended ROAS ${(kpis.totalSales / kpis.totalMarketingSpend).toFixed(2)}x`
              : 'Awaiting cleaned dataset'
          }
          accent="navy"
        />
        <KpiCard
          label="Marketing Channels"
          value={String(kpis.channelCount)}
          subtext="TV · Digital · Social · Promotions"
        />
        <KpiCard
          label="Regions Analyzed"
          value={kpis.regionCount > 0 ? String(kpis.regionCount) : '—'}
          subtext={kpis.regionCount > 0 ? 'Cross-market hierarchical panel' : 'Upload multi-region data'}
        />
        <KpiCard
          label="Base Model Test R²"
          value={kpis.baseR2 !== null ? kpis.baseR2.toFixed(3) : '—'}
          subtext={
            data.modelSummary.base
              ? `RMSE ${formatCompactCurrency(data.modelSummary.base.rmse)}`
              : 'Train Base Model'
          }
        />
        <KpiCard
          label="Hierarchical Test R²"
          value={kpis.hierarchicalR2 !== null ? kpis.hierarchicalR2.toFixed(3) : '—'}
          subtext={
            data.modelSummary.hierarchical
              ? `RMSE ${formatCompactCurrency(data.modelSummary.hierarchical.rmse)}`
              : 'Train Hierarchical Model'
          }
          accent="purple"
        />
        <KpiCard
          label="Optimized Budget"
          value={kpis.optimizedBudget !== null ? formatCompactCurrency(kpis.optimizedBudget) : '—'}
          subtext={
            data.latestOptimization
              ? `${data.latestOptimization.region} · ${data.latestOptimization.modelType === 'hierarchical' ? 'Hierarchical' : 'Base'}`
              : 'Run Budget Optimizer'
          }
        />
        <KpiCard
          label="Expected Sales Improvement"
          value={
            kpis.expectedSalesImprovementPct !== null
              ? `+${kpis.expectedSalesImprovementPct.toFixed(2)}%`
              : '—'
          }
          subtext={
            kpis.expectedSalesLift !== null
              ? `+${formatCompactCurrency(kpis.expectedSalesLift)} vs baseline plan`
              : 'Run Budget Optimizer'
          }
          accent="teal"
        />
      </div>

      {/* Primary Charts Row */}
      {hasDataset && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Panel
            className="lg:col-span-2"
            title="Weekly Sales vs. Marketing Expenditure"
            subtitle="Aggregated chronological series across all active regional markets"
          >
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data.salesAndSpendTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={formatDateShort}
                    tick={{ fill: ct.tick, fontSize: 11 }}
                    axisLine={{ stroke: ct.axis }}
                    tickLine={false}
                    minTickGap={28}
                  />
                  <YAxis
                    yAxisId="sales"
                    tickFormatter={formatCompactAxis}
                    tick={{ fill: ct.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <YAxis
                    yAxisId="spend"
                    orientation="right"
                    tickFormatter={formatCompactAxis}
                    tick={{ fill: ct.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [formatCurrency(Number(val)), String(name)]}
                    labelFormatter={(lbl) => `Week of ${lbl}`}
                    contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, color: ct.tickStrong }} />
                  <Area
                    yAxisId="spend"
                    type="monotone"
                    dataKey="spend"
                    name="Marketing Spend"
                    fill={ct.accentFill}
                    stroke={ct.accentSeries}
                    strokeWidth={1.75}
                    fillOpacity={0.7}
                  />
                  <Line
                    yAxisId="sales"
                    type="monotone"
                    dataKey="sales"
                    name="Total Sales"
                    stroke={ct.primarySeries}
                    strokeWidth={2.25}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel
            title="Channel Spend Allocation"
            subtitle="Historical share across marketing channels"
          >
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.channelMix}
                    dataKey="spend"
                    nameKey="label"
                    innerRadius={56}
                    outerRadius={84}
                    paddingAngle={2}
                  >
                    {data.channelMix.map((entry) => (
                      <Cell key={entry.channel} fill={ct.channelColor(entry.channel)} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: unknown) => formatCurrency(Number(val))}
                    contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.channelMix.map((ch) => (
                <div key={ch.channel} className="py-1.5 flex items-center justify-between text-[12.5px]">
                  <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: ct.channelColor(ch.channel) }}
                    />
                    {ch.label}
                  </span>
                  <span className="font-mono tabular-nums text-[#0F1E3A] dark:text-slate-100">
                    {ch.sharePct.toFixed(1)}% · {formatCompactCurrency(ch.spend)}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {/* Regional & Model Comparison Row */}
      {hasDataset && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Panel
            title="Regional Sales Performance"
            subtitle="Cumulative sales vs marketing spend per market"
            action={
              <button
                onClick={() => onNavigate('eda')}
                className="text-[12px] font-medium text-[#5B21B6] dark:text-[#C4B5FD] hover:text-[#4C1D95] dark:hover:text-[#DDD6FE] cursor-pointer whitespace-nowrap"
              >
                Explore details &rarr;
              </button>
            }
          >
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.regionSummary} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                  <XAxis dataKey="region" tick={{ fill: ct.tickStrong, fontSize: 12 }} axisLine={{ stroke: ct.axis }} tickLine={false} />
                  <YAxis tickFormatter={formatCompactAxis} tick={{ fill: ct.tick, fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [formatCurrency(Number(val)), String(name)]}
                    contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, color: ct.tickStrong }} />
                  <Bar dataKey="sales" name="Total Sales" fill={ct.primarySeries} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="spend" name="Marketing Spend" fill={ct.accentSeries} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel
            title="Model Accuracy & Optimization Snapshot"
            subtitle="Chronological hold-out evaluation across trained models"
            action={
              <button
                onClick={() => onNavigate('comparison')}
                className="text-[12px] font-medium text-[#5B21B6] dark:text-[#C4B5FD] hover:text-[#4C1D95] dark:hover:text-[#DDD6FE] cursor-pointer whitespace-nowrap"
              >
                Compare models &rarr;
              </button>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-[12px]">
                    <th className="py-2 text-left font-medium">Model</th>
                    <th className="py-2 text-right font-medium">R²</th>
                    <th className="py-2 text-right font-medium">RMSE</th>
                    <th className="py-2 text-right font-medium">MAE</th>
                    <th className="py-2 text-right font-medium">MAPE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                  <tr>
                    <td className="py-2.5 font-sans font-medium text-[#0F1E3A] dark:text-slate-100">Base Regression (OLS)</td>
                    <td className="py-2.5 text-right">{data.modelSummary.base ? data.modelSummary.base.r2.toFixed(3) : '—'}</td>
                    <td className="py-2.5 text-right">{data.modelSummary.base ? formatCompactCurrency(data.modelSummary.base.rmse) : '—'}</td>
                    <td className="py-2.5 text-right">{data.modelSummary.base ? formatCompactCurrency(data.modelSummary.base.mae) : '—'}</td>
                    <td className="py-2.5 text-right">{data.modelSummary.base ? `${data.modelSummary.base.mape.toFixed(1)}%` : '—'}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-sans font-medium text-[#5B21B6] dark:text-[#C4B5FD]">Hierarchical Mixed-Effects</td>
                    <td className="py-2.5 text-right text-[#5B21B6] dark:text-[#C4B5FD] font-semibold">
                      {data.modelSummary.hierarchical ? data.modelSummary.hierarchical.r2.toFixed(3) : '—'}
                    </td>
                    <td className="py-2.5 text-right">{data.modelSummary.hierarchical ? formatCompactCurrency(data.modelSummary.hierarchical.rmse) : '—'}</td>
                    <td className="py-2.5 text-right">{data.modelSummary.hierarchical ? formatCompactCurrency(data.modelSummary.hierarchical.mae) : '—'}</td>
                    <td className="py-2.5 text-right">{data.modelSummary.hierarchical ? `${data.modelSummary.hierarchical.mape.toFixed(1)}%` : '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {data.latestOptimization && (
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center justify-between text-[12px] text-slate-500 dark:text-slate-400 mb-2">
                  <span>Latest recommended allocation ({data.latestOptimization.region})</span>
                  <span className="font-mono tabular-nums text-[#0F766E] dark:text-[#5EEAD4] font-medium">
                    ROAS {data.latestOptimization.expectedRoas.toFixed(2)}x
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {data.latestOptimization.allocations.map((a) => (
                    <div key={a.channel} className="bg-slate-50 dark:bg-slate-800/70 rounded-lg px-3 py-2">
                      <div className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">{a.label}</div>
                      <div className="text-[13px] font-semibold font-mono tabular-nums text-[#0F1E3A] dark:text-slate-100 mt-0.5">
                        {formatCompactCurrency(a.optimizedBudget)}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {a.sharePct.toFixed(1)}% share
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* Recent Analysis Activity */}
      <Panel
        title="Recent Analysis Activity"
        subtitle="Recorded directly in SQLite Analysis_History table"
      >
        {data.recentHistory.length === 0 ? (
          <p className="text-[13px] text-slate-500 dark:text-slate-400 py-2">No analytical actions logged yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {data.recentHistory.slice(0, 6).map((item) => (
              <div key={item.id} className="py-2.5 flex flex-wrap items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[13px] font-medium text-[#0F1E3A] dark:text-slate-100">{item.title}</span>
                  <span className="text-slate-300 dark:text-slate-600 mx-2">·</span>
                  <span className="text-[12.5px] text-slate-600 dark:text-slate-300">{item.details}</span>
                </div>
                <span className="text-[11.5px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                  {formatTimestamp(item.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
