import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Play } from 'lucide-react';
import {
  CHANNEL_KEYS,
  CHANNEL_LABELS,
  type BaseModelResult,
  type ChannelKey,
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

export function BaseModelView({
  workflow,
  onWorkflowChanged,
  onNavigate,
}: {
  workflow: WorkflowState;
  onWorkflowChanged: () => void;
  onNavigate: (id: NavSectionId) => void;
}) {
  const ct = useChartTheme();
  const [model, setModel] = useState<BaseModelResult | null>(null);
  const [trainSplitRatio, setTrainSplitRatio] = useState(0.8);
  const [splitView, setSplitView] = useState<'test' | 'train'>('test');
  const [loading, setLoading] = useState(true);
  const [training, setTraining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Quick Scenario Predictor
  const [predSpends, setPredSpends] = useState<Record<ChannelKey, number>>({
    tvSpend: 200000,
    digitalSpend: 250000,
    socialMediaSpend: 140000,
    promotionSpend: 100000,
  });
  const [predResult, setPredResult] = useState<number | null>(null);
  const [predicting, setPredicting] = useState(false);

  useEffect(() => {
    if (!workflow.hilled) return;
    let active = true;
    setLoading(true);
    apiJson<{ model: BaseModelResult | null }>('/api/model/base/latest')
      .then((res) => {
        if (active && res.model) {
          setModel(res.model);
          setTrainSplitRatio(res.model.trainSplitRatio);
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

  if (!workflow.uploaded || !workflow.cleaned) {
    return (
      <PrerequisiteGate
        title="Dataset cleaning required"
        description="Upload and clean your dataset before training predictive models."
        actionLabel="Go to Dataset Upload"
        onAction={() => onNavigate('dataset')}
      />
    );
  }

  if (!workflow.adstocked || !workflow.hilled) {
    return (
      <PrerequisiteGate
        title="Transformations required before training"
        description="Apply both Adstock carryover and Hill Saturation transformations before fitting the Base Multiple Linear Regression model."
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
      const res = await apiJson<BaseModelResult>('/api/model/base/train', {
        method: 'POST',
        body: JSON.stringify({ trainSplitRatio }),
      });
      setModel(res);
      setNotice(
        `Base OLS Regression trained successfully on ${res.trainCount} chronological rows. Test R² = ${res.testMetrics.r2.toFixed(3)}.`
      );
      onWorkflowChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Base model training failed.');
    } finally {
      setTraining(false);
    }
  };

  const handlePredict = async () => {
    setPredicting(true);
    setError(null);
    try {
      const res = await apiJson<{ basePrediction: number | null }>('/api/model/predict', {
        method: 'POST',
        body: JSON.stringify({ region: 'All Regions', spends: predSpends }),
      });
      setPredResult(res.basePrediction);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prediction failed.');
    } finally {
      setPredicting(false);
    }
  };

  if (loading && !model) return <LoadingState label="Loading Base Model..." />;

  // Aggregate actual vs predicted by date for crisp readable chart
  const chartData = (() => {
    if (!model) return [];
    const pts = model.predictions.filter((p) => p.split === splitView);
    const byDate = new Map<string, { date: string; actual: number; predicted: number }>();
    for (const p of pts) {
      const cur = byDate.get(p.date) ?? { date: p.date, actual: 0, predicted: 0 };
      cur.actual += p.actual;
      cur.predicted += p.predicted;
      byDate.set(p.date, cur);
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  })();

  return (
    <div className="space-y-6">
      <SectionIntro
        meta="Stage 6 · Pooled Multiple Linear Regression"
        title="Base Predictive Model"
        description="Fits a global Ordinary Least Squares (OLS) regression using transformed Hill-Adstock marketing variables with strict chronological train-test splitting."
        actions={
          <div className="flex items-center gap-2">
            <select
              value={String(trainSplitRatio)}
              onChange={(e) => setTrainSplitRatio(Number(e.target.value))}
              className="px-2.5 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A] font-mono"
            >
              <option value="0.7">70 / 30 split</option>
              <option value="0.75">75 / 25 split</option>
              <option value="0.8">80 / 20 split</option>
              <option value="0.85">85 / 15 split</option>
            </select>
            <PrimaryButton onClick={handleTrain} disabled={training}>
              <Play className="w-4 h-4" />
              {training ? 'Training...' : model ? 'Retrain Base Model' : 'Train Base Model'}
            </PrimaryButton>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessNotice message={notice} onDismiss={() => setNotice(null)} />}

      {!model ? (
        <Panel title="Ready to train Base Regression Model" subtitle="Click 'Train Base Model' above to estimate pooled coefficients and evaluate hold-out test performance.">
          <p className="text-[13px] text-slate-600 dark:text-slate-300">
            Chronological splitting ensures future observations are never leaked into training coefficients or error metrics.
          </p>
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Test R² Score" value={model.testMetrics.r2.toFixed(3)} subtext={`Train R² ${model.trainMetrics.r2.toFixed(3)} · Adj R² ${model.testMetrics.adjR2.toFixed(3)}`} accent="purple" />
            <KpiCard label="Test RMSE" value={formatCompactCurrency(model.testMetrics.rmse)} subtext={formatCurrency(model.testMetrics.rmse)} />
            <KpiCard label="Test MAE" value={formatCompactCurrency(model.testMetrics.mae)} subtext={`MAPE ${model.testMetrics.mape.toFixed(2)}%`} />
            <KpiCard label="Split Window" value={`${model.trainCount} / ${model.testCount}`} subtext={`Train cutoff: ${model.trainCutoffDate}`} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Panel
              className="lg:col-span-2"
              title="Actual vs. Predicted Weekly Sales"
              subtitle={`Aggregated across all regions (${splitView === 'test' ? 'unseen chronological hold-out' : 'in-sample training'})`}
              action={
                <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[12px]">
                  <button
                    onClick={() => setSplitView('test')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${splitView === 'test' ? 'bg-white dark:bg-[#0F172A] text-[#0F1E3A] dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
                  >
                    Test Period
                  </button>
                  <button
                    onClick={() => setSplitView('train')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${splitView === 'train' ? 'bg-white dark:bg-[#0F172A] text-[#0F1E3A] dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-300'}`}
                  >
                    Train Period
                  </button>
                </div>
              }
            >
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                    <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fill: ct.tick, fontSize: 11 }} minTickGap={24} />
                    <YAxis tickFormatter={formatCompactAxis} tick={{ fill: ct.tick, fontSize: 11 }} width={52} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val: unknown, name: unknown) => [formatCurrency(Number(val)), String(name)]} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                    <Legend wrapperStyle={{ fontSize: 12, color: ct.tickStrong }} />
                    <Line type="monotone" dataKey="actual" name="Actual Sales" stroke={ct.primarySeries} strokeWidth={2.25} dot={{ r: 2 }} />
                    <Line type="monotone" dataKey="predicted" name="Base Predicted" stroke={ct.accentSeries} strokeWidth={2} strokeDasharray="5 3" dot={{ r: 2 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel
              title="Feature Importance"
              subtitle="Normalized share of absolute standardized beta"
            >
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={model.featureImportance}
                    layout="vertical"
                    margin={{ top: 8, right: 16, left: 10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} horizontal={false} />
                    <XAxis type="number" tickFormatter={(v) => `${v}%`} tick={{ fill: ct.tick, fontSize: 11 }} />
                    <YAxis type="category" dataKey="label" tick={{ fill: ct.tickStrong, fontSize: 12 }} width={86} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(val: unknown) => [`${Number(val).toFixed(1)}%`, 'Importance']} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                    <Bar dataKey="importancePct" radius={[0, 4, 4, 0]}>
                      {model.featureImportance.map((f) => (
                        <Cell key={f.channel} fill={ct.channelColor(f.channel)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <Panel
            title="Estimated Regression Coefficients & Meaning"
            subtitle={`${model.algorithm} · Durbin-Watson statistic: ${model.residualsSummary.durbinWatson.toFixed(2)}`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-[12px]">
                    <th className="py-2 text-left font-medium">Term</th>
                    <th className="py-2 text-right font-medium">Estimate</th>
                    <th className="py-2 text-right font-medium">Std Error</th>
                    <th className="py-2 text-right font-medium">t-Stat</th>
                    <th className="py-2 text-right font-medium">p-Value</th>
                    <th className="py-2 text-right font-medium">VIF</th>
                    <th className="py-2 text-left font-medium pl-4">Interpretation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {model.coefficients.map((c) => (
                    <tr key={c.term} className="align-top">
                      <td className="py-2.5 font-medium text-[#0F1E3A] dark:text-slate-100 whitespace-nowrap">{c.label}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums whitespace-nowrap">{formatCompactCurrency(c.estimate)}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">{formatCompactCurrency(c.stdError)}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{c.tStat.toFixed(2)}</td>
                      <td className={`py-2.5 text-right font-mono tabular-nums ${c.significant ? 'text-[#0F766E] dark:text-[#5EEAD4] font-medium' : 'text-slate-500 dark:text-slate-400'}`}>
                        {c.pValue < 0.001 ? '<0.001' : c.pValue.toFixed(3)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {c.vif !== null ? c.vif.toFixed(2) : '—'}
                      </td>
                      <td className="py-2.5 pl-4 text-slate-600 dark:text-slate-300 leading-relaxed min-w-[240px]">{c.meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel title="Model Interpretation" subtitle="Key takeaways from pooled regression diagnostics">
              <ul className="space-y-2.5 text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                {model.explanation.map((line, i) => (
                  <li key={i} className="flex gap-2.5">
                    <span className="font-mono text-[#5B21B6] dark:text-[#C4B5FD] font-semibold shrink-0">{i + 1}.</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                <SecondaryButton onClick={() => onNavigate('hierarchical-model')}>
                  Train Hierarchical Model Next
                  <ArrowRight className="w-4 h-4" />
                </SecondaryButton>
              </div>
            </Panel>

            <Panel title="What-If Weekly Sales Predictor" subtitle="Forecast weekly sales using the trained Base Model">
              <div className="grid grid-cols-2 gap-3">
                {CHANNEL_KEYS.map((ch) => (
                  <div key={ch}>
                    <label className="block text-[11.5px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {CHANNEL_LABELS[ch]} (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      value={predSpends[ch]}
                      onChange={(e) =>
                        setPredSpends((prev) => ({
                          ...prev,
                          [ch]: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full px-3 py-2 text-[13px] font-mono tabular-nums border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A]"
                    />
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <PrimaryButton onClick={handlePredict} disabled={predicting}>
                  {predicting ? 'Forecasting...' : 'Predict Weekly Sales'}
                </PrimaryButton>
                {predResult !== null && (
                  <div className="text-right">
                    <div className="text-[11.5px] text-slate-500 dark:text-slate-400">Predicted Sales</div>
                    <div className="text-[20px] font-semibold font-mono tabular-nums text-[#5B21B6] dark:text-[#C4B5FD]">
                      {formatCurrency(predResult)}
                    </div>
                  </div>
                )}
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
