import React, { useEffect, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import type { UserSettings } from '../types';
import { apiJson } from '../lib/format';
import {
  ErrorBanner,
  LoadingState,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionIntro,
  SuccessNotice,
} from '../components/ui';

export function SettingsView({
  onWorkflowChanged,
}: {
  onWorkflowChanged: () => void;
}) {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    apiJson<{ settings: UserSettings }>('/api/settings')
      .then((res) => setSettings(res.settings))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiJson<{ settings: UserSettings }>('/api/settings', {
        method: 'POST',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      setNotice('Settings saved to SQLite Users table.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setError(null);
    setNotice(null);
    try {
      await apiJson('/api/workflow/reset', { method: 'POST' });
      setConfirmReset(false);
      setNotice('Workspace cleared. Upload a dataset or load the 5-region sample to start fresh.');
      onWorkflowChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset workspace.');
    } finally {
      setResetting(false);
    }
  };

  if (loading || !settings) return <LoadingState label="Loading workspace settings..." />;

  return (
    <div className="space-y-6">
      <SectionIntro
        meta="Configuration & Database"
        title="Settings"
        description="Manage report metadata, modeling defaults, and local SQLite workspace storage."
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessNotice message={notice} onDismiss={() => setNotice(null)} />}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel className="lg:col-span-2" title="Analyst & Report Preferences" subtitle="Used automatically on generated PDF report covers">
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-[#0F1E3A] dark:text-slate-100 mb-1">Analyst / Student Name</label>
                <input
                  type="text"
                  value={settings.analystName}
                  onChange={(e) => setSettings({ ...settings, analystName: e.target.value })}
                  className="w-full px-3 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#0F1E3A] dark:text-slate-100 mb-1">Department / Organization</label>
                <input
                  type="text"
                  value={settings.organization}
                  onChange={(e) => setSettings({ ...settings, organization: e.target.value })}
                  className="w-full px-3 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#0F1E3A] dark:text-slate-100 mb-1">Project / Report Title</label>
              <input
                type="text"
                value={settings.projectTitle}
                onChange={(e) => setSettings({ ...settings, projectTitle: e.target.value })}
                className="w-full px-3 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-[#0F1E3A] dark:text-slate-100 mb-1">Currency Symbol</label>
                <select
                  value={settings.currencySymbol}
                  onChange={(e) => setSettings({ ...settings, currencySymbol: e.target.value })}
                  className="w-full px-3 py-2 text-[13px] border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A]"
                >
                  <option value="₹">₹ (INR)</option>
                  <option value="$">$ (USD)</option>
                  <option value="€">€ (EUR)</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#0F1E3A] dark:text-slate-100 mb-1">Default Train Split</label>
                <select
                  value={String(settings.defaultTrainSplit)}
                  onChange={(e) => setSettings({ ...settings, defaultTrainSplit: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-[13px] font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A]"
                >
                  <option value="0.7">70%</option>
                  <option value="0.75">75%</option>
                  <option value="0.8">80%</option>
                  <option value="0.85">85%</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#0F1E3A] dark:text-slate-100 mb-1">Default Budget (₹)</label>
                <input
                  type="number"
                  min={10000}
                  step={50000}
                  value={settings.defaultBudget}
                  onChange={(e) => setSettings({ ...settings, defaultBudget: Number(e.target.value) || 1000000 })}
                  className="w-full px-3 py-2 text-[13px] font-mono tabular-nums border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div className="pt-2">
              <PrimaryButton type="submit" disabled={saving}>
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Settings'}
              </PrimaryButton>
            </div>
          </form>
        </Panel>

        <Panel title="SQLite Schema & Reset" subtitle="Active relational tables persisted locally">
          <ul className="space-y-2 text-[12.5px] text-slate-700 dark:text-slate-300 font-mono">
            {['Users', 'Datasets', 'Model_Results', 'Budget_Allocations', 'Analysis_History'].map((t) => (
              <li key={t} className="px-3 py-2 rounded-md bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between">
                <span className="font-medium text-[#0F1E3A] dark:text-slate-100">{t}</span>
                <span className="font-sans text-[11.5px] text-[#0F766E] dark:text-[#5EEAD4]">Active</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80">
            {!confirmReset ? (
              <SecondaryButton onClick={() => setConfirmReset(true)} className="w-full text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/70 hover:bg-rose-50 dark:bg-rose-950/40">
                <RotateCcw className="w-4 h-4" />
                Clear Workspace Data
              </SecondaryButton>
            ) : (
              <div className="space-y-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 rounded-lg p-3">
                <p className="text-[12px] text-rose-800 dark:text-rose-200">
                  Remove the active dataset, trained models, and budget optimization runs from SQLite?
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={handleReset}
                    disabled={resetting}
                    className="flex-1 px-3 py-1.5 rounded-md bg-rose-700 text-white text-[12px] font-medium hover:bg-rose-800 cursor-pointer"
                  >
                    {resetting ? 'Clearing...' : 'Confirm Reset'}
                  </button>
                  <button
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-1.5 rounded-md bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 text-[12px] font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
