export type ChannelKey = 'tvSpend' | 'digitalSpend' | 'socialMediaSpend' | 'promotionSpend';

export const CHANNEL_KEYS: ChannelKey[] = [
  'tvSpend',
  'digitalSpend',
  'socialMediaSpend',
  'promotionSpend',
];

export const CHANNEL_LABELS: Record<ChannelKey, string> = {
  tvSpend: 'TV',
  digitalSpend: 'Digital',
  socialMediaSpend: 'Social Media',
  promotionSpend: 'Promotions',
};

export const CHANNEL_COLORS: Record<ChannelKey, string> = {
  tvSpend: '#0F1E3A',
  digitalSpend: '#5B21B6',
  socialMediaSpend: '#0F766E',
  promotionSpend: '#B45309',
};

export interface MarketingRow {
  id: number;
  date: string;
  weekIndex: number;
  region: string;
  tvSpend: number | null;
  digitalSpend: number | null;
  socialMediaSpend: number | null;
  promotionSpend: number | null;
  sales: number | null;
}

export interface CleanMarketingRow {
  id: number;
  date: string;
  weekIndex: number;
  region: string;
  tvSpend: number;
  digitalSpend: number;
  socialMediaSpend: number;
  promotionSpend: number;
  sales: number;
}

export interface ColumnMissingInfo {
  column: string;
  label: string;
  missingCount: number;
  missingPct: number;
  negativeCount: number;
}

export interface DescriptiveStat {
  column: string;
  label: string;
  count: number;
  mean: number;
  std: number;
  min: number;
  p25: number;
  median: number;
  p75: number;
  max: number;
  sum: number;
}

export interface WorkflowState {
  uploaded: boolean;
  cleaned: boolean;
  adstocked: boolean;
  hilled: boolean;
  baseTrained: boolean;
  hierarchicalTrained: boolean;
  optimized: boolean;
  reportGenerated: boolean;
}

export interface DatasetSummary {
  id: number;
  name: string;
  filename: string;
  uploadedAt: string;
  rowCount: number;
  cleanRowCount: number | null;
  regions: string[];
  dateRange: { start: string; end: string };
  duplicateCount: number;
  totalMissing: number;
  missingByColumn: ColumnMissingInfo[];
  descriptiveStats: DescriptiveStat[];
  cleaningReport: {
    duplicatesRemoved: number;
    missingImputed: number;
    negativesFixed: number;
    outliersCapped: number;
    strategy: string;
    cleanedAt: string;
  } | null;
  isCleaned: boolean;
}

export interface DatasetPreviewResponse {
  dataset: DatasetSummary | null;
  rows: (MarketingRow | CleanMarketingRow)[];
  totalRows: number;
  page: number;
  pageSize: number;
  workflow: WorkflowState;
}

export interface EdaFilterOptions {
  regions: string[];
  minDate: string;
  maxDate: string;
}

export interface EdaSummaryResponse {
  filters: EdaFilterOptions;
  kpis: {
    totalSales: number;
    totalSpend: number;
    avgWeeklySales: number;
    blendedRoas: number;
    observations: number;
  };
  salesTrend: Array<{
    date: string;
    sales: number;
    totalSpend: number;
    tvSpend: number;
    digitalSpend: number;
    socialMediaSpend: number;
    promotionSpend: number;
  }>;
  regionSales: Array<{
    region: string;
    totalSales: number;
    totalSpend: number;
    avgSales: number;
    roas: number;
    sharePct: number;
  }>;
  channelPerformance: Array<{
    channel: ChannelKey;
    label: string;
    totalSpend: number;
    sharePct: number;
    avgWeeklySpend: number;
    corrWithSales: number;
  }>;
  spendVsSales: Array<{
    date: string;
    region: string;
    totalSpend: number;
    channelSpend: number;
    sales: number;
  }>;
  regionalComparison: Array<Record<string, string | number>>;
}

export interface CorrelationResponse {
  columns: Array<{ key: string; label: string }>;
  matrix: number[][];
  strongestDriver: { channel: string; correlation: number };
}

export interface ChannelAdstockConfig {
  decay: number;
}

export interface ChannelHillConfig {
  alpha: number;
  ec50: number;
}

export interface AdstockResponse {
  params: Record<ChannelKey, ChannelAdstockConfig>;
  estimatedOnTrain: boolean;
  trainSplitRatio: number;
  trainCutoffDate: string;
  regions: string[];
  series: Array<{
    date: string;
    region: string;
    tvSpendRaw: number;
    tvSpendAdstock: number;
    digitalSpendRaw: number;
    digitalSpendAdstock: number;
    socialMediaSpendRaw: number;
    socialMediaSpendAdstock: number;
    promotionSpendRaw: number;
    promotionSpendAdstock: number;
    sales: number;
  }>;
  summary: Array<{
    channel: ChannelKey;
    label: string;
    decay: number;
    halfLifeWeeks: number;
    carryoverMultiplier: number;
    rawCorr: number;
    adstockCorr: number;
    liftPct: number;
  }>;
  workflow: WorkflowState;
}

export interface HillResponse {
  params: Record<ChannelKey, ChannelHillConfig>;
  estimatedOnTrain: boolean;
  trainSplitRatio: number;
  trainCutoffDate: string;
  regions: string[];
  curves: Record<
    ChannelKey,
    Array<{
      spend: number;
      response: number;
      marginalSlope: number;
    }>
  >;
  series: Array<{
    date: string;
    region: string;
    tvAdstock: number;
    tvHill: number;
    digitalAdstock: number;
    digitalHill: number;
    socialMediaAdstock: number;
    socialMediaHill: number;
    promotionAdstock: number;
    promotionHill: number;
    sales: number;
  }>;
  summary: Array<{
    channel: ChannelKey;
    label: string;
    alpha: number;
    ec50: number;
    meanAdstock: number;
    meanSaturationPct: number;
    rawCorr: number;
    hillCorr: number;
  }>;
  workflow: WorkflowState;
}

export interface ModelMetrics {
  r2: number;
  adjR2: number;
  rmse: number;
  mae: number;
  mape: number;
}

export interface CoefficientDetail {
  term: string;
  label: string;
  estimate: number;
  stdError: number;
  tStat: number;
  pValue: number;
  standardizedBeta: number;
  vif: number | null;
  importancePct: number;
  significant: boolean;
  meaning: string;
}

export interface PredictionPoint {
  date: string;
  region: string;
  actual: number;
  predicted: number;
  residual: number;
  split: 'train' | 'test';
}

export interface RegionalModelMetric {
  region: string;
  trainCount: number;
  testCount: number;
  r2: number;
  rmse: number;
  mae: number;
  avgActual: number;
  avgPredicted: number;
}

export interface BaseModelResult {
  trainedAt: string;
  algorithm: string;
  trainSplitRatio: number;
  trainCount: number;
  testCount: number;
  trainCutoffDate: string;
  regularizationLambda: number;
  intercept: number;
  coefficients: CoefficientDetail[];
  trainMetrics: ModelMetrics;
  testMetrics: ModelMetrics;
  featureImportance: Array<{ channel: ChannelKey; label: string; importancePct: number; coefficient: number }>;
  predictions: PredictionPoint[];
  regionalMetrics: RegionalModelMetric[];
  residualsSummary: { mean: number; std: number; durbinWatson: number };
  explanation: string[];
  workflow?: WorkflowState;
}

export interface RandomEffectRow {
  region: string;
  interceptShift: number;
  effectiveIntercept: number;
  slopes: Record<ChannelKey, number>;
  slopeShifts: Record<ChannelKey, number>;
  sampleCount: number;
  r2: number;
  rmse: number;
  mae: number;
  avgSales: number;
  strongestChannel: string;
  interpretation: string;
}

export interface HierarchicalModelResult {
  trainedAt: string;
  algorithm: string;
  hasRandomSlopes: boolean;
  randomSlopesReason: string;
  converged: boolean;
  iterations: number;
  convergenceTrace: Array<{ iteration: number; logLikelihood: number; sigmaResidual: number }>;
  trainSplitRatio: number;
  trainCount: number;
  testCount: number;
  trainCutoffDate: string;
  fixedIntercept: number;
  fixedEffects: CoefficientDetail[];
  varianceComponents: {
    randomInterceptVar: number;
    residualVar: number;
    icc: number;
    logLikelihood: number;
    aic: number;
    bic: number;
    randomSlopeVars: Record<ChannelKey, number>;
  };
  trainMetrics: ModelMetrics;
  testMetrics: ModelMetrics;
  randomEffects: RandomEffectRow[];
  predictions: PredictionPoint[];
  regionalMetrics: RegionalModelMetric[];
  explanation: string[];
  workflow?: WorkflowState;
}

export interface ModelComparisonResponse {
  testPeriod: { start: string; end: string; observations: number };
  base: {
    metrics: ModelMetrics;
    complexity: { parameters: number; type: string };
    regionalMetrics: RegionalModelMetric[];
  };
  hierarchical: {
    metrics: ModelMetrics;
    complexity: { parameters: number; type: string; hasRandomSlopes: boolean };
    icc: number;
    aic: number;
    bic: number;
    regionalMetrics: RegionalModelMetric[];
  };
  winner: 'hierarchical' | 'base';
  deltas: {
    r2Delta: number;
    rmseReductionPct: number;
    maeReductionPct: number;
  };
  chartSeries: Array<{
    date: string;
    region: string;
    actual: number;
    basePredicted: number;
    hierarchicalPredicted: number;
  }>;
  regionalComparison: Array<{
    region: string;
    baseR2: number;
    hierarchicalR2: number;
    baseRmse: number;
    hierarchicalRmse: number;
    rmseImprovementPct: number;
  }>;
  narrative: string[];
}

export interface ChannelBudgetInput {
  channel: ChannelKey;
  minBudget: number;
  maxBudget: number;
}

export interface OptimizationChannelResult {
  channel: ChannelKey;
  label: string;
  initialBudget: number;
  optimizedBudget: number;
  changeAmount: number;
  changePct: number;
  sharePct: number;
  initialContribution: number;
  optimizedContribution: number;
  incrementalContribution: number;
  expectedRoi: number;
  initialMarginalReturn: number;
  optimizedMarginalReturn: number;
  saturationPct: number;
}

export interface BudgetOptimizationResult {
  id: number;
  createdAt: string;
  modelType: 'base' | 'hierarchical';
  region: string;
  totalBudget: number;
  baselineSales: number;
  initialPredictedSales: number;
  optimizedPredictedSales: number;
  expectedSalesLift: number;
  expectedSalesLiftPct: number;
  initialIncrementalSales: number;
  optimizedIncrementalSales: number;
  expectedRoas: number;
  allocations: OptimizationChannelResult[];
  diminishingCurves: Record<
    ChannelKey,
    Array<{ spend: number; contribution: number; marginalReturn: number }>
  >;
  comparison: {
    base: {
      predictedSales: number;
      expectedSalesLift: number;
      expectedRoas: number;
      allocations: Array<{ channel: ChannelKey; label: string; optimizedBudget: number; sharePct: number }>;
    } | null;
    hierarchical: {
      predictedSales: number;
      expectedSalesLift: number;
      expectedRoas: number;
      allocations: Array<{ channel: ChannelKey; label: string; optimizedBudget: number; sharePct: number }>;
    } | null;
  };
  notes: string[];
}

export interface DashboardSummaryResponse {
  workflow: WorkflowState;
  datasetName: string | null;
  kpis: {
    totalMarketingSpend: number;
    totalSales: number;
    channelCount: number;
    regionCount: number;
    baseR2: number | null;
    hierarchicalR2: number | null;
    optimizedBudget: number | null;
    expectedSalesImprovementPct: number | null;
    expectedSalesLift: number | null;
  };
  salesAndSpendTrend: Array<{
    date: string;
    sales: number;
    spend: number;
  }>;
  regionSummary: Array<{
    region: string;
    sales: number;
    spend: number;
    roas: number;
  }>;
  channelMix: Array<{
    channel: ChannelKey;
    label: string;
    spend: number;
    sharePct: number;
  }>;
  modelSummary: {
    base: ModelMetrics | null;
    hierarchical: ModelMetrics | null;
    winner: 'base' | 'hierarchical' | null;
  };
  latestOptimization: BudgetOptimizationResult | null;
  recentHistory: AnalysisHistoryItem[];
}

export interface AnalysisHistoryItem {
  id: number;
  actionType: string;
  title: string;
  details: string;
  createdAt: string;
}

export interface UserSettings {
  analystName: string;
  organization: string;
  projectTitle: string;
  currencySymbol: string;
  defaultTrainSplit: number;
  defaultBudget: number;
}
