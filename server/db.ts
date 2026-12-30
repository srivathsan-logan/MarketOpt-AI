import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AnalysisHistoryItem,
  BaseModelResult,
  BudgetOptimizationResult,
  ChannelAdstockConfig,
  ChannelHillConfig,
  ChannelKey,
  CleanMarketingRow,
  DatasetSummary,
  HierarchicalModelResult,
  MarketingRow,
  UserSettings,
  WorkflowState,
} from '../src/types';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'marketing_analytics.sqlite');

export const db = new DatabaseSync(DB_PATH);

export function initDatabase(): void {
  db.exec(`PRAGMA journal_mode = WAL;`);
  db.exec(`PRAGMA foreign_keys = ON;`);

  // 1. Users table
  db.exec(`
    CREATE TABLE IF NOT EXISTS Users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      analyst_name TEXT NOT NULL,
      organization TEXT NOT NULL,
      project_title TEXT NOT NULL,
      currency_symbol TEXT NOT NULL DEFAULT '₹',
      default_train_split REAL NOT NULL DEFAULT 0.8,
      default_budget REAL NOT NULL DEFAULT 1000000,
      updated_at TEXT NOT NULL
    );
  `);

  // 2. Datasets table
  db.exec(`
    CREATE TABLE IF NOT EXISTS Datasets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      filename TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      clean_row_count INTEGER,
      regions_json TEXT NOT NULL,
      date_start TEXT NOT NULL,
      date_end TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      raw_rows_json TEXT NOT NULL,
      clean_rows_json TEXT,
      is_cleaned INTEGER NOT NULL DEFAULT 0,
      uploaded_at TEXT NOT NULL
    );
  `);

  // 3. Model_Results table
  db.exec(`
    CREATE TABLE IF NOT EXISTS Model_Results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dataset_id INTEGER NOT NULL,
      model_type TEXT NOT NULL,
      params_json TEXT NOT NULL,
      metrics_json TEXT,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (dataset_id) REFERENCES Datasets(id) ON DELETE CASCADE
    );
  `);

  // 4. Budget_Allocations table
  db.exec(`
    CREATE TABLE IF NOT EXISTS Budget_Allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dataset_id INTEGER NOT NULL,
      model_type TEXT NOT NULL,
      region TEXT NOT NULL,
      total_budget REAL NOT NULL,
      expected_sales_lift REAL NOT NULL,
      expected_roas REAL NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (dataset_id) REFERENCES Datasets(id) ON DELETE CASCADE
    );
  `);

  // 5. Analysis_History table
  db.exec(`
    CREATE TABLE IF NOT EXISTS Analysis_History (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dataset_id INTEGER,
      action_type TEXT NOT NULL,
      title TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Seed default user settings if empty
  const existingUser = db.prepare(`SELECT id FROM Users LIMIT 1`).get();
  if (!existingUser) {
    db.prepare(
      `INSERT INTO Users (analyst_name, organization, project_title, currency_symbol, default_train_split, default_budget, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'Marketing Analytics Lead',
      'Department of Data Science & Analytics',
      'AI-Driven Marketing Analytics & Budget Optimization',
      '₹',
      0.8,
      1000000,
      new Date().toISOString()
    );
  }
}

export function getUserSettings(): UserSettings {
  const row = db.prepare(`SELECT * FROM Users ORDER BY id ASC LIMIT 1`).get();
  if (!row) {
    return {
      analystName: 'Marketing Analytics Lead',
      organization: 'Department of Data Science & Analytics',
      projectTitle: 'AI-Driven Marketing Analytics & Budget Optimization',
      currencySymbol: '₹',
      defaultTrainSplit: 0.8,
      defaultBudget: 1000000,
    };
  }
  return {
    analystName: String(row.analyst_name),
    organization: String(row.organization),
    projectTitle: String(row.project_title),
    currencySymbol: String(row.currency_symbol),
    defaultTrainSplit: Number(row.default_train_split),
    defaultBudget: Number(row.default_budget),
  };
}

export function updateUserSettings(settings: Partial<UserSettings>): UserSettings {
  const current = getUserSettings();
  const next: UserSettings = {
    analystName: settings.analystName?.trim() || current.analystName,
    organization: settings.organization?.trim() || current.organization,
    projectTitle: settings.projectTitle?.trim() || current.projectTitle,
    currencySymbol: settings.currencySymbol?.trim() || current.currencySymbol,
    defaultTrainSplit:
      typeof settings.defaultTrainSplit === 'number' &&
      settings.defaultTrainSplit >= 0.6 &&
      settings.defaultTrainSplit <= 0.9
        ? settings.defaultTrainSplit
        : current.defaultTrainSplit,
    defaultBudget:
      typeof settings.defaultBudget === 'number' && settings.defaultBudget >= 10000
        ? settings.defaultBudget
        : current.defaultBudget,
  };

  db.prepare(
    `UPDATE Users
     SET analyst_name = ?, organization = ?, project_title = ?, currency_symbol = ?, default_train_split = ?, default_budget = ?, updated_at = ?
     WHERE id = (SELECT id FROM Users ORDER BY id ASC LIMIT 1)`
  ).run(
    next.analystName,
    next.organization,
    next.projectTitle,
    next.currencySymbol,
    next.defaultTrainSplit,
    next.defaultBudget,
    new Date().toISOString()
  );
  return next;
}

export function logHistory(
  actionType: string,
  title: string,
  details: string,
  datasetId: number | null = null
): void {
  db.prepare(
    `INSERT INTO Analysis_History (dataset_id, action_type, title, details, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(datasetId, actionType, title, details, new Date().toISOString());
}

export function getHistory(limit = 30): AnalysisHistoryItem[] {
  const rows = db
    .prepare(
      `SELECT id, action_type, title, details, created_at
       FROM Analysis_History
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(limit);
  return rows.map((r) => ({
    id: Number(r.id),
    actionType: String(r.action_type),
    title: String(r.title),
    details: String(r.details),
    createdAt: String(r.created_at),
  }));
}

export function saveNewDataset(
  name: string,
  filename: string,
  summary: Omit<DatasetSummary, 'id' | 'uploadedAt'>,
  rawRows: MarketingRow[]
): DatasetSummary {
  const uploadedAt = new Date().toISOString();
  // Clear prior datasets so the active workflow stays clean and leak-free
  db.prepare(`DELETE FROM Budget_Allocations`).run();
  db.prepare(`DELETE FROM Model_Results`).run();
  db.prepare(`DELETE FROM Datasets`).run();

  const res = db
    .prepare(
      `INSERT INTO Datasets (name, filename, row_count, clean_row_count, regions_json, date_start, date_end, summary_json, raw_rows_json, clean_rows_json, is_cleaned, uploaded_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, NULL, 0, ?)`
    )
    .run(
      name,
      filename,
      summary.rowCount,
      JSON.stringify(summary.regions),
      summary.dateRange.start,
      summary.dateRange.end,
      JSON.stringify(summary),
      JSON.stringify(rawRows),
      uploadedAt
    );

  const id = Number(res.lastInsertRowid);
  logHistory(
    'upload',
    'Dataset Uploaded',
    `${name} (${summary.rowCount} observations across ${summary.regions.length} regions).`,
    id
  );
  return { ...summary, id, uploadedAt };
}

export interface StoredDatasetRecord {
  id: number;
  summary: DatasetSummary;
  rawRows: MarketingRow[];
  cleanRows: CleanMarketingRow[] | null;
  isCleaned: boolean;
}

export function getActiveDataset(): StoredDatasetRecord | null {
  const row = db.prepare(`SELECT * FROM Datasets ORDER BY id DESC LIMIT 1`).get();
  if (!row) return null;
  const parsedSummary = JSON.parse(String(row.summary_json)) as Omit<
    DatasetSummary,
    'id' | 'uploadedAt'
  >;
  const summary: DatasetSummary = {
    ...parsedSummary,
    id: Number(row.id),
    uploadedAt: String(row.uploaded_at),
    isCleaned: Boolean(row.is_cleaned),
    cleanRowCount: row.clean_row_count !== null ? Number(row.clean_row_count) : null,
  };
  return {
    id: Number(row.id),
    summary,
    rawRows: JSON.parse(String(row.raw_rows_json)) as MarketingRow[],
    cleanRows: row.clean_rows_json ? (JSON.parse(String(row.clean_rows_json)) as CleanMarketingRow[]) : null,
    isCleaned: Boolean(row.is_cleaned),
  };
}

export function updateCleanedDataset(
  datasetId: number,
  cleanRows: CleanMarketingRow[],
  updatedSummary: Omit<DatasetSummary, 'id' | 'uploadedAt'>
): void {
  // Invalidate downstream transforms/models/budgets on re-clean to guarantee integrity
  db.prepare(`DELETE FROM Model_Results WHERE dataset_id = ?`).run(datasetId);
  db.prepare(`DELETE FROM Budget_Allocations WHERE dataset_id = ?`).run(datasetId);

  db.prepare(
    `UPDATE Datasets
     SET clean_row_count = ?, regions_json = ?, date_start = ?, date_end = ?, summary_json = ?, clean_rows_json = ?, is_cleaned = 1
     WHERE id = ?`
  ).run(
    cleanRows.length,
    JSON.stringify(updatedSummary.regions),
    updatedSummary.dateRange.start,
    updatedSummary.dateRange.end,
    JSON.stringify(updatedSummary),
    JSON.stringify(cleanRows),
    datasetId
  );

  logHistory(
    'clean',
    'Data Cleaned & Validated',
    `${cleanRows.length} clean rows ready. Duplicates removed: ${updatedSummary.cleaningReport?.duplicatesRemoved ?? 0}, missing values imputed: ${updatedSummary.cleaningReport?.missingImputed ?? 0}.`,
    datasetId
  );
}

export function saveModelResult(
  datasetId: number,
  modelType: 'adstock' | 'hill' | 'base' | 'hierarchical',
  params: unknown,
  metrics: unknown,
  result: unknown,
  invalidateTypes: string[] = []
): void {
  for (const inv of invalidateTypes) {
    db.prepare(`DELETE FROM Model_Results WHERE dataset_id = ? AND model_type = ?`).run(
      datasetId,
      inv
    );
  }
  if (invalidateTypes.includes('base') || invalidateTypes.includes('hierarchical')) {
    db.prepare(`DELETE FROM Budget_Allocations WHERE dataset_id = ?`).run(datasetId);
  }

  db.prepare(`DELETE FROM Model_Results WHERE dataset_id = ? AND model_type = ?`).run(
    datasetId,
    modelType
  );
  db.prepare(
    `INSERT INTO Model_Results (dataset_id, model_type, params_json, metrics_json, result_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    datasetId,
    modelType,
    JSON.stringify(params),
    metrics ? JSON.stringify(metrics) : null,
    JSON.stringify(result),
    new Date().toISOString()
  );
}

export function getModelResult<T>(
  datasetId: number,
  modelType: 'adstock' | 'hill' | 'base' | 'hierarchical'
): { params: unknown; result: T; createdAt: string } | null {
  const row = db
    .prepare(
      `SELECT params_json, result_json, created_at
       FROM Model_Results
       WHERE dataset_id = ? AND model_type = ?
       ORDER BY id DESC LIMIT 1`
    )
    .get(datasetId, modelType);
  if (!row) return null;
  return {
    params: JSON.parse(String(row.params_json)),
    result: JSON.parse(String(row.result_json)) as T,
    createdAt: String(row.created_at),
  };
}

export function getStoredAdstockParams(
  datasetId: number
): Record<ChannelKey, ChannelAdstockConfig> | null {
  const rec = getModelResult<unknown>(datasetId, 'adstock');
  return rec ? (rec.params as Record<ChannelKey, ChannelAdstockConfig>) : null;
}

export function getStoredHillParams(
  datasetId: number
): Record<ChannelKey, ChannelHillConfig> | null {
  const rec = getModelResult<unknown>(datasetId, 'hill');
  return rec ? (rec.params as Record<ChannelKey, ChannelHillConfig>) : null;
}

export function saveBudgetAllocation(
  datasetId: number,
  result: Omit<BudgetOptimizationResult, 'id'>
): BudgetOptimizationResult {
  const res = db
    .prepare(
      `INSERT INTO Budget_Allocations (dataset_id, model_type, region, total_budget, expected_sales_lift, expected_roas, result_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      datasetId,
      result.modelType,
      result.region,
      result.totalBudget,
      result.expectedSalesLift,
      result.expectedRoas,
      JSON.stringify(result),
      result.createdAt
    );
  const id = Number(res.lastInsertRowid);
  const withId: BudgetOptimizationResult = { ...result, id };
  db.prepare(`UPDATE Budget_Allocations SET result_json = ? WHERE id = ?`).run(
    JSON.stringify(withId),
    id
  );
  logHistory(
    'optimize',
    'Budget Optimized',
    `${result.modelType === 'hierarchical' ? 'Hierarchical' : 'Base'} model · ${result.region} · Budget ₹${Math.round(result.totalBudget).toLocaleString('en-IN')} · Expected Lift ₹${Math.round(result.expectedSalesLift).toLocaleString('en-IN')}.`,
    datasetId
  );
  return withId;
}

export function getBudgetAllocations(datasetId: number | null): BudgetOptimizationResult[] {
  const rows = datasetId
    ? db
        .prepare(
          `SELECT id, result_json FROM Budget_Allocations WHERE dataset_id = ? ORDER BY id DESC LIMIT 20`
        )
        .all(datasetId)
    : db
        .prepare(`SELECT id, result_json FROM Budget_Allocations ORDER BY id DESC LIMIT 20`)
        .all();

  return rows.map((r) => {
    const parsed = JSON.parse(String(r.result_json)) as BudgetOptimizationResult;
    return { ...parsed, id: Number(r.id) };
  });
}

export function getWorkflowState(datasetId?: number | null): WorkflowState {
  const active = datasetId !== undefined ? null : getActiveDataset();
  const id = datasetId ?? active?.id ?? null;
  if (!id) {
    return {
      uploaded: false,
      cleaned: false,
      adstocked: false,
      hilled: false,
      baseTrained: false,
      hierarchicalTrained: false,
      optimized: false,
      reportGenerated: false,
    };
  }

  const dsRow = db.prepare(`SELECT is_cleaned FROM Datasets WHERE id = ?`).get(id);
  const isCleaned = Boolean(dsRow?.is_cleaned);

  const types = db
    .prepare(`SELECT DISTINCT model_type FROM Model_Results WHERE dataset_id = ?`)
    .all(id)
    .map((r) => String(r.model_type));

  const optRow = db
    .prepare(`SELECT id FROM Budget_Allocations WHERE dataset_id = ? LIMIT 1`)
    .get(id);

  const repRow = db
    .prepare(
      `SELECT id FROM Analysis_History WHERE dataset_id = ? AND action_type = 'report' LIMIT 1`
    )
    .get(id);

  return {
    uploaded: Boolean(dsRow),
    cleaned: isCleaned,
    adstocked: types.includes('adstock'),
    hilled: types.includes('hill'),
    baseTrained: types.includes('base'),
    hierarchicalTrained: types.includes('hierarchical'),
    optimized: Boolean(optRow),
    reportGenerated: Boolean(repRow),
  };
}

export function getStoredModelsForComparison(datasetId: number): {
  base: BaseModelResult | null;
  hierarchical: HierarchicalModelResult | null;
} {
  const baseRec = getModelResult<BaseModelResult>(datasetId, 'base');
  const hierRec = getModelResult<HierarchicalModelResult>(datasetId, 'hierarchical');
  return {
    base: baseRec ? baseRec.result : null,
    hierarchical: hierRec ? hierRec.result : null,
  };
}

export function resetAllData(): void {
  db.prepare(`DELETE FROM Budget_Allocations`).run();
  db.prepare(`DELETE FROM Model_Results`).run();
  db.prepare(`DELETE FROM Datasets`).run();
  db.prepare(`DELETE FROM Analysis_History`).run();
}
