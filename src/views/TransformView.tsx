import React, { useEffect, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Wand2 } from 'lucide-react';
import {
  CHANNEL_KEYS,
  CHANNEL_LABELS,
  type AdstockResponse,
  type ChannelAdstockConfig,
  type ChannelHillConfig,
  type ChannelKey,
  type HillResponse,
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
  LoadingState,
  Panel,
  PrerequisiteGate,
  PrimaryButton,
  SecondaryButton,
  SectionIntro,
  SuccessNotice,
} from '../components/ui';
import type { NavSectionId } from '../components/Sidebar';

const DEFAULT_ADSTOCK: Record<ChannelKey, ChannelAdstockConfig> = {
  tvSpend: { decay: 0.55 },
  digitalSpend: { decay: 0.35 },
  socialMediaSpend: { decay: 0.45 },
  promotionSpend: { decay: 0.25 },
};

const DEFAULT_HILL: Record<ChannelKey, ChannelHillConfig> = {
  tvSpend: { alpha: 1.5, ec50: 400000 },
  digitalSpend: { alpha: 1.6, ec50: 350000 },
  socialMediaSpend: { alpha: 1.5, ec50: 210000 },
  promotionSpend: { alpha: 1.4, ec50: 150000 },
};

export function TransformView({
  workflow,
  onWorkflowChanged,
  onNavigate,
}: {
  workflow: WorkflowState;
  onWorkflowChanged: () => void;
  onNavigate: (id: NavSectionId) => void;
}) {
  const ct = useChartTheme();
  const [adstockParams, setAdstockParams] = useState(DEFAULT_ADSTOCK);
  const [hillParams, setHillParams] = useState(DEFAULT_HILL);
  const [adstock, setAdstock] = useState<AdstockResponse | null>(null);
  const [hill, setHill] = useState<HillResponse | null>(null);

  const [selectedRegion, setSelectedRegion] = useState<string>('');
  const [selectedChannel, setSelectedChannel] = useState<ChannelKey>('tvSpend');
  const [trainSplitRatio, setTrainSplitRatio] = useState(0.8);

  const [loading, setLoading] = useState(true);
  const [runningAd, setRunningAd] = useState(false);
  const [runningHill, setRunningHill] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!workflow.cleaned) return;
    let active = true;
    setLoading(true);
    apiJson<{ adstock: AdstockResponse | null; hill: HillResponse | null }>('/api/transform/state')
      .then((res) => {
        if (!active) return;
        if (res.adstock) {
          setAdstock(res.adstock);
          setAdstockParams(res.adstock.params);
          setSelectedRegion(res.adstock.regions[0] ?? '');
        }
        if (res.hill) {
          setHill(res.hill);
          setHillParams(res.hill.params);
        }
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
  }, [workflow.cleaned]);

  if (!workflow.uploaded || !workflow.cleaned) {
    return (
      <PrerequisiteGate
        title="Clean dataset required for transformations"
        description="Complete dataset upload and validation before computing Adstock carryover and Hill saturation curves."
        actionLabel="Go to Dataset Upload"
        onAction={() => onNavigate('dataset')}
      />
    );
  }

  const runAdstock = async (autoEstimate: boolean) => {
    setRunningAd(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiJson<AdstockResponse>('/api/transform/adstock', {
        method: 'POST',
        body: JSON.stringify({
          autoEstimate,
          trainSplitRatio,
          params: adstockParams,
        }),
      });
      setAdstock(res);
      setAdstockParams(res.params);
      if (!selectedRegion && res.regions[0]) setSelectedRegion(res.regions[0]);
      // Reset downstream hill visual since backend invalidates stale dependent stages
      setHill(null);
      setNotice(
        autoEstimate
          ? `Estimated optimal Adstock decay rates strictly on the training split (through ${res.trainCutoffDate}). Now apply Hill Saturation.`
          : 'Adstock transformation updated. Re-apply Hill Saturation to keep downstream models consistent.'
      );
      onWorkflowChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adstock transformation failed.');
    } finally {
      setRunningAd(false);
    }
  };

  const runHill = async (autoEstimate: boolean) => {
    setRunningHill(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiJson<HillResponse>('/api/transform/hill', {
        method: 'POST',
        body: JSON.stringify({
          autoEstimate,
          trainSplitRatio,
          params: hillParams,
        }),
      });
      setHill(res);
      setHillParams(res.params);
      setNotice(
        autoEstimate
          ? `Estimated Hill alpha and EC50 parameters strictly on the training split (through ${res.trainCutoffDate}). Ready to train Base & Hierarchical Models.`
          : 'Hill Saturation curves applied across all regions and channels. Ready to train predictive models.'
      );
      onWorkflowChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hill transformation failed.');
    } finally {
      setRunningHill(false);
    }
  };

  if (loading && !adstock) return <LoadingState label="Loading marketing transformations..." />;

  const activeRegion = selectedRegion || adstock?.regions[0] || '';
  const adSeriesFiltered = (adstock?.series ?? []).filter((r) => r.region === activeRegion);
  const rawKey = `${selectedChannel}Raw` as keyof (typeof adSeriesFiltered)[number];
  const adKey = `${selectedChannel}Adstock` as keyof (typeof adSeriesFiltered)[number];

  const adPlotData = adSeriesFiltered.map((r) => ({
    date: r.date,
    raw: Number(r[rawKey] ?? 0),
    adstock: Number(r[adKey] ?? 0),
  }));

  const hillCurveData = hill?.curves[selectedChannel] ?? [];

  return (
    <div className="space-y-6">
      <SectionIntro
        meta="Stage 4 & 5 · Media Signal Engineering"
        title="Marketing Transformation"
        description="Transform raw weekly advertising expenditure separately per region and channel to model lagged carryover (Adstock) and diminishing returns (Hill Saturation)."
        actions={
          hill && (
            <PrimaryButton onClick={() => onNavigate('base-model')}>
              Proceed to Base Model
              <ArrowRight className="w-4 h-4" />
            </PrimaryButton>
          )
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessNotice message={notice} onDismiss={() => setNotice(null)} />}

      {/* ADSTOCK SECTION */}
      <Panel
        title="1. Adstock Carryover Transformation"
        subtitle="Formula: Adstock(t) = Spend(t) + Decay × Adstock(t−1) · Computed separately per region & channel"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={String(trainSplitRatio)}
              onChange={(e) => setTrainSplitRatio(Number(e.target.value))}
              className="px-2.5 py-1.5 text-[12.5px] border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A] font-mono"
              aria-label="Training split ratio"
            >
              <option value="0.7">Train 70%</option>
              <option value="0.75">Train 75%</option>
              <option value="0.8">Train 80%</option>
              <option value="0.85">Train 85%</option>
            </select>
            <SecondaryButton onClick={() => runAdstock(true)} disabled={runningAd}>
              <Wand2 className="w-4 h-4" />
              Auto-Estimate (Train Only)
            </SecondaryButton>
            <PrimaryButton onClick={() => runAdstock(false)} disabled={runningAd}>
              {runningAd ? 'Applying...' : 'Apply Adstock'}
            </PrimaryButton>
          </div>
        }
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Sliders */}
          <div className="lg:col-span-4 space-y-4">
            {CHANNEL_KEYS.map((ch) => (
              <div key={ch} className="space-y-1.5">
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="font-medium text-[#0F1E3A] dark:text-slate-100">{CHANNEL_LABELS[ch]} Decay (λ)</span>
                  <span className="font-mono tabular-nums font-semibold text-[#5B21B6] dark:text-[#C4B5FD]">
                    {adstockParams[ch].decay.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.9}
                  step={0.05}
                  value={adstockParams[ch].decay}
                  onChange={(e) =>
                    setAdstockParams((prev) => ({
                      ...prev,
                      [ch]: { decay: Number(e.target.value) },
                    }))
                  }
                  className="analytics-slider"
                />
                <div className="flex justify-between text-[11px] text-slate-400 dark:text-slate-500">
                  <span>0.00 (no carryover)</span>
                  <span>0.90 (long carryover)</span>
                </div>
              </div>
            ))}
          </div>

          {/* Chart */}
          <div className="lg:col-span-8 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {CHANNEL_KEYS.map((ch) => (
                  <button
                    key={ch}
                    onClick={() => setSelectedChannel(ch)}
                    className={`px-2.5 py-1 text-[12px] font-medium rounded-md cursor-pointer transition-colors ${
                      selectedChannel === ch
                        ? 'bg-white dark:bg-[#0F172A] text-[#0F1E3A] dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-[#0F1E3A] dark:text-slate-100'
                    }`}
                  >
                    {CHANNEL_LABELS[ch]}
                  </button>
                ))}
              </div>
              {adstock && (
                <select
                  value={activeRegion}
                  onChange={(e) => setSelectedRegion(e.target.value)}
                  className="px-2.5 py-1.5 text-[12.5px] border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A]"
                >
                  {adstock.regions.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="h-[250px] w-full">
              {adPlotData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={adPlotData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                    <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fill: ct.tick, fontSize: 11 }} minTickGap={26} />
                    <YAxis tickFormatter={formatCompactAxis} tick={{ fill: ct.tick, fontSize: 11 }} width={52} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val: unknown, name: unknown) => [formatCurrency(Number(val)), String(name)]} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                    <Legend wrapperStyle={{ fontSize: 12, color: ct.tickStrong }} />
                    <Area type="monotone" dataKey="adstock" name="Adstock Carryover" fill={ct.accentFill} stroke={ct.accentSeries} strokeWidth={2} fillOpacity={0.7} />
                    <Line type="monotone" dataKey="raw" name="Raw Spend" stroke={ct.primarySeries} strokeWidth={1.75} dot={false} strokeDasharray="4 3" />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center bg-slate-50 dark:bg-slate-800/70 rounded-lg text-[13px] text-slate-500 dark:text-slate-400">
                  Click "Apply Adstock" or "Auto-Estimate" to visualize carryover dynamics.
                </div>
              )}
            </div>
          </div>
        </div>

        {adstock && (
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-[12px]">
                  <th className="py-2 text-left font-medium">Channel</th>
                  <th className="py-2 text-right font-medium">Decay</th>
                  <th className="py-2 text-right font-medium">Half-Life (Weeks)</th>
                  <th className="py-2 text-right font-medium">Carryover Mult.</th>
                  <th className="py-2 text-right font-medium">Raw Corr (r)</th>
                  <th className="py-2 text-right font-medium">Adstock Corr (r)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                {adstock.summary.map((s) => (
                  <tr key={s.channel}>
                    <td className="py-2 font-sans font-medium text-[#0F1E3A] dark:text-slate-100">{s.label}</td>
                    <td className="py-2 text-right">{s.decay.toFixed(2)}</td>
                    <td className="py-2 text-right">{s.halfLifeWeeks.toFixed(2)}</td>
                    <td className="py-2 text-right">{s.carryoverMultiplier.toFixed(2)}x</td>
                    <td className="py-2 text-right text-slate-500 dark:text-slate-400">{s.rawCorr.toFixed(3)}</td>
                    <td className="py-2 text-right font-semibold text-[#5B21B6] dark:text-[#C4B5FD]">{s.adstockCorr.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* HILL SATURATION SECTION */}
      <Panel
        title="2. Hill Saturation Transformation"
        subtitle="Formula: Hill(x) = x^alpha / (x^alpha + EC50^alpha) · Captures S-curve diminishing returns (0 to 1)"
        action={
          <div className="flex items-center gap-2">
            <SecondaryButton onClick={() => runHill(true)} disabled={!adstock || runningHill}>
              <Wand2 className="w-4 h-4" />
              Auto-Estimate (Train Only)
            </SecondaryButton>
            <PrimaryButton onClick={() => runHill(false)} disabled={!adstock || runningHill}>
              {runningHill ? 'Applying...' : 'Apply Hill Saturation'}
            </PrimaryButton>
          </div>
        }
      >
        {!adstock ? (
          <p className="text-[13px] text-slate-500 dark:text-slate-400 py-4">
            Apply the Adstock transformation above first to unlock Hill Saturation estimation.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-4">
                {CHANNEL_KEYS.map((ch) => (
                  <div key={ch} className="pb-3 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0 space-y-2">
                    <div className="text-[13px] font-semibold text-[#0F1E3A] dark:text-slate-100">{CHANNEL_LABELS[ch]}</div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex justify-between text-[11.5px] mb-1">
                          <span className="text-slate-600 dark:text-slate-300">Alpha (shape)</span>
                          <span className="font-mono tabular-nums text-[#5B21B6] dark:text-[#C4B5FD] font-medium">
                            {hillParams[ch].alpha.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={3.5}
                          step={0.1}
                          value={hillParams[ch].alpha}
                          onChange={(e) =>
                            setHillParams((prev) => ({
                              ...prev,
                              [ch]: { ...prev[ch], alpha: Number(e.target.value) },
                            }))
                          }
                          className="analytics-slider"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[11.5px] mb-1">
                          <span className="text-slate-600 dark:text-slate-300">EC50</span>
                          <span className="font-mono tabular-nums text-[#0F1E3A] dark:text-slate-100 font-medium">
                            {formatCompactCurrency(hillParams[ch].ec50)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={50000}
                          max={1200000}
                          step={10000}
                          value={Math.min(1200000, hillParams[ch].ec50)}
                          onChange={(e) =>
                            setHillParams((prev) => ({
                              ...prev,
                              [ch]: { ...prev[ch], ec50: Number(e.target.value) },
                            }))
                          }
                          className="analytics-slider"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-7">
                <div className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-2">
                  Response Curve — {CHANNEL_LABELS[selectedChannel]} (select channel tabs above)
                </div>
                <div className="h-[270px] w-full">
                  {hillCurveData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={hillCurveData} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                        <XAxis
                          dataKey="spend"
                          tickFormatter={formatCompactAxis}
                          tick={{ fill: ct.tick, fontSize: 11 }}
                        />
                        <YAxis
                          domain={[0, 1]}
                          tickFormatter={(v) => `${Math.round(v * 100)}%`}
                          tick={{ fill: ct.tick, fontSize: 11 }}
                          width={44}
                        />
                        <Tooltip
                          formatter={(val: unknown) => [`${(Number(val) * 100).toFixed(1)}%`, 'Saturation Response']}
                          labelFormatter={(lbl) => `Adstock Spend: ${formatCurrency(Number(lbl))}`}
                          contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle}
                        />
                        <Line
                          type="monotone"
                          dataKey="response"
                          stroke={ct.channelColor(selectedChannel)}
                          strokeWidth={2.5}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center bg-slate-50 dark:bg-slate-800/70 rounded-lg text-[13px] text-slate-500 dark:text-slate-400">
                      Click "Apply Hill Saturation" to render the diminishing returns curve.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {hill && (
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 overflow-x-auto">
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-[12px]">
                      <th className="py-2 text-left font-medium">Channel</th>
                      <th className="py-2 text-right font-medium">Alpha</th>
                      <th className="py-2 text-right font-medium">EC50</th>
                      <th className="py-2 text-right font-medium">Avg Adstock</th>
                      <th className="py-2 text-right font-medium">Avg Saturation</th>
                      <th className="py-2 text-right font-medium">Hill Corr (r)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                    {hill.summary.map((s) => (
                      <tr key={s.channel}>
                        <td className="py-2 font-sans font-medium text-[#0F1E3A] dark:text-slate-100">{s.label}</td>
                        <td className="py-2 text-right">{s.alpha.toFixed(2)}</td>
                        <td className="py-2 text-right">{formatCompactCurrency(s.ec50)}</td>
                        <td className="py-2 text-right">{formatCompactCurrency(s.meanAdstock)}</td>
                        <td className="py-2 text-right font-semibold text-[#0F766E] dark:text-[#5EEAD4]">{s.meanSaturationPct.toFixed(1)}%</td>
                        <td className="py-2 text-right font-semibold text-[#5B21B6] dark:text-[#C4B5FD]">{s.hillCorr.toFixed(3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}
