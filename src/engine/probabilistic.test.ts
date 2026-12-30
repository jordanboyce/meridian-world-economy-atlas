import { describe, expect, it } from 'vitest';
import {
  answerCountryQuestion,
  answerGlobalQuestion,
  buildCountryFactPacket,
  buildDeterministicExplanation,
  buildGlobalFactPacket,
} from '../ai/localExplainer';
import { COUNTRY_BY_ISO3, WORLD_ECONOMY_DATA } from '../data/dataset';
import { SCENARIO_PRESETS } from '../data/reference/scenarios';
import { computeGlobalGraphAnalytics } from './graphAnalytics';
import {
  classifyEpistemicTier,
  computeCountryDataConfidence,
  findCountryBreakingScenarios,
  runLivePriorMonteCarlo,
  runProbabilisticSimulation,
  summarizeDistribution,
} from './probabilistic';
import { EMPTY_SIMULATION, runSimulation } from './simulator';
import type { LivePriorSignal, SimulationConfig } from '../types/economy';

describe('Probabilistic Risk Assessment & Uncertainty Principle Engine', () => {
  it('summarizes distributions with strictly ordered quantiles and valid CVaR', () => {
    const samples = [-8.2, -5.1, -3.4, -2.1, -1.8, -1.2, -0.8, -0.5, 0.2, 1.1];
    const lowTail = summarizeDistribution(samples, true, 2);
    expect(lowTail.cvar10).toBeLessThanOrEqual(lowTail.p10);
    expect(lowTail.p10).toBeLessThanOrEqual(lowTail.p25);
    expect(lowTail.p25).toBeLessThanOrEqual(lowTail.p50);
    expect(lowTail.p50).toBeLessThanOrEqual(lowTail.p75);
    expect(lowTail.p75).toBeLessThanOrEqual(lowTail.p90);
    expect(lowTail.stdDev).toBeGreaterThan(0);

    const highTail = summarizeDistribution(samples, false, 2);
    expect(highTail.cvar10).toBeGreaterThanOrEqual(highTail.p90);
  });

  it('produces reproducible, well-ordered Monte Carlo ensembles for Hormuz closure', () => {
    const hormuz = SCENARIO_PRESETS.find((p) => p.id === 'hormuz_closure')!;
    const cfg: SimulationConfig = { ...hormuz.config, activePresetId: hormuz.id };

    const runA = runProbabilisticSimulation(WORLD_ECONOMY_DATA, cfg, {
      iterations: 120,
      uncertaintyRegime: 'standard',
      enableReflexiveFeedback: true,
    });
    const runB = runProbabilisticSimulation(WORLD_ECONOMY_DATA, cfg, {
      iterations: 120,
      uncertaintyRegime: 'standard',
      enableReflexiveFeedback: true,
    });

    expect(runA.worldGdp).toEqual(runB.worldGdp);
    expect(runA.worldGdp.cvar10).toBeLessThanOrEqual(runA.worldGdp.p10);
    expect(runA.worldGdp.p10).toBeLessThan(runA.worldGdp.p50);
    expect(runA.worldGdp.p50).toBeLessThan(runA.worldGdp.p90);
    expect(runA.worldGdp.p50).toBeLessThan(-0.3);
    expect(runA.timelineFan).toHaveLength(8);
    expect(runA.uncertaintyDrivers.length).toBeGreaterThanOrEqual(3);
    expect(runA.reflexiveEvents.length).toBeGreaterThan(0);

    // Every mapped country should maintain quantile monotonicity
    for (const c of WORLD_ECONOMY_DATA.countries.slice(0, 40)) {
      const r = runA.countryRisk[c.iso3];
      expect(r).toBeDefined();
      expect(r.gdp.cvar10).toBeLessThanOrEqual(r.gdp.p10 + 0.01);
      expect(r.gdp.p10).toBeLessThanOrEqual(r.gdp.p50 + 0.01);
      expect(r.gdp.p50).toBeLessThanOrEqual(r.gdp.p90 + 0.01);
    }
  });

  it('widens tail risk and spread under Fat-Tail regime compared to Tight regime', () => {
    const hormuz = SCENARIO_PRESETS.find((p) => p.id === 'hormuz_closure')!;
    const cfg: SimulationConfig = { ...hormuz.config, activePresetId: hormuz.id };

    const tight = runProbabilisticSimulation(WORLD_ECONOMY_DATA, cfg, {
      iterations: 140,
      uncertaintyRegime: 'tight',
      enableReflexiveFeedback: true,
    });
    const fat = runProbabilisticSimulation(WORLD_ECONOMY_DATA, cfg, {
      iterations: 140,
      uncertaintyRegime: 'fat_tail',
      enableReflexiveFeedback: true,
    });

    const tightSpread = tight.worldGdp.p90 - tight.worldGdp.p10;
    const fatSpread = fat.worldGdp.p90 - fat.worldGdp.p10;
    expect(fatSpread).toBeGreaterThan(tightSpread);
    expect(fat.worldGdp.cvar10).toBeLessThan(tight.worldGdp.cvar10);
  });

  it('enforces Epistemic Uncertainty Principle: speculative forces carry wider spread than grounded shocks', () => {
    const groundedCfg: SimulationConfig = {
      ...EMPTY_SIMULATION,
      chokepointShocks: { hormuz: 65 },
      durationMonths: 6,
    };
    const speculativeCfg: SimulationConfig = {
      ...EMPTY_SIMULATION,
      techShifts: { fort_knox_empty: 65 },
      durationMonths: 6,
    };

    expect(classifyEpistemicTier(groundedCfg).tier).toBe('grounded');
    expect(classifyEpistemicTier(speculativeCfg).tier).toBe('speculative');
    expect(classifyEpistemicTier(speculativeCfg).severitySpreadMultiplier).toBeGreaterThan(
      classifyEpistemicTier(groundedCfg).severitySpreadMultiplier
    );
  });

  it('assigns higher epistemic data confidence to complete G7 economies than opaque economies', () => {
    const jpn = COUNTRY_BY_ISO3.get('JPN')!;
    const cub = COUNTRY_BY_ISO3.get('CUB')!;
    const confJpn = computeCountryDataConfidence(jpn, WORLD_ECONOMY_DATA.corridors);
    const confCub = computeCountryDataConfidence(cub, WORLD_ECONOMY_DATA.corridors);

    expect(confJpn.score).toBeGreaterThan(confCub.score);
    expect(confJpn.label).toBe('High');
    expect(confCub.missingCoreIndicators).toBeGreaterThan(confJpn.missingCoreIndicators);
  });

  it('runs Live Market-Odds Bernoulli Monte Carlo proportionally to crowd probabilities', () => {
    const lowOddsSignals: LivePriorSignal[] = [
      {
        id: 'm1',
        question: 'Strait of Hormuz closed before July?',
        probabilityPct: 12,
        kind: 'chokepoint',
        targetId: 'hormuz',
        label: 'Simulate Hormuz shock',
      },
    ];
    const highOddsSignals: LivePriorSignal[] = [
      {
        id: 'm2',
        question: 'Strait of Hormuz closed before July?',
        probabilityPct: 78,
        kind: 'chokepoint',
        targetId: 'hormuz',
        label: 'Simulate Hormuz shock',
      },
    ];

    const lowRes = runLivePriorMonteCarlo(WORLD_ECONOMY_DATA, lowOddsSignals, { iterations: 120 });
    const highRes = runLivePriorMonteCarlo(WORLD_ECONOMY_DATA, highOddsSignals, { iterations: 120 });

    expect(highRes.probabilistic.isLivePriorMode).toBe(true);
    expect(highRes.probabilistic.worldGdp.mean).toBeLessThan(lowRes.probabilistic.worldGdp.mean);
    expect(highRes.probabilistic.worldGdp.cvar10).toBeLessThanOrEqual(lowRes.probabilistic.worldGdp.cvar10);
  });

  it('identifies country-specific Red-Team breaking scenarios for Japan', () => {
    const jpn = COUNTRY_BY_ISO3.get('JPN')!;
    const breakers = findCountryBreakingScenarios(WORLD_ECONOMY_DATA, jpn);

    expect(breakers).toHaveLength(3);
    expect(breakers[0].projectedTailP10GdpPct).toBeLessThan(-1.5);
    expect(breakers[0].projectedTailP10GdpPct).toBeLessThanOrEqual(breakers[0].projectedMedianGdpPct);
  });

  it('surfaces Monte Carlo ranges and data confidence inside localExplainer fact packets and Q&A', async () => {
    const hormuz = SCENARIO_PRESETS.find((p) => p.id === 'hormuz_closure')!;
    const cfg: SimulationConfig = { ...hormuz.config, activePresetId: hormuz.id };
    const sim = runSimulation(WORLD_ECONOMY_DATA, cfg);
    const mc = runProbabilisticSimulation(WORLD_ECONOMY_DATA, cfg, { iterations: 100 });
    const graph = computeGlobalGraphAnalytics(WORLD_ECONOMY_DATA, cfg);
    const jpn = COUNTRY_BY_ISO3.get('JPN')!;

    const countryPacket = buildCountryFactPacket(jpn, sim.countryImpacts.JPN, cfg, {
      simulation: sim,
      probabilistic: mc,
      graphAnalytics: graph,
    });
    expect(countryPacket).toContain('Monte Carlo Risk Ensemble');
    expect(countryPacket).toContain('Epistemic Data Confidence');

    const globalPacket = buildGlobalFactPacket(sim, cfg, graph, [], mc);
    expect(globalPacket).toContain('Monte Carlo Global Ensemble');
    expect(globalPacket).toContain('Reflexive Policy Triggers');

    const brief = buildDeterministicExplanation(jpn, sim.countryImpacts.JPN, cfg, 'plain', mc);
    expect(brief.paragraphs[0]).toContain('Monte Carlo');

    const countryAns = await answerCountryQuestion({
      question: 'What is the worst-case tail risk and confidence for Japan?',
      country: jpn,
      impact: sim.countryImpacts.JPN,
      simConfig: cfg,
      lens: 'plain',
      context: { simulation: sim, probabilistic: mc, graphAnalytics: graph },
      skipBrowserAi: true,
    });
    expect(countryAns.text).toContain('CVaR');
    expect(countryAns.text).toContain('Data confidence');

    const globalAns = await answerGlobalQuestion({
      question: 'What is the worst-case tail risk and what drives uncertainty?',
      simulation: sim,
      probabilistic: mc,
      simConfig: cfg,
      graphAnalytics: graph,
      lens: 'plain',
      skipBrowserAi: true,
    });
    expect(globalAns.text).toContain('Monte Carlo');
    expect(globalAns.text).toContain('CVaR');
  });
});
