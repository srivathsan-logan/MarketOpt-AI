# MarketMix Analytics

**AI-Driven Marketing Analytics: Predictive Modeling, Regional Performance Analysis & Intelligent Budget Optimization**

An end-to-end marketing mix modeling (MMM) web application combining a React + Recharts + Tailwind CSS dashboard, an Express REST API (`server.ts`), a SQLite relational database (`data/marketing_analytics.sqlite`), a pure-TypeScript statistical modeling and constrained nonlinear optimization engine, and vector PDF report generation.

## Key Modules

1. **Overview Dashboard** — Live KPIs, weekly sales vs. marketing spend trend, channel spend mix, regional performance, model comparison snapshot, and activity log.
2. **Dataset Management** — Upload `.csv`, `.xlsx`, or `.xls` datasets, download or load a realistic 52-week synthetic dataset for **Chennai, Mumbai, Bangalore, Hyderabad, and Delhi**, audit missing values/duplicates, run configurable cleaning (region-median imputation, duplicate removal, IQR outlier capping), and inspect descriptive statistics.
3. **Exploratory Data Analysis** — Region, date range, and channel filters across weekly sales trends, stacked marketing expenditure, spend-vs-sales scatter plots, Pearson correlation heatmap, and regional marketing mix comparisons.
4. **Marketing Transformations** — Per-region and per-channel **Adstock Carryover** (`Adstock(t) = Spend(t) + Decay × Adstock(t−1)`) and **Hill Saturation** (`Hill(x) = x^α / (x^α + EC50^α)`) with interactive sliders and leak-free training-split estimation.
5. **Base Predictive Model** — Chronological train-test split, Ordinary Least Squares (OLS) Multiple Linear Regression (with Ridge stabilization), coefficients, standard errors, t-stats, p-values, VIF, feature importance, R², RMSE, MAE, MAPE, actual vs. predicted chart, and what-if sales predictor.
6. **Hierarchical Predictive Model** — Linear Mixed-Effects Model fitted via EM / Empirical Bayes shrinkage with random intercepts (and automatic random slopes when data sufficiency allows), ICC, AIC/BIC, log-likelihood convergence trace, and regional effectiveness comparison.
7. **Model Comparison** — Head-to-head comparison of Base OLS vs. Hierarchical Mixed-Effects on the identical chronological test period with automated narrative explanation.
8. **Intelligent Budget Optimization** — Constrained nonlinear optimization via multi-start projected gradient ascent with exact KKT Euclidean projection onto the bounded simplex (`Σ b_i = B`, `min_i ≤ b_i ≤ max_i`), accounting for steady-state Adstock and Hill diminishing returns. Includes Base vs. Hierarchical allocation comparison and diminishing-returns curves.
9. **PDF Report Generation** — One-click export of a multi-page vector PDF report containing executive metrics, tables, vector charts, model diagnostics, optimization recommendations, and conclusions.
10. **Settings** — Analyst/report metadata, default split ratio, default budget, SQLite table overview, and workspace reset.

## Database Schema (SQLite)

Located at `data/marketing_analytics.sqlite` (auto-created on startup with parameterized queries):

- `Users`
- `Datasets`
- `Model_Results`
- `Budget_Allocations`
- `Analysis_History`

## Running Locally (Windows / macOS / Linux)

Requires **Node.js 22+**.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Production Build

```bash
npm run build
npm start
```

### Windows PowerShell Note

No native Python or C++ compilation is required. Both the statistical modeling engine and SQLite persistence (`node:sqlite`) run directly inside Node.js 22+.
