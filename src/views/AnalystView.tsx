import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  BotMessageSquare,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import type { WorkflowState } from '../types';
import { apiJson, formatTimestamp } from '../lib/format';
import {
  ErrorBanner,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionIntro,
} from '../components/ui';
import type { NavSectionId } from '../components/Sidebar';

interface AnalystBriefSection {
  title: string;
  summary: string;
  keyPoints: string[];
  caveat: string;
}

interface AnalystBriefResponse {
  scope: string;
  headline: string;
  executiveSummary: string;
  recommendedModel: string;
  sections: AnalystBriefSection[];
  priorityActions: string[];
  generatedAt: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

const SCOPES: Array<{ id: 'full' | 'dataset' | 'eda' | 'models' | 'budget'; label: string }> = [
  { id: 'full', label: 'Full MMM Audit' },
  { id: 'dataset', label: 'Dataset Quality' },
  { id: 'eda', label: 'EDA & Correlations' },
  { id: 'models', label: 'Models & Comparison' },
  { id: 'budget', label: 'Budget Strategy' },
];

const QUICK_PROMPTS = [
  'Audit my dataset columns, missing values, and readiness for MMM.',
  'Which marketing channel shows the strongest estimated relationship with sales, and what are the diminishing-return risks?',
  'Compare Digital and TV effectiveness across Chennai, Mumbai, Bangalore, Hyderabad, and Delhi using the Hierarchical model.',
  'Should I deploy the Base OLS model or the Hierarchical Mixed-Effects model? Explain objectively.',
  'Review the current budget optimization plan and explain the marginal returns and ROI shifts.',
];

// Clean, safe React text renderer for readable bullet lists and paragraphs (no raw HTML injection)
function FormattedAnalystText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1.5 text-[13.5px] leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        const isBullet = /^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed);
        const clean = trimmed.replace(/^[-*•]\s+/, '').replace(/\*\*/g, '');
        if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
          return (
            <h4
              key={i}
              className="font-semibold text-[#0F1E3A] dark:text-slate-100 pt-1.5"
            >
              {trimmed.replace(/^#{2,3}\s+/, '').replace(/\*\*/g, '')}
            </h4>
          );
        }
        if (isBullet) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="text-[#5B21B6] dark:text-[#A78BFA] font-semibold shrink-0 mt-[1px]">
                ·
              </span>
              <span>{clean}</span>
            </div>
          );
        }
        return <p key={i}>{clean}</p>;
      })}
    </div>
  );
}

export function AnalystView({
  workflow,
  onNavigate,
  onWorkflowChanged,
}: {
  workflow: WorkflowState;
  onNavigate: (id: NavSectionId) => void;
  onWorkflowChanged: () => void;
}) {
  const [activeTab, setActiveTab] = useState<'brief' | 'chat'>('brief');
  const [scope, setScope] = useState<'full' | 'dataset' | 'eda' | 'models' | 'budget'>('full');
  const [brief, setBrief] = useState<AnalystBriefResponse | null>(null);
  const [generating, setGenerating] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const handleGenerateBrief = async (targetScope = scope) => {
    setGenerating(true);
    setError(null);
    setScope(targetScope);
    try {
      const res = await apiJson<AnalystBriefResponse>('/api/analyst/brief', {
        method: 'POST',
        body: JSON.stringify({ scope: targetScope }),
      });
      setBrief(res);
      onWorkflowChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate analyst briefing.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSend = async (promptText?: string) => {
    const content = (promptText ?? input).trim();
    if (!content || sending) return;
    setError(null);
    setActiveTab('chat');
    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content }];
    setMessages(nextMessages);
    setInput('');
    setSending(true);
    try {
      const res = await apiJson<{ reply: string }>('/api/analyst/chat', {
        method: 'POST',
        body: JSON.stringify({ messages: nextMessages }),
      });
      setMessages([...nextMessages, { role: 'assistant', content: res.reply }]);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Analyst could not answer right now.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionIntro
        meta="MarketOpt AI · Live Grounded Interpretation"
        title="AI Marketing Analyst"
        description="Expert Marketing Mix Modeling analyst grounded exclusively in your live SQLite dataset, statistical model outputs, regional effects, and budget optimization results."
        actions={
          <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[12.5px]">
            <button
              onClick={() => setActiveTab('brief')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors whitespace-nowrap ${
                activeTab === 'brief'
                  ? 'bg-white dark:bg-[#0F172A] text-[#0F1E3A] dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Executive Brief
            </button>
            <button
              onClick={() => setActiveTab('chat')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors whitespace-nowrap ${
                activeTab === 'chat'
                  ? 'bg-white dark:bg-[#0F172A] text-[#0F1E3A] dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <BotMessageSquare className="w-3.5 h-3.5" />
              Ask Analyst
            </button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {/* Live Context Readiness Strip */}
      <Panel padding="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-[12.5px]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-600 dark:text-slate-300">
            <span className="font-medium text-[#0F1E3A] dark:text-slate-100">Live context attached:</span>
            <span>Dataset: <strong className={workflow.cleaned ? 'text-[#0F766E] dark:text-[#5EEAD4]' : 'text-amber-700 dark:text-amber-400'}>{workflow.cleaned ? 'Cleaned' : workflow.uploaded ? 'Raw only' : 'Missing'}</strong></span>
            <span>Transforms: <strong className={workflow.hilled ? 'text-[#0F766E] dark:text-[#5EEAD4]' : 'text-slate-500 dark:text-slate-400'}>{workflow.hilled ? 'Adstock + Hill' : 'Pending'}</strong></span>
            <span>Base Model: <strong className={workflow.baseTrained ? 'text-[#0F766E] dark:text-[#5EEAD4]' : 'text-slate-500 dark:text-slate-400'}>{workflow.baseTrained ? 'Trained' : 'Pending'}</strong></span>
            <span>Hierarchical: <strong className={workflow.hierarchicalTrained ? 'text-[#0F766E] dark:text-[#5EEAD4]' : 'text-slate-500 dark:text-slate-400'}>{workflow.hierarchicalTrained ? 'Trained' : 'Pending'}</strong></span>
            <span>Budget Plan: <strong className={workflow.optimized ? 'text-[#0F766E] dark:text-[#5EEAD4]' : 'text-slate-500 dark:text-slate-400'}>{workflow.optimized ? 'Optimized' : 'Pending'}</strong></span>
          </div>
          {!workflow.uploaded && (
            <button
              onClick={() => onNavigate('dataset')}
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#5B21B6] dark:text-[#C4B5FD] cursor-pointer"
            >
              Upload dataset
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </Panel>

      {/* BRIEF TAB */}
      {activeTab === 'brief' && (
        <div className="space-y-6">
          <Panel
            title="Generate Structured Marketing Analysis"
            subtitle="Choose an audit scope; the analyst strictly cites only columns, cities, and metrics present in your database"
            action={
              <PrimaryButton onClick={() => handleGenerateBrief(scope)} disabled={generating}>
                {generating ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    {brief ? 'Regenerate Brief' : 'Generate Brief'}
                  </>
                )}
              </PrimaryButton>
            }
          >
            <div className="flex flex-wrap gap-2">
              {SCOPES.map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    setScope(s.id);
                    if (brief) handleGenerateBrief(s.id);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-[12.5px] font-medium border transition-colors cursor-pointer ${
                    scope === s.id
                      ? 'bg-[#5B21B6] dark:bg-[#6D28D9] text-white border-[#5B21B6] dark:border-[#6D28D9]'
                      : 'bg-white dark:bg-slate-800/70 text-[#0F1E3A] dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </Panel>

          {!brief && !generating && (
            <Panel>
              <div className="py-8 text-center max-w-xl mx-auto space-y-3">
                <Sparkles className="w-8 h-8 text-[#5B21B6] dark:text-[#A78BFA] mx-auto" />
                <h3 className="text-[16px] font-semibold text-[#0F1E3A] dark:text-slate-100">
                  Ready to evaluate your marketing mix
                </h3>
                <p className="text-[13.5px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Generates a structured, statistically cautious review covering data quality, EDA correlations, Adstock/Hill saturation, Base vs. Hierarchical model evaluation, and constrained budget ROI recommendations.
                </p>
                <div className="pt-2">
                  <PrimaryButton onClick={() => handleGenerateBrief('full')}>
                    Generate Full MMM Audit
                  </PrimaryButton>
                </div>
              </div>
            </Panel>
          )}

          {generating && (
            <Panel>
              <div className="py-12 text-center text-[13.5px] text-slate-600 dark:text-slate-300 flex flex-col items-center gap-3">
                <RefreshCw className="w-6 h-6 animate-spin text-[#5B21B6] dark:text-[#A78BFA]" />
                <span>Reviewing live dataset, model diagnostics, regional effects, and budget allocations...</span>
              </div>
            </Panel>
          )}

          {brief && !generating && (
            <div className="space-y-6">
              <Panel>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-500 dark:text-slate-400">
                    <span>Scope: {SCOPES.find((s) => s.id === brief.scope)?.label ?? brief.scope}</span>
                    <span className="font-mono tabular-nums">{formatTimestamp(brief.generatedAt)}</span>
                  </div>
                  <h2 className="text-[20px] font-bold text-[#0F1E3A] dark:text-slate-100 leading-snug">
                    {brief.headline}
                  </h2>
                  <p className="text-[14px] text-slate-700 dark:text-slate-300 leading-relaxed">
                    {brief.executiveSummary}
                  </p>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 text-[13px]">
                    <span className="text-slate-500 dark:text-slate-400">Model recommendation: </span>
                    <span className="font-semibold text-[#5B21B6] dark:text-[#C4B5FD]">
                      {brief.recommendedModel}
                    </span>
                  </div>
                </div>
              </Panel>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {brief.sections.map((sec, idx) => (
                  <Panel key={idx} title={`${idx + 1}. ${sec.title}`}>
                    <p className="text-[13.5px] text-slate-700 dark:text-slate-300 leading-relaxed mb-3">
                      {sec.summary}
                    </p>
                    <ul className="space-y-2 text-[13px] text-slate-700 dark:text-slate-300 mb-4">
                      {sec.keyPoints.map((pt, pIdx) => (
                        <li key={pIdx} className="flex items-start gap-2">
                          <span className="text-[#5B21B6] dark:text-[#A78BFA] font-semibold shrink-0">·</span>
                          <span className="leading-relaxed">{pt}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="pt-3 border-t border-slate-100 dark:border-slate-800/80 text-[12px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      <span className="font-medium text-slate-700 dark:text-slate-300">Methodological note:</span>{' '}
                      {sec.caveat}
                    </p>
                  </Panel>
                ))}
              </div>

              <Panel title="Prioritized Marketing Actions" subtitle="Next concrete decisions supported by current evidence">
                <ol className="space-y-2.5 text-[13.5px] text-slate-700 dark:text-slate-300">
                  {brief.priorityActions.map((act, idx) => (
                    <li key={idx} className="flex items-start gap-3">
                      <span className="font-mono text-[12px] font-semibold text-[#5B21B6] dark:text-[#C4B5FD] w-5 shrink-0 mt-0.5">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="leading-relaxed">{act}</span>
                    </li>
                  ))}
                </ol>
              </Panel>
            </div>
          )}
        </div>
      )}

      {/* CHAT TAB */}
      {activeTab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <Panel
            className="lg:col-span-3 flex flex-col"
            title="Interactive Analyst Consultation"
            subtitle="Ask follow-up questions about channels, regions, residuals, or budget constraints"
            action={
              messages.length > 0 && (
                <SecondaryButton onClick={() => setMessages([])}>
                  Clear Thread
                </SecondaryButton>
              )
            }
          >
            <div className="flex-1 min-h-[360px] max-h-[520px] overflow-y-auto pr-1 space-y-4">
              {messages.length === 0 ? (
                <div className="h-[340px] flex flex-col items-center justify-center text-center px-6">
                  <BotMessageSquare className="w-8 h-8 text-[#5B21B6] dark:text-[#A78BFA] mb-3" />
                  <p className="text-[14.5px] font-semibold text-[#0F1E3A] dark:text-slate-100">
                    Ask anything about your marketing analytics
                  </p>
                  <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-1 max-w-md">
                    Every answer reads directly from your active SQLite dataset, Adstock/Hill transformations, regression results, and latest optimization plan.
                  </p>
                </div>
              ) : (
                messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-4 py-3 ${
                        m.role === 'user'
                          ? 'bg-[#5B21B6] dark:bg-[#6D28D9] text-white text-[13.5px]'
                          : 'bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[#0F1E3A] dark:text-slate-100'
                      }`}
                    >
                      {m.role === 'user' ? (
                        <p className="leading-relaxed whitespace-pre-wrap">{m.content}</p>
                      ) : (
                        <FormattedAnalystText text={m.content} />
                      )}
                    </div>
                  </div>
                ))
              )}

              {sending && (
                <div className="flex justify-start">
                  <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-[13px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#5B21B6] dark:text-[#A78BFA]" />
                    <span>Analyzing model results...</span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700/80 flex gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about channel ROI, regional differences, model fit, or budget shifts..."
                className="flex-1 px-3.5 py-2.5 text-[13.5px] rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#0F1E3A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#5B21B6]/35"
              />
              <PrimaryButton type="submit" disabled={sending || !input.trim()}>
                <Send className="w-4 h-4" />
                Send
              </PrimaryButton>
            </form>
          </Panel>

          <Panel title="Suggested Questions" subtitle="Click any prompt to query live results">
            <div className="space-y-2">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  onClick={() => handleSend(q)}
                  disabled={sending}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-[12.5px] leading-snug text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 hover:border-[#5B21B6] dark:hover:border-[#A78BFA] hover:text-[#0F1E3A] dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
