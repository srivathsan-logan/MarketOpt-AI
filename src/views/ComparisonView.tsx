import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import type { ModelComparisonResponse, WorkflowState } from '../types';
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
  SectionIntro,
} from '../components/ui';
import type { NavSectionId } from '../components/Sidebar';

export function ComparisonView({
  workflow,
  onNavigate,
}: {
  workflow: WorkflowState;
  onNavigate: (id: NavSectionId) => void;
}) {
  const ct = useChartTheme();
  const [data, setData] = useState<ModelComparisonResponse | null>(null);
  const [selectedRegion, setSelectedRegion] = useState('All Regions');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!workflow.baseTrained || !workflow.hierarchicalTrained) return;
    let active = true;
    setLoading(true);
    apiJson<ModelComparisonResponse>('/api/model/compare')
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
  }, [workflow.baseTrained, workflow.hierarchicalTrained]);

  if (!workflow.baseTrained || !workflow.hierarchicalTrained) {
    return (
      <PrerequisiteGate
        title="Both predictive models required for comparison"
        description="Train both the Base Regression Model and the Hierarchical Mixed-Effects Model to compare accuracy, error metrics, and regional performance on the identical test period."
        actionLabel={!workflow.baseTrained ? 'Go to Base Model' : 'Go to Hierarchical Model'}
        onAction={() => onNavigate(!workflow.baseTrained ? 'base-model' : 'hierarchical-model')}
      />
    );
  }

  if (loading && !data) return <LoadingState label="Comparing Base and Hierarchical Models..." />;
  if (error) return <ErrorBanner message={error} />;
  if (!data) return null;

  const regions = ['All Regions', ...data.regionalComparison.map((r) => r.region)];

  const overlaySeries = (() => {
    if (selectedRegion !== 'All Regions') {
      return data.chartSeries
        .filter((p) => p.region === selectedRegion)
        .sort((a, b) => a.date.localeCompare(b.date));
    }
    const byDate = new Map<
      string,
      { date: string; actual: number; basePredicted: number; hierarchicalPredicted: number }
    >();
    for (const p of data.chartSeries) {
      const cur = byDate.get(p.date) ?? {
        date: p.date,
        actual: 0,
        basePredicted: 0,
        hierarchicalPredicted: 0,
      };
      cur.actual += p.actual;
      cur.basePredicted += p.basePredicted;
      cur.hierarchicalPredicted += p.hierarchicalPredicted;
      byDate.set(p.date, cur);
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  })();

  return (
    <div className="space-y-6">
      <SectionIntro
        meta={`Identical hold-out window · ${data.testPeriod.start} to ${data.testPeriod.end} (${data.testPeriod.observations} rows)`}
        title="Model Comparison"
        description="Direct head-to-head evaluation of the pooled Base OLS Regression Model versus the Hierarchical Linear Mixed-Effects Model on unseen future observations."
        actions={
          <PrimaryButton onClick={() => onNavigate('budget')}>
            Optimize Budget Using {data.winner === 'hierarchical' ? 'Hierarchical' : 'Base'} Model
            <ArrowRight className="w-4 h-4" />
          </PrimaryButton>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Recommended Model"
          value={data.winner === 'hierarchical' ? 'Hierarchical' : 'Base OLS'}
          subtext="Lower hold-out RMSE"
          accent="purple"
        />
        <KpiCard
          label="R² Gain (Hier. − Base)"
          value={`${data.deltas.r2Delta >= 0 ? '+' : ''}${data.deltas.r2Delta.toFixed(3)}`}
          subtext={`${data.base.metrics.r2.toFixed(3)} → ${data.hierarchical.metrics.r2.toFixed(3)}`}
          accent="teal"
        />
        <KpiCard
          label="RMSE Change"
          value={`${data.deltas.rmseReductionPct >= 0 ? '−' : '+'}${Math.abs(data.deltas.rmseReductionPct).toFixed(1)}%`}
          subtext={`${formatCompactCurrency(data.base.metrics.rmse)} → ${formatCompactCurrency(data.hierarchical.metrics.rmse)}`}
        />
        <KpiCard
          label="MAE Change"
          value={`${data.deltas.maeReductionPct >= 0 ? '−' : '+'}${Math.abs(data.deltas.maeReductionPct).toFixed(1)}%`}
          subtext={`${formatCompactCurrency(data.base.metrics.mae)} → ${formatCompactCurrency(data.hierarchical.metrics.mae)}`}
        />
      </div>

      {/* Head-to-head Table */}
      <Panel title="Overall Test Metrics & Model Complexity" subtitle="Evaluated strictly on the shared out-of-time test period">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-[12px]">
                <th className="py-2.5 text-left font-medium">Evaluation Metric</th>
                <th className="py-2.5 text-right font-medium">Base OLS Model</th>
                <th className="py-2.5 text-right font-medium">Hierarchical LMM</th>
                <th className="py-2.5 text-right font-medium">Better Model</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
              <tr>
                <td className="py-2.5 font-sans font-medium text-[#0F1E3A] dark:text-slate-100">R² Score (Higher is better)</td>
                <td className="py-2.5 text-right">{data.base.metrics.r2.toFixed(4)}</td>
                <td className="py-2.5 text-right font-semibold text-[#5B21B6] dark:text-[#C4B5FD]">{data.hierarchical.metrics.r2.toFixed(4)}</td>
                <td className="py-2.5 text-right font-sans text-[#0F766E] dark:text-[#5EEAD4] font-medium">
                  {data.hierarchical.metrics.r2 >= data.base.metrics.r2 ? 'Hierarchical' : 'Base OLS'}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 font-sans font-medium text-[#0F1E3A] dark:text-slate-100">RMSE (Lower is better)</td>
                <td className="py-2.5 text-right">{formatCurrency(data.base.metrics.rmse)}</td>
                <td className="py-2.5 text-right font-semibold text-[#5B21B6] dark:text-[#C4B5FD]">{formatCurrency(data.hierarchical.metrics.rmse)}</td>
                <td className="py-2.5 text-right font-sans text-[#0F766E] dark:text-[#5EEAD4] font-medium">
                  {data.hierarchical.metrics.rmse <= data.base.metrics.rmse ? 'Hierarchical' : 'Base OLS'}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 font-sans font-medium text-[#0F1E3A] dark:text-slate-100">MAE (Lower is better)</td>
                <td className="py-2.5 text-right">{formatCurrency(data.base.metrics.mae)}</td>
                <td className="py-2.5 text-right font-semibold text-[#5B21B6] dark:text-[#C4B5FD]">{formatCurrency(data.hierarchical.metrics.mae)}</td>
                <td className="py-2.5 text-right font-sans text-[#0F766E] dark:text-[#5EEAD4] font-medium">
                  {data.hierarchical.metrics.mae <= data.base.metrics.mae ? 'Hierarchical' : 'Base OLS'}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 font-sans font-medium text-[#0F1E3A] dark:text-slate-100">MAPE %</td>
                <td className="py-2.5 text-right">{data.base.metrics.mape.toFixed(2)}%</td>
                <td className="py-2.5 text-right">{data.hierarchical.metrics.mape.toFixed(2)}%</td>
                <td className="py-2.5 text-right font-sans text-[#0F766E] dark:text-[#5EEAD4] font-medium">
                  {data.hierarchical.metrics.mape <= data.base.metrics.mape ? 'Hierarchical' : 'Base OLS'}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 font-sans font-medium text-[#0F1E3A] dark:text-slate-100">Effective Parameters</td>
                <td className="py-2.5 text-right">{data.base.complexity.parameters}</td>
                <td className="py-2.5 text-right">{data.hierarchical.complexity.parameters}</td>
                <td className="py-2.5 text-right font-sans text-slate-500 dark:text-slate-400">
                  ICC {(data.hierarchical.icc * 100).toFixed(1)}%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Prediction Overlay & Regional RMSE Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel
          title="Actual vs. Base vs. Hierarchical Predictions"
          subtitle="Same test window comparison"
          action={
            <select
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
              className="px-2.5 py-1.5 text-[12.5px] border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A]"
            >
              {regions.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          }
        >
          <div className="h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={overlaySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                <XAxis dataKey="date" tickFormatter={formatDateShort} tick={{ fill: ct.tick, fontSize: 11 }} />
                <YAxis tickFormatter={formatCompactAxis} tick={{ fill: ct.tick, fontSize: 11 }} width={52} axisLine={false} tickLine={false} />
                <Tooltip formatter={(val: unknown, name: unknown) => [formatCurrency(Number(val)), String(name)]} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                <Legend wrapperStyle={{ fontSize: 12, color: ct.tickStrong }} />
                <Line type="monotone" dataKey="actual" name="Actual Sales" stroke={ct.primarySeries} strokeWidth={2.25} />
                <Line type="monotone" dataKey="basePredicted" name="Base OLS" stroke="#B45309" strokeWidth={1.75} strokeDasharray="4 4" />
                <Line type="monotone" dataKey="hierarchicalPredicted" name="Hierarchical" stroke={ct.accentSeries} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Regional Hold-Out RMSE Comparison" subtitle="Lower bar indicates tighter predictive accuracy">
          <div className="h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.regionalComparison} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} vertical={false} />
                <XAxis dataKey="region" tick={{ fill: ct.tickStrong, fontSize: 12 }} axisLine={{ stroke: ct.axis }} tickLine={false} />
                <YAxis tickFormatter={formatCompactAxis} tick={{ fill: ct.tick, fontSize: 11 }} width={52} axisLine={false} tickLine={false} />
                <Tooltip formatter={(val: unknown, name: unknown) => [formatCurrency(Number(val)), String(name)]} contentStyle={ct.tooltipStyle} itemStyle={ct.tooltipItemStyle} labelStyle={ct.tooltipLabelStyle} />
                <Legend wrapperStyle={{ fontSize: 12, color: ct.tickStrong }} />
                <Bar dataKey="baseRmse" name="Base OLS RMSE" fill={ct.primarySeries} radius={[4, 4, 0, 0]} />
                <Bar dataKey="hierarchicalRmse" name="Hierarchical RMSE" fill={ct.accentSeries} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Regional Breakdown & Automated Explanation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel className="lg:col-span-2" title="Regional Performance Table" subtitle="Per-market test R² and RMSE reduction">
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 text-[12px]">
                  <th className="py-2 text-left font-medium">Region</th>
                  <th className="py-2 text-right font-medium">Base R²</th>
                  <th className="py-2 text-right font-medium">Hier. R²</th>
                  <th className="py-2 text-right font-medium">Base RMSE</th>
                  <th className="py-2 text-right font-medium">Hier. RMSE</th>
                  <th className="py-2 text-right font-medium">RMSE Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                {data.regionalComparison.map((r) => (
                  <tr key={r.region}>
                    <td className="py-2 font-sans font-semibold text-[#0F1E3A] dark:text-slate-100">{r.region}</td>
                    <td className="py-2 text-right">{r.baseR2.toFixed(3)}</td>
                    <td className="py-2 text-right font-semibold text-[#5B21B6] dark:text-[#C4B5FD]">{r.hierarchicalR2.toFixed(3)}</td>
                    <td className="py-2 text-right">{formatCompactCurrency(r.baseRmse)}</td>
                    <td className="py-2 text-right">{formatCompactCurrency(r.hierarchicalRmse)}</td>
                    <td className={`py-2 text-right font-medium ${r.rmseImprovementPct >= 0 ? 'text-[#0F766E] dark:text-[#5EEAD4]' : 'text-amber-700 dark:text-amber-400'}`}>
                      {r.rmseImprovementPct >= 0 ? '−' : '+'}{Math.abs(r.rmseImprovementPct).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Automated Analysis Summary" subtitle="Generated from live hold-out metrics">
          <ul className="space-y-2.5 text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
            {data.narrative.map((line, idx) => (
              <li key={idx}>{line}</li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
