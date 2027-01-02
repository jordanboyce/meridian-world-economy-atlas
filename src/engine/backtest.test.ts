import { describe, expect, it } from 'vitest';
import { WORLD_ECONOMY_DATA } from '../data/dataset';
import type { MarketQuote, SimulationConfig } from '../types/economy';
import { buildEconomyAuditCsv, buildMarketsAuditCsv } from '../utils/exportAudit';
import { runHistoricalBacktests } from './backtest';
import { runMarketProbabilisticSimulation } from './marketSimulator';
import { DEFAULT_MC_OPTIONS, runProbabilisticSimulation } from './probabilistic';
import { EMPTY_SIMULATION, runSimulation } from './simulator';

describe('Data Truthfulness, Provenance Integrity & Historical Crisis Backtesting', () => {
  it('verifies generated dataset integrity gates, SHA-256 fingerprint, and WB-vs-IMF reconciliation audit', () => {
    const integrity = WORLD_ECONOMY_DATA.provenance.integrity;
    expect(integrity).toBeDefined();
    expect(integrity!.sha256).toMatch(/^[a-f0-9]{16}$/);
    expect(integrity!.checks.length).toBeGreaterThanOrEqual(5);
    expect(integrity!.checks.every((c) => c.passed)).toBe(true);
    expect(integrity!.reconciledCountriesCount).toBeGreaterThan(140);

    const usa = WORLD_ECONOMY_DATA.countries.find((c) => c.iso3 === 'USA')!;
    expect(usa.sourceAudit).toBeDefined();
    expect(usa.sourceAudit!.gdpSource).toBe('worldbank');
    expect(usa.sourceAudit!.reconciledStatus).toBe('verified');
  });

  it('produces strong directional calibration across 4 documented historical crises', () => {
    const scorecard = runHistoricalBacktests(WORLD_ECONOMY_DATA);
    expect(scorecard.cases).toHaveLength(4);
    expect(scorecard.totalMetrics).toBeGreaterThanOrEqual(16);
    expect(scorecard.directionalPct).toBeGreaterThanOrEqual(75);
    expect(scorecard.inBandPct).toBeGreaterThanOrEqual(50);

    for (const c of scorecard.cases) {
      expect(c.metrics.length).toBeGreaterThanOrEqual(4);
      for (const m of c.metrics) {
        expect(m.modeledP10).toBeLessThanOrEqual(m.modeledP90);
      }
    }
  });

  it('incorporates 1Y empirical Yahoo betas & respects analyst assumption override sliders', () => {
    const quotes: MarketQuote[] = [
      {
        symbol: '^GSPC',
        name: 'S&P 500',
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
        change1dPct: 0,
        change1mPct: 0,
        annualizedVolPct: 16,
        sparkline: [7200],
        marketTime: '2027-01-01T00:00:00Z',
        empirical: {
          sampleDays: 250,
          vol3mPct: 18,
          vol1yPct: 16,
          betaToSpx: 1.0,
          corrToSpx: 1.0,
          corrToOil: -0.2,
          corrToGold: 0.2,
          corrToYield10y: -0.1,
          corrToDxy: -0.1,
        },
      },
      {
        symbol: 'NVDA',
        name: 'NVIDIA Corporation',
        shortName: 'NVIDIA',
        assetClass: 'equity',
        unit: 'USD',
        currency: 'USD',
        exchange: 'NMS',
        sector: 'Technology',
        industry: 'Semiconductors',
        isYield: false,
        isCustom: true,
        isLive: true,
        price: 135,
        change1dPct: 0,
        change1mPct: 0,
        annualizedVolPct: 55,
        sparkline: [135],
        marketTime: '2027-01-01T00:00:00Z',
        empirical: {
          sampleDays: 250,
          vol3mPct: 60,
          vol1yPct: 50,
          betaToSpx: 2.4,
          corrToSpx: 0.74,
          corrToOil: -0.15,
          corrToGold: 0.25,
          corrToYield10y: 0.05,
          corrToDxy: -0.05,
        },
      },
    ];

    const cfg: SimulationConfig = {
      ...EMPTY_SIMULATION,
      chokepointShocks: { hormuz: 85 },
      durationMonths: 6,
    };
    const sim = runSimulation(WORLD_ECONOMY_DATA, cfg);
    const pra = runProbabilisticSimulation(WORLD_ECONOMY_DATA, cfg, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 40,
    });

    const baseMkt = runMarketProbabilisticSimulation(quotes, cfg, sim, pra, {
      ...DEFAULT_MC_OPTIONS,
      iterations: 140,
    });
    const scaledMkt = runMarketProbabilisticSimulation(
      quotes,
      cfg,
      sim,
      pra,
      { ...DEFAULT_MC_OPTIONS, iterations: 140 },
      { empiricalBetaScale: 1.6, structuralShockScale: 1.5 }
    );

    const nvdaBase = baseMkt.forecasts.find((f) => f.quote.symbol === 'NVDA')!;
    const nvdaScaled = scaledMkt.forecasts.find((f) => f.quote.symbol === 'NVDA')!;

    expect(nvdaBase.usedEmpiricalCalibration).toBe(true);
    expect(Math.abs(nvdaBase.empiricalBetaComponentPct)).toBeGreaterThan(1);
    expect(Math.abs(nvdaScaled.returnDist.p50)).toBeGreaterThan(Math.abs(nvdaBase.returnDist.p50));

    // Verify CSV audit export includes provenance columns
    const mktCsv = buildMarketsAuditCsv(baseMkt, cfg);
    expect(mktCsv).toContain('empirical_spx_beta_1y');
    expect(mktCsv).toContain('LIVE_YAHOO');
    expect(mktCsv).toContain('NVDA');

    const econCsv = buildEconomyAuditCsv(WORLD_ECONOMY_DATA, sim, pra);
    expect(econCsv).toContain('wb_imf_reconciled_status');
    expect(econCsv).toContain('https://data.worldbank.org/country/USA');
  });
});
