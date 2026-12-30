import { TECH_SHIFTS } from '../data/reference/techShifts';
import type {
  BreakingPointScenario,
  CountryProbabilisticImpact,
  CountryProfile,
  DataConfidenceProfile,
  DistributionSummary,
  GlobalSimulationResult,
  LivePriorSignal,
  MonteCarloOptions,
  ProbabilisticSimulationResult,
  ReflexivePolicyEvent,
  SimulationConfig,
  SimulationPerturbation,
  TimelineFanPoint,
  TradeCorridor,
  UncertaintyDriverContribution,
  UncertaintyRegime,
  WorldEconomyDataset,
} from '../types/economy';
import { EMPTY_SIMULATION, hasActiveShock, runSimulation } from './simulator';

export const DEFAULT_MC_OPTIONS: MonteCarloOptions = {
  iterations: 220,
  uncertaintyRegime: 'standard',
  enableReflexiveFeedback: true,
};

const SPECULATIVE_TECH_IDS = new Set(
  TECH_SHIFTS.filter((s) => s.domain === 'conspiracy').map((s) => s.id)
);
const FRONTIER_TECH_IDS = new Set(
  TECH_SHIFTS.filter(
    (s) =>
      s.domain === 'ai' ||
      s.domain === 'power' ||
      s.domain === 'bio' ||
      s.domain === 'robotics' ||
      s.domain === 'materials' ||
      s.domain === 'space'
  ).map((s) => s.id)
);

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Deterministic fast PRNG (Mulberry32) so identical configs yield reproducible ensembles. */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashConfigSeed(config: SimulationConfig, opts: MonteCarloOptions): number {
  const str = JSON.stringify({
    cp: config.chokepointShocks,
    res: config.resourceShocks,
    tech: config.techShifts,
    cs: config.countryShocks,
    ce: config.customEvents,
    d: config.durationMonths,
    r: opts.uncertaintyRegime,
    rf: opts.enableReflexiveFeedback,
    n: opts.iterations,
  });
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (opts.seed ?? h) >>> 0;
}

/** Acklam inverse normal CDF approximation for stratified Latin Hypercube quantiles. */
function inverseNormalCdf(p: number): number {
  const pp = clamp(p, 1e-6, 1 - 1e-6);
  const a1 = -3.969683028665376e1;
  const a2 = 2.209460984245205e2;
  const a3 = -2.759285104469687e2;
  const a4 = 1.38357751867269e2;
  const a5 = -3.066479806614716e1;
  const a6 = 2.506628277459239;

  const b1 = -5.447609879822406e1;
  const b2 = 1.615858368580409e2;
  const b3 = -1.556989798598866e2;
  const b4 = 6.680131188771972e1;
  const b5 = -1.328068155288572e1;

  const c1 = -7.784894002430293e-3;
  const c2 = -3.223964580411365e-1;
  const c3 = -2.400758277161838;
  const c4 = -2.549732539343734;
  const c5 = 4.374664141464968;
  const c6 = 2.938163982698783;

  const d1 = 7.784695709041462e-3;
  const d2 = 3.224671290700398e-1;
  const d3 = 2.445134137142996;
  const d4 = 3.754408661907416;

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (pp < pLow) {
    const q = Math.sqrt(-2 * Math.log(pp));
    return (
      (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
      ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
    );
  }
  if (pp <= pHigh) {
    const q = pp - 0.5;
    const r = q * q;
    return (
      ((((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q) /
      (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - pp));
  return -(
    (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
    ((((d1 * q + d2) * q + d3) * q + d4) * q + 1)
  );
}

function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Generates a shuffled Latin Hypercube array of standard normal draws. */
function buildStratifiedNormals(n: number, rng: () => number): number[] {
  const arr: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const u = (i + rng()) / n;
    arr[i] = inverseNormalCdf(u);
  }
  // Fisher-Yates shuffle
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/** Transforms a standard normal draw into a Student-t–like heavy-tailed draw for fat-tail regimes. */
function applyTailHeaviness(z: number, regime: UncertaintyRegime, rng: () => number): number {
  if (regime === 'tight') return clamp(z * 0.62, -2.4, 2.4);
  if (regime === 'standard') {
    // Mild kurtosis via chi-square(df=9) scaling
    let chi2 = 0;
    for (let k = 0; k < 9; k++) {
      const g = sampleStandardNormal(rng);
      chi2 += g * g;
    }
    const scale = Math.sqrt(9 / Math.max(1.5, chi2));
    return clamp(z * scale, -3.4, 3.4);
  }
  // Fat-tail regime: heavy kurtosis via chi-square(df=4) scaling
  let chi2 = 0;
  for (let k = 0; k < 4; k++) {
    const g = sampleStandardNormal(rng);
    chi2 += g * g;
  }
  const scale = Math.sqrt(4 / Math.max(0.65, chi2));
  return clamp(z * 1.28 * scale, -4.6, 4.6);
}

function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const idx = clamp(q, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

/**
 * Summarizes an empirical array of Monte Carlo samples into quantiles, mean, stdDev, and CVaR.
 * @param worstIsLow true for GDP & stability (tail risk = worst 10% lowest values); false for CPI & stress (worst 10% highest).
 */
export function summarizeDistribution(
  samples: number[],
  worstIsLow = true,
  decimals = 2
): DistributionSummary {
  const n = samples.length;
  if (n === 0) {
    return { mean: 0, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, cvar10: 0, stdDev: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += sorted[i];
  const mean = sum / n;

  let varSum = 0;
  for (let i = 0; i < n; i++) {
    const d = sorted[i] - mean;
    varSum += d * d;
  }
  const stdDev = Math.sqrt(varSum / n);

  const tailCount = Math.max(1, Math.floor(n * 0.1));
  let tailSum = 0;
  if (worstIsLow) {
    for (let i = 0; i < tailCount; i++) tailSum += sorted[i];
  } else {
    for (let i = n - tailCount; i < n; i++) tailSum += sorted[i];
  }
  const cvar10 = tailSum / tailCount;

  const r = (x: number) => Number(x.toFixed(decimals));
  return {
    mean: r(mean),
    p10: r(quantileSorted(sorted, 0.1)),
    p25: r(quantileSorted(sorted, 0.25)),
    p50: r(quantileSorted(sorted, 0.5)),
    p75: r(quantileSorted(sorted, 0.75)),
    p90: r(quantileSorted(sorted, 0.9)),
    cvar10: r(cvar10),
    stdDev: r(stdDev),
  };
}

/**
 * Computes an explicit epistemic Data Confidence Profile for any country based on:
 * - Completeness of 10 core World Bank / IMF macro & trade indicators
 * - Freshness of GDP reporting year
 * - Share of modeled vs. directly reported UN Comtrade trade corridors
 */
export function computeCountryDataConfidence(
  country: CountryProfile,
  corridors: TradeCorridor[]
): DataConfidenceProfile {
  const m = country.metrics;
  const checks: [string, number | null][] = [
    ['GDP', m.gdpUsd],
    ['Real growth', m.gdpGrowthPct],
    ['CPI inflation', m.inflationPct],
    ['Public debt', m.debtToGdpPct],
    ['Current account', m.currentAccountPctGdp],
    ['FX reserves', country.importCoverMonths],
    ['Fuel imports', m.fuelImportsPct],
    ['Food imports', m.foodImportsPct],
    ['Manufacturing share', m.manufacturingPctGdp],
    ['R&D intensity', m.rdExpenditurePctGdp],
  ];

  const missingNames: string[] = [];
  for (const [label, val] of checks) {
    if (val === null || !Number.isFinite(val)) {
      missingNames.push(label);
    }
  }

  const totalCoreIndicators = checks.length;
  const missingCoreIndicators = missingNames.length;
  const completenessRatio = (totalCoreIndicators - missingCoreIndicators) / totalCoreIndicators;

  const linked = corridors.filter(
    (c) => c.fromIso3 === country.iso3 || c.toIso3 === country.iso3
  );
  const modeledCount = linked.filter((c) => c.dataSource === 'comtrade_modeled').length;
  const modeledCorridorShare = linked.length > 0 ? modeledCount / linked.length : 0.45;

  const gdpYear = m.gdpYear;
  const stalePenalty = gdpYear !== null && gdpYear < 2022 ? (2022 - gdpYear) * 4 : 0;
  const modeledPenalty = modeledCorridorShare * 10;
  const rawScore = completenessRatio * 96 + 4 - stalePenalty - modeledPenalty;
  const score = Math.round(clamp(rawScore, 22, 99));

  const label: DataConfidenceProfile['label'] =
    score >= 80 ? 'High' : score >= 58 ? 'Moderate' : 'Low';

  const note =
    missingNames.length === 0
      ? `All ${totalCoreIndicators} core WB/IMF macro indicators reported${gdpYear ? ` (${gdpYear})` : ''}.`
      : `${missingNames.length}/${totalCoreIndicators} core metrics unreported (${missingNames.slice(0, 3).join(', ')}${missingNames.length > 3 ? '…' : ''}), widening epistemic bands.`;

  return {
    score,
    label,
    missingCoreIndicators,
    totalCoreIndicators,
    missingNames,
    modeledCorridorShare: Number(modeledCorridorShare.toFixed(2)),
    gdpYear,
    note,
  };
}

/** Classifies active simulation drivers by epistemic predictability tier. */
export function classifyEpistemicTier(config: SimulationConfig): {
  tier: 'grounded' | 'frontier' | 'speculative';
  severitySpreadMultiplier: number;
  note: string;
} {
  const activeTechIds = Object.entries(config.techShifts ?? {})
    .filter(([, v]) => v > 0)
    .map(([id]) => id);

  const activeCustomEvents = (config.customEvents ?? []).filter((e) => e.severity > 0);
  const maxCustomNovelty = activeCustomEvents.reduce(
    (max, e) => Math.max(max, e.epistemicNovelty ?? 0),
    0
  );

  const hasSpeculative = activeTechIds.some((id) => SPECULATIVE_TECH_IDS.has(id));
  const hasFrontier = activeTechIds.some((id) => FRONTIER_TECH_IDS.has(id));
  const hasCustom = activeCustomEvents.length > 0;
  const horizonNote =
    config.durationMonths >= 14
      ? `At ${config.durationMonths} months, structural adaptation and policy feedback widen the forecast cone substantially.`
      : config.durationMonths >= 6
        ? `At ${config.durationMonths} months, buffer exhaustion and 2nd/3rd-order trade cascades dominate spread.`
        : `Over ${config.durationMonths} months, physical freight and spot repricing dominate with tighter short-term bounds.`;

  if (hasSpeculative || maxCustomNovelty >= 0.62) {
    return {
      tier: 'speculative',
      severitySpreadMultiplier: maxCustomNovelty >= 0.62 ? 1.48 : 1.55,
      note:
        maxCustomNovelty >= 0.62
          ? `Novel What-If force (${Math.round((1 - maxCustomNovelty) * 100)}% catalog match) lacks empirical precedent—wide epistemic intervals apply. ${horizonNote}`
          : `Speculative / wildcard forces lack empirical precedent—wide fat-tail intervals apply. ${horizonNote}`,
    };
  }
  if (hasFrontier || hasCustom) {
    return {
      tier: 'frontier',
      severitySpreadMultiplier: 1.25,
      note: `Frontier paradigm transitions carry high adoption-speed and regime-shift uncertainty. ${horizonNote}`,
    };
  }
  return {
    tier: 'grounded',
    severitySpreadMultiplier: 1.0,
    note: `Grounded in historical maritime, energy, and commodity elasticities. ${horizonNote}`,
  };
}

function squaredCorrelation(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 4) return 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;

  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    cov += dx * dy;
    vx += dx * dx;
    vy += dy * dy;
  }
  if (vx <= 1e-12 || vy <= 1e-12) return 0;
  const r = cov / Math.sqrt(vx * vy);
  return r * r;
}

function buildVarianceAttribution(
  factors: {
    id: string;
    label: string;
    category: UncertaintyDriverContribution['category'];
    values: number[];
    floorWeight?: number;
  }[],
  outcomes: number[]
): UncertaintyDriverContribution[] {
  const raw = factors.map((f) => ({
    id: f.id,
    label: f.label,
    category: f.category,
    score: squaredCorrelation(f.values, outcomes) + (f.floorWeight ?? 0),
  }));
  const total = raw.reduce((acc, x) => acc + x.score, 0);
  if (total <= 1e-9) {
    return raw.slice(0, 4).map((x, idx) => ({
      id: x.id,
      label: x.label,
      category: x.category,
      sharePct: idx === 0 ? 40 : idx === 1 ? 25 : idx === 2 ? 20 : 15,
    }));
  }
  const normalized = raw
    .map((x) => ({
      id: x.id,
      label: x.label,
      category: x.category,
      sharePct: Math.round((x.score / total) * 100),
    }))
    .sort((a, b) => b.sharePct - a.sharePct);

  // Ensure displayed shares sum neatly to 100
  const top = normalized.slice(0, 5);
  const sumTop = top.reduce((acc, x) => acc + x.sharePct, 0);
  if (top.length > 0 && sumTop !== 100) {
    top[0].sharePct = Math.max(1, top[0].sharePct + (100 - sumTop));
  }
  return top;
}

/**
 * Samples a single perturbed SimulationConfig + SimulationPerturbation for one Monte Carlo draw,
 * preserving correlations across co-moving shocks and enforcing reflexive policy feedback.
 */
function sampleDrawInputs(
  baseConfig: SimulationConfig,
  regime: UncertaintyRegime,
  enableReflexive: boolean,
  epistemicMult: number,
  commonZ: number,
  durationZ: number,
  elasticityZ: number,
  reflexiveZ: number,
  drawIndex: number,
  rng: () => number
): {
  config: SimulationConfig;
  perturbation: SimulationPerturbation;
  reflexiveFlags: {
    anticipatory: boolean;
    cbTightening: boolean;
    exportCurbs: boolean;
    sprRelease: boolean;
  };
} {
  const baseCv = (regime === 'tight' ? 0.14 : regime === 'fat_tail' ? 0.34 : 0.23) * epistemicMult;
  const corrRho = regime === 'fat_tail' ? 0.72 : regime === 'standard' ? 0.62 : 0.52;
  const indepScale = Math.sqrt(Math.max(0, 1 - corrRho * corrRho));

  const perturbSeverity = (val: number, driverVolatility = 1.0): number => {
    if (val <= 0) return 0;
    const zDriver =
      corrRho * commonZ + indepScale * applyTailHeaviness(sampleStandardNormal(rng), regime, rng);
    const mult = clamp(1 + zDriver * baseCv * driverVolatility, 0.22, 1.85);
    return Math.round(clamp(val * mult, 5, 100));
  };

  const chokepointShocks: Record<string, number> = {};
  for (const [k, v] of Object.entries(baseConfig.chokepointShocks)) {
    if (v > 0) chokepointShocks[k] = perturbSeverity(v, 0.95);
  }

  const resourceShocks: Record<string, number> = {};
  for (const [k, v] of Object.entries(baseConfig.resourceShocks)) {
    if (v > 0) resourceShocks[k] = perturbSeverity(v, 1.0);
  }

  const techShifts: Record<string, number> = {};
  for (const [k, v] of Object.entries(baseConfig.techShifts ?? {})) {
    if (v > 0) {
      const vol = SPECULATIVE_TECH_IDS.has(k) ? 1.35 : FRONTIER_TECH_IDS.has(k) ? 1.15 : 1.0;
      techShifts[k] = perturbSeverity(v, vol);
    }
  }

  const countryShocks = baseConfig.countryShocks.map((cs) => ({
    ...cs,
    severity: cs.severity > 0 ? perturbSeverity(cs.severity, 1.0) : 0,
  }));

  const customEvents = (baseConfig.customEvents ?? []).map((ev) => ({
    ...ev,
    severity: ev.severity > 0 ? perturbSeverity(ev.severity, 1.15) : 0,
  }));

  // Asymmetric duration sampling (real geopolitical/supply crises exhibit right-tail duration skew)
  const durSigma = regime === 'tight' ? 0.22 : regime === 'fat_tail' ? 0.52 : 0.36;
  const durationMult = clamp(Math.exp(durationZ * durSigma + 0.04 * durSigma), 0.35, 2.4);
  const sampledDuration = Math.round(clamp(baseConfig.durationMonths * durationMult, 1, 24));

  // Structural parameter / elasticity perturbations
  const paramSigma = regime === 'tight' ? 0.1 : regime === 'fat_tail' ? 0.26 : 0.17;
  const e1 = elasticityZ;
  const e2 = sampleStandardNormal(rng);
  const e3 = sampleStandardNormal(rng);

  const hasChokepoint = Object.values(chokepointShocks).some((v) => v >= 20);
  const hasFoodOrFert =
    (resourceShocks.staple_grains ?? 0) >= 20 ||
    (resourceShocks.fertilizers ?? 0) >= 20 ||
    (chokepointShocks.bosporus ?? 0) >= 35;
  const hasEnergyShock =
    (chokepointShocks.hormuz ?? 0) >= 25 ||
    (resourceShocks.crude_oil ?? 0) >= 20 ||
    (resourceShocks.natural_gas ?? 0) >= 20;

  let anticipatoryRiskPremium = 0;
  let centralBankTightening = 0;
  let exportCurbContagion = 0;
  let strategicReserveCushion = 0;

  const reflexiveFlags = {
    anticipatory: false,
    cbTightening: false,
    exportCurbs: false,
    sprRelease: false,
  };

  if (enableReflexive) {
    // 1. Anticipatory war-risk & freight insurance surge (observer effect)
    if (hasChokepoint && reflexiveZ > -0.65) {
      anticipatoryRiskPremium = clamp(0.35 + (reflexiveZ + 0.65) * 0.35, 0.15, 1.0);
      reflexiveFlags.anticipatory = true;
    }
    // 2. Central bank monetary tightening response under inflationary stress
    if (reflexiveZ > -0.45) {
      centralBankTightening = clamp(0.3 + (reflexiveZ + 0.45) * 0.38, 0.15, 1.0);
      reflexiveFlags.cbTightening = true;
    }
    // 3. Retaliatory food/fertilizer export bans
    if (hasFoodOrFert && reflexiveZ > 0.05) {
      exportCurbContagion = clamp(0.3 + reflexiveZ * 0.42, 0.15, 1.0);
      reflexiveFlags.exportCurbs = true;
    }
    // 4. Strategic Petroleum Reserve / emergency stockpile release (strongest on shorter horizons)
    if ((hasEnergyShock || hasFoodOrFert) && sampledDuration <= 10 && reflexiveZ < 0.75) {
      strategicReserveCushion = clamp(0.85 - sampledDuration * 0.06, 0.2, 0.85);
      reflexiveFlags.sprRelease = true;
    }
  }

  const perturbation: SimulationPerturbation = {
    synergyDamperScale: clamp(1 + e1 * paramSigma, 0.6, 1.45),
    durationSensitivityScale: clamp(1 + (0.65 * e1 + 0.35 * e2) * paramSigma, 0.65, 1.45),
    spilloverScale: clamp(1 + (0.7 * e1 + 0.3 * e3) * (paramSigma * 1.2), 0.5, 1.7),
    fragilityScale: clamp(1 + e2 * (paramSigma * 1.25), 0.55, 1.75),
    inflationPassThroughScale: clamp(1 + (0.6 * e1 + 0.4 * e3) * (paramSigma * 1.1), 0.65, 1.55),
    techAdoptionScale: clamp(1 + e3 * (paramSigma * 1.15), 0.6, 1.55),
    epistemicNoiseSeed: ((drawIndex + 1) * 2654435761) >>> 0,
    epistemicNoiseScale: regime === 'tight' ? 0.55 : regime === 'fat_tail' ? 1.25 : 0.9,
    reflexive: enableReflexive
      ? {
          anticipatoryRiskPremium,
          centralBankTightening,
          exportCurbContagion,
          strategicReserveCushion,
        }
      : undefined,
  };

  return {
    config: {
      chokepointShocks,
      resourceShocks,
      techShifts,
      countryShocks,
      customEvents,
      durationMonths: sampledDuration,
      activePresetId: baseConfig.activePresetId,
    },
    perturbation,
    reflexiveFlags,
  };
}

/**
 * Computes probabilistic Monte Carlo risk distributions, temporal uncertainty fan cones,
 * country epistemic confidence profiles, variance attribution, and reflexive policy trigger rates.
 */
export function runProbabilisticSimulation(
  dataset: WorldEconomyDataset,
  baseConfig: SimulationConfig,
  options: Partial<MonteCarloOptions> = {}
): ProbabilisticSimulationResult {
  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const opts: MonteCarloOptions = {
    iterations: clamp(Math.round(options.iterations ?? DEFAULT_MC_OPTIONS.iterations), 40, 1000),
    uncertaintyRegime: options.uncertaintyRegime ?? DEFAULT_MC_OPTIONS.uncertaintyRegime,
    enableReflexiveFeedback:
      options.enableReflexiveFeedback ?? DEFAULT_MC_OPTIONS.enableReflexiveFeedback,
    seed: options.seed,
  };

  const active = hasActiveShock(baseConfig);
  const epistemic = classifyEpistemicTier(baseConfig);

  // Precompute data confidence profiles for all countries
  const confidenceByIso3 = new Map<string, DataConfidenceProfile>();
  for (const c of dataset.countries) {
    confidenceByIso3.set(c.iso3, computeCountryDataConfidence(c, dataset.corridors));
  }

  // Fast neutral return when no simulation shock is active
  if (!active) {
    const emptyDist = summarizeDistribution([0], true, 2);
    const countryRisk: Record<string, CountryProbabilisticImpact> = {};
    for (const c of dataset.countries) {
      const conf = confidenceByIso3.get(c.iso3)!;
      countryRisk[c.iso3] = {
        iso3: c.iso3,
        gdp: emptyDist,
        inflation: emptyDist,
        stability: summarizeDistribution([c.stabilityScore], true, 0),
        probSevereStress: c.stabilityScore < 35 ? 100 : 0,
        probImportCoverBreach:
          c.importCoverMonths !== null && c.importCoverMonths < 3.5 ? 100 : 0,
        probRecessionHit: 0,
        probBoom: 0,
        gdpSpreadWidth: 0,
        confidence: conf,
        topUncertaintyDrivers: [],
      };
    }
    const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      iterations: 0,
      uncertaintyRegime: opts.uncertaintyRegime,
      enableReflexiveFeedback: opts.enableReflexiveFeedback,
      computeMs: Math.max(1, Math.round(endMs - startMs)),
      isLivePriorMode: false,
      livePriorSignals: [],
      worldGdp: emptyDist,
      worldInflation: emptyDist,
      tradeAtRiskBillionUsd: emptyDist,
      severeStressCountries: emptyDist,
      probGlobalRecession: 0,
      probGlobalStagflation: 0,
      probGlobalExpansion: 0,
      epistemicTier: 'grounded',
      epistemicHorizonNote: 'Baseline equilibrium — activate a scenario or Live Market Odds to sample probabilistic paths.',
      timelineFan: [1, 2, 3, 6, 9, 12, 18, 24].map((month) => ({
        month,
        p10: 0,
        p25: 0,
        p50: 0,
        p75: 0,
        p90: 0,
        cpiP10: 0,
        cpiP50: 0,
        cpiP90: 0,
        uncertaintyRadius: 0,
        phaseLabel: 'Baseline Equilibrium',
      })),
      countryRisk,
      topTailRiskCountries: [],
      widestUncertaintyCountries: [],
      uncertaintyDrivers: [],
      reflexiveEvents: [],
    };
  }

  const N = opts.iterations;
  const rng = createRng(hashConfigSeed(baseConfig, opts));

  // Latin Hypercube stratified primary axes for crisp, low-jitter convergence
  const commonNormals = buildStratifiedNormals(N, rng);
  const durationNormals = buildStratifiedNormals(N, rng);
  const elasticityNormals = buildStratifiedNormals(N, rng);
  const reflexiveNormals = buildStratifiedNormals(N, rng);

  const worldGdpSamples: number[] = new Array(N);
  const worldCpiSamples: number[] = new Array(N);
  const tradeRiskSamples: number[] = new Array(N);
  const severeCountSamples: number[] = new Array(N);

  const factorSeverity: number[] = new Array(N);
  const factorDuration: number[] = new Array(N);
  const factorElasticity: number[] = new Array(N);
  const factorReflexive: number[] = new Array(N);
  const factorDataNoise: number[] = new Array(N);

  const isoList = dataset.countries.map((c) => c.iso3);
  const countryGdpMap = new Map<string, number[]>();
  const countryCpiMap = new Map<string, number[]>();
  const countryStabMap = new Map<string, number[]>();
  const countrySevereHits = new Map<string, number>();
  const countryCoverBreaches = new Map<string, number>();
  const countryRecessionHits = new Map<string, number>();
  const countryBoomHits = new Map<string, number>();

  for (const iso of isoList) {
    countryGdpMap.set(iso, new Array(N));
    countryCpiMap.set(iso, new Array(N));
    countryStabMap.set(iso, new Array(N));
    countrySevereHits.set(iso, 0);
    countryCoverBreaches.set(iso, 0);
    countryRecessionHits.set(iso, 0);
    countryBoomHits.set(iso, 0);
  }

  const milestones = [1, 2, 3, 6, 9, 12, 18, 24];
  const timelineGdpByIdx: number[][] = milestones.map(() => new Array(N));
  const timelineCpiByIdx: number[][] = milestones.map(() => new Array(N));
  let referenceTimeline: GlobalSimulationResult['timelineProjection'] = [];

  let globalRecessionCount = 0;
  let globalStagflationCount = 0;
  let globalExpansionCount = 0;

  let triggerAnticipatory = 0;
  let triggerCbTightening = 0;
  let triggerExportCurbs = 0;
  let triggerSprRelease = 0;

  for (let i = 0; i < N; i++) {
    const commonZ = applyTailHeaviness(commonNormals[i], opts.uncertaintyRegime, rng);
    const durZ = applyTailHeaviness(durationNormals[i], opts.uncertaintyRegime, rng);
    const elasZ = elasticityNormals[i];
    const refZ = reflexiveNormals[i];

    const draw = sampleDrawInputs(
      baseConfig,
      opts.uncertaintyRegime,
      opts.enableReflexiveFeedback,
      epistemic.severitySpreadMultiplier,
      commonZ,
      durZ,
      elasZ,
      refZ,
      i,
      rng
    );

    const res = runSimulation(dataset, draw.config, draw.perturbation);
    if (i === 0) referenceTimeline = res.timelineProjection;

    worldGdpSamples[i] = res.worldGdpDeltaPct;
    worldCpiSamples[i] = res.globalInflationSpikePct;
    tradeRiskSamples[i] = res.globalTradeAtRiskBillionUsd;
    severeCountSamples[i] = res.countriesInSevereStress;

    factorSeverity[i] = commonZ;
    factorDuration[i] = draw.config.durationMonths;
    factorElasticity[i] = elasZ;
    factorReflexive[i] = refZ;
    factorDataNoise[i] = sampleStandardNormal(rng);

    if (res.worldGdpDeltaPct <= -1.0) globalRecessionCount++;
    if (res.worldGdpDeltaPct <= -0.5 && res.globalInflationSpikePct >= 1.5) globalStagflationCount++;
    if (res.worldGdpDeltaPct >= 0.5) globalExpansionCount++;

    if (draw.reflexiveFlags.anticipatory) triggerAnticipatory++;
    if (draw.reflexiveFlags.cbTightening && res.globalInflationSpikePct >= 1.4) {
      triggerCbTightening++;
    }
    if (draw.reflexiveFlags.exportCurbs) triggerExportCurbs++;
    if (draw.reflexiveFlags.sprRelease) triggerSprRelease++;

    // Record timeline fan with explicit temporal uncertainty growth envelope (Uncertainty Principle)
    for (let mIdx = 0; mIdx < milestones.length; mIdx++) {
      const pt = res.timelineProjection[mIdx];
      const month = milestones[mIdx];
      // Uncertainty widens over horizon: ΔImpact * ΔHorizon irreducible dispersion
      const horizonGrowth = Math.sqrt(month / Math.max(1, baseConfig.durationMonths));
      const basePtGdp = pt ? pt.worldGdpDeltaPct : res.worldGdpDeltaPct;
      const basePtCpi = pt ? pt.globalInflationSpikePct : res.globalInflationSpikePct;
      const horizonNoise =
        (month > baseConfig.durationMonths ? 0.16 * (horizonGrowth - 1) : 0) *
        Math.max(0.8, Math.abs(basePtGdp)) *
        (0.55 * commonZ + 0.45 * durZ);
      timelineGdpByIdx[mIdx][i] = clamp(basePtGdp + horizonNoise, -26, 14);
      timelineCpiByIdx[mIdx][i] = clamp(basePtCpi + Math.abs(horizonNoise) * 0.35 * Math.sign(basePtCpi || 1), -5, 30);
    }

    for (const iso of isoList) {
      const imp = res.countryImpacts[iso];
      if (!imp) continue;
      countryGdpMap.get(iso)![i] = imp.gdpDeltaPct;
      countryCpiMap.get(iso)![i] = imp.inflationDeltaPct;
      countryStabMap.get(iso)![i] = imp.postShockStability;

      if (imp.stressLevel === 'severe' || imp.stressLevel === 'critical') {
        countrySevereHits.set(iso, (countrySevereHits.get(iso) ?? 0) + 1);
      }
      if (imp.postShockImportCoverMonths !== null && imp.postShockImportCoverMonths < 3.5) {
        countryCoverBreaches.set(iso, (countryCoverBreaches.get(iso) ?? 0) + 1);
      }
      if (imp.gdpDeltaPct <= -2.0) {
        countryRecessionHits.set(iso, (countryRecessionHits.get(iso) ?? 0) + 1);
      }
      if (imp.gdpDeltaPct >= 2.0) {
        countryBoomHits.set(iso, (countryBoomHits.get(iso) ?? 0) + 1);
      }
    }
  }

  const worldGdp = summarizeDistribution(worldGdpSamples, true, 2);
  const worldInflation = summarizeDistribution(worldCpiSamples, false, 2);
  const tradeAtRiskBillionUsd = summarizeDistribution(tradeRiskSamples, false, 0);
  const severeStressCountries = summarizeDistribution(severeCountSamples, false, 0);

  const timelineFan: TimelineFanPoint[] = milestones.map((month, idx) => {
    const gSum = summarizeDistribution(timelineGdpByIdx[idx], true, 2);
    const cSum = summarizeDistribution(timelineCpiByIdx[idx], false, 2);
    return {
      month,
      p10: gSum.p10,
      p25: gSum.p25,
      p50: gSum.p50,
      p75: gSum.p75,
      p90: gSum.p90,
      cpiP10: cSum.p10,
      cpiP50: cSum.p50,
      cpiP90: cSum.p90,
      uncertaintyRadius: Number(((gSum.p90 - gSum.p10) / 2).toFixed(2)),
      phaseLabel: referenceTimeline[idx]?.phaseLabel ?? 'Projection',
    };
  });

  const globalFactors = [
    {
      id: 'severity',
      label: 'Shock Severity & Escalation',
      category: 'severity' as const,
      values: factorSeverity,
      floorWeight: 0.04,
    },
    {
      id: 'duration',
      label: 'Crisis Duration & Buffer Burn',
      category: 'duration' as const,
      values: factorDuration,
      floorWeight: 0.03,
    },
    {
      id: 'elasticity',
      label: 'Supply Elasticities & Spillovers',
      category: 'elasticity' as const,
      values: factorElasticity,
      floorWeight: 0.025,
    },
    ...(opts.enableReflexiveFeedback
      ? [
          {
            id: 'reflexive',
            label: 'Policy & Market Reflexivity',
            category: 'reflexive' as const,
            values: factorReflexive,
            floorWeight: 0.02,
          },
        ]
      : []),
  ];

  const uncertaintyDrivers = buildVarianceAttribution(globalFactors, worldGdpSamples);

  const countryRisk: Record<string, CountryProbabilisticImpact> = {};
  const countryByIso3 = new Map(dataset.countries.map((c) => [c.iso3, c]));

  for (const iso of isoList) {
    const gdpArr = countryGdpMap.get(iso)!;
    const cpiArr = countryCpiMap.get(iso)!;
    const stabArr = countryStabMap.get(iso)!;
    const gdpSum = summarizeDistribution(gdpArr, true, 2);
    const cpiSum = summarizeDistribution(cpiArr, false, 2);
    const stabSum = summarizeDistribution(stabArr, true, 0);
    const conf = confidenceByIso3.get(iso)!;

    const cDrivers = buildVarianceAttribution(
      [
        ...globalFactors,
        ...(conf.missingCoreIndicators > 0
          ? [
              {
                id: 'data_gaps',
                label: `Unreported Data (${conf.missingCoreIndicators} metrics)`,
                category: 'data_gaps' as const,
                values: factorDataNoise,
                floorWeight: conf.missingCoreIndicators * 0.035,
              },
            ]
          : []),
      ],
      gdpArr
    ).slice(0, 3);

    countryRisk[iso] = {
      iso3: iso,
      gdp: gdpSum,
      inflation: cpiSum,
      stability: stabSum,
      probSevereStress: Math.round(((countrySevereHits.get(iso) ?? 0) / N) * 100),
      probImportCoverBreach: Math.round(((countryCoverBreaches.get(iso) ?? 0) / N) * 100),
      probRecessionHit: Math.round(((countryRecessionHits.get(iso) ?? 0) / N) * 100),
      probBoom: Math.round(((countryBoomHits.get(iso) ?? 0) / N) * 100),
      gdpSpreadWidth: Number(Math.max(0, gdpSum.p90 - gdpSum.p10).toFixed(2)),
      confidence: conf,
      topUncertaintyDrivers: cDrivers,
    };
  }

  const majorRisks = Object.values(countryRisk).filter((r) => {
    const c = countryByIso3.get(r.iso3);
    return c && (c.metrics.gdpUsd ?? 0) >= 20e9;
  });

  const topTailRiskCountries = [...majorRisks]
    .sort((a, b) => a.gdp.cvar10 - b.gdp.cvar10)
    .slice(0, 10);

  const widestUncertaintyCountries = [...majorRisks]
    .sort((a, b) => b.gdpSpreadWidth - a.gdpSpreadWidth)
    .slice(0, 10);

  const reflexiveEvents: ReflexivePolicyEvent[] = [];
  if (opts.enableReflexiveFeedback) {
    if (triggerAnticipatory > 0) {
      reflexiveEvents.push({
        id: 'anticipatory_war_risk',
        label: 'Anticipatory War-Risk & Freight Surcharge',
        triggerRatePct: Math.round((triggerAnticipatory / N) * 100),
        effectSummary: 'Preemptive tanker insurance spikes amplify short-term import cost & CPI.',
        polarity: 'amplifier',
      });
    }
    if (triggerCbTightening > 0) {
      reflexiveEvents.push({
        id: 'cb_tightening',
        label: 'Central Bank Rate-Hike Response',
        triggerRatePct: Math.round((triggerCbTightening / N) * 100),
        effectSummary: 'Higher policy rates cool runaway inflation but deepen debt-sensitive GDP drag.',
        polarity: 'mixed',
      });
    }
    if (triggerExportCurbs > 0) {
      reflexiveEvents.push({
        id: 'export_curbs',
        label: 'Retaliatory Food / Fertilizer Export Curbs',
        triggerRatePct: Math.round((triggerExportCurbs / N) * 100),
        effectSummary: 'Hoarding restrictions worsen price shocks for import-dependent food buyers.',
        polarity: 'amplifier',
      });
    }
    if (triggerSprRelease > 0) {
      reflexiveEvents.push({
        id: 'spr_cushion',
        label: 'Strategic Reserve & Reroute Cushion',
        triggerRatePct: Math.round((triggerSprRelease / N) * 100),
        effectSummary: 'Stockpile releases soften early months before depleting on longer crises.',
        polarity: 'dampener',
      });
    }
  }

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    iterations: N,
    uncertaintyRegime: opts.uncertaintyRegime,
    enableReflexiveFeedback: opts.enableReflexiveFeedback,
    computeMs: Math.max(1, Math.round(endMs - startMs)),
    isLivePriorMode: false,
    livePriorSignals: [],
    worldGdp,
    worldInflation,
    tradeAtRiskBillionUsd,
    severeStressCountries,
    probGlobalRecession: Math.round((globalRecessionCount / N) * 100),
    probGlobalStagflation: Math.round((globalStagflationCount / N) * 100),
    probGlobalExpansion: Math.round((globalExpansionCount / N) * 100),
    epistemicTier: epistemic.tier,
    epistemicHorizonNote: epistemic.note,
    timelineFan,
    countryRisk,
    topTailRiskCountries,
    widestUncertaintyCountries,
    uncertaintyDrivers,
    reflexiveEvents,
  };
}

/**
 * Runs a Bernoulli-weighted Joint Monte Carlo Risk Ensemble driven directly by live
 * crowd-implied prediction market probabilities (e.g., Polymarket /api/pulse).
 * Each live market event triggers in each draw with its live market probability `p_i`,
 * producing both an Expected/Tail Risk distribution and a probability-weighted baseline config.
 */
export function runLivePriorMonteCarlo(
  dataset: WorldEconomyDataset,
  signals: LivePriorSignal[],
  options: Partial<MonteCarloOptions> = {}
): {
  probabilistic: ProbabilisticSimulationResult;
  expectedConfig: SimulationConfig;
} {
  const validSignals = signals.filter((s) => s.probabilityPct > 0);
  if (validSignals.length === 0) {
    return {
      probabilistic: runProbabilisticSimulation(dataset, EMPTY_SIMULATION, options),
      expectedConfig: EMPTY_SIMULATION,
    };
  }

  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const opts: MonteCarloOptions = {
    iterations: clamp(Math.round(options.iterations ?? 220), 60, 800),
    uncertaintyRegime: options.uncertaintyRegime ?? 'standard',
    enableReflexiveFeedback: options.enableReflexiveFeedback ?? true,
    seed: options.seed ?? 20261229,
  };

  // Build expected-value SimulationConfig so the deterministic map & explainer stay coherent
  const expectedConfig: SimulationConfig = {
    chokepointShocks: {},
    resourceShocks: {},
    techShifts: {},
    countryShocks: [],
    customEvents: [],
    durationMonths: 6,
    activePresetId: null,
  };

  const applySignalToConfig = (
    cfg: SimulationConfig,
    sig: LivePriorSignal,
    severity: number
  ) => {
    const sev = Math.round(clamp(severity, 10, 100));
    if (sig.kind === 'chokepoint') {
      cfg.chokepointShocks[sig.targetId] = Math.max(cfg.chokepointShocks[sig.targetId] ?? 0, sev);
    } else if (sig.kind === 'resource') {
      const normalizedId =
        sig.targetId === 'semiconductors'
          ? 'advanced_semiconductors'
          : sig.targetId === 'grains'
            ? 'staple_grains'
            : sig.targetId;
      cfg.resourceShocks[normalizedId] = Math.max(cfg.resourceShocks[normalizedId] ?? 0, sev);
    } else if (sig.kind === 'tech') {
      const normalizedTech =
        sig.targetId === 'trade_war_sanctions' ? 'sanctions_trade_war' : sig.targetId;
      cfg.techShifts[normalizedTech] = Math.max(cfg.techShifts[normalizedTech] ?? 0, sev);
    } else if (sig.kind === 'country_war' && sig.targetId !== 'selected') {
      const existing = cfg.countryShocks.find((c) => c.iso3 === sig.targetId);
      if (existing) {
        existing.severity = Math.max(existing.severity, sev);
      } else {
        cfg.countryShocks.push({ iso3: sig.targetId, type: 'war_conflict', severity: sev });
      }
    }
  };

  for (const sig of validSignals) {
    // Expected severity scaled by live market odds
    const baseImpact = sig.kind === 'chokepoint' ? 75 : sig.kind === 'resource' ? 55 : 70;
    const expectedSev = Math.max(12, Math.round(baseImpact * (sig.probabilityPct / 100)));
    applySignalToConfig(expectedConfig, sig, expectedSev);
  }

  // Run true Bernoulli joint-trigger Monte Carlo across live market odds
  const N = opts.iterations;
  const rng = createRng((opts.seed ?? 20261229) ^ (validSignals.length * 7919));

  const confidenceByIso3 = new Map<string, DataConfidenceProfile>();
  for (const c of dataset.countries) {
    confidenceByIso3.set(c.iso3, computeCountryDataConfidence(c, dataset.corridors));
  }

  const worldGdpSamples: number[] = new Array(N);
  const worldCpiSamples: number[] = new Array(N);
  const tradeRiskSamples: number[] = new Array(N);
  const severeCountSamples: number[] = new Array(N);

  const factorTriggers: number[] = new Array(N);
  const factorDuration: number[] = new Array(N);
  const factorElasticity: number[] = new Array(N);
  const factorReflexive: number[] = new Array(N);

  const isoList = dataset.countries.map((c) => c.iso3);
  const countryGdpMap = new Map<string, number[]>();
  const countryCpiMap = new Map<string, number[]>();
  const countryStabMap = new Map<string, number[]>();
  const countrySevereHits = new Map<string, number>();
  const countryCoverBreaches = new Map<string, number>();
  const countryRecessionHits = new Map<string, number>();
  const countryBoomHits = new Map<string, number>();
  for (const iso of isoList) {
    countryGdpMap.set(iso, new Array(N));
    countryCpiMap.set(iso, new Array(N));
    countryStabMap.set(iso, new Array(N));
    countrySevereHits.set(iso, 0);
    countryCoverBreaches.set(iso, 0);
    countryRecessionHits.set(iso, 0);
    countryBoomHits.set(iso, 0);
  }

  const milestones = [1, 2, 3, 6, 9, 12, 18, 24];
  const timelineGdpByIdx: number[][] = milestones.map(() => new Array(N));
  const timelineCpiByIdx: number[][] = milestones.map(() => new Array(N));

  let globalRecessionCount = 0;
  let globalStagflationCount = 0;
  let globalExpansionCount = 0;
  let triggerAnticipatory = 0;
  let triggerCbTightening = 0;

  for (let i = 0; i < N; i++) {
    const commonLatent = sampleStandardNormal(rng);
    const drawCfg: SimulationConfig = {
      chokepointShocks: {},
      resourceShocks: {},
      techShifts: {},
      countryShocks: [],
      customEvents: [],
      durationMonths: Math.round(clamp(4 + Math.abs(sampleStandardNormal(rng)) * 5, 2, 18)),
      activePresetId: null,
    };

    let triggeredCount = 0;
    for (const sig of validSignals) {
      // Correlated Gaussian copula Bernoulli draw matching marginal probability p_i
      const p = clamp(sig.probabilityPct / 100, 0.01, 0.99);
      const threshold = inverseNormalCdf(p);
      const latent = 0.55 * commonLatent + Math.sqrt(1 - 0.55 * 0.55) * sampleStandardNormal(rng);
      if (latent <= threshold) {
        triggeredCount++;
        const baseSev = sig.kind === 'chokepoint' ? 70 : sig.kind === 'resource' ? 50 : 65;
        const sampledSev = clamp(baseSev * (0.68 + rng() * 0.65), 25, 100);
        applySignalToConfig(drawCfg, sig, sampledSev);
      }
    }

    // Even when 0 binary shocks trigger, live market odds still create a subtle anticipatory risk premium
    const maxOdds = Math.max(...validSignals.map((s) => s.probabilityPct)) / 100;
    const elasZ = sampleStandardNormal(rng);
    const refZ = sampleStandardNormal(rng);
    const perturbation: SimulationPerturbation = {
      spilloverScale: clamp(1 + elasZ * 0.18, 0.65, 1.5),
      fragilityScale: clamp(1 + elasZ * 0.16, 0.7, 1.5),
      inflationPassThroughScale: clamp(1 + elasZ * 0.16, 0.7, 1.45),
      epistemicNoiseSeed: ((i + 17) * 2654435761) >>> 0,
      epistemicNoiseScale: 0.85,
      reflexive: opts.enableReflexiveFeedback
        ? {
            anticipatoryRiskPremium: maxOdds * 0.65,
            centralBankTightening: refZ > -0.35 ? 0.5 : 0,
            exportCurbContagion: refZ > 0.25 ? 0.45 : 0,
            strategicReserveCushion: drawCfg.durationMonths <= 8 ? 0.45 : 0.1,
          }
        : undefined,
    };

    if (opts.enableReflexiveFeedback && maxOdds >= 0.2) triggerAnticipatory++;

    const res = runSimulation(dataset, drawCfg, perturbation);
    if (opts.enableReflexiveFeedback && refZ > -0.35 && res.globalInflationSpikePct >= 1.4) {
      triggerCbTightening++;
    }

    worldGdpSamples[i] = res.worldGdpDeltaPct;
    worldCpiSamples[i] = res.globalInflationSpikePct;
    tradeRiskSamples[i] = res.globalTradeAtRiskBillionUsd;
    severeCountSamples[i] = res.countriesInSevereStress;
    factorTriggers[i] = triggeredCount;
    factorDuration[i] = drawCfg.durationMonths;
    factorElasticity[i] = elasZ;
    factorReflexive[i] = refZ;

    if (res.worldGdpDeltaPct <= -1.0) globalRecessionCount++;
    if (res.worldGdpDeltaPct <= -0.5 && res.globalInflationSpikePct >= 1.5) globalStagflationCount++;
    if (res.worldGdpDeltaPct >= 0.5) globalExpansionCount++;

    for (let mIdx = 0; mIdx < milestones.length; mIdx++) {
      const pt = res.timelineProjection[mIdx];
      timelineGdpByIdx[mIdx][i] = pt ? pt.worldGdpDeltaPct : res.worldGdpDeltaPct;
      timelineCpiByIdx[mIdx][i] = pt ? pt.globalInflationSpikePct : res.globalInflationSpikePct;
    }

    for (const iso of isoList) {
      const imp = res.countryImpacts[iso];
      if (!imp) continue;
      countryGdpMap.get(iso)![i] = imp.gdpDeltaPct;
      countryCpiMap.get(iso)![i] = imp.inflationDeltaPct;
      countryStabMap.get(iso)![i] = imp.postShockStability;
      if (imp.stressLevel === 'severe' || imp.stressLevel === 'critical') {
        countrySevereHits.set(iso, (countrySevereHits.get(iso) ?? 0) + 1);
      }
      if (imp.postShockImportCoverMonths !== null && imp.postShockImportCoverMonths < 3.5) {
        countryCoverBreaches.set(iso, (countryCoverBreaches.get(iso) ?? 0) + 1);
      }
      if (imp.gdpDeltaPct <= -2.0) {
        countryRecessionHits.set(iso, (countryRecessionHits.get(iso) ?? 0) + 1);
      }
      if (imp.gdpDeltaPct >= 2.0) {
        countryBoomHits.set(iso, (countryBoomHits.get(iso) ?? 0) + 1);
      }
    }
  }

  const worldGdp = summarizeDistribution(worldGdpSamples, true, 2);
  const worldInflation = summarizeDistribution(worldCpiSamples, false, 2);
  const tradeAtRiskBillionUsd = summarizeDistribution(tradeRiskSamples, false, 0);
  const severeStressCountries = summarizeDistribution(severeCountSamples, false, 0);

  const timelineFan: TimelineFanPoint[] = milestones.map((month, idx) => {
    const gSum = summarizeDistribution(timelineGdpByIdx[idx], true, 2);
    const cSum = summarizeDistribution(timelineCpiByIdx[idx], false, 2);
    return {
      month,
      p10: gSum.p10,
      p25: gSum.p25,
      p50: gSum.p50,
      p75: gSum.p75,
      p90: gSum.p90,
      cpiP10: cSum.p10,
      cpiP50: cSum.p50,
      cpiP90: cSum.p90,
      uncertaintyRadius: Number(((gSum.p90 - gSum.p10) / 2).toFixed(2)),
      phaseLabel: month <= 3 ? 'Market Odds Repricing' : month <= 9 ? 'Joint Event Window' : 'Adaptation Horizon',
    };
  });

  const globalFactors = [
    {
      id: 'triggers',
      label: 'Live Event Realization (Crowd Odds)',
      category: 'severity' as const,
      values: factorTriggers,
      floorWeight: 0.08,
    },
    {
      id: 'duration',
      label: 'Crisis Persistence',
      category: 'duration' as const,
      values: factorDuration,
      floorWeight: 0.03,
    },
    {
      id: 'elasticity',
      label: 'Transmission Elasticities',
      category: 'elasticity' as const,
      values: factorElasticity,
      floorWeight: 0.02,
    },
    {
      id: 'reflexive',
      label: 'Policy & Insurance Reflexivity',
      category: 'reflexive' as const,
      values: factorReflexive,
      floorWeight: 0.02,
    },
  ];

  const countryRisk: Record<string, CountryProbabilisticImpact> = {};
  const countryByIso3 = new Map(dataset.countries.map((c) => [c.iso3, c]));
  for (const iso of isoList) {
    const gdpSum = summarizeDistribution(countryGdpMap.get(iso)!, true, 2);
    const cpiSum = summarizeDistribution(countryCpiMap.get(iso)!, false, 2);
    const stabSum = summarizeDistribution(countryStabMap.get(iso)!, true, 0);
    const conf = confidenceByIso3.get(iso)!;
    countryRisk[iso] = {
      iso3: iso,
      gdp: gdpSum,
      inflation: cpiSum,
      stability: stabSum,
      probSevereStress: Math.round(((countrySevereHits.get(iso) ?? 0) / N) * 100),
      probImportCoverBreach: Math.round(((countryCoverBreaches.get(iso) ?? 0) / N) * 100),
      probRecessionHit: Math.round(((countryRecessionHits.get(iso) ?? 0) / N) * 100),
      probBoom: Math.round(((countryBoomHits.get(iso) ?? 0) / N) * 100),
      gdpSpreadWidth: Number(Math.max(0, gdpSum.p90 - gdpSum.p10).toFixed(2)),
      confidence: conf,
      topUncertaintyDrivers: buildVarianceAttribution(globalFactors, countryGdpMap.get(iso)!).slice(0, 3),
    };
  }

  const majorRisks = Object.values(countryRisk).filter((r) => {
    const c = countryByIso3.get(r.iso3);
    return c && (c.metrics.gdpUsd ?? 0) >= 20e9;
  });

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    expectedConfig,
    probabilistic: {
      iterations: N,
      uncertaintyRegime: opts.uncertaintyRegime,
      enableReflexiveFeedback: opts.enableReflexiveFeedback,
      computeMs: Math.max(1, Math.round(endMs - startMs)),
      isLivePriorMode: true,
      livePriorSignals: validSignals,
      worldGdp,
      worldInflation,
      tradeAtRiskBillionUsd,
      severeStressCountries,
      probGlobalRecession: Math.round((globalRecessionCount / N) * 100),
      probGlobalStagflation: Math.round((globalStagflationCount / N) * 100),
      probGlobalExpansion: Math.round((globalExpansionCount / N) * 100),
      epistemicTier: 'grounded',
      epistemicHorizonNote: `Live Polymarket-weighted ensemble across ${validSignals.length} active macro/geopolitical contracts using correlated Bernoulli triggers.`,
      timelineFan,
      countryRisk,
      topTailRiskCountries: [...majorRisks].sort((a, b) => a.gdp.cvar10 - b.gdp.cvar10).slice(0, 10),
      widestUncertaintyCountries: [...majorRisks].sort((a, b) => b.gdpSpreadWidth - a.gdpSpreadWidth).slice(0, 10),
      uncertaintyDrivers: buildVarianceAttribution(globalFactors, worldGdpSamples),
      reflexiveEvents: [
        ...(triggerAnticipatory > 0
          ? [
              {
                id: 'live_anticipatory',
                label: 'Preemptive War-Risk Pricing',
                triggerRatePct: Math.round((triggerAnticipatory / N) * 100),
                effectSummary: 'Live market odds inject freight & insurance risk premia ahead of physical disruption.',
                polarity: 'amplifier' as const,
              },
            ]
          : []),
        ...(triggerCbTightening > 0
          ? [
              {
                id: 'live_cb_tightening',
                label: 'Central Bank Tightening',
                triggerRatePct: Math.round((triggerCbTightening / N) * 100),
                effectSummary: 'Inflationary draws trigger tighter global credit conditions.',
                polarity: 'mixed' as const,
              },
            ]
          : []),
      ],
    },
  };
}

/**
 * Inverse Stress Tester ("Red-Team: What Breaks This Country?").
 * Inspects a country's structural vulnerabilities (maritime chokepoints, fuel/food imports,
 * semiconductor/manufacturing weight, debt & FX cover, and primary trade corridors),
 * generates tailored single & compound stress tests, and ranks the top 3 scenarios
 * most likely to push this economy into severe stress or sharp contraction.
 */
export function findCountryBreakingScenarios(
  dataset: WorldEconomyDataset,
  country: CountryProfile
): BreakingPointScenario[] {
  const m = country.metrics;
  const candidates: {
    id: string;
    title: string;
    rationale: string;
    plausibility: BreakingPointScenario['plausibility'];
    config: Omit<SimulationConfig, 'activePresetId'>;
  }[] = [];

  const sortedCps = Object.entries(country.chokepointExposure)
    .filter(([, v]) => v >= 0.15)
    .sort((a, b) => b[1] - a[1]);
  const topCpId = sortedCps[0]?.[0];
  const topCpObj = topCpId ? dataset.chokepoints.find((cp) => cp.id === topCpId) : null;

  // 1. Primary maritime chokepoint + energy compound squeeze
  if (topCpObj) {
    const isEnergyCp = topCpObj.globalOilSharePct >= 10 || (m.fuelImportsPct ?? 10) >= 12;
    candidates.push({
      id: `break-cp-${topCpObj.id}`,
      title: isEnergyCp
        ? `${topCpObj.shortName} Blockade + Energy Squeeze`
        : `${topCpObj.shortName} Disruption + Freight Surge`,
      rationale: `${Math.round((country.chokepointExposure[topCpObj.id] ?? 0) * 100)}% of ${country.name}'s trade transits ${topCpObj.shortName}.`,
      plausibility: 'High',
      config: {
        chokepointShocks: { [topCpObj.id]: 80 },
        resourceShocks: isEnergyCp ? { crude_oil: 45, natural_gas: 35 } : {},
        techShifts: {},
        countryShocks: [],
        customEvents: [],
        durationMonths: 9,
      },
    });
  }

  // 2. Fuel & Food stagflation squeeze (especially dangerous for net importers / thin FX cover)
  if ((m.foodImportsPct ?? 10) >= 8 || (m.fuelImportsPct ?? 10) >= 10) {
    candidates.push({
      id: 'break-food-energy',
      title: 'Compound Energy + Grain/Fertilizer Stagflation',
      rationale: `Targets ${Math.round(m.fuelImportsPct ?? 12)}% fuel and ${Math.round(m.foodImportsPct ?? 10)}% food import exposure simultaneously.`,
      plausibility: 'High',
      config: {
        chokepointShocks: { hormuz: 55, bosporus: 55 },
        resourceShocks: { crude_oil: 45, staple_grains: 50, fertilizers: 45 },
        techShifts: {},
        countryShocks: [],
        customEvents: [],
        durationMonths: 10,
      },
    });
  }

  // 3. Petrostate / commodity exporter stranded-demand transition shock
  if ((m.fuelExportsPct ?? 0) >= 28 || (m.resourceRentsPctGdp ?? 0) >= 9) {
    candidates.push({
      id: 'break-stranded-energy',
      title: 'Rapid Clean-Power + Fusion Demand Collapse',
      rationale: `Erodes ${Math.round(m.fuelExportsPct ?? 35)}% fuel exports and ${(m.resourceRentsPctGdp ?? 10).toFixed(1)}% GDP resource rents.`,
      plausibility: 'Moderate',
      config: {
        chokepointShocks: {},
        resourceShocks: {},
        techShifts: { nuclear_renaissance: 80, grid_storage_leap: 85, fusion_breakthrough: 65 },
        countryShocks: [],
        customEvents: [],
        durationMonths: 18,
      },
    });
  }

  // 4. Advanced semiconductor & Taiwan Strait industrial halt
  if ((m.manufacturingPctGdp ?? 10) >= 13 || (m.highTechExportsPct ?? 5) >= 10) {
    candidates.push({
      id: 'break-semi-mfg',
      title: 'Taiwan Strait Crisis + Sub-7nm Chip Halt',
      rationale: `Hits ${Math.round(m.manufacturingPctGdp ?? 15)}% manufacturing share and high-tech industrial inputs.`,
      plausibility: 'Moderate',
      config: {
        chokepointShocks: { taiwan_strait: 85, malacca: 45 },
        resourceShocks: { advanced_semiconductors: 75, rare_earths: 45 },
        techShifts: { sanctions_trade_war: 55 },
        countryShocks: [],
        customEvents: [],
        durationMonths: 10,
      },
    });
  }

  // 5. Hyper-digitized / high-debt cyber + financial settlement shock
  if ((m.internetUsersPct ?? 60) >= 72 || (m.debtToGdpPct ?? 55) >= 85) {
    candidates.push({
      id: 'break-cyber-finance',
      title: 'AI Cyber Black Swan + Settlement Split',
      rationale: `Exploits ${Math.round(m.internetUsersPct ?? 75)}% digital surface and ${Math.round(m.debtToGdpPct ?? 65)}% debt-to-GDP sensitivity.`,
      plausibility: 'Tail',
      config: {
        chokepointShocks: {},
        resourceShocks: {},
        techShifts: { ai_black_swan: 75, settlement_fragmentation: 65, subsea_sabotage: 50 },
        countryShocks: [],
        customEvents: [],
        durationMonths: 6,
      },
    });
  }

  // 6. Top trade partner industrial halt / regional war contagion
  const topPartnerCorridor = dataset.corridors
    .filter((cor) => cor.fromIso3 === country.iso3 || cor.toIso3 === country.iso3)
    .sort((a, b) => b.annualValueBillionUsd - a.annualValueBillionUsd)[0];
  if (topPartnerCorridor) {
    const partnerIso =
      topPartnerCorridor.fromIso3 === country.iso3
        ? topPartnerCorridor.toIso3
        : topPartnerCorridor.fromIso3;
    const partnerName = dataset.countries.find((c) => c.iso3 === partnerIso)?.name ?? partnerIso;
    candidates.push({
      id: `break-partner-${partnerIso}`,
      title: `${partnerName} Trade Halt + Sanctions Spiral`,
      rationale: `Severs ${country.name}'s largest $${topPartnerCorridor.annualValueBillionUsd}B/yr bilateral corridor.`,
      plausibility: 'Moderate',
      config: {
        chokepointShocks: {},
        resourceShocks: {},
        techShifts: { sanctions_trade_war: 65 },
        countryShocks: [{ iso3: partnerIso, type: 'export_ban', severity: 85 }],
        customEvents: [],
        durationMonths: 9,
      },
    });
  }

  // Score each candidate with a fast 40-iteration Monte Carlo run
  const scored: BreakingPointScenario[] = candidates.map((cand) => {
    const fullCfg: SimulationConfig = { ...cand.config, activePresetId: null };
    const mc = runProbabilisticSimulation(dataset, fullCfg, {
      iterations: 44,
      uncertaintyRegime: 'standard',
      enableReflexiveFeedback: true,
      seed: 1337,
    });
    const risk = mc.countryRisk[country.iso3];
    return {
      id: cand.id,
      title: cand.title,
      rationale: cand.rationale,
      plausibility: cand.plausibility,
      projectedMedianGdpPct: risk?.gdp.p50 ?? 0,
      projectedTailP10GdpPct: risk?.gdp.p10 ?? 0,
      projectedCpiPp: risk?.inflation.p50 ?? 0,
      severeStressProbPct: risk?.probSevereStress ?? 0,
      config: cand.config,
    };
  });

  // Sort by severity (combination of tail GDP hit and severe-stress probability)
  scored.sort(
    (a, b) =>
      a.projectedTailP10GdpPct - b.projectedTailP10GdpPct - (b.severeStressProbPct - a.severeStressProbPct) * 0.04
  );

  return scored.slice(0, 3);
}
