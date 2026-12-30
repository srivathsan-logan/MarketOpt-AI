import React, { useEffect, useState } from 'react';
import { Check, Download, FileText } from 'lucide-react';
import type { AnalysisHistoryItem, WorkflowState } from '../types';
import { apiJson, formatTimestamp } from '../lib/format';
import {
  ErrorBanner,
  Panel,
  PrerequisiteGate,
  PrimaryButton,
  SectionIntro,
  SuccessNotice,
} from '../components/ui';
import type { NavSectionId } from '../components/Sidebar';

export function ReportsView({
  workflow,
  onWorkflowChanged,
  onNavigate,
}: {
  workflow: WorkflowState;
  onWorkflowChanged: () => void;
  onNavigate: (id: NavSectionId) => void;
}) {
  const [history, setHistory] = useState<AnalysisHistoryItem[]>([]);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadHistory = () => {
    apiJson<{ history: AnalysisHistoryItem[] }>('/api/history')
      .then((res) => setHistory(res.history))
      .catch(() => {});
  };

  useEffect(() => {
    loadHistory();
  }, []);

  if (!workflow.uploaded || !workflow.cleaned) {
    return (
      <PrerequisiteGate
        title="Dataset required to generate analytical reports"
        description="Upload and clean a dataset before exporting the comprehensive PDF analytical report."
        actionLabel="Go to Dataset Upload"
        onAction={() => onNavigate('dataset')}
      />
    );
  }

  const handleDownload = async () => {
    setDownloading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/report/generate');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || 'PDF generation failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'MarketMix_Analytics_Report.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice('PDF analytical report downloaded successfully.');
      onWorkflowChanged();
      loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate PDF report.');
    } finally {
      setDownloading(false);
    }
  };

  const sections = [
    { label: 'Introduction, Problem Statement & Objectives', ready: true },
    { label: 'Dataset Overview, Missing Values & Cleaning Report', ready: workflow.cleaned },
    { label: 'Exploratory Data Analysis & Correlation Matrix', ready: workflow.cleaned },
    { label: 'Adstock Carryover & Hill Saturation Curves', ready: workflow.adstocked && workflow.hilled },
    { label: 'Base Multiple Linear Regression Results', ready: workflow.baseTrained },
    { label: 'Hierarchical Linear Mixed-Effects Results', ready: workflow.hierarchicalTrained },
    { label: 'Model Comparison & Regional Diagnostics', ready: workflow.baseTrained && workflow.hierarchicalTrained },
    { label: 'Budget Optimization Plan, ROI & Charts', ready: workflow.optimized },
    { label: 'Business Recommendations & Conclusion', ready: true },
  ];

  return (
    <div className="space-y-6">
      <SectionIntro
        meta="Stage 9 · Executive & Academic Deliverable"
        title="Analytical PDF Reports"
        description="Generate a structured, multi-page vector PDF report compiling your live dataset summary, charts, statistical model metrics, budget plan, and recommendations."
        actions={
          <PrimaryButton onClick={handleDownload} disabled={downloading}>
            <Download className="w-4 h-4" />
            {downloading ? 'Building PDF...' : 'Download PDF Report'}
          </PrimaryButton>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessNotice message={notice} onDismiss={() => setNotice(null)} />}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <Panel
          className="lg:col-span-3"
          title="Included Report Sections"
          subtitle="All charts, tables, and metrics are dynamically rendered from live SQLite records"
        >
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {sections.map((s, i) => (
              <div key={s.label} className="py-2.5 flex items-center justify-between gap-3 text-[13px]">
                <span className="flex items-center gap-3 text-[#0F1E3A] dark:text-slate-100">
                  <span className="font-mono text-[11.5px] text-slate-400 dark:text-slate-500 w-5">{String(i + 1).padStart(2, '0')}</span>
                  <span>{s.label}</span>
                </span>
                <span className={`inline-flex items-center gap-1 text-[12px] font-medium shrink-0 ${s.ready ? 'text-[#0F766E] dark:text-[#5EEAD4]' : 'text-amber-700 dark:text-amber-400'}`}>
                  {s.ready && <Check className="w-3.5 h-3.5" />}
                  {s.ready ? 'Included' : 'Pending step'}
                </span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel
          className="lg:col-span-2"
          title="Document Preview"
          subtitle="A4 vector PDF · Helvetica typography · Navy & Purple editorial theme"
        >
          <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 rounded-lg p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#0F1E3A] text-white flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[14px] font-semibold text-[#0F1E3A] dark:text-slate-100">MarketMix_Analytics_Report.pdf</div>
                <div className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">4 pages · Vector charts &amp; formatted tables</div>
              </div>
            </div>
            <p className="text-[12.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Suitable for academic mini-project submission and executive marketing reviews. Re-export anytime after modifying transformation sliders, retraining models, or running a new budget scenario.
            </p>
            <PrimaryButton onClick={handleDownload} disabled={downloading} className="w-full">
              <Download className="w-4 h-4" />
              {downloading ? 'Generating Report...' : 'Download Full Report'}
            </PrimaryButton>
          </div>
        </Panel>
      </div>

      <Panel title="Report & Analysis Log" subtitle="Audit trail stored in SQLite Analysis_History table">
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {history.slice(0, 12).map((item) => (
            <div key={item.id} className="py-2.5 flex flex-wrap items-baseline justify-between gap-2 text-[12.5px]">
              <div>
                <span className="font-medium text-[#0F1E3A] dark:text-slate-100">{item.title}</span>
                <span className="text-slate-300 dark:text-slate-600 mx-2">·</span>
                <span className="text-slate-600 dark:text-slate-300">{item.details}</span>
              </div>
              <span className="font-mono tabular-nums text-[11.5px] text-slate-400 dark:text-slate-500">
                {formatTimestamp(item.createdAt)}
              </span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
