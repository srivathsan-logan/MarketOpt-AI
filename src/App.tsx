import React, { useCallback, useEffect, useState } from 'react';
import { Download, Menu, Moon, Sun } from 'lucide-react';
import type { DashboardSummaryResponse, WorkflowState } from './types';
import { apiJson } from './lib/format';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { NAV_ITEMS, Sidebar, type NavSectionId } from './components/Sidebar';
import { OverviewView } from './views/OverviewView';
import { DatasetView } from './views/DatasetView';
import { EdaView } from './views/EdaView';
import { TransformView } from './views/TransformView';
import { BaseModelView } from './views/BaseModelView';
import { HierarchicalView } from './views/HierarchicalView';
import { ComparisonView } from './views/ComparisonView';
import { BudgetOptimizerView } from './views/BudgetOptimizerView';
import { AnalystView } from './views/AnalystView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';

const INITIAL_WORKFLOW: WorkflowState = {
  uploaded: false,
  cleaned: false,
  adstocked: false,
  hilled: false,
  baseTrained: false,
  hierarchicalTrained: false,
  optimized: false,
  reportGenerated: false,
};

function AppShell() {
  const { isDark, toggleTheme } = useTheme();
  const [active, setActive] = useState<NavSectionId>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [workflow, setWorkflow] = useState<WorkflowState>(INITIAL_WORKFLOW);
  const [datasetName, setDatasetName] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const syncWorkflow = useCallback(async () => {
    try {
      const summary = await apiJson<DashboardSummaryResponse>('/api/dashboard/summary');
      setWorkflow(summary.workflow);
      setDatasetName(summary.datasetName);
      setRefreshKey((k) => k + 1);
    } catch {
      // Errors are surfaced inline inside individual views
    }
  }, []);

  useEffect(() => {
    syncWorkflow();
  }, [syncWorkflow]);

  const handleDownloadReport = async () => {
    try {
      const res = await fetch('/api/report/generate');
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'MarketMix_Analytics_Report.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      syncWorkflow();
    } catch {
      setActive('reports');
    }
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === active) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-slate-100 transition-colors">
      <Sidebar
        active={active}
        workflow={workflow}
        mobileOpen={mobileOpen}
        onSelect={(id) => {
          setActive(id);
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean single-row contextual top header */}
        <header className="h-14 sticky top-0 z-30 bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 transition-colors">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-[13px] min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
                Analytics
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-semibold text-[#0F1E3A] dark:text-slate-100 truncate whitespace-nowrap">
                {currentNav.label}
              </span>
              {datasetName && (
                <>
                  <span className="text-slate-300 dark:text-slate-700 hidden md:inline">·</span>
                  <span className="text-slate-500 dark:text-slate-400 hidden md:inline truncate max-w-[260px]">
                    {datasetName}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to night mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to night mode'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#0F1E3A] dark:text-slate-100 text-[12.5px] font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isDark ? <Sun className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5 text-[#5B21B6]" />}
              <span className="hidden sm:inline">{isDark ? 'Day' : 'Night'}</span>
            </button>

            <button
              onClick={handleDownloadReport}
              disabled={!workflow.cleaned}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F1E3A] dark:bg-[#6D28D9] text-white text-[12.5px] font-medium hover:bg-[#172B4D] dark:hover:bg-[#7C3AED] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {active === 'overview' && (
            <OverviewView
              onNavigate={setActive}
              onDownloadReport={handleDownloadReport}
              refreshKey={refreshKey}
            />
          )}
          {active === 'dataset' && (
            <DatasetView
              onWorkflowChanged={syncWorkflow}
              onNavigate={setActive}
            />
          )}
          {active === 'eda' && (
            <EdaView workflow={workflow} onNavigate={setActive} />
          )}
          {active === 'transform' && (
            <TransformView
              workflow={workflow}
              onWorkflowChanged={syncWorkflow}
              onNavigate={setActive}
            />
          )}
          {active === 'base-model' && (
            <BaseModelView
              workflow={workflow}
              onWorkflowChanged={syncWorkflow}
              onNavigate={setActive}
            />
          )}
          {active === 'hierarchical-model' && (
            <HierarchicalView
              workflow={workflow}
              onWorkflowChanged={syncWorkflow}
              onNavigate={setActive}
            />
          )}
          {active === 'comparison' && (
            <ComparisonView workflow={workflow} onNavigate={setActive} />
          )}
          {active === 'budget' && (
            <BudgetOptimizerView
              workflow={workflow}
              onWorkflowChanged={syncWorkflow}
              onNavigate={setActive}
            />
          )}
          {active === 'analyst' && (
            <AnalystView
              workflow={workflow}
              onNavigate={setActive}
              onWorkflowChanged={syncWorkflow}
            />
          )}
          {active === 'reports' && (
            <ReportsView
              workflow={workflow}
              onWorkflowChanged={syncWorkflow}
              onNavigate={setActive}
            />
          )}
          {active === 'settings' && (
            <SettingsView onWorkflowChanged={syncWorkflow} />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppShell />
    </ThemeProvider>
  );
}
