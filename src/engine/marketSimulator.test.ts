import { describe, expect, it } from 'vitest';
import { WORLD_ECONOMY_DATA } from '../data/dataset';
import type { MarketQuote, SimulationConfig } from '../types/economy';
import {
  resolveFactorProfile,
  runMarketProbabilisticSimulation,
  runPortfolioStressTest,
} from './marketSimulator';
import { DEFAULT_MC_OPTIONS, runProbabilisticSimulation } from './probabilistic';
import { EMPTY_SIMULATION, runSimulation } from './simulator';

const SAMPLE_QUOTES: MarketQuote[] = [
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
    isLive: true,
    price: 7200,
    change1dPct: -0.4,
    change1mPct: 1.2,
    annualizedVolPct: 16,
    sparkline: [7100, 7150, 7200],
    marketTime: '2027-01-01T00:00:00Z',
  },
  {
    symbol: 'SOXX',
    name: 'iShares Semiconductor ETF',
    shortName: 'Semiconductors',
    assetClass: 'sector',
    unit: 'USD',
    currency: 'USD',
    exchange: 'NMS',
    sector: 'Technology',
    industry: 'Semiconductors',
    isYield: false,
    isCustom: false,
    isLive: true,
    price: 135,
    change1dPct: -1.1,
    change1mPct: -2.0,
    annualizedVolPct: 35,
    sparkline: [140, 138, 135],
    marketTime: '2027-01-01T00:00:00Z',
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
    isLive: true,
    price: 80,
    change1dPct: 0.5,
    change1mPct: 2.1,
    annualizedVolPct: 30,
    sparkline: [78, 79, 80],
    marketTime: '2027-01-01T00:00:00Z',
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
    isLive: true,
    price: 3500,
    change1dPct: 0.3,
    change1mPct: 3.4,
    annualizedVolPct: 16,
    sparkline: [3420, 3460, 3500],
    marketTime: '2027-01-01T00:00:00Z',
  },
  {
    symbol: 'URA',
    name: 'Uranium ETF',
    shortName: 'Uranium / SMR',
    assetClass: 'sector',
    unit: 'USD',
    currency: 'USD',
    exchange: 'PCX',
    sector: 'Energy',
    industry: 'Uranium & Nuclear',
    isYield: false,
    isCustom: false,
    isLive: true,
    price: 30,
    change1dPct: 0.2,
    change1mPct: 1.0,
    annualizedVolPct: 36,
    sparkline: [29.5, 29.8, 30],
    marketTime: '2027-01-01T00:00:00Z',
  },
  {
    symbol: '^TNX',
    name: 'US 10Y Treasury Yield',
    shortName: 'US 10Y Yield',
    assetClass: 'rates_fx',
    unit: '%',
    currency: 'USD',
    exchange: 'CBT',
    sector: 'Rates',
    industry: 'Sovereign Yield',
    isYield: true,
    isCustom: false,
    isLive: true,
    price: 4.8,
    change1dPct: 0.1,
    change1mPct: 0.4,
    annualizedVolPct: 16,
    sparkline: [4.75, 4.78, 4.8],
    marketTime: '2027-01-01T00:00:00Z',
  },
];

describe('Financial Markets & Commodities Monte Carlo PRA Engine', () => {
  it('spikes crude oil and gold while pressuring equities under a Strait of Hormuz closure', () => {
    const cfg: SimulationConfig = {
      ...EMPTY_SIMULATION,
      chokepointShocks: { hormuz: 90 },
      durationMonths: 6,
    };
    const sim = runSimulation(WORLD_ECONOMY_DATA, cfg);
    const pra = runProbabilisticSimulation(WORLD_ECONOMY_DATA, cfg, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 60,
    });
    const mkt = runMarketProbabilisticSimulation(SAMPLE_QUOTES, cfg, sim, pra, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 160,
    });

    const oil = mkt.forecasts.find((f) => f.quote.symbol === 'CL=F')!;
    const gold = mkt.forecasts.find((f) => f.quote.symbol === 'GC=F')!;
    const spx = mkt.forecasts.find((f) => f.quote.symbol === '^GSPC')!;

    expect(oil.returnDist.p50).toBeGreaterThan(20);
    expect(gold.returnDist.p50).toBeGreaterThan(5);
    expect(spx.returnDist.p50).toBeLessThan(0);
    expect(oil.priceDist.p10).toBeLessThanOrEqual(oil.priceDist.p50);
    expect(oil.priceDist.p50).toBeLessThanOrEqual(oil.priceDist.p90);
    expect(oil.horizonFan).toHaveLength(6);
  });

  it('surges Uranium ETF and depresses Crude Oil under a Nuclear SMR Takeoff', () => {
    const cfg: SimulationConfig = {
      ...EMPTY_SIMULATION,
      techShifts: { nuclear_renaissance: 90 },
      durationMonths: 12,
    };
    const sim = runSimulation(WORLD_ECONOMY_DATA, cfg);
    const pra = runProbabilisticSimulation(WORLD_ECONOMY_DATA, cfg, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 60,
    });
    const mkt = runMarketProbabilisticSimulation(SAMPLE_QUOTES, cfg, sim, pra, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 160,
    });

    const ura = mkt.forecasts.find((f) => f.quote.symbol === 'URA')!;
    const oil = mkt.forecasts.find((f) => f.quote.symbol === 'CL=F')!;
    expect(ura.returnDist.p50).toBeGreaterThan(25);
    expect(oil.returnDist.p50).toBeLessThan(-5);
  });

  it('widens return dispersion and deepens tail CVaR under Fat-Tail regime compared to Tight regime', () => {
    const cfg: SimulationConfig = {
      ...EMPTY_SIMULATION,
      chokepointShocks: { taiwan_strait: 80 },
      durationMonths: 6,
    };
    const sim = runSimulation(WORLD_ECONOMY_DATA, cfg);
    const praTight = runProbabilisticSimulation(WORLD_ECONOMY_DATA, cfg, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 50,
      uncertaintyRegime: 'tight',
    });
    const praFat = runProbabilisticSimulation(WORLD_ECONOMY_DATA, cfg, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 50,
      uncertaintyRegime: 'fat_tail',
    });

    const mktTight = runMarketProbabilisticSimulation(SAMPLE_QUOTES, cfg, sim, praTight, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 180,
      uncertaintyRegime: 'tight',
    });
    const mktFat = runMarketProbabilisticSimulation(SAMPLE_QUOTES, cfg, sim, praFat, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 180,
      uncertaintyRegime: 'fat_tail',
    });

    const soxxTight = mktTight.forecasts.find((f) => f.quote.symbol === 'SOXX')!;
    const soxxFat = mktFat.forecasts.find((f) => f.quote.symbol === 'SOXX')!;

    expect(soxxFat.returnDist.p90 - soxxFat.returnDist.p10).toBeGreaterThan(
      soxxTight.returnDist.p90 - soxxTight.returnDist.p10
    );
    expect(soxxFat.returnDist.cvar10).toBeLessThan(soxxTight.returnDist.cvar10);
  });

  it('auto-maps arbitrary Yahoo Finance custom tickers like TSM and LMT to domain profiles', () => {
    const tsm: MarketQuote = {
      ...SAMPLE_QUOTES[1],
      symbol: 'TSM',
      name: 'Taiwan Semiconductor Manufacturing',
      shortName: 'TSMC',
      sector: 'Technology',
      industry: 'Semiconductors',
      isCustom: true,
    };
    const lmt: MarketQuote = {
      ...SAMPLE_QUOTES[1],
      symbol: 'LMT',
      name: 'Lockheed Martin Corporation',
      shortName: 'Lockheed Martin',
      sector: 'Industrials',
      industry: 'Aerospace & Defense',
      isCustom: true,
    };

    expect(resolveFactorProfile(tsm).countryBetas?.TWN).toBeGreaterThan(2);
    expect(resolveFactorProfile(lmt).techSensitivity?.regional_war_escalation).toBeGreaterThan(15);
  });

  it('computes correlated portfolio stress tests showing Gold cushioning an equity drawdown', () => {
    const cfg: SimulationConfig = {
      ...EMPTY_SIMULATION,
      chokepointShocks: { hormuz: 85 },
      durationMonths: 6,
    };
    const sim = runSimulation(WORLD_ECONOMY_DATA, cfg);
    const pra = runProbabilisticSimulation(WORLD_ECONOMY_DATA, cfg, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 50,
    });
    const mkt = runMarketProbabilisticSimulation(SAMPLE_QUOTES, cfg, sim, pra, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 160,
    });

    const equityOnly = runPortfolioStressTest([{ symbol: '^GSPC', weightPct: 100 }], mkt)!;
    const hedged = runPortfolioStressTest(
      [
        { symbol: '^GSPC', weightPct: 50 },
        { symbol: 'GC=F', weightPct: 50 },
      ],
      mkt
    )!;

    expect(hedged.returnDist.p50).toBeGreaterThan(equityOnly.returnDist.p50);
    expect(hedged.returnDist.cvar10).toBeGreaterThan(equityOnly.returnDist.cvar10);
    expect(hedged.bestContributor?.symbol).toBe('GC=F');
  });
});
