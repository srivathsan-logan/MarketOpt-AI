import { GoogleGenAI } from '@google/genai';
import type {
  AdstockResponse,
  BaseModelResult,
  BudgetOptimizationResult,
  CorrelationResponse,
  DatasetSummary,
  EdaSummaryResponse,
  HierarchicalModelResult,
  HillResponse,
  ModelComparisonResponse,
  WorkflowState,
} from '../src/types';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets to enable the MarketOpt AI Marketing Analyst.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export const ANALYST_SYSTEM_INSTRUCTION = `You are the MarketOpt AI Marketing Analyst — an expert in Marketing Mix Modeling (MMM), Predictive Analytics, Statistical Modeling, Regional Performance Analysis, ROI Measurement, and Constrained Budget Optimization.

STRICT ANALYTICAL RULES:
1. Ground every single statement strictly in the live JSON analytics context provided to you. Never invent numbers, channels, dates, or cities.
2. Only analyze marketing channels actually present in the active dataset (do NOT mention Radio, Newspaper, or other channels as analyzed unless present in the context).
3. Never confuse correlation with causation. Frame regression coefficients and correlations as "estimated statistical relationships/associations", not proven causal effects.
4. Interpret Base OLS coefficients relative to their transformed Hill-Adstock scale (0 to 1 saturation range).
5. Only claim one region responds stronger than another when backed by actual Hierarchical random-effect slope values in the context.
6. When comparing Base vs. Hierarchical models, evaluate R², RMSE, MAE, convergence status, complexity, and regional adaptability fairly — do NOT automatically favor the Hierarchical model just because it is more complex.
7. When recommending budget allocations, cite exact current vs. recommended spend, shift amounts/percentages, expected ROI, marginal return, saturation %, and respect all min/max constraints.
8. Clearly label missing/pending pipeline stages if a model or optimization hasn't been run yet.
9. Format numbers cleanly in Indian Rupee notation (e.g., ₹10,00,000, ₹1.42 Cr, ₹2.04 L) where currency applies.
10. Keep prose crisp, executive-ready, direct, and free of filler or fluff.`;

export interface AnalystContextPayload {
  workflow: WorkflowState;
  dataset: DatasetSummary | null;
  eda: EdaSummaryResponse | null;
  correlation: CorrelationResponse | null;
  adstock: AdstockResponse | null;
  hill: HillResponse | null;
  baseModel: BaseModelResult | null;
  hierarchicalModel: HierarchicalModelResult | null;
  comparison: ModelComparisonResponse | null;
  optimization: BudgetOptimizationResult | null;
}

/**
 * Compresses full SQLite analytical artifacts into a clean, token-efficient,
 * strictly factual JSON snapshot for the Gemini model.
 */
export function buildCompactAnalyticsContext(ctx: AnalystContextPayload): string {
  const presentChannels = ctx.dataset
    ? ['TV Spend', 'Digital Spend', 'Social Media Spend', 'Promotion Spend']
    : [];

  const compact = {
    pipelineStatus: ctx.workflow,
    dataset: ctx.dataset
      ? {
          name: ctx.dataset.name,
          filename: ctx.dataset.filename,
          observationsRaw: ctx.dataset.rowCount,
          observationsClean: ctx.dataset.cleanRowCount,
          regions: ctx.dataset.regions,
          dateRange: ctx.dataset.dateRange,
          availableMarketingChannels: presentChannels,
          targetVariable: 'Sales',
          missingValuesRaw: ctx.dataset.totalMissing,
          duplicatesRaw: ctx.dataset.duplicateCount,
          missingByColumn: ctx.dataset.missingByColumn,
          cleaningReport: ctx.dataset.cleaningReport,
          descriptiveStats: ctx.dataset.descriptiveStats.map((s) => ({
            variable: s.label,
            mean: s.mean,
            std: s.std,
            min: s.min,
            median: s.median,
            max: s.max,
            sum: s.sum,
          })),
        }
      : null,
    eda: ctx.eda
      ? {
          kpis: ctx.eda.kpis,
          regionSales: ctx.eda.regionSales,
          channelPerformance: ctx.eda.channelPerformance,
          strongestLinearDriver: ctx.correlation?.strongestDriver ?? null,
          salesCorrelations: ctx.correlation
            ? ctx.correlation.columns.slice(0, 4).map((c, idx) => ({
                channel: c.label,
                pearsonRWithSales: ctx.correlation!.matrix[idx][4],
              }))
            : null,
        }
      : null,
    transformations: {
      adstock: ctx.adstock
        ? {
            estimatedOnTrainSplit: ctx.adstock.estimatedOnTrain,
            trainCutoffDate: ctx.adstock.trainCutoffDate,
            summary: ctx.adstock.summary,
          }
        : null,
      hillSaturation: ctx.hill
        ? {
            estimatedOnTrainSplit: ctx.hill.estimatedOnTrain,
            trainCutoffDate: ctx.hill.trainCutoffDate,
            summary: ctx.hill.summary,
          }
        : null,
    },
    baseModel: ctx.baseModel
      ? {
          algorithm: ctx.baseModel.algorithm,
          trainCount: ctx.baseModel.trainCount,
          testCount: ctx.baseModel.testCount,
          trainCutoffDate: ctx.baseModel.trainCutoffDate,
          trainMetrics: ctx.baseModel.trainMetrics,
          testMetrics: ctx.baseModel.testMetrics,
          durbinWatson: ctx.baseModel.residualsSummary.durbinWatson,
          coefficients: ctx.baseModel.coefficients.map((c) => ({
            term: c.label,
            estimateOnHillScale: c.estimate,
            stdError: c.stdError,
            tStat: c.tStat,
            pValue: c.pValue,
            vif: c.vif,
            importancePct: c.importancePct,
            significant: c.significant,
          })),
          regionalTestMetrics: ctx.baseModel.regionalMetrics,
        }
      : null,
    hierarchicalModel: ctx.hierarchicalModel
      ? {
          algorithm: ctx.hierarchicalModel.algorithm,
          hasRandomSlopes: ctx.hierarchicalModel.hasRandomSlopes,
          randomSlopesReason: ctx.hierarchicalModel.randomSlopesReason,
          converged: ctx.hierarchicalModel.converged,
          iterations: ctx.hierarchicalModel.iterations,
          trainMetrics: ctx.hierarchicalModel.trainMetrics,
          testMetrics: ctx.hierarchicalModel.testMetrics,
          icc: ctx.hierarchicalModel.varianceComponents.icc,
          aic: ctx.hierarchicalModel.varianceComponents.aic,
          bic: ctx.hierarchicalModel.varianceComponents.bic,
          fixedEffects: ctx.hierarchicalModel.fixedEffects.map((f) => ({
            term: f.label,
            estimate: f.estimate,
            pValue: f.pValue,
            importancePct: f.importancePct,
          })),
          regionalRandomEffects: ctx.hierarchicalModel.randomEffects.map((re) => ({
            region: re.region,
            interceptShift: re.interceptShift,
            effectiveIntercept: re.effectiveIntercept,
            slopes: re.slopes,
            testR2: re.r2,
            testRmse: re.rmse,
            strongestChannel: re.strongestChannel,
          })),
        }
      : null,
    modelComparison: ctx.comparison
      ? {
          testPeriod: ctx.comparison.testPeriod,
          winnerByTestRmse: ctx.comparison.winner,
          deltas: ctx.comparison.deltas,
          regionalComparison: ctx.comparison.regionalComparison,
          baseComplexity: ctx.comparison.base.complexity,
          hierarchicalComplexity: ctx.comparison.hierarchical.complexity,
        }
      : null,
    budgetOptimization: ctx.optimization
      ? {
          modelType: ctx.optimization.modelType,
          region: ctx.optimization.region,
          totalBudget: ctx.optimization.totalBudget,
          initialPredictedSales: ctx.optimization.initialPredictedSales,
          optimizedPredictedSales: ctx.optimization.optimizedPredictedSales,
          expectedSalesLift: ctx.optimization.expectedSalesLift,
          expectedSalesLiftPct: ctx.optimization.expectedSalesLiftPct,
          expectedRoas: ctx.optimization.expectedRoas,
          allocations: ctx.optimization.allocations.map((a) => ({
            channel: a.label,
            initialBudget: a.initialBudget,
            optimizedBudget: a.optimizedBudget,
            changeAmount: a.changeAmount,
            changePct: a.changePct,
            sharePct: a.sharePct,
            expectedRoi: a.expectedRoi,
            optimizedMarginalReturn: a.optimizedMarginalReturn,
            saturationPct: a.saturationPct,
          })),
        }
      : null,
  };

  return JSON.stringify(compact, null, 2);
}

export interface AnalystBriefSection {
  title: string;
  summary: string;
  keyPoints: string[];
  caveat: string;
}

export interface AnalystBriefResponse {
  scope: string;
  headline: string;
  executiveSummary: string;
  recommendedModel: string;
  sections: AnalystBriefSection[];
  priorityActions: string[];
  generatedAt: string;
}

export async function generateAnalystBrief(
  ctx: AnalystContextPayload,
  scope: 'full' | 'dataset' | 'eda' | 'models' | 'budget' = 'full'
): Promise<AnalystBriefResponse> {
  const ai = getGeminiClient();
  const contextJson = buildCompactAnalyticsContext(ctx);

  const scopeInstruction: Record<string, string> = {
    full: 'Produce a complete 6-section executive Marketing Mix Modeling audit covering: (1) Dataset Quality & MMM Readiness, (2) EDA & Correlation Observations, (3) Adstock & Saturation Dynamics, (4) Base Model Evaluation, (5) Hierarchical Regional Effects & Model Comparison, (6) Budget Allocation Strategy & ROI.',
    dataset: 'Focus specifically on Dataset Understanding, column inventory, missing values, duplicates, MMM suitability, preprocessing steps, and data quality limitations.',
    eda: 'Focus specifically on Exploratory Data Analysis: sales trends, marketing spend, top/bottom channels, regional differences, correlations (no causal claims), and business implications.',
    models: 'Focus specifically on Base OLS vs. Hierarchical Mixed-Effects Models: coefficients on transformed scales, convergence, regional response variations, R²/RMSE/MAE comparison, and fair model selection recommendation.',
    budget: 'Focus specifically on Budget Optimization consulting: current vs. recommended allocations, channel shifts, marginal returns, diminishing returns/saturation, expected incremental sales, and ROI.',
  };

  const prompt = `${scopeInstruction[scope] ?? scopeInstruction.full}

LIVE ANALYTICS CONTEXT (sole source of truth):
${contextJson}

Return a structured JSON briefing adhering strictly to the schema.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: ANALYST_SYSTEM_INSTRUCTION,
    input: prompt,
    store: false,
    generation_config: {
      thinking_level: 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          headline: { type: 'string', description: 'Crisp executive headline grounded in real metrics.' },
          executiveSummary: { type: 'string', description: '2-3 sentence summary of key analytical findings.' },
          recommendedModel: { type: 'string', description: 'Short phrase naming the recommended model and why (or Pending if untrained).' },
          sections: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                summary: { type: 'string' },
                keyPoints: {
                  type: 'array',
                  items: { type: 'string' },
                },
                caveat: { type: 'string', description: 'Methodological caveat (e.g., correlation vs causation, sample size, or pending step).' },
              },
              required: ['title', 'summary', 'keyPoints', 'caveat'],
            },
          },
          priorityActions: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['headline', 'executiveSummary', 'recommendedModel', 'sections', 'priorityActions'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('The AI Analyst returned an empty response. Please try again.');
  }

  const parsed = JSON.parse(text) as Omit<AnalystBriefResponse, 'scope' | 'generatedAt'>;
  return {
    scope,
    ...parsed,
    generatedAt: new Date().toISOString(),
  };
}

export interface AnalystChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export async function runAnalystChat(
  ctx: AnalystContextPayload,
  messages: AnalystChatMessage[]
): Promise<{ reply: string }> {
  const ai = getGeminiClient();
  const contextJson = buildCompactAnalyticsContext(ctx);

  const systemWithData = `${ANALYST_SYSTEM_INSTRUCTION}

CURRENT LIVE WORKSPACE SNAPSHOT (JSON — sole source of truth for all numbers, columns, regions, models, and budget plans):
${contextJson}`;

  // Convert prior chat turns into stateless Interactions API input format
  const trimmed = messages.slice(-10);
  const inputSteps = trimmed.map((m) => ({
    type: m.role === 'user' ? ('user_input' as const) : ('model_output' as const),
    content: [{ type: 'text' as const, text: m.content.slice(0, 4000) }],
  }));

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemWithData,
    input: inputSteps,
    store: false,
    generation_config: {
      thinking_level: 'low',
    },
  });

  const reply = interaction.output_text?.trim();
  if (!reply) {
    throw new Error('The AI Analyst returned an empty reply. Please rephrase and try again.');
  }
  return { reply };
}

export function mapGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 400, message: raw };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Please verify your Gemini API key in Settings > Secrets to use the AI Marketing Analyst.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'AI Analyst request limit reached. Please wait a moment and try again, or check your API quota in Settings > Secrets.',
    };
  }
  return { status: 500, message: raw || 'AI Analyst request failed.' };
}
