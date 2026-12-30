import React from 'react';
import { AlertCircle, ArrowRight, Lock } from 'lucide-react';

export interface PanelProps {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  padding?: string;
}

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
  padding = 'p-5',
}: PanelProps) {
  return (
    <section
      className={`bg-white dark:bg-[#111A2E] border border-slate-200 dark:border-slate-800 rounded-xl transition-colors ${padding} ${className}`}
    >
      {(title || action) && (
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div className="min-w-0">
            {title && (
              <h2 className="text-[15px] font-semibold text-[#0F1E3A] dark:text-slate-100 tracking-tight leading-snug">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
          {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  accent = 'default',
}: {
  label: string;
  value: string;
  subtext?: string;
  accent?: 'default' | 'purple' | 'teal' | 'navy';
}) {
  const valueColor =
    accent === 'purple'
      ? 'text-[#5B21B6] dark:text-[#C4B5FD]'
      : accent === 'teal'
        ? 'text-[#0F766E] dark:text-[#5EEAD4]'
        : 'text-[#0F1E3A] dark:text-slate-100';

  return (
    <div className="bg-white dark:bg-[#111A2E] border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4 flex flex-col justify-between min-w-0 transition-colors">
      <div className="text-[12px] font-medium text-slate-500 dark:text-slate-400 truncate">
        {label}
      </div>
      <div
        className={`mt-2 text-[22px] font-semibold font-mono tabular-nums tracking-tight leading-none truncate ${valueColor}`}
      >
        {value}
      </div>
      {subtext && (
        <div className="mt-2 text-[12px] text-slate-500 dark:text-slate-400 leading-snug truncate">
          {subtext}
        </div>
      )}
    </div>
  );
}

export function ErrorBanner({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 px-4 py-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 text-rose-800 dark:text-rose-200 text-[13px]"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
        <span className="leading-relaxed">{message}</span>
      </div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="text-[12px] font-medium text-rose-700 dark:text-rose-300 hover:text-rose-900 dark:hover:text-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function SuccessNotice({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss?: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 py-3 rounded-lg bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/70 text-teal-900 dark:text-teal-200 text-[13px]">
      <span className="leading-relaxed">{message}</span>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="text-[12px] font-medium text-teal-700 dark:text-teal-300 hover:text-teal-900 dark:hover:text-teal-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function PrerequisiteGate({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="bg-white dark:bg-[#111A2E] border border-slate-200 dark:border-slate-800 rounded-xl p-10 max-w-2xl mx-auto my-8 text-center">
      <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#0F1E3A] dark:text-slate-100 flex items-center justify-center mx-auto mb-4">
        <Lock className="w-5 h-5" />
      </div>
      <h2 className="text-[18px] font-semibold text-[#0F1E3A] dark:text-slate-100">{title}</h2>
      <p className="text-[14px] text-slate-600 dark:text-slate-400 mt-2 leading-relaxed max-w-lg mx-auto">
        {description}
      </p>
      <button
        onClick={onAction}
        className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#5B21B6] dark:bg-[#6D28D9] text-white text-[13px] font-medium hover:bg-[#4C1D95] dark:hover:bg-[#5B21B6] transition-colors cursor-pointer whitespace-nowrap"
      >
        <span>{actionLabel}</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}

export function LoadingState({ label = 'Loading analytics...' }: { label?: string }) {
  return (
    <div className="space-y-4 py-4" aria-busy="true">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="bg-white dark:bg-[#111A2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 h-24 animate-pulse">
            <div className="h-3 w-24 bg-slate-200 dark:bg-slate-700 rounded" />
            <div className="h-6 w-32 bg-slate-100 dark:bg-slate-800 rounded mt-3" />
          </div>
        ))}
      </div>
      <div className="bg-white dark:bg-[#111A2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 h-64 flex items-center justify-center text-[13px] text-slate-500 dark:text-slate-400">
        {label}
      </div>
    </div>
  );
}

export function SectionIntro({
  title,
  description,
  meta,
  actions,
}: {
  title: string;
  description: string;
  meta?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
      <div className="min-w-0 max-w-3xl">
        {meta && (
          <p className="text-[12px] font-medium text-[#5B21B6] dark:text-[#A78BFA] mb-1">
            {meta}
          </p>
        )}
        <h1 className="text-[24px] font-bold text-[#0F1E3A] dark:text-slate-100 tracking-tight leading-tight">
          {title}
        </h1>
        <p className="text-[14px] text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
          {description}
        </p>
      </div>
      {actions && <div className="flex items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

export function PrimaryButton({
  children,
  onClick,
  disabled,
  loading,
  type = 'button',
  className = '',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  loading?: boolean;
  type?: 'button' | 'submit';
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#5B21B6] dark:bg-[#6D28D9] text-white text-[13px] font-medium hover:bg-[#4C1D95] dark:hover:bg-[#7C3AED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B21B6]/40 dark:focus-visible:ring-[#A78BFA]/50 disabled:opacity-55 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0 ${className}`}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  onClick,
  disabled,
  type = 'button',
  className = '',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-[#0F1E3A] dark:text-slate-100 text-[13px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F1E3A]/20 dark:focus-visible:ring-slate-500/30 disabled:opacity-55 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0 ${className}`}
    >
      {children}
    </button>
  );
}
