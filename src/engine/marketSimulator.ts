import type {
  AssetProbabilisticForecast,
  DistributionSummary,
  GlobalSimulationResult,
  MarketDriverContribution,
  MarketHorizonPoint,
  MarketQuote,
  MarketSimulationResult,
  MonteCarloOptions,
  PortfolioAllocation,
  PortfolioStressResult,
  ProbabilisticSimulationResult,
  SimulationConfig,
  UncertaintyRegime,
} from '../types/economy';
import { hasActiveShock } from './simulator';

interface FactorProfile {
  label: string;
  /** Sensitivity to 1% world GDP shift (e.g. 2.6 means -2% GDP -> -5.2% equity hit) */
  gdpBeta: number;
  /** Sensitivity to +1 pp global CPI shift (positive for commodities/gold, negative for long-duration equities) */
  cpiBeta: number;
  /** Sensitivity to +100 bps reflexive policy rate hike */
  rateBeta: number;
  /** Sensitivity to global risk-off stress index (0..1) */
  riskOffBeta: number;
  /** Sensitivity to specific country GDP deltas */
  countryBetas?: Record<string, number>;
  /** Direct physical/thematic return % at 100% shock intensity */
  chokepointSensitivity?: Record<string, number>;
  resourceSensitivity?: Record<string, number>;
  techSensitivity?: Record<string, number>;
  /** Correlation loading on the common global market factor (0..1) */
  commonFactorCorr: number;
  /** Sign of common risk-on factor (+1 risk asset, -1 safe haven) */
  commonFactorSign: 1 | -1;
}

const BENCHMARK_PROFILES: Record<string, FactorProfile> = {
  '^GSPC': {
    label: 'US Large-Cap Equities',
    gdpBeta: 3.1,
    cpiBeta: -1.4,
    rateBeta: -4.2,
    riskOffBeta: -9.5,
    countryBetas: { USA: 2.2 },
    chokepointSensitivity: { hormuz: -4, taiwan_strait: -9, suez: -2.5, florida_caribbean: -2.5 },
    resourceSensitivity: { crude_oil: -3.5, advanced_semiconductors: -8.5 },
    techSensitivity: {
      ai_productivity_boom: 16,
      nuclear_renaissance: 6,
      fusion_breakthrough: 11,
      biotech_healthspan_boom: 7,
      humanoid_robotics_wave: 9,
      ai_black_swan: -18,
      biosecurity_pandemic: -20,
      regional_war_escalation: -12,
      sanctions_trade_war: -9,
      settlement_fragmentation: -7,
      blackrock_shadow_cartel: -11,
    },
    commonFactorCorr: 0.85,
    commonFactorSign: 1,
  },
  '^IXIC': {
    label: 'US Tech & Long-Duration Growth',
    gdpBeta: 3.6,
    cpiBeta: -2.1,
    rateBeta: -7.0,
    riskOffBeta: -12.0,
    countryBetas: { USA: 2.0, TWN: 1.2 },
    chokepointSensitivity: { taiwan_strait: -16, malacca: -4 },
    resourceSensitivity: { advanced_semiconductors: -16, rare_earths: -5 },
    techSensitivity: {
      ai_productivity_boom: 24,
      fusion_breakthrough: 13,
      nuclear_renaissance: 7,
      humanoid_robotics_wave: 13,
      orbital_space_broadband: 8,
      ai_black_swan: -26,
      ai_labor_displacement: -6,
      grid_overload: -8,
      quantum_crypto_shock: -11,
      subsea_sabotage: -9,
      dead_internet_collapse: -22,
    },
    commonFactorCorr: 0.86,
    commonFactorSign: 1,
  },
  EFA: {
    label: 'Europe & Japan Developed Equities',
    gdpBeta: 3.2,
    cpiBeta: -1.6,
    rateBeta: -3.6,
    riskOffBeta: -10.5,
    countryBetas: { DEU: 1.8, JPN: 1.8, GBR: 1.1, FRA: 1.1 },
    chokepointSensitivity: { suez: -7, hormuz: -8, malacca: -5, bosporus: -4, danish_straits: -5 },
    resourceSensitivity: { natural_gas: -9, crude_oil: -6, advanced_semiconductors: -7 },
    techSensitivity: {
      nuclear_renaissance: 10,
      fusion_breakthrough: 12,
      ai_productivity_boom: 11,
      climate_carbon_shock: -6,
      regional_war_escalation: -13,
      sanctions_trade_war: -10,
    },
    commonFactorCorr: 0.82,
    commonFactorSign: 1,
  },
  EEM: {
    label: 'Emerging Markets Equities',
    gdpBeta: 3.8,
    cpiBeta: -1.9,
    rateBeta: -6.2,
    riskOffBeta: -14.5,
    countryBetas: { CHN: 2.3, IND: 1.4, TWN: 1.5, KOR: 1.2, BRA: 0.8 },
    chokepointSensitivity: { malacca: -11, taiwan_strait: -14, hormuz: -7, suez: -6, panama: -4 },
    resourceSensitivity: { crude_oil: -5, staple_grains: -6, fertilizers: -6, advanced_semiconductors: -9 },
    techSensitivity: {
      agritech_food_abundance: 9,
      desalination_water_tech: 8,
      grid_storage_leap: 8,
      sanctions_trade_war: -15,
      regional_war_escalation: -14,
      ai_labor_displacement: -8,
      climate_carbon_shock: -9,
      caribbean_conflict: -5,
    },
    commonFactorCorr: 0.78,
    commonFactorSign: 1,
  },
  SOXX: {
    label: 'Global Semiconductor Supply Chain',
    gdpBeta: 4.0,
    cpiBeta: -1.8,
    rateBeta: -6.5,
    riskOffBeta: -13.0,
    countryBetas: { TWN: 3.2, KOR: 1.8, USA: 1.5 },
    chokepointSensitivity: { taiwan_strait: -32, malacca: -9 },
    resourceSensitivity: { advanced_semiconductors: -26, rare_earths: -10, copper: -4 },
    techSensitivity: {
      ai_productivity_boom: 28,
      humanoid_robotics_wave: 18,
      ai_materials_breakthrough: 10,
      fusion_breakthrough: 9,
      sanctions_trade_war: -16,
      ai_black_swan: -24,
      grid_overload: -7,
      quantum_crypto_shock: -9,
    },
    commonFactorCorr: 0.75,
    commonFactorSign: 1,
  },
  XLE: {
    label: 'Oil & Gas Energy Equities',
    gdpBeta: 1.8,
    cpiBeta: 3.2,
    rateBeta: -1.5,
    riskOffBeta: -3.0,
    chokepointSensitivity: { hormuz: 26, suez: 10, danish_straits: 7, florida_caribbean: 8 },
    resourceSensitivity: { crude_oil: 28, natural_gas: 18 },
    techSensitivity: {
      regional_war_escalation: 16,
      caribbean_conflict: 10,
      sanctions_trade_war: 6,
      nuclear_renaissance: -16,
      fusion_breakthrough: -28,
      grid_storage_leap: -15,
      climate_carbon_shock: -11,
      suppressed_zero_point: -42,
      petrodollar_secret_pact: 14,
    },
    commonFactorCorr: 0.45,
    commonFactorSign: 1,
  },
  ITA: {
    label: 'Aerospace & Defense Contractors',
    gdpBeta: 1.1,
    cpiBeta: 0.4,
    rateBeta: -2.0,
    riskOffBeta: 6.5,
    chokepointSensitivity: { hormuz: 11, taiwan_strait: 18, suez: 7, florida_caribbean: 11 },
    resourceSensitivity: { rare_earths: -6, advanced_semiconductors: -5 },
    techSensitivity: {
      regional_war_escalation: 26,
      caribbean_conflict: 16,
      sanctions_trade_war: 9,
      orbital_space_broadband: 10,
      subsea_sabotage: 9,
      uap_reverse_engineering: 22,
      ai_black_swan: 5,
    },
    commonFactorCorr: 0.35,
    commonFactorSign: -1,
  },
  XLI: {
    label: 'Global Industrials & Logistics',
    gdpBeta: 3.4,
    cpiBeta: -1.1,
    rateBeta: -3.5,
    riskOffBeta: -9.5,
    chokepointSensitivity: { panama: -7, suez: -7, malacca: -8, hormuz: -5 },
    resourceSensitivity: { iron_steel: -9, copper: -7, crude_oil: -5, rare_earths: -6 },
    techSensitivity: {
      humanoid_robotics_wave: 18,
      nuclear_renaissance: 12,
      fusion_breakthrough: 14,
      ai_materials_breakthrough: 11,
      grid_storage_leap: 9,
      sanctions_trade_war: -11,
      regional_war_escalation: -7,
      suppressed_zero_point: 16,
    },
    commonFactorCorr: 0.80,
    commonFactorSign: 1,
  },
  URA: {
    label: 'Uranium Miners & Nuclear SMR Supply',
    gdpBeta: 1.7,
    cpiBeta: 1.6,
    rateBeta: -2.5,
    riskOffBeta: -5.0,
    chokepointSensitivity: { hormuz: 12, danish_straits: 6 },
    resourceSensitivity: { uranium_nuclear_fuel: 34, crude_oil: 11, natural_gas: 12 },
    techSensitivity: {
      nuclear_renaissance: 46,
      grid_overload: 22,
      ai_productivity_boom: 14,
      climate_carbon_shock: 14,
      fusion_breakthrough: -14,
      suppressed_zero_point: -28,
    },
    commonFactorCorr: 0.42,
    commonFactorSign: 1,
  },
  XLV: {
    label: 'Healthcare, Pharma & Biotech',
    gdpBeta: 1.2,
    cpiBeta: -0.5,
    rateBeta: -2.2,
    riskOffBeta: 2.5,
    resourceSensitivity: { pharma_apis: -14 },
    techSensitivity: {
      biotech_healthspan_boom: 24,
      ai_productivity_boom: 8,
      biosecurity_pandemic: 12,
      pharma_cure_leak: -18,
      sanctions_trade_war: -5,
    },
    commonFactorCorr: 0.50,
    commonFactorSign: 1,
  },
  'CL=F': {
    label: 'Global Crude Oil Benchmark',
    gdpBeta: 3.0,
    cpiBeta: 4.5,
    rateBeta: -1.8,
    riskOffBeta: 2.5,
    chokepointSensitivity: { hormuz: 48, suez: 18, malacca: 11, danish_straits: 12, florida_caribbean: 14 },
    resourceSensitivity: { crude_oil: 52, natural_gas: 12 },
    techSensitivity: {
      regional_war_escalation: 28,
      caribbean_conflict: 16,
      sanctions_trade_war: 9,
      nuclear_renaissance: -20,
      fusion_breakthrough: -36,
      grid_storage_leap: -22,
      climate_carbon_shock: -10,
      biosecurity_pandemic: -24,
      suppressed_zero_point: -55,
      petrodollar_secret_pact: 18,
    },
    commonFactorCorr: 0.35,
    commonFactorSign: 1,
  },
  'NG=F': {
    label: 'Natural Gas & Global LNG Tightness',
    gdpBeta: 2.1,
    cpiBeta: 4.0,
    rateBeta: -1.2,
    riskOffBeta: 1.5,
    chokepointSensitivity: { hormuz: 32, suez: 18, danish_straits: 16, panama: 10 },
    resourceSensitivity: { natural_gas: 55, crude_oil: 14 },
    techSensitivity: {
      grid_overload: 20,
      regional_war_escalation: 22,
      nuclear_renaissance: -18,
      fusion_breakthrough: -32,
      grid_storage_leap: -16,
      weather_geoengineering: 14,
      suppressed_zero_point: -48,
    },
    commonFactorCorr: 0.30,
    commonFactorSign: 1,
  },
  'GC=F': {
    label: 'Gold Safe-Haven & Monetary Hedge',
    gdpBeta: -1.3,
    cpiBeta: 3.4,
    rateBeta: -3.2,
    riskOffBeta: 14.0,
    chokepointSensitivity: { hormuz: 10, taiwan_strait: 15, suez: 5, florida_caribbean: 6 },
    resourceSensitivity: { crude_oil: 5, staple_grains: 4 },
    techSensitivity: {
      settlement_fragmentation: 24,
      regional_war_escalation: 18,
      sanctions_trade_war: 11,
      ai_black_swan: 12,
      quantum_crypto_shock: 14,
      biosecurity_pandemic: 10,
      fort_knox_empty: 42,
      petrodollar_secret_pact: 22,
      ai_productivity_boom: -4,
    },
    commonFactorCorr: 0.55,
    commonFactorSign: -1,
  },
  'HG=F': {
    label: 'Copper — Electrification & Industrial Bellwether',
    gdpBeta: 4.2,
    cpiBeta: 2.2,
    rateBeta: -2.5,
    riskOffBeta: -7.5,
    countryBetas: { CHN: 2.6 },
    chokepointSensitivity: { panama: 10, malacca: 6 },
    resourceSensitivity: { copper: 44, lithium_cobalt: 10, rare_earths: 8 },
    techSensitivity: {
      grid_overload: 20,
      grid_storage_leap: 18,
      nuclear_renaissance: 14,
      fusion_breakthrough: 16,
      ai_productivity_boom: 11,
      humanoid_robotics_wave: 13,
      ai_materials_breakthrough: -12,
      sanctions_trade_war: -9,
      biosecurity_pandemic: -16,
    },
    commonFactorCorr: 0.62,
    commonFactorSign: 1,
  },
  'ZW=F': {
    label: 'Global Staple Grains & Food Supply',
    gdpBeta: 0.6,
    cpiBeta: 3.6,
    rateBeta: -0.8,
    riskOffBeta: 4.0,
    chokepointSensitivity: { bosporus: 38, suez: 14, panama: 12, florida_caribbean: 8 },
    resourceSensitivity: { staple_grains: 48, fertilizers: 28, natural_gas: 10 },
    techSensitivity: {
      regional_war_escalation: 16,
      climate_carbon_shock: 12,
      weather_geoengineering: 24,
      agritech_food_abundance: -28,
      desalination_water_tech: -14,
    },
    commonFactorCorr: 0.22,
    commonFactorSign: -1,
  },
  '^TNX': {
    // Modeled in yield percentage-point shifts (1.0 = +100 bps)
    label: 'US 10-Year Sovereign Yield (bps)',
    gdpBeta: 0.26,
    cpiBeta: 0.34,
    rateBeta: 0.58,
    riskOffBeta: -0.52,
    chokepointSensitivity: { hormuz: 0.28, taiwan_strait: -0.35 },
    resourceSensitivity: { crude_oil: 0.25, staple_grains: 0.14 },
    techSensitivity: {
      settlement_fragmentation: 0.65,
      ai_productivity_boom: 0.28,
      regional_war_escalation: 0.18,
      biosecurity_pandemic: -0.75,
      ai_black_swan: -0.55,
      fort_knox_empty: 0.85,
      petrodollar_secret_pact: 0.72,
    },
    commonFactorCorr: 0.50,
    commonFactorSign: 1,
  },
  'DX-Y.NYB': {
    label: 'US Dollar Liquidity & Safe-Haven Index',
    gdpBeta: 0.4,
    cpiBeta: 0.6,
    rateBeta: 2.6,
    riskOffBeta: 5.5,
    countryBetas: { USA: 0.8, DEU: -0.6, JPN: -0.5 },
    chokepointSensitivity: { hormuz: 3.5, suez: 2.5, taiwan_strait: 4.5 },
    techSensitivity: {
      regional_war_escalation: 5.0,
      sanctions_trade_war: 4.0,
      ai_productivity_boom: 3.0,
      settlement_fragmentation: -11.0,
      fort_knox_empty: -12.0,
      petrodollar_secret_pact: -14.0,
    },
    commonFactorCorr: 0.52,
    commonFactorSign: -1,
  },
  'BTC-USD': {
    label: 'Bitcoin — High-Beta Liquidity & Sovereign Hedge',
    gdpBeta: 4.2,
    cpiBeta: 1.4,
    rateBeta: -11.0,
    riskOffBeta: -15.0,
    techSensitivity: {
      settlement_fragmentation: 26,
      ai_productivity_boom: 16,
      fort_knox_empty: 34,
      petrodollar_secret_pact: 22,
      quantum_crypto_shock: -58,
      subsea_sabotage: -14,
      ai_black_swan: -22,
      grid_overload: -10,
      dead_internet_collapse: -20,
    },
    commonFactorCorr: 0.62,
    commonFactorSign: 1,
  },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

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

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function standardNormal(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Student-t draw scaled to unit variance so regime changes tails/kurtosis cleanly. */
function sampleRegimeZ(rng: () => number, regime: UncertaintyRegime): number {
  const z = standardNormal(rng);
  if (regime === 'tight') return z * 0.78;
  const df = regime === 'fat_tail' ? 4 : 9;
  let chi2 = 0;
  for (let k = 0; k < df; k++) {
    const g = standardNormal(rng);
    chi2 += g * g;
  }
  const t = z / Math.sqrt(Math.max(0.25, chi2 / df));
  const unitScale = Math.sqrt((df - 2) / df);
  const regimeAmp = regime === 'fat_tail' ? 1.28 : 1.0;
  return clamp(t * unitScale * regimeAmp, -5.2, 5.2);
}

function summarize(samples: number[], decimals = 2): DistributionSummary {
  if (samples.length === 0) {
    return { mean: 0, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, cvar10: 0, stdDev: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  const q = (p: number) => {
    const idx = clamp(p * (n - 1), 0, n - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    const frac = idx - lo;
    return sorted[lo] * (1 - frac) + sorted[hi] * frac;
  };
  const mean = sorted.reduce((s, v) => s + v, 0) / n;
  const variance = sorted.reduce((s, v) => s + (v - mean) * (v - mean), 0) / n;
  const tailCount = Math.max(1, Math.floor(n * 0.1));
  const cvar10 = sorted.slice(0, tailCount).reduce((s, v) => s + v, 0) / tailCount;

  const r = (v: number) => Number(v.toFixed(decimals));
  return {
    mean: r(mean),
    p10: r(q(0.1)),
    p25: r(q(0.25)),
    p50: r(q(0.5)),
    p75: r(q(0.75)),
    p90: r(q(0.9)),
    cvar10: r(cvar10),
    stdDev: r(Math.sqrt(Math.max(0, variance))),
  };
}

/**
 * Automatically builds a grounded macro factor profile for any user-added Yahoo Finance ticker
 * using its symbol, name, sector, industry, and asset class metadata.
 */
export function resolveFactorProfile(quote: MarketQuote): FactorProfile {
  const exact = BENCHMARK_PROFILES[quote.symbol.toUpperCase()];
  if (exact) return exact;

  const text = `${quote.symbol} ${quote.name} ${quote.sector} ${quote.industry}`.toLowerCase();

  // Country/region inference for international equities & country ETFs
  const countryBetas: Record<string, number> = {};
  if (/\b(taiwan|tsm|tsmc|ewt)\b/.test(text)) countryBetas.TWN = 3.5;
  if (/\b(china|chinese|baba|jd|pdd|fxi|kweb|mchi|tencent|byd)\b/.test(text)) countryBetas.CHN = 3.0;
  if (/\b(japan|japanese|ewj|toyota|sony|nikkei)\b/.test(text)) countryBetas.JPN = 2.6;
  if (/\b(korea|korean|ewy|samsung|hyundai)\b/.test(text)) countryBetas.KOR = 2.6;
  if (/\b(india|indian|inda|infosys|hdfc)\b/.test(text)) countryBetas.IND = 2.5;
  if (/\b(germany|german|ewg|sap|siemens|dax)\b/.test(text)) countryBetas.DEU = 2.6;
  if (/\b(brazil|brazilian|ewz|petrobras|vale)\b/.test(text)) countryBetas.BRA = 2.5;
  if (/\b(mexico|mexican|eww)\b/.test(text)) countryBetas.MEX = 2.5;
  if (/\b(europe|euro|vgk|ezu|asml|lvmh)\b/.test(text)) countryBetas.DEU = 1.6;
  if (Object.keys(countryBetas).length === 0) countryBetas.USA = 1.8;

  if (/(semiconductor|chip|foundry|nvda|amd|avgo|intc|tsm|asml|mu|qcom|smh)/.test(text)) {
    return {
      ...BENCHMARK_PROFILES.SOXX,
      label: `${quote.industry || 'Semiconductor'} Stock Profile`,
      countryBetas: { ...BENCHMARK_PROFILES.SOXX.countryBetas, ...countryBetas },
    };
  }
  if (/(defense|aerospace|military|lmt|rtx|noc|gd|ba|lhx|pltr)/.test(text)) {
    return {
      ...BENCHMARK_PROFILES.ITA,
      label: `${quote.industry || 'Aerospace & Defense'} Profile`,
      countryBetas,
    };
  }
  if (/(uranium|nuclear|smr|ccj|ceg|vst|oklo|nxeg)/.test(text)) {
    return {
      ...BENCHMARK_PROFILES.URA,
      label: 'Nuclear & Uranium Profile',
      countryBetas,
    };
  }
  if (/(oil|petroleum|gas|energy|exxon|chevron|xom|cvx|oxy|slb|uso|brent|bz=f)/.test(text)) {
    return {
      ...(quote.assetClass === 'commodity' ? BENCHMARK_PROFILES['CL=F'] : BENCHMARK_PROFILES.XLE),
      label: `${quote.industry || 'Oil & Energy'} Profile`,
      countryBetas,
    };
  }
  if (/(gold|silver|precious|gld|iau|slv|si=f|nem|gdx|barrick)/.test(text)) {
    return {
      ...BENCHMARK_PROFILES['GC=F'],
      label: `${quote.industry || 'Precious Metals'} Hedge Profile`,
      countryBetas,
    };
  }
  if (/(copper|lithium|mining|metal|fcx|scco|alb|lit|remx|vale|bhp|rio)/.test(text)) {
    return {
      ...BENCHMARK_PROFILES['HG=F'],
      label: `${quote.industry || 'Critical Metals & Mining'} Profile`,
      countryBetas,
    };
  }
  if (/(wheat|corn|soy|grain|fertilizer|agri|farm|mos|ntr|cf|adm|bg|de|dba|zc=f|zs=f)/.test(text)) {
    return {
      ...BENCHMARK_PROFILES['ZW=F'],
      label: `${quote.industry || 'Agriculture & Food'} Profile`,
      countryBetas,
    };
  }
  if (/(pharma|biotech|health|medical|lly|nvo|pfe|jnj|mrk|unh|abbv|ibb|xbi)/.test(text)) {
    return {
      ...BENCHMARK_PROFILES.XLV,
      label: `${quote.industry || 'Healthcare & Biotech'} Profile`,
      countryBetas,
    };
  }
  if (/(treasury|bond|tlt|ief|shy|bnd|agg|fixed income)/.test(text)) {
    return {
      label: 'Long-Duration Sovereign Bond Profile',
      gdpBeta: -1.6,
      cpiBeta: -3.2,
      rateBeta: -8.5,
      riskOffBeta: 7.5,
      techSensitivity: {
        settlement_fragmentation: -8,
        fort_knox_empty: -11,
        biosecurity_pandemic: 10,
        ai_black_swan: 7,
      },
      commonFactorCorr: 0.55,
      commonFactorSign: -1,
    };
  }
  if (/(crypto|bitcoin|ethereum|eth-usd|sol-usd|coin|mstr|ibit)/.test(text)) {
    return {
      ...BENCHMARK_PROFILES['BTC-USD'],
      label: 'Digital Asset / Crypto Profile',
    };
  }
  if (/(shipping|freight|airline|transport|logistics|zim|maersk|fdx|ups|dal|ual|aal|jets)/.test(text)) {
    return {
      label: 'Shipping, Freight & Transport Profile',
      gdpBeta: 3.4,
      cpiBeta: -1.5,
      rateBeta: -3.5,
      riskOffBeta: -10.0,
      chokepointSensitivity: { hormuz: -12, suez: -10, panama: -9, malacca: -11 },
      resourceSensitivity: { crude_oil: -14 },
      techSensitivity: { regional_war_escalation: -12, sanctions_trade_war: -11, nuclear_renaissance: 6 },
      countryBetas,
      commonFactorCorr: 0.72,
      commonFactorSign: 1,
    };
  }
  if (/(bank|financial|credit|jpm|bac|gs|ms|xlf|visa|mastercard)/.test(text)) {
    return {
      label: 'Financials & Credit Cycle Profile',
      gdpBeta: 3.6,
      cpiBeta: -1.2,
      rateBeta: -2.2,
      riskOffBeta: -13.0,
      techSensitivity: {
        settlement_fragmentation: -12,
        ai_productivity_boom: 11,
        ai_black_swan: -18,
        blackrock_shadow_cartel: -14,
      },
      countryBetas,
      commonFactorCorr: 0.82,
      commonFactorSign: 1,
    };
  }
  if (/(tech|software|cloud|internet|ai |apple|aapl|msft|goog|meta|amzn|tsla|nflx|qqq)/.test(text)) {
    return {
      ...BENCHMARK_PROFILES['^IXIC'],
      label: `${quote.sector || 'Technology'} Equity Profile`,
      countryBetas,
    };
  }

  return {
    ...BENCHMARK_PROFILES['^GSPC'],
    label: quote.sector ? `${quote.sector} Equity Profile` : 'Broad Market Equity Profile',
    countryBetas,
  };
}

function roundForAsset(value: number, quote: MarketQuote): number {
  if (quote.isYield) return Number(clamp(value, 0.25, 14).toFixed(2));
  const floored = Math.max(0.01, value);
  if (floored >= 1000) return Number(floored.toFixed(0));
  if (floored >= 100) return Number(floored.toFixed(2));
  if (floored >= 10) return Number(floored.toFixed(2));
  return Number(floored.toFixed(3));
}

export interface MarketAssumptionOverrides {
  /** Multiplier on empirical market-beta sensitivity (0.5..1.8, default 1.0) */
  empiricalBetaScale?: number;
  /** Multiplier on direct structural shock overlays (0.5..1.8, default 1.0) */
  structuralShockScale?: number;
}

function computeDeterministicDriftAndDrivers(
  quote: MarketQuote,
  profile: FactorProfile,
  simConfig: SimulationConfig,
  simulation: GlobalSimulationResult,
  impliedRateShiftBps: number,
  spxBaselineShiftPct: number,
  overrides?: MarketAssumptionOverrides
): {
  expectedShift: number;
  empiricalBetaComponentPct: number;
  structuralOverlayComponentPct: number;
  drivers: MarketDriverContribution[];
} {
  const drivers: MarketDriverContribution[] = [];
  const horizonScale = Math.sqrt(Math.max(1, simConfig.durationMonths) / 12);
  const empScale = clamp(overrides?.empiricalBetaScale ?? 1.0, 0.4, 2.0);
  const structScale = clamp(overrides?.structuralShockScale ?? 1.0, 0.4, 2.0);

  const hasEmpirical =
    quote.isLive &&
    quote.empirical &&
    quote.empirical.sampleDays >= 40 &&
    typeof quote.empirical.betaToSpx === 'number' &&
    !quote.isYield &&
    quote.symbol !== '^GSPC';

  // 1. Systematic market / World GDP channel (empirical 1Y Yahoo SPX beta when available)
  let empiricalBetaComponent = 0;
  let gdpEffect = 0;
  if (hasEmpirical && quote.empirical && typeof quote.empirical.betaToSpx === 'number') {
    const beta = clamp(quote.empirical.betaToSpx, -2.0, 3.0);
    // Blend 65% empirical 1Y SPX beta transmission + 35% structural GDP beta so regime shifts still register
    const empPart = spxBaselineShiftPct * beta * 0.65 * empScale;
    const structGdpPart = simulation.worldGdpDeltaPct * profile.gdpBeta * 0.35 * structScale;
    empiricalBetaComponent = empPart;
    gdpEffect = empPart + structGdpPart;
    if (Math.abs(empPart) >= 0.6) {
      drivers.push({
        label: `1Y Empirical SPX Beta (${beta.toFixed(2)}× · ${quote.empirical.sampleDays}d)`,
        impactPct: Number(empPart.toFixed(2)),
        basis: 'empirical',
      });
    }
    if (Math.abs(structGdpPart) >= 0.6) {
      drivers.push({
        label: `Structural Global GDP (${simulation.worldGdpDeltaPct >= 0 ? '+' : ''}${simulation.worldGdpDeltaPct.toFixed(1)}%)`,
        impactPct: Number(structGdpPart.toFixed(2)),
        basis: 'structural',
      });
    }
  } else {
    gdpEffect = simulation.worldGdpDeltaPct * profile.gdpBeta * structScale;
    if (Math.abs(gdpEffect) >= (quote.isYield ? 0.04 : 0.6)) {
      drivers.push({
        label: `Global GDP (${simulation.worldGdpDeltaPct >= 0 ? '+' : ''}${simulation.worldGdpDeltaPct.toFixed(1)}%)`,
        impactPct: Number(gdpEffect.toFixed(2)),
        basis: 'structural',
      });
    }
  }

  // 2. Global Inflation channel
  const cpiEffect = simulation.globalInflationSpikePct * profile.cpiBeta * structScale;
  if (Math.abs(cpiEffect) >= (quote.isYield ? 0.04 : 0.6)) {
    drivers.push({
      label: `Global CPI (${simulation.globalInflationSpikePct >= 0 ? '+' : ''}${simulation.globalInflationSpikePct.toFixed(1)}pp)`,
      impactPct: Number(cpiEffect.toFixed(2)),
      basis: 'structural',
    });
  }

  // 3. Reflexive central-bank policy-rate channel
  const rateEffect = (impliedRateShiftBps / 100) * profile.rateBeta * structScale;
  if (Math.abs(rateEffect) >= (quote.isYield ? 0.04 : 0.6)) {
    drivers.push({
      label:
        impliedRateShiftBps >= 0
          ? `Policy Rate Tightening (+${Math.round(impliedRateShiftBps)} bps)`
          : `Policy Rate Easing (${Math.round(impliedRateShiftBps)} bps)`,
      impactPct: Number(rateEffect.toFixed(2)),
      basis: 'reflexive',
    });
  }

  // 4. Global Risk-Off / Flight-to-Safety channel
  const stressIntensity = clamp(
    (simulation.countriesInSevereStress / 36) * 0.55 +
      (Math.max(0, -simulation.worldGdpDeltaPct) / 4.5) * 0.45,
    0,
    1.25
  );
  const riskOffEffect = stressIntensity * profile.riskOffBeta * (hasEmpirical ? 0.6 : 1.0) * structScale;
  if (Math.abs(riskOffEffect) >= (quote.isYield ? 0.05 : 0.8)) {
    drivers.push({
      label: profile.riskOffBeta >= 0 ? 'Safe-Haven & War-Risk Bid' : 'Risk-Off Multiple Compression',
      impactPct: Number(riskOffEffect.toFixed(2)),
      basis: 'structural',
    });
  }

  // 5. Country-specific transmission
  let countryTotal = 0;
  if (profile.countryBetas) {
    for (const [iso, beta] of Object.entries(profile.countryBetas)) {
      const cImp = simulation.countryImpacts[iso];
      if (!cImp) continue;
      const idiosyncraticDelta = cImp.gdpDeltaPct - simulation.worldGdpDeltaPct;
      const contrib = idiosyncraticDelta * beta * 0.55 * structScale;
      countryTotal += contrib;
      if (Math.abs(contrib) >= (quote.isYield ? 0.05 : 0.9)) {
        drivers.push({
          label: `${iso} Economic Exposure (${cImp.gdpDeltaPct >= 0 ? '+' : ''}${cImp.gdpDeltaPct.toFixed(1)}%)`,
          impactPct: Number(contrib.toFixed(2)),
          basis: 'structural',
        });
      }
    }
  }

  // 6. Direct chokepoint, resource & tech/geopolitical channels
  let directTotal = 0;
  if (profile.chokepointSensitivity) {
    for (const [cpId, coef] of Object.entries(profile.chokepointSensitivity)) {
      const sev = (simConfig.chokepointShocks[cpId] ?? 0) / 100;
      if (sev <= 0) continue;
      const contrib = sev * coef * Math.min(1.2, 0.75 + horizonScale * 0.35) * structScale;
      directTotal += contrib;
      if (Math.abs(contrib) >= (quote.isYield ? 0.04 : 0.7)) {
        drivers.push({
          label: `${cpId.replace(/_/g, ' ')} Chokepoint (${Math.round(sev * 100)}%)`,
          impactPct: Number(contrib.toFixed(2)),
          basis: 'structural',
        });
      }
    }
  }

  if (profile.resourceSensitivity) {
    for (const [resId, coef] of Object.entries(profile.resourceSensitivity)) {
      const sev = (simConfig.resourceShocks[resId] ?? 0) / 100;
      if (sev <= 0) continue;
      const contrib = sev * coef * Math.min(1.25, 0.75 + horizonScale * 0.4) * structScale;
      directTotal += contrib;
      if (Math.abs(contrib) >= (quote.isYield ? 0.04 : 0.7)) {
        drivers.push({
          label: `${resId.replace(/_/g, ' ')} Crunch (${Math.round(sev * 100)}%)`,
          impactPct: Number(contrib.toFixed(2)),
          basis: 'structural',
        });
      }
    }
  }

  if (profile.techSensitivity) {
    for (const [techId, coef] of Object.entries(profile.techSensitivity)) {
      const sev = (simConfig.techShifts?.[techId] ?? 0) / 100;
      if (sev <= 0) continue;
      const contrib = sev * coef * Math.min(1.3, 0.65 + horizonScale * 0.5) * structScale;
      directTotal += contrib;
      if (Math.abs(contrib) >= (quote.isYield ? 0.04 : 0.7)) {
        drivers.push({
          label: `${techId.replace(/_/g, ' ')} (${Math.round(sev * 100)}%)`,
          impactPct: Number(contrib.toFixed(2)),
          basis: 'structural',
        });
      }
    }
  }

  // 7. Custom events sector spillover
  let customTotal = 0;
  for (const ev of simConfig.customEvents ?? []) {
    const sev = (ev.severity ?? 0) / 100;
    if (sev <= 0) continue;
    const sign = ev.polarity === 'boom' ? 1 : -1;
    const sectorBonus =
      (ev.sector === 'energy' && (quote.sector === 'Energy' || quote.symbol === 'CL=F' || quote.symbol === 'NG=F')) ||
      (ev.sector === 'manufacturing' &&
        (quote.sector === 'Technology' || quote.sector === 'Industrials' || quote.symbol === 'SOXX' || quote.symbol === 'HG=F')) ||
      (ev.sector === 'services' && (quote.symbol === '^GSPC' || quote.symbol === '^IXIC')) ||
      (ev.sector === 'agriculture' && quote.symbol === 'ZW=F')
        ? 1.8
        : 0.75;
    const contrib =
      (quote.isYield ? 0.15 : 6.0) *
      sev *
      sign *
      (quote.symbol === 'CL=F' || quote.symbol === 'ZW=F' ? -sign : 1) *
      sectorBonus *
      structScale;
    customTotal += contrib;
    if (Math.abs(contrib) >= (quote.isYield ? 0.05 : 0.9)) {
      drivers.push({
        label: `Custom Event: ${ev.name}`,
        impactPct: Number(contrib.toFixed(2)),
        basis: 'structural',
      });
    }
  }

  const rawTotal = gdpEffect + cpiEffect + rateEffect + riskOffEffect + countryTotal + directTotal + customTotal;
  const expectedShift = quote.isYield
    ? clamp(rawTotal, -3.2, 4.5)
    : clamp(rawTotal, -68, 135);

  const structuralOverlayComponent = expectedShift - empiricalBetaComponent;

  const topDrivers = drivers
    .sort((a, b) => Math.abs(b.impactPct) - Math.abs(a.impactPct))
    .slice(0, 4)
    .map((d) => ({
      ...d,
      label: d.label.replace(/\b\w/g, (m) => m.toUpperCase()),
    }));

  return {
    expectedShift,
    empiricalBetaComponentPct: Number(empiricalBetaComponent.toFixed(2)),
    structuralOverlayComponentPct: Number(structuralOverlayComponent.toFixed(2)),
    drivers: topDrivers,
  };
}

/**
 * Runs a correlated Monte Carlo Probabilistic Risk Assessment across live Yahoo Finance
 * equities, sectors, commodities, rates, FX, and any custom user-added tickers.
 */
export function runMarketProbabilisticSimulation(
  quotes: MarketQuote[],
  simConfig: SimulationConfig,
  simulation: GlobalSimulationResult,
  probabilistic: ProbabilisticSimulationResult,
  mcOptions: MonteCarloOptions,
  overrides?: MarketAssumptionOverrides
): MarketSimulationResult {
  const shockActive = hasActiveShock(simConfig) || probabilistic.isLivePriorMode;
  const durationMonths = Math.max(1, simConfig.durationMonths || 6);
  const horizonYears = durationMonths / 12;
  const N = Math.max(120, Math.min(300, mcOptions.iterations || 220));

  // Implied reflexive policy rate shift (in bps) driven by CPI & growth
  const cbTriggerRate =
    probabilistic.reflexiveEvents.find((e) => e.id === 'cb_tightening')?.triggerRatePct ?? 0;
  const rawRateShiftBps = shockActive
    ? simulation.globalInflationSpikePct * 42 +
      simulation.worldGdpDeltaPct * 24 +
      (mcOptions.enableReflexiveFeedback ? (cbTriggerRate / 100) * 65 : 0)
    : 0;
  const impliedPolicyRateShiftBps = Math.round(clamp(rawRateShiftBps, -250, 350));

  // Compute S&P 500 anchor drift first so empirical SPX betas propagate coherently
  const spxQuote = quotes.find((q) => q.symbol === '^GSPC');
  const spxBaselineShiftPct =
    shockActive && spxQuote
      ? computeDeterministicDriftAndDrivers(
          spxQuote,
          BENCHMARK_PROFILES['^GSPC'],
          simConfig,
          simulation,
          impliedPolicyRateShiftBps,
          0,
          overrides
        ).expectedShift
      : shockActive
        ? clamp(simulation.worldGdpDeltaPct * 3.1 - simulation.globalInflationSpikePct * 1.4, -45, 45)
        : 0;

  // Volatility regime amplification (VIX-like stress multiplier)
  const macroStressMagnitude = shockActive
    ? clamp(
        Math.abs(simulation.worldGdpDeltaPct) * 0.14 +
          Math.abs(simulation.globalInflationSpikePct) * 0.09 +
          (simulation.countriesInSevereStress / 35) * 0.32,
        0,
        1.15
      )
    : 0;
  const regimeBaseVolMult =
    mcOptions.uncertaintyRegime === 'fat_tail'
      ? 1.28
      : mcOptions.uncertaintyRegime === 'tight'
        ? 0.82
        : 1.0;
  const volatilityRegimeMultiplier = Number(
    ((1 + macroStressMagnitude) * regimeBaseVolMult).toFixed(2)
  );

  // Determine overall cross-asset regime
  let marketRegimeLabel = 'Calm Baseline (Realized Vol)';
  let marketRegimeTone: MarketSimulationResult['marketRegimeTone'] = 'neutral';
  if (shockActive) {
    if (simulation.worldGdpDeltaPct <= -0.5 && simulation.globalInflationSpikePct >= 1.2) {
      marketRegimeLabel = 'Stagflation / Commodity Shock';
      marketRegimeTone = 'stagflation';
    } else if (simulation.worldGdpDeltaPct <= -0.6) {
      marketRegimeLabel = 'Risk-Off / Deflationary Stress';
      marketRegimeTone = 'defensive';
    } else if (simulation.worldGdpDeltaPct >= 0.4) {
      marketRegimeLabel = 'Risk-On / Productivity Expansion';
      marketRegimeTone = 'bullish';
    } else {
      marketRegimeLabel = 'Cross-Currents / High Dispersion';
      marketRegimeTone = 'mixed';
    }
  }

  // Deterministic seed so identical scenario + regime yields reproducible distributions
  const seedKey = JSON.stringify({
    cp: simConfig.chokepointShocks,
    res: simConfig.resourceShocks,
    tech: simConfig.techShifts,
    cs: simConfig.countryShocks,
    ce: simConfig.customEvents,
    d: durationMonths,
    r: mcOptions.uncertaintyRegime,
    rf: mcOptions.enableReflexiveFeedback,
    lp: probabilistic.isLivePriorMode,
    ov: overrides ?? null,
  });
  const sharedRng = createRng(hashSeed(seedKey));

  // Pre-draw common macro market factor paths so assets & portfolios share realistic correlation
  const commonMarketZ = new Float64Array(N);
  const commonCpiZ = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    commonMarketZ[i] = sampleRegimeZ(sharedRng, mcOptions.uncertaintyRegime);
    commonCpiZ[i] = sampleRegimeZ(sharedRng, mcOptions.uncertaintyRegime);
  }

  // Macro uncertainty spread from MERIDIAN's PRA
  const gdpSpreadHalf =
    probabilistic.iterations > 0
      ? Math.max(0.25, (probabilistic.worldGdp.p90 - probabilistic.worldGdp.p10) / 2.56)
      : 0.45;
  const cpiSpreadHalf =
    probabilistic.iterations > 0
      ? Math.max(0.2, (probabilistic.worldInflation.p90 - probabilistic.worldInflation.p10) / 2.56)
      : 0.35;

  const milestones = [1, 3, 6, 12, 18, 24];

  const forecasts: AssetProbabilisticForecast[] = quotes.map((quote) => {
    const profile = resolveFactorProfile(quote);
    const assetRng = createRng(hashSeed(`${seedKey}::${quote.symbol}`));

    const driftResult = shockActive
      ? computeDeterministicDriftAndDrivers(
          quote,
          profile,
          simConfig,
          simulation,
          impliedPolicyRateShiftBps,
          spxBaselineShiftPct,
          overrides
        )
      : {
          expectedShift: 0,
          empiricalBetaComponentPct: 0,
          structuralOverlayComponentPct: 0,
          drivers: [],
        };

    const { expectedShift, empiricalBetaComponentPct, structuralOverlayComponentPct, drivers } =
      driftResult;

    const realizedVolPct = clamp(
      quote.empirical ? quote.empirical.vol3mPct * 0.6 + quote.empirical.vol1yPct * 0.4 : quote.annualizedVolPct || 20,
      5,
      130
    );
    const stressedVolPct = Number(
      clamp(realizedVolPct * volatilityRegimeMultiplier, 5, 150).toFixed(1)
    );

    // Total horizon standard deviation combines realized market vol + macro PRA factor uncertainty
    const idiosyncraticStd = quote.isYield
      ? (stressedVolPct / 100) * Math.max(1.2, quote.price * 0.45) * Math.sqrt(horizonYears)
      : stressedVolPct * Math.sqrt(horizonYears) * 0.72;

    const macroFactorStd = quote.isYield
      ? Math.hypot(gdpSpreadHalf * profile.gdpBeta, cpiSpreadHalf * profile.cpiBeta)
      : Math.hypot(gdpSpreadHalf * profile.gdpBeta * 0.7, cpiSpreadHalf * profile.cpiBeta * 0.7);

    // Blend live 1Y empirical correlation to S&P 500 with structural correlation when live
    const usedEmpiricalCalibration = Boolean(
      quote.isLive && quote.empirical && quote.empirical.sampleDays >= 40 && quote.empirical.corrToSpx !== null
    );
    const structuralSignedCorr = profile.commonFactorCorr * profile.commonFactorSign;
    const blendedSignedCorr =
      usedEmpiricalCalibration && quote.empirical && quote.empirical.corrToSpx !== null
        ? clamp(quote.empirical.corrToSpx * 0.7 + structuralSignedCorr * 0.3, -0.92, 0.94)
        : structuralSignedCorr;
    const corrAbs = clamp(Math.abs(blendedSignedCorr), 0.12, 0.94);
    const corrSign = blendedSignedCorr >= 0 ? 1 : -1;
    const idioWeight = Math.sqrt(Math.max(0.05, 1 - corrAbs * corrAbs));

    const returnSamples: number[] = new Array(N);
    const priceSamples: number[] = new Array(N);
    let drawdownHits = 0;
    let rallyHits = 0;

    for (let i = 0; i < N; i++) {
      const idioZ = sampleRegimeZ(assetRng, mcOptions.uncertaintyRegime);
      const sysZ = commonMarketZ[i] * corrSign;
      const cpiShockZ = commonCpiZ[i] * (profile.cpiBeta >= 0 ? 1 : -1);

      const combinedZ = corrAbs * (0.78 * sysZ + 0.22 * cpiShockZ) + idioWeight * idioZ;

      if (quote.isYield) {
        const yieldDelta = clamp(
          expectedShift + combinedZ * Math.hypot(idiosyncraticStd * 0.65, macroFactorStd),
          -3.5,
          5.0
        );
        const projectedYield = clamp(quote.price + yieldDelta, 0.25, 14.0);
        returnSamples[i] = yieldDelta;
        priceSamples[i] = projectedYield;
        if (yieldDelta >= 0.5) drawdownHits++;
        if (yieldDelta <= -0.5) rallyHits++;
      } else {
        const totalVol = Math.hypot(idiosyncraticStd, macroFactorStd);
        const logDrift = Math.log(Math.max(0.15, 1 + expectedShift / 100));
        const sigmaDec = totalVol / 100;
        const logRet = logDrift - 0.35 * sigmaDec * sigmaDec + sigmaDec * combinedZ;
        const pctRet = clamp((Math.exp(logRet) - 1) * 100, -88, 280);
        returnSamples[i] = pctRet;
        priceSamples[i] = Math.max(0.01, quote.price * (1 + pctRet / 100));
        if (pctRet <= -10) drawdownHits++;
        if (pctRet >= 10) rallyHits++;
      }
    }

    const returnDist = summarize(returnSamples, 2);
    const priceDistRaw = summarize(priceSamples, quote.price >= 100 ? 2 : 3);
    const priceDist: DistributionSummary = {
      mean: roundForAsset(priceDistRaw.mean, quote),
      p10: roundForAsset(priceDistRaw.p10, quote),
      p25: roundForAsset(priceDistRaw.p25, quote),
      p50: roundForAsset(priceDistRaw.p50, quote),
      p75: roundForAsset(priceDistRaw.p75, quote),
      p90: roundForAsset(priceDistRaw.p90, quote),
      cvar10: roundForAsset(priceDistRaw.cvar10, quote),
      stdDev: Number(priceDistRaw.stdDev.toFixed(2)),
    };

    const horizonFan: MarketHorizonPoint[] = milestones.map((month) => {
      const mRatio = Math.sqrt(month / durationMonths);
      const driftScale =
        month <= durationMonths
          ? Math.pow(month / durationMonths, 0.55)
          : 1 + 0.12 * Math.log(month / durationMonths);

      if (quote.isYield) {
        const medDelta = returnDist.p50 * driftScale;
        const half80 = ((returnDist.p90 - returnDist.p10) / 2) * mRatio;
        const half50 = ((returnDist.p75 - returnDist.p25) / 2) * mRatio;
        return {
          month,
          p10Price: roundForAsset(quote.price + medDelta - half80, quote),
          p25Price: roundForAsset(quote.price + medDelta - half50, quote),
          p50Price: roundForAsset(quote.price + medDelta, quote),
          p75Price: roundForAsset(quote.price + medDelta + half50, quote),
          p90Price: roundForAsset(quote.price + medDelta + half80, quote),
          p50ReturnPct: Number(medDelta.toFixed(2)),
        };
      }

      const medRet = returnDist.p50 * driftScale;
      const spreadLo80 = (returnDist.p50 - returnDist.p10) * mRatio;
      const spreadHi80 = (returnDist.p90 - returnDist.p50) * mRatio;
      const spreadLo50 = (returnDist.p50 - returnDist.p25) * mRatio;
      const spreadHi50 = (returnDist.p75 - returnDist.p50) * mRatio;
      return {
        month,
        p10Price: roundForAsset(quote.price * (1 + clamp(medRet - spreadLo80, -90, 300) / 100), quote),
        p25Price: roundForAsset(quote.price * (1 + clamp(medRet - spreadLo50, -90, 300) / 100), quote),
        p50Price: roundForAsset(quote.price * (1 + clamp(medRet, -90, 300) / 100), quote),
        p75Price: roundForAsset(quote.price * (1 + clamp(medRet + spreadHi50, -90, 300) / 100), quote),
        p90Price: roundForAsset(quote.price * (1 + clamp(medRet + spreadHi80, -90, 300) / 100), quote),
        p50ReturnPct: Number(medRet.toFixed(2)),
      };
    });

    return {
      quote,
      returnDist,
      priceDist,
      ...(quote.isYield
        ? {
            yieldChangeBpsP50: Math.round(returnDist.p50 * 100),
            yieldChangeBpsP10: Math.round(returnDist.p10 * 100),
            yieldChangeBpsP90: Math.round(returnDist.p90 * 100),
          }
        : {}),
      probDrawdown10Pct: Math.round((drawdownHits / N) * 100),
      probRally10Pct: Math.round((rallyHits / N) * 100),
      stressedVolPct,
      factorProfileLabel: profile.label,
      effectiveCorrToSpx: Number(blendedSignedCorr.toFixed(2)),
      usedEmpiricalCalibration,
      empiricalBetaComponentPct,
      structuralOverlayComponentPct,
      topDrivers:
        drivers.length > 0
          ? drivers
          : [
              {
                label: `Baseline Realized Vol (${realizedVolPct.toFixed(0)}% ann.)`,
                impactPct: 0,
                basis: 'empirical',
              },
            ],
      horizonFan,
    };
  });

  const nonYieldForecasts = forecasts.filter((f) => !f.quote.isYield);
  const topBeneficiaries = [...nonYieldForecasts]
    .sort((a, b) => b.returnDist.p50 - a.returnDist.p50)
    .slice(0, 4);
  const mostExposed = [...nonYieldForecasts]
    .sort((a, b) => a.returnDist.p50 - b.returnDist.p50)
    .slice(0, 4);

  return {
    hasActiveScenario: shockActive,
    iterations: N,
    durationMonths,
    uncertaintyRegime: mcOptions.uncertaintyRegime,
    enableReflexiveFeedback: mcOptions.enableReflexiveFeedback,
    marketRegimeLabel,
    marketRegimeTone,
    volatilityRegimeMultiplier,
    impliedPolicyRateShiftBps,
    forecasts,
    topBeneficiaries,
    mostExposed,
  };
}

/**
 * Evaluates a custom weighted portfolio of assets using correlated Monte Carlo paths
 * derived from each asset's PRA forecast.
 */
export function runPortfolioStressTest(
  allocations: PortfolioAllocation[],
  marketSim: MarketSimulationResult
): PortfolioStressResult | null {
  const valid = allocations
    .filter((a) => a.weightPct > 0)
    .map((a) => ({
      ...a,
      forecast: marketSim.forecasts.find(
        (f) => f.quote.symbol.toUpperCase() === a.symbol.toUpperCase() && !f.quote.isYield
      ),
    }))
    .filter((a): a is PortfolioAllocation & { forecast: AssetProbabilisticForecast } => Boolean(a.forecast));

  if (valid.length === 0) return null;

  const totalWeight = valid.reduce((s, a) => s + a.weightPct, 0);
  const normalized = valid.map((a) => ({
    symbol: a.forecast.quote.symbol,
    weightPct: Number(((a.weightPct / totalWeight) * 100).toFixed(1)),
    weight: a.weightPct / totalWeight,
    forecast: a.forecast,
    profile: resolveFactorProfile(a.forecast.quote),
  }));

  const N = 240;
  const rng = createRng(
    hashSeed(
      `portfolio::${marketSim.durationMonths}::${marketSim.uncertaintyRegime}::${normalized
        .map((n) => `${n.symbol}:${n.weightPct}:${n.forecast.returnDist.p50}`)
        .join('|')}`
    )
  );

  const portSamples: number[] = new Array(N);
  let dd10 = 0;
  let dd20 = 0;
  let gain10 = 0;

  for (let i = 0; i < N; i++) {
    const sysZ = sampleRegimeZ(rng, marketSim.uncertaintyRegime);
    let portRet = 0;
    for (const item of normalized) {
      const idioZ = sampleRegimeZ(rng, marketSim.uncertaintyRegime);
      const corr = clamp(item.profile.commonFactorCorr, 0.2, 0.9);
      const z = corr * sysZ * item.profile.commonFactorSign + Math.sqrt(1 - corr * corr) * idioZ;
      const assetStd = Math.max(1.5, item.forecast.returnDist.stdDev);
      const sampleRet = clamp(item.forecast.returnDist.mean + z * assetStd, -88, 250);
      portRet += item.weight * sampleRet;
    }
    portSamples[i] = portRet;
    if (portRet <= -10) dd10++;
    if (portRet <= -20) dd20++;
    if (portRet >= 10) gain10++;
  }

  const returnDist = summarize(portSamples, 2);
  const horizonYears = Math.max(1, marketSim.durationMonths) / 12;
  const stressedVolPct = Number((returnDist.stdDev / Math.sqrt(horizonYears)).toFixed(1));

  const weightedContribs = normalized.map((n) => ({
    symbol: n.symbol,
    shortName: n.forecast.quote.shortName,
    weightedImpactPct: Number((n.weight * n.forecast.returnDist.p50).toFixed(2)),
  }));
  const sortedContribs = [...weightedContribs].sort((a, b) => a.weightedImpactPct - b.weightedImpactPct);

  return {
    allocations: normalized.map((n) => ({ symbol: n.symbol, weightPct: n.weightPct })),
    returnDist,
    probDrawdown10Pct: Math.round((dd10 / N) * 100),
    probDrawdown20Pct: Math.round((dd20 / N) * 100),
    probGain10Pct: Math.round((gain10 / N) * 100),
    stressedVolPct,
    worstContributor: sortedContribs[0] ?? null,
    bestContributor: sortedContribs[sortedContribs.length - 1] ?? null,
  };
}
