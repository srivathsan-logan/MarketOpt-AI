import React from 'react';
import {
  Activity,
  BarChart3,
  Check,
  Database,
  FileText,
  GitCompare,
  Layers,
  LayoutDashboard,
  LineChart,
  Settings,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import type { WorkflowState } from '../types';

export type NavSectionId =
  | 'overview'
  | 'dataset'
  | 'eda'
  | 'transform'
  | 'base-model'
  | 'hierarchical-model'
  | 'comparison'
  | 'budget'
  | 'analyst'
  | 'reports'
  | 'settings';

export interface NavItem {
  id: NavSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isComplete?: (wf: WorkflowState) => boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  {
    id: 'dataset',
    label: 'Dataset Upload',
    icon: Database,
    isComplete: (wf) => wf.uploaded && wf.cleaned,
  },
  {
    id: 'eda',
    label: 'Data Exploration',
    icon: BarChart3,
    isComplete: (wf) => wf.cleaned,
  },
  {
    id: 'transform',
    label: 'Marketing Transformation',
    icon: Activity,
    isComplete: (wf) => wf.adstocked && wf.hilled,
  },
  {
    id: 'base-model',
    label: 'Base Model',
    icon: LineChart,
    isComplete: (wf) => wf.baseTrained,
  },
  {
    id: 'hierarchical-model',
    label: 'Hierarchical Model',
    icon: Layers,
    isComplete: (wf) => wf.hierarchicalTrained,
  },
  {
    id: 'comparison',
    label: 'Model Comparison',
    icon: GitCompare,
    isComplete: (wf) => wf.baseTrained && wf.hierarchicalTrained,
  },
  {
    id: 'budget',
    label: 'Budget Optimization',
    icon: Sliders,
    isComplete: (wf) => wf.optimized,
  },
  {
    id: 'analyst',
    label: 'AI Analyst',
    icon: Sparkles,
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: FileText,
    isComplete: (wf) => wf.reportGenerated,
  },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  active,
  workflow,
  mobileOpen,
  onSelect,
  onCloseMobile,
}: {
  active: NavSectionId;
  workflow: WorkflowState;
  mobileOpen: boolean;
  onSelect: (id: NavSectionId) => void;
  onCloseMobile: () => void;
}) {
  const completedStages = [
    workflow.uploaded && workflow.cleaned,
    workflow.adstocked,
    workflow.hilled,
    workflow.baseTrained,
    workflow.hierarchicalTrained,
    workflow.optimized,
  ].filter(Boolean).length;

  const content = (
    <div className="h-full flex flex-col bg-[#0F1E3A] dark:bg-[#070E1C] text-white">
      {/* Wordmark */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          onClick={() => {
            onSelect('overview');
            onCloseMobile();
          }}
          className="text-left focus-visible:outline-none cursor-pointer"
        >
          <span className="text-[16px] font-bold tracking-tight text-white font-display whitespace-nowrap">
            MarketMix Analytics
          </span>
        </button>
        <button
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-md text-slate-300 hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation items */}
      <nav className="flex-1 overflow-y-auto sidebar-scroll py-4 px-3 space-y-0.5" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          const done = item.isComplete?.(workflow) ?? false;
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A78BFA] ${
                isActive
                  ? 'bg-[#5B21B6] dark:bg-[#6D28D9] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate whitespace-nowrap">{item.label}</span>
              </span>
              {done && !isActive && (
                <Check className="w-3.5 h-3.5 shrink-0 text-teal-300" aria-label="Completed" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Quiet workflow completion summary */}
      <div className="px-5 py-4 border-t border-white/10 shrink-0">
        <div className="flex items-center justify-between text-[12px] text-slate-300 mb-2">
          <span>Pipeline progress</span>
          <span className="font-mono tabular-nums text-white">{completedStages}/6</span>
        </div>
        <div className="h-1.5 bg-white/12 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#A78BFA] rounded-full transition-transform duration-300 origin-left"
            style={{ transform: `scaleX(${Math.max(0.02, completedStages / 6)})` }}
          />
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-[256px] shrink-0 h-screen sticky top-0 border-r border-slate-200/40 dark:border-slate-800/80">
        {content}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[264px] max-w-[82vw] h-full shadow-xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
