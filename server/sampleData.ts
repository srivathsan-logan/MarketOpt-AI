import type { MarketingRow } from '../src/types';

// Deterministic pseudo-random generator (Mulberry32) so sample data is reproducible & realistic
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalRandom(rand: () => number): number {
  const u1 = Math.max(1e-7, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

interface RegionProfile {
  region: string;
  baseSales: number;
  spendScale: number;
  // Region-specific true channel sensitivities so Hierarchical LMM clearly outperforms Base OLS
  tvEffect: number;
  digitalEffect: number;
  socialEffect: number;
  promoEffect: number;
  seasonalityAmp: number;
}

const REGION_PROFILES: RegionProfile[] = [
  {
    region: 'Mumbai',
    baseSales: 960000,
    spendScale: 1.28,
    tvEffect: 740000,
    digitalEffect: 1120000,
    socialEffect: 620000,
    promoEffect: 410000,
    seasonalityAmp: 0.14,
  },
  {
    region: 'Delhi',
    baseSales: 880000,
    spendScale: 1.18,
    tvEffect: 920000,
    digitalEffect: 830000,
    socialEffect: 560000,
    promoEffect: 490000,
    seasonalityAmp: 0.16,
  },
  {
    region: 'Bangalore',
    baseSales: 790000,
    spendScale: 1.05,
    tvEffect: 460000,
    digitalEffect: 1280000,
    socialEffect: 860000,
    promoEffect: 310000,
    seasonalityAmp: 0.11,
  },
  {
    region: 'Chennai',
    baseSales: 680000,
    spendScale: 0.92,
    tvEffect: 850000,
    digitalEffect: 690000,
    socialEffect: 510000,
    promoEffect: 520000,
    seasonalityAmp: 0.12,
  },
  {
    region: 'Hyderabad',
    baseSales: 640000,
    spendScale: 0.88,
    tvEffect: 580000,
    digitalEffect: 980000,
    socialEffect: 710000,
    promoEffect: 440000,
    seasonalityAmp: 0.1,
  },
];

// Ground-truth carryover & saturation used to synthesize realistic MMM dynamics
const TRUE_DECAY = {
  tv: 0.58,
  digital: 0.34,
  social: 0.42,
  promo: 0.22,
};

const TRUE_HILL = {
  tv: { alpha: 1.45, ec50: 420000 },
  digital: { alpha: 1.65, ec50: 360000 },
  social: { alpha: 1.5, ec50: 210000 },
  promo: { alpha: 1.35, ec50: 155000 },
};

function hillFn(x: number, alpha: number, ec50: number): number {
  if (x <= 0) return 0;
  const xa = Math.pow(x, alpha);
  const ea = Math.pow(ec50, alpha);
  return xa / (xa + ea);
}

/**
 * Generates synthetic weekly marketing data for 5 Indian metro regions.
 * Default: 52 weeks × 5 regions = 260 observations (+ optional slight imperfections for cleaning demo).
 */
export function generateSyntheticDataset(options?: {
  weeks?: number;
  includeDataIssues?: boolean;
}): MarketingRow[] {
  const weeks = Math.max(24, Math.min(104, options?.weeks ?? 52));
  const includeDataIssues = options?.includeDataIssues ?? true;
  const rand = mulberry32(202612);
  const rows: MarketingRow[] = [];

  const startDate = new Date('2025-01-06T00:00:00Z');
  let idCounter = 1;

  for (const profile of REGION_PROFILES) {
    let adTv = 0;
    let adDigital = 0;
    let adSocial = 0;
    let adPromo = 0;

    for (let w = 0; w < weeks; w++) {
      const dt = new Date(startDate.getTime() + w * 7 * 24 * 60 * 60 * 1000);
      const dateStr = dt.toISOString().slice(0, 10);

      // Festive surge around Diwali / Q4 (weeks 38-46) and mild summer wave (weeks 12-18)
      const angle = (2 * Math.PI * w) / 52;
      const festiveBump = Math.exp(-Math.pow((w - 41) / 4.5, 2)) * 0.42;
      const seasonalFactor = 1 + profile.seasonalityAmp * Math.sin(angle - 0.8) + festiveBump * 0.65;

      // Spend series with natural campaign flighting & regional scaling
      const tvWave = 0.72 + 0.55 * Math.pow(Math.max(0, Math.sin(w * 0.45 + rand() * 0.4)), 1.2);
      const tvSpend = Math.round(
        Math.max(45000, (185000 * tvWave + 42000 * festiveBump * 2.2) * profile.spendScale + normalRandom(rand) * 18000)
      );

      const digitalSpend = Math.round(
        Math.max(
          55000,
          (210000 * (0.85 + 0.25 * Math.cos(w * 0.32)) + 68000 * festiveBump * 2.0) *
            profile.spendScale +
            normalRandom(rand) * 20000
        )
      );

      const socialMediaSpend = Math.round(
        Math.max(
          30000,
          (122000 * (0.8 + 0.35 * Math.sin(w * 0.58 + 1.1)) + 45000 * festiveBump * 2.0) *
            profile.spendScale +
            normalRandom(rand) * 13000
        )
      );

      const promoPulse = w % 5 === 0 || (w >= 39 && w <= 43) ? 1.55 : 0.78;
      const promotionSpend = Math.round(
        Math.max(
          20000,
          (95000 * promoPulse + 32000 * festiveBump * 1.5) * profile.spendScale +
            normalRandom(rand) * 11000
        )
      );

      // True carryover (Adstock)
      adTv = tvSpend + TRUE_DECAY.tv * adTv;
      adDigital = digitalSpend + TRUE_DECAY.digital * adDigital;
      adSocial = socialMediaSpend + TRUE_DECAY.social * adSocial;
      adPromo = promotionSpend + TRUE_DECAY.promo * adPromo;

      // True diminishing returns (Hill)
      const hTv = hillFn(adTv, TRUE_HILL.tv.alpha, TRUE_HILL.tv.ec50 * profile.spendScale);
      const hDig = hillFn(adDigital, TRUE_HILL.digital.alpha, TRUE_HILL.digital.ec50 * profile.spendScale);
      const hSoc = hillFn(adSocial, TRUE_HILL.social.alpha, TRUE_HILL.social.ec50 * profile.spendScale);
      const hPro = hillFn(adPromo, TRUE_HILL.promo.alpha, TRUE_HILL.promo.ec50 * profile.spendScale);

      const noise = normalRandom(rand) * 58000 * profile.spendScale;
      const trendLift = w * 1850 * profile.spendScale;

      const sales = Math.round(
        Math.max(
          250000,
          profile.baseSales * seasonalFactor +
            trendLift +
            profile.tvEffect * hTv +
            profile.digitalEffect * hDig +
            profile.socialEffect * hSoc +
            profile.promoEffect * hPro +
            noise
        )
      );

      rows.push({
        id: idCounter++,
        date: dateStr,
        weekIndex: w + 1,
        region: profile.region,
        tvSpend,
        digitalSpend,
        socialMediaSpend,
        promotionSpend,
        sales,
      });
    }
  }

  if (includeDataIssues) {
    // Inject a realistic small handful of missing cells and duplicates so Module 2 (cleaning) is demonstrable
    const missingTargets: Array<{ idx: number; key: keyof MarketingRow }> = [
      { idx: 11, key: 'tvSpend' },
      { idx: 64, key: 'digitalSpend' },
      { idx: 118, key: 'socialMediaSpend' },
      { idx: 173, key: 'promotionSpend' },
      { idx: 229, key: 'tvSpend' },
      { idx: 42, key: 'sales' },
    ];
    for (const target of missingTargets) {
      if (rows[target.idx]) {
        (rows[target.idx] as unknown as Record<string, unknown>)[target.key] = null;
      }
    }

    // Add 3 exact duplicate observations
    const dupIndices = [25, 108, 196];
    for (const idx of dupIndices) {
      if (rows[idx]) {
        rows.push({ ...rows[idx], id: idCounter++ });
      }
    }
  }

  // Sort chronologically by date then region
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.region.localeCompare(b.region));
  return rows.map((r, i) => ({ ...r, id: i + 1 }));
}

export function rowsToCsv(rows: MarketingRow[]): string {
  const header = [
    'Date',
    'Region',
    'TV Spend',
    'Digital Spend',
    'Social Media Spend',
    'Promotion Spend',
    'Sales',
  ].join(',');
  const lines = rows.map((r) =>
    [
      r.date,
      r.region,
      r.tvSpend ?? '',
      r.digitalSpend ?? '',
      r.socialMediaSpend ?? '',
      r.promotionSpend ?? '',
      r.sales ?? '',
    ].join(',')
  );
  return [header, ...lines].join('\n');
}
