import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  CHANNEL_KEYS,
  CHANNEL_LABELS,
  type ChannelKey,
  type CorrelationResponse,
  type EdaSummaryResponse,
  type WorkflowState,
} from '../types';
import {
  apiJson,
  formatCompactAxis,
  formatCompactCurrency,
  formatCurrency,
  formatDateShort,
} from '../lib/format';
import { useChartTheme } from '../context/ThemeContext';
import {
  ErrorBanner,
  KpiCard,
  LoadingState,
  Panel,
  PrerequisiteGate,
  SectionIntro,
} from '../components/ui';
import type { NavSectionId } from '../components/Sidebar';

function corrCellColor(val: number, isDark: boolean): string {
  const abs = Math.min(1, Math.abs(val));
  if (val >= 0) {
    const alpha = isDark ? 0.18 + abs * 0.72 : 0.08 + abs * 0.78;
    return isDark ? `rgba(124, 58, 237, ${alpha.toFixed(2)})` : `rgba(91, 33, 182, ${alpha.toFixed(2)})`;
  }
  const alpha = isDark ? 0.2 + abs * 0.65 : 0.08 + abs * 0.72;
  return isDark ? `rgba(225, 29, 72, ${alpha.toFixed(2)})` : `rgba(190, 18, 60, ${alpha.toFixed(2)})`;
}

export function EdaView({
  workflow,
  onNavigate,
}: {
  workflow: WorkflowState;
  onNavigate: (id: NavSectionId) => void;
}) {
  const ct = useChartTheme();
  const [region, setRegion] = useState('All Regions');
  const [channel, setChannel] = useState<ChannelKey | 'all'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [eda, setEda] = useState<EdaSummaryResponse | null>(null);
  const [corr, setCorr] = useState<CorrelationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!workflow.cleaned) return;
    let active = true;
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams();
    if (region !== 'All Regions') qs.set('region', region);
    if (startDate) qs.set('startDate', startDate);
    if (endDate) qs.set('endDate', endDate);
    if (channel !== 'all') qs.set('channel', channel);

    Promise.all([
      apiJson<EdaSummaryResponse>(`/api/eda/summary?${qs.toString()}`),
      apiJson<CorrelationResponse>(`/api/eda/correlation?${qs.toString()}`),
    ])
      .then(([edaRes, corrRes]) => {
        if (!active) return;
        setEda(edaRes);
        setCorr(corrRes);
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
  }, [workflow.cleaned, region, channel, startDate, endDate]);

  if (!workflow.uploaded || !workflow.cleaned) {
    return (
      <PrerequisiteGate
        title="Clean dataset required for EDA"
        description="Please upload a marketing dataset and complete validation and cleaning before exploring sales trends, regional comparisons, and correlations."
        actionLabel="Go to Dataset Upload"
        onAction={() => onNavigate('dataset')}
      />
    );
  }

  return (
    <div className="space-y-6">
      <SectionIntro
        meta="Stage 3 · Exploratory Data Analysis"
        title="Data Exploration"
        description="Inspect sales trajectories, marketing channel expenditure, regional efficiency, and Pearson correlations across filtered periods."
      />

      {/* Interactive Filter Toolbar */}
      <Panel padding="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">Region</label>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full px-3 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A]"
            >
              <option value="All Regions">All Regions</option>
              {(eda?.filters.regions ?? []).map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">Focus Channel (Scatter)</label>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as ChannelKey | 'all')}
              className="w-full px-3 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A]"
            >
              <option value="all">Total Marketing Spend</option>
              {CHANNEL_KEYS.map((ch) => (
                <option key={ch} value={ch}>{CHANNEL_LABELS[ch]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              min={eda?.filters.minDate}
              max={eda?.filters.maxDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A] font-mono"
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              min={eda?.filters.minDate}
              max={eda?.filters.maxDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A] font-mono"
            />
          </div>
        </div>
      </Panel>

      {error && <ErrorBanner message={error} />}
      {loading && !eda && <LoadingState label="Computing exploratory charts..." />}

      {eda && corr && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Filtered Sales" value={formatCompactCurrency(eda.kpis.totalSales)} subtext={`${eda.kpis.observations} observations`} />
            <KpiCard label="Filtered Marketing Spend" value={formatCompactCurrency(eda.kpis.totalSpend)} subtext={`Blended ROAS ${eda.kpis.blendedRoas.toFixed(2)}x`} accent="purple" />
            <KpiCard label="Avg Weekly Sales" value={formatCompactCurrency(eda.kpis.avgWeeklySales)} subtext={region} />
            <KpiCard
              label="Strongest Linear Driver"
              value={corr.strongestDriver.channel}
              subtext={`Pearson r = ${corr.strongestDriver.correlation.toFixed(3)}`}
              accent="teal"
            />
          </div>

          {/* Trends row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel title="Sales Trend" subtitle="Weekly revenue progression for the selected filters">
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={eda.salesTrend} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                    <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fill: ct.tick, fontSize: 11 }} minTickGap={26} />
                    <YAxis tickFormatter={formatCompactAxis} tick={{ fill: ct.tick, fontSize: 11 }} width={52} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val: unknown) => formatCurrency(Number(val))} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                    <Line type="monotone" dataKey="sales" name="Sales" stroke={ct.primarySeries} strokeWidth={2.25} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Marketing Expenditure Trends" subtitle="Stacked weekly investment across all four media channels">
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={eda.salesTrend} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                    <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fill: ct.tick, fontSize: 11 }} minTickGap={26} />
                    <YAxis tickFormatter={formatCompactAxis} tick={{ fill: ct.tick, fontSize: 11 }} width={52} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val: unknown, name: unknown) => [formatCurrency(Number(val)), String(name)]} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                    <Legend wrapperStyle={{ fontSize: 12, color: ct.tickStrong }} />
                    <Area type="monotone" dataKey="tvSpend" name="TV" stackId="1" stroke={ct.primarySeries} fill={ct.primarySeries} fillOpacity={0.78} />
                    <Area type="monotone" dataKey="digitalSpend" name="Digital" stackId="1" stroke={ct.accentSeries} fill={ct.accentSeries} fillOpacity={0.75} />
                    <Area type="monotone" dataKey="socialMediaSpend" name="Social Media" stackId="1" stroke={ct.tealSeries} fill={ct.tealSeries} fillOpacity={0.72} />
                    <Area type="monotone" dataKey="promotionSpend" name="Promotions" stackId="1" stroke="#B45309" fill="#B45309" fillOpacity={0.72} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          {/* Scatter & Correlation Heatmap */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel
              title={`Expenditure vs. Sales (${channel === 'all' ? 'Total Spend' : CHANNEL_LABELS[channel]})`}
              subtitle="Each point represents one region-week observation"
            >
              <div className="h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 10, right: 12, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                    <XAxis
                      type="number"
                      dataKey="channelSpend"
                      name="Spend"
                      tickFormatter={formatCompactAxis}
                      tick={{ fill: ct.tick, fontSize: 11 }}
                    />
                    <YAxis
                      type="number"
                      dataKey="sales"
                      name="Sales"
                      tickFormatter={formatCompactAxis}
                      tick={{ fill: ct.tick, fontSize: 11 }}
                      width={52}
                    />
                    <ZAxis range={[36, 36]} />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      formatter={(val: unknown, name: unknown) => [formatCurrency(Number(val)), String(name)]}
                      contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle}
                    />
                    <Scatter
                      data={eda.spendVsSales}
                      fill={channel === 'all' ? ct.accentSeries : ct.channelColor(channel)}
                      fillOpacity={0.72}
                    />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="Correlation Heatmap"
              subtitle="Pairwise Pearson correlation coefficients (−1.0 to +1.0)"
            >
              <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-1 text-[12px]">
                  <thead>
                    <tr>
                      <th className="p-2 text-left text-slate-500 dark:text-slate-400 font-medium" />
                      {corr.columns.map((c) => (
                        <th key={c.key} className="p-2 text-center text-slate-700 dark:text-slate-300 font-semibold whitespace-nowrap">
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {corr.columns.map((rowCol, i) => (
                      <tr key={rowCol.key}>
                        <td className="p-2 text-slate-700 dark:text-slate-300 font-semibold whitespace-nowrap">{rowCol.label}</td>
                        {corr.matrix[i].map((val, j) => {
                          const darkText = Math.abs(val) < 0.52;
                          return (
                            <td
                              key={`${rowCol.key}-${j}`}
                              style={{ backgroundColor: corrCellColor(val, ct.isDark) }}
                              className={`p-3 text-center font-mono tabular-nums rounded-md font-medium ${
                                darkText && !ct.isDark ? 'text-[#0F1E3A]' : 'text-white'
                              }`}
                            >
                              {val.toFixed(2)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>

          {/* Regional & Channel Comparisons */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel title="Channel Spend & Sales Correlation" subtitle="Total investment by channel alongside linear correlation with sales">
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={eda.channelPerformance} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: ct.tickStrong, fontSize: 12 }} axisLine={{ stroke: ct.axis }} tickLine={false} />
                    <YAxis tickFormatter={formatCompactAxis} tick={{ fill: ct.tick, fontSize: 11 }} width={52} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val: unknown) => formatCurrency(Number(val))} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                    <Bar dataKey="totalSpend" name="Total Spend" radius={[4, 4, 0, 0]}>
                      {eda.channelPerformance.map((ch) => (
                        <Cell key={ch.channel} fill={ct.channelColor(ch.channel)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Regional Marketing Mix Comparison" subtitle="Channel expenditure distribution across active cities">
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={eda.regionalComparison} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                    <XAxis dataKey="region" tick={{ fill: ct.tickStrong, fontSize: 12 }} axisLine={{ stroke: ct.axis }} tickLine={false} />
                    <YAxis tickFormatter={formatCompactAxis} tick={{ fill: ct.tick, fontSize: 11 }} width={52} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val: unknown, name: unknown) => [formatCurrency(Number(val)), String(name)]} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                    <Legend wrapperStyle={{ fontSize: 12, color: ct.tickStrong }} />
                    <Bar dataKey="TV" stackId="mix" fill={ct.primarySeries} />
                    <Bar dataKey="Digital" stackId="mix" fill={ct.accentSeries} />
                    <Bar dataKey="Social Media" stackId="mix" fill={ct.tealSeries} />
                    <Bar dataKey="Promotions" stackId="mix" fill="#B45309" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
