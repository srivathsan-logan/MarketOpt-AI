import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  CHANNEL_KEYS,
  CHANNEL_LABELS,
  type AdstockResponse,
  type BaseModelResult,
  type ChannelAdstockConfig,
  type ChannelBudgetInput,
  type ChannelHillConfig,
  type ChannelKey,
  type DashboardSummaryResponse,
  type HierarchicalModelResult,
  type HillResponse,
} from './src/types';
import {
  getActiveDataset,
  getBudgetAllocations,
  getHistory,
  getModelResult,
  getStoredAdstockParams,
  getStoredHillParams,
  getStoredModelsForComparison,
  getUserSettings,
  getWorkflowState,
  initDatabase,
  logHistory,
  resetAllData,
  saveBudgetAllocation,
  saveModelResult,
  saveNewDataset,
  updateCleanedDataset,
  updateUserSettings,
} from './server/db';
import { parseUploadedSpreadsheet } from './server/dataParser';
import {
  buildAdstockResponse,
  buildDatasetSummary,
  buildHillResponse,
  buildModelComparison,
  cleanDatasetRows,
  computeCorrelationMatrix,
  computeEdaSummary,
  estimateAdstockOnTrain,
  estimateHillOnTrain,
  predictSingleScenario,
  runBudgetOptimization,
  trainBaseModel,
  trainHierarchicalModel,
} from './server/mlEngine';
import { buildPdfReport } from './server/pdfReport';
import { generateSyntheticDataset, rowsToCsv } from './server/sampleData';
import {
  generateAnalystBrief,
  mapGeminiError,
  runAnalystChat,
  type AnalystChatMessage,
  type AnalystContextPayload,
} from './server/aiAnalyst';

const PORT = Number(process.env.PORT) || 3000;
const app = express();

// Initialize SQLite database & seed default user settings
initDatabase();

// Pre-seed a realistic sample dataset on very first boot so reviewers see a live database,
// OR leave cleaned sample ready if no dataset exists? Let's auto-seed the raw synthetic dataset
// (260 rows across Chennai, Mumbai, Bangalore, Hyderabad, Delhi) so the user can inspect EDA
// or immediately walk through Data Cleaning -> Adstock -> Hill -> Models -> Optimization -> Report!
// Even better: leave it uploaded & cleaned with realistic cleaning report on first boot? No, let's
// follow Workflow cleanly: pre-load sample dataset, run full pipeline on first boot only when DB is
// totally empty so the Overview dashboard opens immediately with rich, real SQLite-backed calculations
// AND users can upload their own CSV/Excel or reset anytime!
function seedInitialWorkspaceIfEmpty(): void {
  const existing = getActiveDataset();
  if (existing) return;

  const rawRows = generateSyntheticDataset({ weeks: 52, includeDataIssues: true });
  const initialSummary = buildDatasetSummary(
    'India Metro Marketing Dataset (2025)',
    'sample_india_metro_marketing_52w.csv',
    rawRows,
    null,
    false
  );
  const saved = saveNewDataset(initialSummary.name, initialSummary.filename, initialSummary, rawRows);

  const { cleanRows, report } = cleanDatasetRows(rawRows, {
    imputationStrategy: 'region_median',
    removeDuplicates: true,
    capOutliers: false,
  });
  const cleanedSummary = buildDatasetSummary(
    saved.name,
    saved.filename,
    cleanRows,
    report,
    true
  );
  updateCleanedDataset(saved.id, cleanRows, cleanedSummary);

  const { params: adParams } = estimateAdstockOnTrain(cleanRows, 0.8);
  const adRes = buildAdstockResponse(cleanRows, adParams, true, 0.8);
  saveModelResult(saved.id, 'adstock', adParams, null, adRes);

  const { params: hillParams } = estimateHillOnTrain(cleanRows, adParams, 0.8);
  const hillRes = buildHillResponse(cleanRows, adParams, hillParams, true, 0.8);
  saveModelResult(saved.id, 'hill', hillParams, null, hillRes);

  const baseRes = trainBaseModel(cleanRows, adParams, hillParams, 0.8);
  saveModelResult(saved.id, 'base', { trainSplitRatio: 0.8 }, baseRes.testMetrics, baseRes);

  const hierRes = trainHierarchicalModel(cleanRows, adParams, hillParams, {
    trainSplitRatio: 0.8,
    includeRandomSlopes: true,
  });
  saveModelResult(
    saved.id,
    'hierarchical',
    { trainSplitRatio: 0.8, includeRandomSlopes: true },
    hierRes.testMetrics,
    hierRes
  );

  const defaultBudget = 1000000;
  const constraints: ChannelBudgetInput[] = [
    { channel: 'tvSpend', minBudget: 120000, maxBudget: 450000 },
    { channel: 'digitalSpend', minBudget: 150000, maxBudget: 500000 },
    { channel: 'socialMediaSpend', minBudget: 80000, maxBudget: 350000 },
    { channel: 'promotionSpend', minBudget: 50000, maxBudget: 280000 },
  ];
  const optRes = runBudgetOptimization({
    totalBudget: defaultBudget,
    region: 'All Regions',
    modelType: 'hierarchical',
    constraints,
    rows: cleanRows,
    adstockParams: adParams,
    hillParams,
    baseModel: baseRes,
    hierarchicalModel: hierRes,
  });
  saveBudgetAllocation(saved.id, optRes);

  logHistory(
    'transform',
    'Pipeline Initialized',
    'Loaded 52-week synthetic dataset across Chennai, Mumbai, Bangalore, Hyderabad, and Delhi and completed initial Adstock, Hill, Base, Hierarchical, and Budget Optimization runs.',
    saved.id
  );
}

seedInitialWorkspaceIfEmpty();

// Middleware
app.use(express.json({ limit: '10mb' }));
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function sanitizeChannel(val: unknown): ChannelKey | 'all' {
  if (val === 'tvSpend' || val === 'digitalSpend' || val === 'socialMediaSpend' || val === 'promotionSpend') {
    return val;
  }
  return 'all';
}

function getValidatedCleanDataset(res: Response) {
  const ds = getActiveDataset();
  if (!ds) {
    res.status(400).json({ error: 'No dataset uploaded yet. Please upload a CSV/Excel dataset or load the sample data first.' });
    return null;
  }
  if (!ds.isCleaned || !ds.cleanRows) {
    res.status(400).json({ error: 'Dataset must be validated and cleaned before running this step. Please complete Data Cleaning first.' });
    return null;
  }
  return { ...ds, cleanRows: ds.cleanRows };
}

// ============================================================================
// REST API ENDPOINTS
// ============================================================================

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', database: 'sqlite' });
});

// Download sample CSV dataset
app.get('/api/dataset/sample', (req: Request, res: Response) => {
  const weeks = Math.max(24, Math.min(104, Number(req.query.weeks) || 52));
  const includeIssues = req.query.issues !== 'false';
  const rows = generateSyntheticDataset({ weeks, includeDataIssues: includeIssues });
  const csv = rowsToCsv(rows);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="sample_marketing_5regions.csv"');
  res.send(csv);
});

// Load synthetic sample dataset into active DB workspace (starts cleanly at step 1 so user can click Clean!)
app.post('/api/dataset/load-sample', (req: Request, res: Response) => {
  try {
    const weeks = Math.max(24, Math.min(104, Number(req.body?.weeks) || 52));
    const includeDataIssues = req.body?.includeDataIssues !== false;
    const rawRows = generateSyntheticDataset({ weeks, includeDataIssues });
    const name = `India Metro Marketing Dataset (${weeks} Weeks)`;
    const filename = `sample_marketing_${weeks}w.csv`;
    const summary = buildDatasetSummary(name, filename, rawRows, null, false);
    const saved = saveNewDataset(name, filename, summary, rawRows);
    res.json({
      dataset: saved,
      workflow: getWorkflowState(saved.id),
      message: `Loaded ${rawRows.length} observations across ${saved.regions.length} regions.`,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load sample dataset.' });
  }
});

// POST /api/dataset/upload (supports multipart file upload)
app.post('/api/dataset/upload', upload.single('file'), (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Please select a CSV or Excel (.xlsx/.xls) file to upload.' });
      return;
    }
    const { rows, mappedColumns } = parseUploadedSpreadsheet(req.file.buffer, req.file.originalname);
    const cleanName = req.file.originalname.replace(/\.(csv|xlsx|xls)$/i, '').replace(/[_-]+/g, ' ').trim();
    const summary = buildDatasetSummary(cleanName || 'Uploaded Dataset', req.file.originalname, rows, null, false);
    const saved = saveNewDataset(summary.name, summary.filename, summary, rows);
    res.json({
      dataset: saved,
      mappedColumns,
      workflow: getWorkflowState(saved.id),
      message: `Uploaded ${rows.length} rows across ${saved.regions.length} regions.`,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to parse uploaded dataset.' });
  }
});

// GET /api/dataset/preview
app.get('/api/dataset/preview', (req: Request, res: Response) => {
  try {
    const ds = getActiveDataset();
    if (!ds) {
      res.json({
        dataset: null,
        rows: [],
        totalRows: 0,
        page: 1,
        pageSize: 20,
        workflow: getWorkflowState(null),
      });
      return;
    }
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.max(5, Math.min(100, Number(req.query.pageSize) || 15));
    const view = req.query.view === 'raw' ? 'raw' : ds.isCleaned ? 'clean' : 'raw';
    const sourceRows = view === 'clean' && ds.cleanRows ? ds.cleanRows : ds.rawRows;
    const regionFilter = typeof req.query.region === 'string' ? req.query.region : '';
    const filtered =
      regionFilter && regionFilter !== 'All Regions'
        ? sourceRows.filter((r) => r.region === regionFilter)
        : sourceRows;

    const start = (page - 1) * pageSize;
    const paged = filtered.slice(start, start + pageSize);

    res.json({
      dataset: ds.summary,
      rows: paged,
      totalRows: filtered.length,
      page,
      pageSize,
      workflow: getWorkflowState(ds.id),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load dataset preview.' });
  }
});

// POST /api/dataset/clean
app.post('/api/dataset/clean', (req: Request, res: Response) => {
  try {
    const ds = getActiveDataset();
    if (!ds) {
      res.status(400).json({ error: 'Please upload a dataset before running data cleaning.' });
      return;
    }
    const imputationStrategy =
      req.body?.imputationStrategy === 'mean' || req.body?.imputationStrategy === 'drop'
        ? req.body.imputationStrategy
        : 'region_median';
    const removeDuplicates = req.body?.removeDuplicates !== false;
    const capOutliers = Boolean(req.body?.capOutliers);

    const { cleanRows, report } = cleanDatasetRows(ds.rawRows, {
      imputationStrategy,
      removeDuplicates,
      capOutliers,
    });

    if (cleanRows.length < 15) {
      res.status(400).json({ error: 'Too few observations remain after cleaning (minimum 15 required).' });
      return;
    }

    const updatedSummary = buildDatasetSummary(
      ds.summary.name,
      ds.summary.filename,
      cleanRows,
      report,
      true
    );
    updateCleanedDataset(ds.id, cleanRows, updatedSummary);

    res.json({
      dataset: { ...updatedSummary, id: ds.id, uploadedAt: ds.summary.uploadedAt },
      cleaningReport: report,
      workflow: getWorkflowState(ds.id),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Data cleaning failed.' });
  }
});

// GET /api/eda/summary
app.get('/api/eda/summary', (req: Request, res: Response) => {
  try {
    const ds = getValidatedCleanDataset(res);
    if (!ds) return;
    const region = typeof req.query.region === 'string' ? req.query.region : 'All Regions';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const channel = sanitizeChannel(req.query.channel);
    const eda = computeEdaSummary(ds.cleanRows, { region, startDate, endDate, channel });
    res.json(eda);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'EDA summary calculation failed.' });
  }
});

// GET /api/eda/correlation
app.get('/api/eda/correlation', (req: Request, res: Response) => {
  try {
    const ds = getValidatedCleanDataset(res);
    if (!ds) return;
    const region = typeof req.query.region === 'string' ? req.query.region : 'All Regions';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const corr = computeCorrelationMatrix(ds.cleanRows, { region, startDate, endDate });
    res.json(corr);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Correlation calculation failed.' });
  }
});

// GET stored transformations state
app.get('/api/transform/state', (_req: Request, res: Response) => {
  const ds = getActiveDataset();
  if (!ds) {
    res.json({ adstock: null, hill: null, workflow: getWorkflowState(null) });
    return;
  }
  const adstockRec = getModelResult<AdstockResponse>(ds.id, 'adstock');
  const hillRec = getModelResult<HillResponse>(ds.id, 'hill');
  res.json({
    adstock: adstockRec?.result ?? null,
    hill: hillRec?.result ?? null,
    workflow: getWorkflowState(ds.id),
  });
});

// POST /api/transform/adstock
app.post('/api/transform/adstock', (req: Request, res: Response) => {
  try {
    const ds = getValidatedCleanDataset(res);
    if (!ds) return;
    const settings = getUserSettings();
    const trainSplitRatio = Math.max(0.6, Math.min(0.9, Number(req.body?.trainSplitRatio) || settings.defaultTrainSplit));
    const autoEstimate = Boolean(req.body?.autoEstimate);

    let params: Record<ChannelKey, ChannelAdstockConfig>;
    if (autoEstimate) {
      params = estimateAdstockOnTrain(ds.cleanRows, trainSplitRatio).params;
    } else {
      const incoming = req.body?.params ?? {};
      params = {
        tvSpend: { decay: Math.max(0, Math.min(0.95, Number(incoming.tvSpend?.decay ?? 0.5))) },
        digitalSpend: { decay: Math.max(0, Math.min(0.95, Number(incoming.digitalSpend?.decay ?? 0.35))) },
        socialMediaSpend: { decay: Math.max(0, Math.min(0.95, Number(incoming.socialMediaSpend?.decay ?? 0.4))) },
        promotionSpend: { decay: Math.max(0, Math.min(0.95, Number(incoming.promotionSpend?.decay ?? 0.25))) },
      };
    }

    const result = buildAdstockResponse(ds.cleanRows, params, autoEstimate, trainSplitRatio);
    // Changing adstock invalidates downstream hill/models/budgets so workflow stays scientifically consistent
    saveModelResult(ds.id, 'adstock', params, null, result, ['hill', 'base', 'hierarchical']);
    result.workflow = getWorkflowState(ds.id);

    logHistory(
      'transform',
      'Adstock Transformation Applied',
      `${autoEstimate ? 'Estimated on training split' : 'Manual decay parameters'} · TV ${params.tvSpend.decay.toFixed(2)}, Digital ${params.digitalSpend.decay.toFixed(2)}, Social ${params.socialMediaSpend.decay.toFixed(2)}, Promo ${params.promotionSpend.decay.toFixed(2)}.`,
      ds.id
    );

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Adstock transformation failed.' });
  }
});

// POST /api/transform/hill
app.post('/api/transform/hill', (req: Request, res: Response) => {
  try {
    const ds = getValidatedCleanDataset(res);
    if (!ds) return;
    const adstockParams = getStoredAdstockParams(ds.id);
    if (!adstockParams) {
      res.status(400).json({ error: 'Please apply the Adstock Transformation before Hill Saturation.' });
      return;
    }

    const settings = getUserSettings();
    const trainSplitRatio = Math.max(0.6, Math.min(0.9, Number(req.body?.trainSplitRatio) || settings.defaultTrainSplit));
    const autoEstimate = Boolean(req.body?.autoEstimate);

    let params: Record<ChannelKey, ChannelHillConfig>;
    if (autoEstimate) {
      params = estimateHillOnTrain(ds.cleanRows, adstockParams, trainSplitRatio).params;
    } else {
      const incoming = req.body?.params ?? {};
      params = {
        tvSpend: {
          alpha: Math.max(0.3, Math.min(5, Number(incoming.tvSpend?.alpha ?? 1.5))),
          ec50: Math.max(1000, Number(incoming.tvSpend?.ec50 ?? 400000)),
        },
        digitalSpend: {
          alpha: Math.max(0.3, Math.min(5, Number(incoming.digitalSpend?.alpha ?? 1.6))),
          ec50: Math.max(1000, Number(incoming.digitalSpend?.ec50 ?? 350000)),
        },
        socialMediaSpend: {
          alpha: Math.max(0.3, Math.min(5, Number(incoming.socialMediaSpend?.alpha ?? 1.5))),
          ec50: Math.max(1000, Number(incoming.socialMediaSpend?.ec50 ?? 220000)),
        },
        promotionSpend: {
          alpha: Math.max(0.3, Math.min(5, Number(incoming.promotionSpend?.alpha ?? 1.4))),
          ec50: Math.max(1000, Number(incoming.promotionSpend?.ec50 ?? 160000)),
        },
      };
    }

    const result = buildHillResponse(ds.cleanRows, adstockParams, params, autoEstimate, trainSplitRatio);
    saveModelResult(ds.id, 'hill', params, null, result, ['base', 'hierarchical']);
    result.workflow = getWorkflowState(ds.id);

    logHistory(
      'transform',
      'Hill Saturation Applied',
      `${autoEstimate ? 'Estimated on training split' : 'Manual alpha/EC50 parameters'} across 4 channels.`,
      ds.id
    );

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Hill saturation transformation failed.' });
  }
});

// GET stored models
app.get('/api/model/base/latest', (_req: Request, res: Response) => {
  const ds = getActiveDataset();
  if (!ds) {
    res.json({ model: null, workflow: getWorkflowState(null) });
    return;
  }
  const rec = getModelResult<BaseModelResult>(ds.id, 'base');
  res.json({ model: rec?.result ?? null, workflow: getWorkflowState(ds.id) });
});

app.get('/api/model/hierarchical/latest', (_req: Request, res: Response) => {
  const ds = getActiveDataset();
  if (!ds) {
    res.json({ model: null, workflow: getWorkflowState(null) });
    return;
  }
  const rec = getModelResult<HierarchicalModelResult>(ds.id, 'hierarchical');
  res.json({ model: rec?.result ?? null, workflow: getWorkflowState(ds.id) });
});

// POST /api/model/base/train
app.post('/api/model/base/train', (req: Request, res: Response) => {
  try {
    const ds = getValidatedCleanDataset(res);
    if (!ds) return;
    const adstockParams = getStoredAdstockParams(ds.id);
    const hillParams = getStoredHillParams(ds.id);
    if (!adstockParams || !hillParams) {
      res.status(400).json({ error: 'Both Adstock and Hill Saturation transformations must be applied before training the Base Model.' });
      return;
    }

    const settings = getUserSettings();
    const trainSplitRatio = Math.max(0.6, Math.min(0.9, Number(req.body?.trainSplitRatio) || settings.defaultTrainSplit));
    const result = trainBaseModel(ds.cleanRows, adstockParams, hillParams, trainSplitRatio);
    saveModelResult(ds.id, 'base', { trainSplitRatio }, result.testMetrics, result);
    result.workflow = getWorkflowState(ds.id);

    logHistory(
      'model',
      'Base Regression Model Trained',
      `Test R² = ${result.testMetrics.r2.toFixed(3)}, RMSE = ₹${Math.round(result.testMetrics.rmse).toLocaleString('en-IN')}, MAE = ₹${Math.round(result.testMetrics.mae).toLocaleString('en-IN')}.`,
      ds.id
    );

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Base model training failed.' });
  }
});

// POST /api/model/hierarchical/train
app.post('/api/model/hierarchical/train', (req: Request, res: Response) => {
  try {
    const ds = getValidatedCleanDataset(res);
    if (!ds) return;
    const adstockParams = getStoredAdstockParams(ds.id);
    const hillParams = getStoredHillParams(ds.id);
    if (!adstockParams || !hillParams) {
      res.status(400).json({ error: 'Both Adstock and Hill Saturation transformations must be applied before training the Hierarchical Model.' });
      return;
    }

    const settings = getUserSettings();
    const trainSplitRatio = Math.max(0.6, Math.min(0.9, Number(req.body?.trainSplitRatio) || settings.defaultTrainSplit));
    const includeRandomSlopes = req.body?.includeRandomSlopes !== false;

    const result = trainHierarchicalModel(ds.cleanRows, adstockParams, hillParams, {
      trainSplitRatio,
      includeRandomSlopes,
    });
    saveModelResult(
      ds.id,
      'hierarchical',
      { trainSplitRatio, includeRandomSlopes },
      result.testMetrics,
      result
    );
    result.workflow = getWorkflowState(ds.id);

    logHistory(
      'model',
      'Hierarchical Model Trained',
      `${result.hasRandomSlopes ? 'Random intercepts + slopes' : 'Random intercepts'} · Test R² = ${result.testMetrics.r2.toFixed(3)}, ICC = ${(result.varianceComponents.icc * 100).toFixed(1)}%.`,
      ds.id
    );

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Hierarchical model training failed.' });
  }
});

// GET /api/model/compare
app.get('/api/model/compare', (_req: Request, res: Response) => {
  try {
    const ds = getActiveDataset();
    if (!ds) {
      res.status(400).json({ error: 'No dataset found.' });
      return;
    }
    const { base, hierarchical } = getStoredModelsForComparison(ds.id);
    if (!base || !hierarchical) {
      res.status(400).json({ error: 'Train both the Base Model and the Hierarchical Model to compare their performance.' });
      return;
    }
    res.json(buildModelComparison(base, hierarchical));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Model comparison failed.' });
  }
});

// POST /api/model/predict
app.post('/api/model/predict', (req: Request, res: Response) => {
  try {
    const ds = getValidatedCleanDataset(res);
    if (!ds) return;
    const adstockParams = getStoredAdstockParams(ds.id);
    const hillParams = getStoredHillParams(ds.id);
    if (!adstockParams || !hillParams) {
      res.status(400).json({ error: 'Apply Adstock and Hill transformations first.' });
      return;
    }
    const { base, hierarchical } = getStoredModelsForComparison(ds.id);
    if (!base && !hierarchical) {
      res.status(400).json({ error: 'Train at least one predictive model first.' });
      return;
    }

    const region = typeof req.body?.region === 'string' ? req.body.region : 'All Regions';
    const spends: Record<ChannelKey, number> = {
      tvSpend: Math.max(0, Number(req.body?.spends?.tvSpend ?? 0)),
      digitalSpend: Math.max(0, Number(req.body?.spends?.digitalSpend ?? 0)),
      socialMediaSpend: Math.max(0, Number(req.body?.spends?.socialMediaSpend ?? 0)),
      promotionSpend: Math.max(0, Number(req.body?.spends?.promotionSpend ?? 0)),
    };

    const prediction = predictSingleScenario({
      region,
      spends,
      adstockParams,
      hillParams,
      baseModel: base,
      hierarchicalModel: hierarchical,
    });
    res.json(prediction);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Prediction failed.' });
  }
});

// POST /api/budget/optimize
app.post('/api/budget/optimize', (req: Request, res: Response) => {
  try {
    const ds = getValidatedCleanDataset(res);
    if (!ds) return;
    const adstockParams = getStoredAdstockParams(ds.id);
    const hillParams = getStoredHillParams(ds.id);
    if (!adstockParams || !hillParams) {
      res.status(400).json({ error: 'Complete Adstock and Hill transformations before optimizing budget.' });
      return;
    }
    const { base, hierarchical } = getStoredModelsForComparison(ds.id);
    if (!base && !hierarchical) {
      res.status(400).json({ error: 'Train at least one predictive model (Base or Hierarchical) before optimizing budget.' });
      return;
    }

    const totalBudget = Number(req.body?.totalBudget);
    if (!Number.isFinite(totalBudget) || totalBudget < 10000) {
      res.status(400).json({ error: 'Total budget must be at least ₹10,000.' });
      return;
    }

    const requestedType: 'base' | 'hierarchical' =
      req.body?.modelType === 'base' ? 'base' : 'hierarchical';
    const modelType: 'base' | 'hierarchical' =
      requestedType === 'hierarchical' && !hierarchical
        ? 'base'
        : requestedType === 'base' && !base
          ? 'hierarchical'
          : requestedType;

    const region = typeof req.body?.region === 'string' && req.body.region.trim()
      ? req.body.region.trim()
      : 'All Regions';

    const rawConstraints = Array.isArray(req.body?.constraints) ? req.body.constraints : [];
    const constraints: ChannelBudgetInput[] = CHANNEL_KEYS.map((ch) => {
      const found = rawConstraints.find((c: { channel?: string }) => c?.channel === ch);
      const minBudget = Math.max(0, Number(found?.minBudget ?? 0));
      const maxBudget = Math.max(minBudget, Number(found?.maxBudget ?? totalBudget));
      return { channel: ch, minBudget, maxBudget };
    });

    const optimization = runBudgetOptimization({
      totalBudget,
      region,
      modelType,
      constraints,
      rows: ds.cleanRows,
      adstockParams,
      hillParams,
      baseModel: base,
      hierarchicalModel: hierarchical,
    });

    const saved = saveBudgetAllocation(ds.id, optimization);
    res.json({ result: saved, workflow: getWorkflowState(ds.id) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Budget optimization failed.' });
  }
});

// GET /api/budget/results
app.get('/api/budget/results', (_req: Request, res: Response) => {
  try {
    const ds = getActiveDataset();
    const results = getBudgetAllocations(ds?.id ?? null);
    res.json({
      results,
      latest: results[0] ?? null,
      regions: ds ? ['All Regions', ...ds.summary.regions] : ['All Regions'],
      workflow: getWorkflowState(ds?.id ?? null),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load budget results.' });
  }
});

// GET /api/dashboard/summary
app.get('/api/dashboard/summary', (_req: Request, res: Response) => {
  try {
    const ds = getActiveDataset();
    const workflow = getWorkflowState(ds?.id ?? null);
    const recentHistory = getHistory(10);

    if (!ds) {
      const empty: DashboardSummaryResponse = {
        workflow,
        datasetName: null,
        kpis: {
          totalMarketingSpend: 0,
          totalSales: 0,
          channelCount: 4,
          regionCount: 0,
          baseR2: null,
          hierarchicalR2: null,
          optimizedBudget: null,
          expectedSalesImprovementPct: null,
          expectedSalesLift: null,
        },
        salesAndSpendTrend: [],
        regionSummary: [],
        channelMix: [],
        modelSummary: { base: null, hierarchical: null, winner: null },
        latestOptimization: null,
        recentHistory,
      };
      res.json(empty);
      return;
    }

    const rows = ds.cleanRows ?? [];
    const totalSales = rows.reduce((s, r) => s + r.sales, 0);
    const totalSpend = rows.reduce(
      (s, r) => s + r.tvSpend + r.digitalSpend + r.socialMediaSpend + r.promotionSpend,
      0
    );

    const byDate = new Map<string, { sales: number; spend: number }>();
    const byRegion = new Map<string, { sales: number; spend: number }>();
    for (const r of rows) {
      const sp = r.tvSpend + r.digitalSpend + r.socialMediaSpend + r.promotionSpend;
      const dCur = byDate.get(r.date) ?? { sales: 0, spend: 0 };
      dCur.sales += r.sales;
      dCur.spend += sp;
      byDate.set(r.date, dCur);

      const rCur = byRegion.get(r.region) ?? { sales: 0, spend: 0 };
      rCur.sales += r.sales;
      rCur.spend += sp;
      byRegion.set(r.region, rCur);
    }

    const salesAndSpendTrend = Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({
        date,
        sales: Math.round(v.sales),
        spend: Math.round(v.spend),
      }));

    const regionSummary = Array.from(byRegion.entries())
      .map(([region, v]) => ({
        region,
        sales: Math.round(v.sales),
        spend: Math.round(v.spend),
        roas: v.spend > 0 ? Math.round((v.sales / v.spend) * 100) / 100 : 0,
      }))
      .sort((a, b) => b.sales - a.sales);

    const channelMix = CHANNEL_KEYS.map((ch) => {
      const sp = rows.reduce((s, r) => s + r[ch], 0);
      return {
        channel: ch,
        label: CHANNEL_LABELS[ch],
        spend: Math.round(sp),
        sharePct: totalSpend > 0 ? Math.round((sp / totalSpend) * 1000) / 10 : 0,
      };
    });

    const { base, hierarchical } = getStoredModelsForComparison(ds.id);
    const latestOpt = getBudgetAllocations(ds.id)[0] ?? null;

    const winner =
      base && hierarchical
        ? hierarchical.testMetrics.rmse <= base.testMetrics.rmse
          ? 'hierarchical'
          : 'base'
        : hierarchical
          ? 'hierarchical'
          : base
            ? 'base'
            : null;

    const summary: DashboardSummaryResponse = {
      workflow,
      datasetName: ds.summary.name,
      kpis: {
        totalMarketingSpend: Math.round(totalSpend),
        totalSales: Math.round(totalSales),
        channelCount: 4,
        regionCount: ds.summary.regions.length,
        baseR2: base?.testMetrics.r2 ?? null,
        hierarchicalR2: hierarchical?.testMetrics.r2 ?? null,
        optimizedBudget: latestOpt?.totalBudget ?? null,
        expectedSalesImprovementPct: latestOpt?.expectedSalesLiftPct ?? null,
        expectedSalesLift: latestOpt?.expectedSalesLift ?? null,
      },
      salesAndSpendTrend,
      regionSummary,
      channelMix,
      modelSummary: {
        base: base?.testMetrics ?? null,
        hierarchical: hierarchical?.testMetrics ?? null,
        winner,
      },
      latestOptimization: latestOpt,
      recentHistory,
    };

    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Dashboard summary failed.' });
  }
});

// GET /api/report/generate -> streams downloadable vector PDF
app.get('/api/report/generate', async (_req: Request, res: Response) => {
  try {
    const ds = getActiveDataset();
    if (!ds || !ds.isCleaned || !ds.cleanRows) {
      res.status(400).json({ error: 'Upload and clean a dataset before generating the analytical PDF report.' });
      return;
    }

    const settings = getUserSettings();
    const eda = computeEdaSummary(ds.cleanRows, {});
    const correlation = computeCorrelationMatrix(ds.cleanRows, {});
    const adstock = getModelResult<AdstockResponse>(ds.id, 'adstock')?.result ?? null;
    const hill = getModelResult<HillResponse>(ds.id, 'hill')?.result ?? null;
    const { base, hierarchical } = getStoredModelsForComparison(ds.id);
    const comparison = base && hierarchical ? buildModelComparison(base, hierarchical) : null;
    const optimization = getBudgetAllocations(ds.id)[0] ?? null;

    const pdfBuffer = await buildPdfReport({
      settings,
      dataset: ds.summary,
      eda,
      correlation,
      adstock,
      hill,
      baseModel: base,
      hierarchicalModel: hierarchical,
      comparison,
      optimization,
    });

    logHistory(
      'report',
      'PDF Report Generated',
      `Exported comprehensive analytical PDF (${Math.round(pdfBuffer.length / 1024)} KB) covering dataset, EDA, models, and budget plan.`,
      ds.id
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="MarketMix_Analytics_Report.pdf"');
    res.send(pdfBuffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate PDF report.' });
  }
});

// Settings & History endpoints
app.get('/api/settings', (_req: Request, res: Response) => {
  res.json({ settings: getUserSettings(), history: getHistory(30) });
});

app.post('/api/settings', (req: Request, res: Response) => {
  try {
    const updated = updateUserSettings(req.body ?? {});
    res.json({ settings: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update settings.' });
  }
});

app.get('/api/history', (_req: Request, res: Response) => {
  res.json({ history: getHistory(40) });
});

app.post('/api/workflow/reset', (_req: Request, res: Response) => {
  try {
    resetAllData();
    res.json({ ok: true, workflow: getWorkflowState(null) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reset workspace.' });
  }
});

// Helper to gather live SQLite analytics context for the AI Marketing Analyst
function buildLiveAnalystContext(): AnalystContextPayload {
  const ds = getActiveDataset();
  const workflow = getWorkflowState(ds?.id ?? null);
  if (!ds) {
    return {
      workflow,
      dataset: null,
      eda: null,
      correlation: null,
      adstock: null,
      hill: null,
      baseModel: null,
      hierarchicalModel: null,
      comparison: null,
      optimization: null,
    };
  }
  const cleanRows = ds.isCleaned && ds.cleanRows ? ds.cleanRows : null;
  const eda = cleanRows ? computeEdaSummary(cleanRows, {}) : null;
  const correlation = cleanRows ? computeCorrelationMatrix(cleanRows, {}) : null;
  const adstock = getModelResult<AdstockResponse>(ds.id, 'adstock')?.result ?? null;
  const hill = getModelResult<HillResponse>(ds.id, 'hill')?.result ?? null;
  const { base, hierarchical } = getStoredModelsForComparison(ds.id);
  const comparison = base && hierarchical ? buildModelComparison(base, hierarchical) : null;
  const optimization = getBudgetAllocations(ds.id)[0] ?? null;

  return {
    workflow,
    dataset: ds.summary,
    eda,
    correlation,
    adstock,
    hill,
    baseModel: base,
    hierarchicalModel: hierarchical,
    comparison,
    optimization,
  };
}

// POST /api/analyst/brief — Structured AI Marketing Analyst Briefing
app.post('/api/analyst/brief', async (req: Request, res: Response) => {
  try {
    const scopeRaw = req.body?.scope;
    const scope =
      scopeRaw === 'dataset' ||
      scopeRaw === 'eda' ||
      scopeRaw === 'models' ||
      scopeRaw === 'budget'
        ? scopeRaw
        : 'full';
    const ctx = buildLiveAnalystContext();
    const brief = await generateAnalystBrief(ctx, scope);
    logHistory(
      'analyst',
      'AI Marketing Analyst Brief',
      `Generated ${scope} analytical briefing grounded in live workspace metrics.`,
      ctx.dataset?.id ?? null
    );
    res.json(brief);
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// POST /api/analyst/chat — Multi-turn Q&A with MarketOpt AI Marketing Analyst
app.post('/api/analyst/chat', async (req: Request, res: Response) => {
  try {
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const messages: AnalystChatMessage[] = rawMessages
      .filter(
        (m: unknown): m is { role: 'user' | 'assistant'; content: string } =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as { role?: unknown }).role === 'user' || (m as { role?: unknown }).role === 'assistant') &&
          typeof (m as { content?: unknown }).content === 'string' &&
          (m as { content: string }).content.trim().length > 0
      )
      .map((m: { role: 'user' | 'assistant'; content: string }) => ({
        role: m.role,
        content: m.content.trim().slice(0, 4000),
      }));

    if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
      res.status(400).json({ error: 'Please enter a marketing analytics question.' });
      return;
    }

    const ctx = buildLiveAnalystContext();
    const result = await runAnalystChat(ctx, messages);
    res.json(result);
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Serve frontend via Vite middleware in dev, static dist/ in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MarketMix Analytics server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
