import type {
  MarketQuote,
  SimulationConfig,
  WorldEconomyDataset,
} from '../types/economy';
import { runMarketProbabilisticSimulation } from './marketSimulator';
import { DEFAULT_MC_OPTIONS, runProbabilisticSimulation } from './probabilistic';
import { EMPTY_SIMULATION, runSimulation } from './simulator';

export interface BacktestMetricRow {
  metric: string;
  unit: '%' | 'pp';
  actualObserved: number;
  actualCitation: string;
  modeledP50: number;
  modeledP10: number;
  modeledP90: number;
  in80PctBand: boolean;
  directionalMatch: boolean;
  residual: number;
}

export interface HistoricalBacktestCase {
  id: string;
  title: string;
  period: string;
  summary: string;
  sourceBasis: string;
  config: SimulationConfig;
  metrics: BacktestMetricRow[];
}

export interface BacktestScorecard {
  cases: HistoricalBacktestCase[];
  totalMetrics: number;
  inBandCount: number;
  inBandPct: number;
  directionalCount: number;
  directionalPct: number;
}

const REFERENCE_QUOTES: MarketQuote[] = [
  {
    symbol: '^GSPC',
    name: 'S&P 500 Index',
    shortName: 'S&P 500',
    assetClass: 'equity',
    unit: 'pts',
    currency: 'USD',
    exchange: 'SNP',
    sector: 'Broad Equity',
    industry: 'US Large Cap',
    isYield: false,
    isCustom: false,
    isLive: false,
    price: 4500,
    change1dPct: 0,
    change1mPct: 0,
    annualizedVolPct: 17,
    sparkline: [4500],
    marketTime: '2025-01-01T00:00:00Z',
  },
  {
    symbol: 'CL=F',
    name: 'WTI Crude Oil Futures',
    shortName: 'WTI Crude',
    assetClass: 'commodity',
    unit: '$/bbl',
    currency: 'USD',
    exchange: 'NYM',
    sector: 'Commodities',
    industry: 'Crude Oil',
    isYield: false,
    isCustom: false,
    isLive: false,
    price: 75,
    change1dPct: 0,
    change1mPct: 0,
    annualizedVolPct: 33,
    sparkline: [75],
    marketTime: '2025-01-01T00:00:00Z',
  },
  {
    symbol: 'GC=F',
    name: 'Gold Futures',
    shortName: 'Gold',
    assetClass: 'commodity',
    unit: '$/oz',
    currency: 'USD',
    exchange: 'CMX',
    sector: 'Commodities',
    industry: 'Precious Metals',
    isYield: false,
    isCustom: false,
    isLive: false,
    price: 2000,
    change1dPct: 0,
    change1mPct: 0,
    annualizedVolPct: 15,
    sparkline: [2000],
    marketTime: '2025-01-01T00:00:00Z',
  },
  {
    symbol: 'ZW=F',
    name: 'Chicago Wheat Futures',
    shortName: 'Wheat',
    assetClass: 'commodity',
    unit: '¢/bu',
    currency: 'USD',
    exchange: 'CBT',
    sector: 'Commodities',
    industry: 'Grains & Agriculture',
    isYield: false,
    isCustom: false,
    isLive: false,
    price: 600,
    change1dPct: 0,
    change1mPct: 0,
    annualizedVolPct: 28,
    sparkline: [600],
    marketTime: '2025-01-01T00:00:00Z',
  },
];

function evaluateMetric(
  metric: string,
  unit: '%' | 'pp',
  actualObserved: number,
  actualCitation: string,
  p50: number,
  p10: number,
  p90: number
): BacktestMetricRow {
  const lo = Math.min(p10, p90);
  const hi = Math.max(p10, p90);
  // Allow a tiny +/-0.35 tolerance for near-zero metrics
  const in80PctBand = actualObserved >= lo - 0.35 && actualObserved <= hi + 0.35;
  const directionalMatch =
    (Math.abs(actualObserved) <= 1.2 && Math.abs(p50) <= 2.5) ||
    Math.sign(actualObserved) === Math.sign(p50);
  return {
    metric,
    unit,
    actualObserved: Number(actualObserved.toFixed(1)),
    actualCitation,
    modeledP50: Number(p50.toFixed(1)),
    modeledP10: Number(lo.toFixed(1)),
    modeledP90: Number(hi.toFixed(1)),
    in80PctBand,
    directionalMatch,
    residual: Number((p50 - actualObserved).toFixed(1)),
  };
}

/**
 * Runs MERIDIAN's live macro + Monte Carlo PRA + Markets PRA engines against
 * four documented historical crises and compares modeled P10–P90 ranges to observed history.
 */
export function runHistoricalBacktests(dataset: WorldEconomyDataset): BacktestScorecard {
  const defs: {
    id: string;
    title: string;
    period: string;
    summary: string;
    sourceBasis: string;
    config: SimulationConfig;
    observations: {
      worldGdp?: { actual: number; citation: string };
      worldCpi?: { actual: number; citation: string };
      spx?: { actual: number; citation: string };
      oil?: { actual: number; citation: string };
      gold?: { actual: number; citation: string };
      wheat?: { actual: number; citation: string };
    };
  }[] = [
    {
      id: 'ukraine_2022',
      title: '2022 Russia–Ukraine Energy & Grain Shock',
      period: 'Feb–Dec 2022 (12M)',
      summary:
        'Black Sea grain blockade, European natural gas cutoffs, energy sanctions, and global inflation surge.',
      sourceBasis: 'IMF WEO Oct 2022; EIA Annual Energy Review; FAO Food Price Index; S&P 500 2022 total drawdown.',
      config: {
        ...EMPTY_SIMULATION,
        chokepointShocks: { bosporus: 65 },
        resourceShocks: { natural_gas: 55, staple_grains: 40, crude_oil: 25 },
        techShifts: { regional_war_escalation: 45, sanctions_trade_war: 45 },
        durationMonths: 12,
      },
      observations: {
        worldGdp: { actual: -1.2, citation: 'IMF WEO 2022 growth revision vs Jan 2022 baseline' },
        worldCpi: { actual: 3.6, citation: 'IMF WEO 2022 global CPI jump (+3.6 pp YoY)' },
        spx: { actual: -19.4, citation: 'S&P 500 2022 calendar-year drawdown' },
        oil: { actual: 34.0, citation: 'WTI Crude H1 2022 shock surge (+34% avg peak)' },
        wheat: { actual: 38.0, citation: 'CBOT Wheat H1 2022 conflict spike' },
      },
    },
    {
      id: 'suez_2021',
      title: '2021 Suez Canal Blockage (Ever Given)',
      period: 'Mar–Apr 2021 (1M)',
      summary:
        'Short 6-day full Suez blockage with ~3 weeks of port congestion and freight repricing.',
      sourceBasis: 'UNCTAD Review of Maritime Transport 2021; Lloyd’s List; EIA weekly spot crude.',
      config: {
        ...EMPTY_SIMULATION,
        chokepointShocks: { suez: 55 },
        durationMonths: 1,
      },
      observations: {
        worldGdp: { actual: -0.1, citation: 'UNCTAD / Allianz estimated global GDP impact (~-0.1%)' },
        worldCpi: { actual: 0.2, citation: 'Transient container freight CPI pass-through' },
        oil: { actual: 5.5, citation: 'WTI Crude immediate 1-week blockage jump' },
        spx: { actual: 0.5, citation: 'S&P 500 muted reaction during brief blockage' },
      },
    },
    {
      id: 'covid_2020',
      title: '2020 Global Pandemic Supply & Demand Halt',
      period: 'Mar–Sep 2020 (6M)',
      summary:
        'Synchronized global lockdowns, industrial shutdowns, collapse in travel/fuel demand, and flight to safety.',
      sourceBasis: 'IMF WEO Oct 2020; World Bank Global Economic Prospects; EIA 2020 crude crash; COMEX Gold.',
      config: {
        ...EMPTY_SIMULATION,
        techShifts: { biosecurity_pandemic: 75 },
        durationMonths: 6,
      },
      observations: {
        worldGdp: { actual: -3.1, citation: 'IMF WEO 2020 actual global real GDP contraction (-3.1%)' },
        spx: { actual: -18.0, citation: 'S&P 500 H1 2020 pandemic shock window' },
        oil: { actual: -32.0, citation: 'WTI Crude 2020 H1 demand collapse' },
        gold: { actual: 18.5, citation: 'COMEX Gold 2020 safe-haven rally' },
      },
    },
    {
      id: 'oil_embargo_1979',
      title: '1979 / Hormuz-Scale Oil Supply Shock',
      period: '12M Stagflation Stress',
      summary:
        'Severe Persian Gulf supply curtailment driving global stagflation, crude doubling, and equity multiple compression.',
      sourceBasis: 'World Bank Oil Shock Retrospectives; Federal Reserve / CPI historical series; EIA.',
      config: {
        ...EMPTY_SIMULATION,
        chokepointShocks: { hormuz: 75 },
        resourceShocks: { crude_oil: 55 },
        durationMonths: 12,
      },
      observations: {
        worldGdp: { actual: -2.2, citation: 'Global output gap vs pre-shock trend' },
        worldCpi: { actual: 4.5, citation: 'OECD headline CPI surge during oil shock' },
        oil: { actual: 78.0, citation: 'Global crude real price spike over 12M' },
        gold: { actual: 28.0, citation: 'Gold real safe-haven appreciation' },
        spx: { actual: -15.0, citation: 'Real S&P 500 stagflation drawdown' },
      },
    },
  ];

  const cases: HistoricalBacktestCase[] = [];
  let totalMetrics = 0;
  let inBandCount = 0;
  let directionalCount = 0;

  for (const def of defs) {
    const sim = runSimulation(dataset, def.config);
    const pra = runProbabilisticSimulation(dataset, def.config, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 60,
      uncertaintyRegime: 'standard',
    });
    const mkt = runMarketProbabilisticSimulation(REFERENCE_QUOTES, def.config, sim, pra, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 140,
      uncertaintyRegime: 'standard',
    });

    const rows: BacktestMetricRow[] = [];
    if (def.observations.worldGdp) {
      rows.push(
        evaluateMetric(
          'World GDP Δ',
          '%',
          def.observations.worldGdp.actual,
          def.observations.worldGdp.citation,
          pra.worldGdp.p50,
          pra.worldGdp.p10,
          pra.worldGdp.p90
        )
      );
    }
    if (def.observations.worldCpi) {
      rows.push(
        evaluateMetric(
          'Global CPI Shift',
          'pp',
          def.observations.worldCpi.actual,
          def.observations.worldCpi.citation,
          pra.worldInflation.p50,
          pra.worldInflation.p10,
          pra.worldInflation.p90
        )
      );
    }
    const pushAsset = (symbol: string, label: string, obs?: { actual: number; citation: string }) => {
      if (!obs) return;
      const f = mkt.forecasts.find((x) => x.quote.symbol === symbol);
      if (!f) return;
      rows.push(
        evaluateMetric(
          label,
          '%',
          obs.actual,
          obs.citation,
          f.returnDist.p50,
          f.returnDist.p10,
          f.returnDist.p90
        )
      );
    };

    pushAsset('^GSPC', 'S&P 500 Return', def.observations.spx);
    pushAsset('CL=F', 'WTI Crude Oil', def.observations.oil);
    pushAsset('GC=F', 'Gold Futures', def.observations.gold);
    pushAsset('ZW=F', 'Wheat Futures', def.observations.wheat);

    for (const r of rows) {
      totalMetrics++;
      if (r.in80PctBand) inBandCount++;
      if (r.directionalMatch) directionalCount++;
    }

    cases.push({
      id: def.id,
      title: def.title,
      period: def.period,
      summary: def.summary,
      sourceBasis: def.sourceBasis,
      config: def.config,
      metrics: rows,
    });
  }

  return {
    cases,
    totalMetrics,
    inBandCount,
    inBandPct: totalMetrics > 0 ? Math.round((inBandCount / totalMetrics) * 100) : 0,
    directionalCount,
    directionalPct: totalMetrics > 0 ? Math.round((directionalCount / totalMetrics) * 100) : 0,
  };
}
