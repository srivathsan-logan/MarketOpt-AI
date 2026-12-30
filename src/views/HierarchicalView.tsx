import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Play } from 'lucide-react';
import {
  CHANNEL_KEYS,
  CHANNEL_LABELS,
  type HierarchicalModelResult,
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
  PrimaryButton,
  SecondaryButton,
  SectionIntro,
  SuccessNotice,
} from '../components/ui';
import type { NavSectionId } from '../components/Sidebar';

export function HierarchicalView({
  workflow,
  onWorkflowChanged,
  onNavigate,
}: {
  workflow: WorkflowState;
  onWorkflowChanged: () => void;
  onNavigate: (id: NavSectionId) => void;
}) {
  const ct = useChartTheme();
  const [model, setModel] = useState<HierarchicalModelResult | null>(null);
  const [includeRandomSlopes, setIncludeRandomSlopes] = useState(true);
  const [trainSplitRatio, setTrainSplitRatio] = useState(0.8);
  const [selectedRegion, setSelectedRegion] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [training, setTraining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!workflow.hilled) return;
    let active = true;
    setLoading(true);
    apiJson<{ model: HierarchicalModelResult | null }>('/api/model/hierarchical/latest')
      .then((res) => {
        if (active && res.model) {
          setModel(res.model);
          setTrainSplitRatio(res.model.trainSplitRatio);
          setIncludeRandomSlopes(res.model.hasRandomSlopes);
          setSelectedRegion(res.model.randomEffects[0]?.region ?? '');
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
  }, [workflow.hilled]);

  if (!workflow.uploaded || !workflow.cleaned || !workflow.adstocked || !workflow.hilled) {
    return (
      <PrerequisiteGate
        title="Complete transformations before Hierarchical Modeling"
        description="Upload and clean data, then apply Adstock and Hill Saturation transformations before fitting the Hierarchical Linear Mixed-Effects Model."
        actionLabel="Go to Marketing Transformation"
        onAction={() => onNavigate('transform')}
      />
    );
  }

  const handleTrain = async () => {
    setTraining(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiJson<HierarchicalModelResult>('/api/model/hierarchical/train', {
        method: 'POST',
        body: JSON.stringify({ trainSplitRatio, includeRandomSlopes }),
      });
      setModel(res);
      if (!selectedRegion && res.randomEffects[0]) setSelectedRegion(res.randomEffects[0].region);
      setNotice(
        `Hierarchical Mixed-Effects Model converged in ${res.iterations} iterations (${res.converged ? 'Converged' : 'Cap reached'}). ICC = ${(res.varianceComponents.icc * 100).toFixed(1)}%.`
      );
      onWorkflowChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hierarchical model training failed.');
    } finally {
      setTraining(false);
    }
  };

  if (loading && !model) return <LoadingState label="Loading Hierarchical Model..." />;

  const regSeries = (() => {
    if (!model) return [];
    const targetReg = selectedRegion || model.randomEffects[0]?.region || '';
    return model.predictions
      .filter((p) => p.region === targetReg && p.split === 'test')
      .sort((a, b) => a.date.localeCompare(b.date));
  })();

  return (
    <div className="space-y-6">
      <SectionIntro
        meta="Stage 7 · Linear Mixed-Effects Regression"
        title="Hierarchical Predictive Model"
        description="Captures national fixed marketing effects alongside region-specific random intercepts and random slopes using Empirical Bayes partial pooling."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2 text-[12.5px] text-slate-700 dark:text-slate-300 cursor-pointer px-3 py-2 bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 rounded-lg">
              <input
                type="checkbox"
                checked={includeRandomSlopes}
                onChange={(e) => setIncludeRandomSlopes(e.target.checked)}
                className="accent-[#5B21B6]"
              />
              Random slopes
            </label>
            <PrimaryButton onClick={handleTrain} disabled={training}>
              <Play className="w-4 h-4" />
              {training ? 'Fitting...' : model ? 'Refit Hierarchical Model' : 'Train Hierarchical Model'}
            </PrimaryButton>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessNotice message={notice} onDismiss={() => setNotice(null)} />}

      {!model ? (
        <Panel
          title="Ready to train Hierarchical Mixed-Effects Model"
          subtitle="Starts with random intercepts and automatically activates random slopes when regions have ≥ 20 training observations."
        >
          <p className="text-[13px] text-slate-600 dark:text-slate-300">
            Click "Train Hierarchical Model" to estimate fixed population effects, regional BLUP deviations, variance components, and convergence diagnostics.
          </p>
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Test R² Score" value={model.testMetrics.r2.toFixed(3)} subtext={`RMSE ${formatCompactCurrency(model.testMetrics.rmse)}`} accent="purple" />
            <KpiCard label="Intraclass Corr. (ICC)" value={`${(model.varianceComponents.icc * 100).toFixed(1)}%`} subtext="Variance due to regions" accent="teal" />
            <KpiCard label="Model Fit (AIC / BIC)" value={model.varianceComponents.aic.toFixed(0)} subtext={`BIC ${model.varianceComponents.bic.toFixed(0)}`} />
            <KpiCard label="EM Convergence" value={model.converged ? 'Converged' : 'Stopped'} subtext={`${model.iterations} iterations · ${model.hasRandomSlopes ? 'Slopes ON' : 'Intercept only'}`} />
          </div>

          <p className="text-[13px] text-slate-600 dark:text-slate-300 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700/80 rounded-lg px-4 py-3">
            <span className="font-medium text-[#0F1E3A] dark:text-slate-100">Specification note:</span> {model.randomSlopesReason}
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel
              title="Regional Random Intercept Shifts"
              subtitle="Deviation from the global national baseline weekly sales"
            >
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={model.randomEffects} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                    <XAxis dataKey="region" tick={{ fill: ct.tickStrong, fontSize: 12 }} axisLine={{ stroke: ct.axis }} tickLine={false} />
                    <YAxis tickFormatter={formatCompactAxis} tick={{ fill: ct.tick, fontSize: 11 }} width={54} axisLine={false} tickLine={false} />
                    <ReferenceLine y={0} stroke="#64748B" />
                    <Tooltip formatter={(val: unknown) => [formatCurrency(Number(val)), 'Intercept Shift']} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                    <Bar dataKey="interceptShift" radius={[4, 4, 0, 0]}>
                      {model.randomEffects.map((re) => (
                        <Cell key={re.region} fill={re.interceptShift >= 0 ? ct.accentSeries : ct.primarySeries} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="EM Log-Likelihood Convergence Trace"
              subtitle="Monitors stability across optimization iterations"
            >
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={model.convergenceTrace} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                    <XAxis dataKey="iteration" tick={{ fill: ct.tick, fontSize: 11 }} />
                    <YAxis tick={{ fill: ct.tick, fontSize: 11 }} width={58} domain={['auto', 'auto']} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val: unknown) => [Number(val).toFixed(2), 'Log-Likelihood']} labelFormatter={(lbl) => `Iteration ${lbl}`} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                    <Line type="monotone" dataKey="logLikelihood" name="Log-Likelihood" stroke={ct.tealSeries} strokeWidth={2.25} dot={{ r: 2.5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          {/* Regional Effective Slopes Matrix */}
          <Panel
            title="Region-Specific Marketing Effectiveness (Fixed + Random Effects)"
            subtitle="Effective full-saturation weekly sales lift per channel in each city"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-[12px]">
                    <th className="py-2 text-left font-medium">Region</th>
                    <th className="py-2 text-right font-medium">Eff. Intercept</th>
                    {CHANNEL_KEYS.map((ch) => (
                      <th key={ch} className="py-2 text-right font-medium">{CHANNEL_LABELS[ch]}</th>
                    ))}
                    <th className="py-2 text-right font-medium">Test R²</th>
                    <th className="py-2 text-left font-medium pl-4">Top Channel</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                  {model.randomEffects.map((re) => (
                    <tr key={re.region} className="hover:bg-slate-50/70 dark:bg-slate-900/50">
                      <td className="py-2.5 font-sans font-semibold text-[#0F1E3A] dark:text-slate-100">{re.region}</td>
                      <td className="py-2.5 text-right">{formatCompactCurrency(re.effectiveIntercept)}</td>
                      {CHANNEL_KEYS.map((ch) => (
                        <td key={ch} className="py-2.5 text-right">
                          {formatCompactCurrency(re.slopes[ch])}
                        </td>
                      ))}
                      <td className="py-2.5 text-right font-semibold text-[#5B21B6] dark:text-[#C4B5FD]">{re.r2.toFixed(3)}</td>
                      <td className="py-2.5 pl-4 font-sans font-medium text-[#0F766E] dark:text-[#5EEAD4]">{re.strongestChannel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel
              title="Regional Hold-Out Forecast"
              subtitle="Test-period actual vs. hierarchical prediction"
              action={
                <select
                  value={selectedRegion || model.randomEffects[0]?.region}
                  onChange={(e) => setSelectedRegion(e.target.value)}
                  className="px-2.5 py-1.5 text-[12.5px] border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A]"
                >
                  {model.randomEffects.map((r) => (
                    <option key={r.region} value={r.region}>{r.region}</option>
                  ))}
                </select>
              }
            >
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={regSeries} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                    <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fill: ct.tick, fontSize: 11 }} />
                    <YAxis tickFormatter={formatCompactAxis} tick={{ fill: ct.tick, fontSize: 11 }} width={52} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val: unknown, name: unknown) => [formatCurrency(Number(val)), String(name)]} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                    <Legend wrapperStyle={{ fontSize: 12, color: ct.tickStrong }} />
                    <Line type="monotone" dataKey="actual" name="Actual Sales" stroke={ct.primarySeries} strokeWidth={2} />
                    <Line type="monotone" dataKey="predicted" name="Hierarchical Predicted" stroke={ct.tealSeries} strokeWidth={2} strokeDasharray="5 3" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="How Regional Responses Differ" subtitle="Population fixed effects & regional interpretation">
              <div className="space-y-2.5 text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                {model.explanation.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap gap-2">
                <SecondaryButton onClick={() => onNavigate('comparison')}>
                  Compare Models
                  <ArrowRight className="w-4 h-4" />
                </SecondaryButton>
                <PrimaryButton onClick={() => onNavigate('budget')}>
                  Optimize Budget
                  <ArrowRight className="w-4 h-4" />
                </PrimaryButton>
              </div>
            </Panel>
          </div>

          <Panel title="Population Fixed Effects Summary" subtitle="National average parameters before regional random deviations">
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-[12px]">
                    <th className="py-2 text-left font-medium">Fixed Term</th>
                    <th className="py-2 text-right font-medium">Estimate</th>
                    <th className="py-2 text-right font-medium">Std Error</th>
                    <th className="py-2 text-right font-medium">t-Stat</th>
                    <th className="py-2 text-right font-medium">p-Value</th>
                    <th className="py-2 text-right font-medium">Importance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                  {model.fixedEffects.map((c) => (
                    <tr key={c.term}>
                      <td className="py-2 font-sans font-medium text-[#0F1E3A] dark:text-slate-100">{c.label}</td>
                      <td className="py-2 text-right">{formatCompactCurrency(c.estimate)}</td>
                      <td className="py-2 text-right text-slate-500 dark:text-slate-400">{formatCompactCurrency(c.stdError)}</td>
                      <td className="py-2 text-right">{c.tStat.toFixed(2)}</td>
                      <td className={`py-2 text-right ${c.significant ? 'text-[#0F766E] dark:text-[#5EEAD4] font-medium' : 'text-slate-500 dark:text-slate-400'}`}>
                        {c.pValue < 0.001 ? '<0.001' : c.pValue.toFixed(3)}
                      </td>
                      <td className="py-2 text-right">{c.term === 'intercept' ? '—' : `${c.importancePct.toFixed(1)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
