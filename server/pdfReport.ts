import PDFDocument from 'pdfkit';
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
  UserSettings,
} from '../src/types';

function fmtCurrency(val: number, symbol = '₹'): string {
  // PDF standard Helvetica doesn't support ₹ glyph, so render "INR " cleanly in PDF
  const prefix = symbol === '₹' ? 'INR ' : `${symbol} `;
  return `${prefix}${Math.round(val).toLocaleString('en-IN')}`;
}

function fmtCompact(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 10000000) return `${(val / 10000000).toFixed(2)} Cr`;
  if (abs >= 100000) return `${(val / 100000).toFixed(2)} L`;
  if (abs >= 1000) return `${(val / 1000).toFixed(1)}k`;
  return String(Math.round(val));
}

const NAVY = '#0F1E3A';
const PURPLE = '#5B21B6';
const SLATE = '#334155';
const MUTED = '#64748B';
const BORDER = '#CBD5E1';
const LIGHT_BG = '#F1F5F9';
const TEAL = '#0F766E';

function drawSectionHeader(doc: PDFKit.PDFDocument, num: string, title: string): void {
  if (doc.y > 680) doc.addPage();
  const y = doc.y + 8;
  doc.font('Helvetica-Bold').fontSize(9).fillColor(PURPLE).text(`SECTION ${num}`, 50, y);
  doc.font('Helvetica-Bold').fontSize(15).fillColor(NAVY).text(title, 50, y + 12);
  doc
    .moveTo(50, y + 32)
    .lineTo(545, y + 32)
    .strokeColor(BORDER)
    .lineWidth(0.75)
    .stroke();
  doc.y = y + 42;
}

function drawTable(
  doc: PDFKit.PDFDocument,
  headers: string[],
  rows: string[][],
  colWidths: number[],
  aligns?: Array<'left' | 'right' | 'center'>
): void {
  const startX = 50;
  let y = doc.y;
  const rowH = 20;

  // Header row
  doc.rect(startX, y, colWidths.reduce((a, b) => a + b, 0), rowH).fill(NAVY);
  let x = startX;
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#FFFFFF');
  headers.forEach((h, i) => {
    doc.text(h, x + 5, y + 6, {
      width: colWidths[i] - 10,
      align: aligns?.[i] ?? 'left',
      lineBreak: false,
    });
    x += colWidths[i];
  });
  y += rowH;

  doc.font('Helvetica').fontSize(8);
  rows.forEach((row, rIdx) => {
    if (y > 730) {
      doc.addPage();
      y = 50;
    }
    if (rIdx % 2 === 1) {
      doc.rect(startX, y, colWidths.reduce((a, b) => a + b, 0), rowH).fill(LIGHT_BG);
    }
    x = startX;
    doc.fillColor(SLATE);
    row.forEach((cell, i) => {
      doc.text(cell, x + 5, y + 6, {
        width: colWidths[i] - 10,
        align: aligns?.[i] ?? 'left',
        lineBreak: false,
      });
      x += colWidths[i];
    });
    doc
      .moveTo(startX, y + rowH)
      .lineTo(startX + colWidths.reduce((a, b) => a + b, 0), y + rowH)
      .strokeColor('#E2E8F0')
      .lineWidth(0.5)
      .stroke();
    y += rowH;
  });

  doc.y = y + 10;
}

function drawHorizontalBarChart(
  doc: PDFKit.PDFDocument,
  title: string,
  items: Array<{ label: string; value: number; color?: string; display?: string }>,
  heightPerBar = 20
): void {
  if (doc.y + 45 + items.length * heightPerBar > 750) doc.addPage();
  const startX = 50;
  const labelW = 115;
  const barMaxW = 300;
  const y0 = doc.y;

  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(NAVY).text(title, startX, y0);
  let y = y0 + 18;
  const maxVal = Math.max(1e-6, ...items.map((it) => Math.abs(it.value)));

  items.forEach((it) => {
    doc.font('Helvetica').fontSize(8).fillColor(SLATE).text(it.label, startX, y + 3, {
      width: labelW - 8,
      lineBreak: false,
    });
    const w = Math.max(2, (Math.abs(it.value) / maxVal) * barMaxW);
    doc.rect(startX + labelW, y + 1, barMaxW, 12).fill('#F1F5F9');
    doc.rect(startX + labelW, y + 1, w, 12).fill(it.color ?? PURPLE);
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor(NAVY)
      .text(it.display ?? fmtCompact(it.value), startX + labelW + barMaxW + 8, y + 3, {
        width: 80,
        lineBreak: false,
      });
    y += heightPerBar;
  });

  doc.y = y + 10;
}

function drawGroupedBarChart(
  doc: PDFKit.PDFDocument,
  title: string,
  items: Array<{ label: string; a: number; b: number }>,
  legendA: string,
  legendB: string
): void {
  const chartH = 125;
  if (doc.y + chartH + 55 > 750) doc.addPage();

  const startX = 50;
  const width = 495;
  const y0 = doc.y;
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(NAVY).text(title, startX, y0);

  // Legend
  doc.rect(startX + 310, y0 + 1, 9, 9).fill(NAVY);
  doc.font('Helvetica').fontSize(7.5).fillColor(SLATE).text(legendA, startX + 323, y0 + 1);
  doc.rect(startX + 400, y0 + 1, 9, 9).fill(PURPLE);
  doc.font('Helvetica').fontSize(7.5).fillColor(SLATE).text(legendB, startX + 413, y0 + 1);

  const plotY = y0 + 20;
  const maxVal = Math.max(1, ...items.flatMap((it) => [it.a, it.b]));
  const slotW = width / Math.max(1, items.length);

  doc
    .moveTo(startX, plotY + chartH)
    .lineTo(startX + width, plotY + chartH)
    .strokeColor(BORDER)
    .lineWidth(0.75)
    .stroke();

  items.forEach((it, idx) => {
    const cx = startX + idx * slotW + slotW * 0.16;
    const bw = Math.min(26, slotW * 0.3);
    const ha = Math.max(2, (it.a / maxVal) * (chartH - 18));
    const hb = Math.max(2, (it.b / maxVal) * (chartH - 18));

    doc.rect(cx, plotY + chartH - ha, bw, ha).fill(NAVY);
    doc.rect(cx + bw + 4, plotY + chartH - hb, bw, hb).fill(PURPLE);

    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(SLATE)
      .text(it.label, startX + idx * slotW, plotY + chartH + 5, {
        width: slotW,
        align: 'center',
      });
  });

  doc.y = plotY + chartH + 24;
}

export interface ReportPayload {
  settings: UserSettings;
  dataset: DatasetSummary;
  eda: EdaSummaryResponse;
  correlation: CorrelationResponse;
  adstock: AdstockResponse | null;
  hill: HillResponse | null;
  baseModel: BaseModelResult | null;
  hierarchicalModel: HierarchicalModelResult | null;
  comparison: ModelComparisonResponse | null;
  optimization: BudgetOptimizationResult | null;
}

export function buildPdfReport(payload: ReportPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      bufferPages: true,
      info: {
        Title: payload.settings.projectTitle,
        Author: payload.settings.analystName,
        Subject: 'AI-Driven Marketing Analytics Analytical Report',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // =========================================================================
    // COVER PAGE
    // =========================================================================
    doc.rect(0, 0, 595.28, 290).fill(NAVY);
    doc.rect(0, 290, 595.28, 5).fill(PURPLE);

    doc.font('Helvetica-Bold').fontSize(9).fillColor('#C4B5FD').text('COMPREHENSIVE ANALYTICAL REPORT', 50, 72);
    doc
      .font('Helvetica-Bold')
      .fontSize(26)
      .fillColor('#FFFFFF')
      .text(payload.settings.projectTitle, 50, 96, { width: 490 });

    doc
      .font('Helvetica')
      .fontSize(12)
      .fillColor('#CBD5E1')
      .text(
        'Predictive Modeling, Regional Performance Analysis & Constrained Budget Optimization',
        50,
        198,
        { width: 480 }
      );

    // Metadata block
    doc.y = 335;
    doc.font('Helvetica-Bold').fontSize(10).fillColor(NAVY).text('Report Summary', 50, doc.y);
    doc.moveDown(0.5);

    const metaRows = [
      ['Prepared By', payload.settings.analystName],
      ['Organization', payload.settings.organization],
      ['Active Dataset', `${payload.dataset.name} (${payload.dataset.cleanRowCount ?? payload.dataset.rowCount} clean rows)`],
      ['Markets Covered', payload.dataset.regions.join(', ')],
      ['Observation Window', `${payload.dataset.dateRange.start} to ${payload.dataset.dateRange.end}`],
      ['Generated On', new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' })],
    ];
    drawTable(doc, ['Attribute', 'Detail'], metaRows, [145, 350]);

    // Executive snapshot cards
    const cardY = doc.y + 18;
    const cards = [
      { label: 'TOTAL SALES', value: fmtCompact(payload.eda.kpis.totalSales) },
      { label: 'TOTAL SPEND', value: fmtCompact(payload.eda.kpis.totalSpend) },
      {
        label: 'BEST TEST R2',
        value: payload.comparison
          ? Math.max(payload.comparison.base.metrics.r2, payload.comparison.hierarchical.metrics.r2).toFixed(3)
          : payload.baseModel
            ? payload.baseModel.testMetrics.r2.toFixed(3)
            : 'Pending',
      },
      {
        label: 'OPT. SALES LIFT',
        value: payload.optimization
          ? `+${payload.optimization.expectedSalesLiftPct.toFixed(2)}%`
          : 'Pending',
      },
    ];
    const cw = 117;
    cards.forEach((c, idx) => {
      const cx = 50 + idx * (cw + 9);
      doc.rect(cx, cardY, cw, 56).fill(LIGHT_BG);
      doc.rect(cx, cardY, cw, 3).fill(idx % 2 === 0 ? NAVY : PURPLE);
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(MUTED).text(c.label, cx + 10, cardY + 13);
      doc.font('Helvetica-Bold').fontSize(15).fillColor(NAVY).text(c.value, cx + 10, cardY + 28);
    });

    // Contents footer
    doc.y = 560;
    doc.font('Helvetica-Bold').fontSize(10).fillColor(NAVY).text('Contents', 50, doc.y);
    doc.moveDown(0.4);
    const toc = [
      '01. Introduction, Problem Statement & Objectives',
      '02. Dataset Overview & Data Cleaning Summary',
      '03. Exploratory Data Analysis & Channel Correlations',
      '04. Marketing Transformations (Adstock & Hill Saturation)',
      '05. Base Multiple Linear Regression Model Results',
      '06. Hierarchical Linear Mixed-Effects Model Results',
      '07. Model Comparison & Statistical Diagnostics',
      '08. Intelligent Budget Optimization & ROI Plan',
      '09. Business Recommendations & Conclusion',
    ];
    doc.font('Helvetica').fontSize(9.5).fillColor(SLATE);
    toc.forEach((line) => {
      doc.text(line, 56, doc.y + 3);
    });

    // =========================================================================
    // PAGE 2: INTRODUCTION, DATASET, EDA
    // =========================================================================
    doc.addPage();
    drawSectionHeader(doc, '01', 'Introduction, Problem Statement & Objectives');
    doc.font('Helvetica').fontSize(9.5).fillColor(SLATE);
    doc.text(
      'Modern multi-region enterprises invest substantially across television, digital, social media, and promotional campaigns. Understanding the true incremental sales contribution of each channel is complicated by lagged carryover effects (adstock), diminishing marginal returns (saturation), and substantial heterogeneity across regional markets.',
      50,
      doc.y,
      { align: 'justify' }
    );
    doc.moveDown(0.6);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(NAVY).text('Problem Statement');
    doc.font('Helvetica').fontSize(9.5).fillColor(SLATE).text(
      'Naive pooled regressions ignore carryover dynamics, non-linear saturation, and region-specific customer responsiveness, resulting in sub-optimal marketing budget allocation. This study builds an end-to-end marketing mix modeling pipeline combining signal transformations, hierarchical mixed-effects regression, and constrained nonlinear optimization.',
      { align: 'justify' }
    );
    doc.moveDown(0.6);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(NAVY).text('Key Objectives');
    [
      '1. Clean, validate, and explore multi-region weekly marketing and sales observations.',
      '2. Model carryover (Adstock) and diminishing returns (Hill saturation) using leak-free training data.',
      '3. Train and compare a pooled Base OLS Regression Model against a Hierarchical Mixed-Effects Model.',
      '4. Maximize predicted incremental sales subject to budget totals and channel min/max bounds.',
      '5. Produce actionable, region-aware business recommendations backed by quantitative ROI.',
    ].forEach((obj) => doc.font('Helvetica').fontSize(9).fillColor(SLATE).text(obj, 56));
    doc.moveDown(0.5);

    drawSectionHeader(doc, '02', 'Dataset Overview & Data Quality');
    const dsRows = payload.dataset.descriptiveStats.map((s) => [
      s.label,
      String(s.count),
      fmtCurrency(s.mean),
      fmtCurrency(s.std),
      fmtCurrency(s.min),
      fmtCurrency(s.max),
    ]);
    drawTable(
      doc,
      ['Variable', 'N', 'Mean', 'Std Dev', 'Min', 'Max'],
      dsRows,
      [105, 40, 88, 88, 87, 87],
      ['left', 'right', 'right', 'right', 'right', 'right']
    );

    if (payload.dataset.cleaningReport) {
      const cr = payload.dataset.cleaningReport;
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(MUTED)
        .text(
          `Cleaning Strategy: ${cr.strategy} | Duplicates removed: ${cr.duplicatesRemoved} | Missing imputed: ${cr.missingImputed} | Negatives fixed: ${cr.negativesFixed} | Outliers capped: ${cr.outliersCapped}`,
          50
        );
      doc.moveDown(0.8);
    }

    drawSectionHeader(doc, '03', 'Exploratory Data Analysis & Correlations');
    drawHorizontalBarChart(
      doc,
      'Total Sales by Region',
      payload.eda.regionSales.map((r) => ({
        label: r.region,
        value: r.totalSales,
        color: NAVY,
        display: `${fmtCompact(r.totalSales)} (${r.sharePct}%)`,
      }))
    );

    drawHorizontalBarChart(
      doc,
      'Channel Spend Share & Sales Correlation',
      payload.eda.channelPerformance.map((c) => ({
        label: c.label,
        value: c.totalSpend,
        color: PURPLE,
        display: `${c.sharePct}% (r=${c.corrWithSales})`,
      }))
    );

    const corrRows = payload.correlation.columns.map((rowCol, i) => [
      rowCol.label,
      ...payload.correlation.matrix[i].map((v) => v.toFixed(2)),
    ]);
    drawTable(
      doc,
      ['Variable', ...payload.correlation.columns.map((c) => c.label)],
      corrRows,
      [115, 76, 76, 76, 76, 76],
      ['left', 'right', 'right', 'right', 'right', 'right']
    );

    // =========================================================================
    // PAGE 3: TRANSFORMATIONS & MODELS
    // =========================================================================
    doc.addPage();
    drawSectionHeader(doc, '04', 'Marketing Transformations (Adstock & Hill)');
    doc.font('Helvetica').fontSize(9).fillColor(SLATE).text(
      'Adstock: Adstock(t) = Spend(t) + Decay × Adstock(t-1)   |   Hill Saturation: Hill(x) = x^alpha / (x^alpha + EC50^alpha)',
      50
    );
    doc.moveDown(0.5);

    if (payload.adstock && payload.hill) {
      const tRows = payload.adstock.summary.map((ad) => {
        const hl = payload.hill?.summary.find((h) => h.channel === ad.channel);
        return [
          ad.label,
          ad.decay.toFixed(2),
          `${ad.halfLifeWeeks.toFixed(1)} wk`,
          hl ? hl.alpha.toFixed(2) : '-',
          hl ? fmtCompact(hl.ec50) : '-',
          hl ? `${hl.meanSaturationPct.toFixed(1)}%` : '-',
          hl ? hl.hillCorr.toFixed(3) : ad.adstockCorr.toFixed(3),
        ];
      });
      drawTable(
        doc,
        ['Channel', 'Decay', 'Half-Life', 'Alpha', 'EC50', 'Avg Sat.', 'Corr (r)'],
        tRows,
        [95, 58, 65, 58, 72, 72, 75],
        ['left', 'right', 'right', 'right', 'right', 'right', 'right']
      );
    } else {
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Transformations have not yet been applied.');
      doc.moveDown(0.6);
    }

    drawSectionHeader(doc, '05', 'Base Predictive Model (Multiple Linear Regression)');
    if (payload.baseModel) {
      const bm = payload.baseModel;
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(SLATE)
        .text(
          `${bm.algorithm} | Train: ${bm.trainCount} rows (<= ${bm.trainCutoffDate}) | Test: ${bm.testCount} rows | Test R2: ${bm.testMetrics.r2.toFixed(3)} | RMSE: ${fmtCurrency(bm.testMetrics.rmse)} | MAE: ${fmtCurrency(bm.testMetrics.mae)}`
        );
      doc.moveDown(0.4);
      drawTable(
        doc,
        ['Term', 'Coefficient', 'Std Error', 't-Stat', 'p-Value', 'Imp. %'],
        bm.coefficients.map((c) => [
          c.label,
          fmtCompact(c.estimate),
          fmtCompact(c.stdError),
          c.tStat.toFixed(2),
          c.pValue < 0.001 ? '<0.001' : c.pValue.toFixed(3),
          c.term === 'intercept' ? '-' : `${c.importancePct.toFixed(1)}%`,
        ]),
        [135, 78, 74, 68, 70, 70],
        ['left', 'right', 'right', 'right', 'right', 'right']
      );
    } else {
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Base Model not yet trained.');
      doc.moveDown(0.5);
    }

    drawSectionHeader(doc, '06', 'Hierarchical Linear Mixed-Effects Model');
    if (payload.hierarchicalModel) {
      const hm = payload.hierarchicalModel;
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(SLATE)
        .text(
          `Converged: ${hm.converged ? 'Yes' : 'No'} (${hm.iterations} iter) | ICC: ${(hm.varianceComponents.icc * 100).toFixed(1)}% | AIC: ${hm.varianceComponents.aic.toFixed(1)} | Test R2: ${hm.testMetrics.r2.toFixed(3)} | RMSE: ${fmtCurrency(hm.testMetrics.rmse)}`
        );
      doc.moveDown(0.4);
      drawTable(
        doc,
        ['Region', 'Int. Shift', 'TV Slope', 'Digital Slope', 'Social Slope', 'Top Channel'],
        hm.randomEffects.map((re) => [
          re.region,
          fmtCompact(re.interceptShift),
          fmtCompact(re.slopes.tvSpend),
          fmtCompact(re.slopes.digitalSpend),
          fmtCompact(re.slopes.socialMediaSpend),
          re.strongestChannel,
        ]),
        [80, 76, 80, 86, 85, 88],
        ['left', 'right', 'right', 'right', 'right', 'left']
      );
    } else {
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Hierarchical Model not yet trained.');
      doc.moveDown(0.5);
    }

    // =========================================================================
    // PAGE 4: COMPARISON, OPTIMIZATION, RECOMMENDATIONS
    // =========================================================================
    doc.addPage();
    drawSectionHeader(doc, '07', 'Model Comparison & Evaluation');
    if (payload.comparison) {
      const cp = payload.comparison;
      drawTable(
        doc,
        ['Metric', 'Base OLS Model', 'Hierarchical LMM', 'Difference'],
        [
          [
            'Test R² Score',
            cp.base.metrics.r2.toFixed(4),
            cp.hierarchical.metrics.r2.toFixed(4),
            `${cp.deltas.r2Delta >= 0 ? '+' : ''}${cp.deltas.r2Delta.toFixed(4)}`,
          ],
          [
            'Test RMSE',
            fmtCurrency(cp.base.metrics.rmse),
            fmtCurrency(cp.hierarchical.metrics.rmse),
            `${cp.deltas.rmseReductionPct >= 0 ? '-' : '+'}${Math.abs(cp.deltas.rmseReductionPct).toFixed(1)}%`,
          ],
          [
            'Test MAE',
            fmtCurrency(cp.base.metrics.mae),
            fmtCurrency(cp.hierarchical.metrics.mae),
            `${cp.deltas.maeReductionPct >= 0 ? '-' : '+'}${Math.abs(cp.deltas.maeReductionPct).toFixed(1)}%`,
          ],
          [
            'Model Parameters',
            String(cp.base.complexity.parameters),
            String(cp.hierarchical.complexity.parameters),
            'Partial Pooling',
          ],
        ],
        [135, 120, 120, 120],
        ['left', 'right', 'right', 'right']
      );

      drawGroupedBarChart(
        doc,
        'Regional Hold-Out RMSE Comparison (Lower Is Better)',
        cp.regionalComparison.map((r) => ({
          label: r.region,
          a: r.baseRmse,
          b: r.hierarchicalRmse,
        })),
        'Base OLS',
        'Hierarchical'
      );

      doc.font('Helvetica').fontSize(8.5).fillColor(SLATE);
      cp.narrative.forEach((n) => doc.text(`• ${n}`, 52));
      doc.moveDown(0.5);
    }

    drawSectionHeader(doc, '08', 'Intelligent Budget Optimization Plan');
    if (payload.optimization) {
      const opt = payload.optimization;
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(SLATE)
        .text(
          `Scope: ${opt.region} | Model: ${opt.modelType === 'hierarchical' ? 'Hierarchical' : 'Base'} | Total Budget: ${fmtCurrency(opt.totalBudget)} | Expected Lift: +${fmtCurrency(opt.expectedSalesLift)} (+${opt.expectedSalesLiftPct.toFixed(2)}%) | Expected ROAS: ${opt.expectedRoas.toFixed(2)}x`
        );
      doc.moveDown(0.4);

      drawTable(
        doc,
        ['Channel', 'Initial', 'Optimized', 'Share', 'ROI', 'Marg. Ret.', 'Sat. %'],
        opt.allocations.map((a) => [
          a.label,
          fmtCompact(a.initialBudget),
          fmtCompact(a.optimizedBudget),
          `${a.sharePct.toFixed(1)}%`,
          `${a.expectedRoi.toFixed(2)}x`,
          a.optimizedMarginalReturn.toFixed(2),
          `${a.saturationPct.toFixed(1)}%`,
        ]),
        [85, 72, 76, 58, 62, 72, 70],
        ['left', 'right', 'right', 'right', 'right', 'right', 'right']
      );

      drawGroupedBarChart(
        doc,
        'Before vs After Budget Allocation',
        opt.allocations.map((a) => ({
          label: a.label,
          a: a.initialBudget,
          b: a.optimizedBudget,
        })),
        'Initial Plan',
        'Optimized Plan'
      );
    } else {
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Budget optimization has not yet been executed.');
      doc.moveDown(0.5);
    }

    drawSectionHeader(doc, '09', 'Business Recommendations & Conclusion');
    const recs: string[] = [];
    if (payload.comparison) {
      recs.push(
        `Adopt the ${payload.comparison.winner === 'hierarchical' ? 'Hierarchical Mixed-Effects' : 'Base OLS'} Model as the primary planning baseline for quarterly forecasting (Test R² = ${(payload.comparison.winner === 'hierarchical' ? payload.comparison.hierarchical.metrics.r2 : payload.comparison.base.metrics.r2).toFixed(3)}).`
      );
    }
    if (payload.optimization) {
      const top = [...payload.optimization.allocations].sort((a, b) => b.changeAmount - a.changeAmount)[0];
      const sat = [...payload.optimization.allocations].sort((a, b) => b.saturationPct - a.saturationPct)[0];
      if (top) {
        recs.push(
          `Shift incremental budget toward ${top.label} (+${fmtCurrency(top.changeAmount)}) where marginal return remains highest (${top.optimizedMarginalReturn.toFixed(2)} sales per rupee).`
        );
      }
      if (sat) {
        recs.push(
          `Monitor ${sat.label} closely as saturation approaches ${sat.saturationPct.toFixed(1)}%; reallocate excess flighting spend above its inflection point.`
        );
      }
    }
    if (payload.hierarchicalModel) {
      const strongestReg = [...payload.hierarchicalModel.randomEffects].sort(
        (a, b) => b.interceptShift - a.interceptShift
      )[0];
      if (strongestReg) {
        recs.push(
          `Customize media plans regionally rather than uniformly: ${strongestReg.region} shows the strongest baseline responsiveness and leads with ${strongestReg.strongestChannel}.`
        );
      }
    }
    recs.push(
      'Re-estimate Adstock decay, Hill saturation, and hierarchical model weights each quarter on fresh chronological observations to prevent model drift.'
    );

    recs.forEach((r, idx) => {
      doc.font('Helvetica').fontSize(9).fillColor(SLATE).text(`${idx + 1}. ${r}`, 52, doc.y + 2, {
        align: 'justify',
      });
    });

    doc.moveDown(0.8);
    doc.rect(50, doc.y, 495, 58).fill('#F8FAFC');
    doc.rect(50, doc.y, 495, 2).fill(TEAL);
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(NAVY)
      .text('Conclusion', 62, doc.y + 10);
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(SLATE)
      .text(
        'By integrating data cleaning, Adstock carryover, Hill diminishing returns, hierarchical mixed-effects regression, and constrained nonlinear optimization, this platform transforms raw regional spend records into defensible, profit-maximizing media allocations.',
        62,
        doc.y + 2,
        { width: 470, align: 'justify' }
      );

    // Subtle footer page numbers
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(pages.start + i);
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(MUTED)
        .text(
          `${payload.settings.projectTitle}  ·  Page ${i + 1} of ${pages.count}`,
          50,
          805,
          { align: 'center', width: 495, lineBreak: false }
        );
    }

    doc.end();
  });
}
