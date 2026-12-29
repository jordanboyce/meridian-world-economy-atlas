import { afterEach, describe, expect, it } from 'vitest';
import rawDataset from '../data/generated/world-economy.json';
import { SCENARIO_PRESETS } from '../data/reference/scenarios';
import {
  buildSupplyGraph,
  computeGlobalGraphAnalytics,
  countryNodeId,
  findContagionPaths,
} from '../engine/graphAnalytics';
import { EMPTY_SIMULATION, runSimulation } from '../engine/simulator';
import type { WorldEconomyDataset } from '../types/economy';
import {
  answerCountryQuestion,
  answerGlobalQuestion,
  buildCountryFactPacket,
  buildDeterministicExplanation,
  buildDeterministicGlobalBrief,
  buildGlobalFactPacket,
  detectBrowserFamily,
  findMentionedCountries,
  getBrowserAiHint,
} from './localExplainer';

const dataset = rawDataset as unknown as WorldEconomyDataset;
const japan = dataset.countries.find((c) => c.iso3 === 'JPN')!;
const cuba = dataset.countries.find((c) => c.iso3 === 'CUB')!;
const graph = buildSupplyGraph(dataset);
const graphAnalytics = computeGlobalGraphAnalytics(dataset);

afterEach(() => {
  delete (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel;
});

describe('Local Browser AI & Deterministic Socioeconomic / Political Explainer', () => {
  it('detects browser families cleanly and returns honest Chrome-first guidance', () => {
    expect(detectBrowserFamily('Mozilla/5.0 (X11; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0')).toBe('firefox');
    expect(detectBrowserFamily('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15')).toBe('safari');
    expect(detectBrowserFamily('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36')).toBe('chrome');
    expect(detectBrowserFamily('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/148.0.0.0 Safari/537.36 Edg/148.0.0.0')).toBe('edge');
    expect(detectBrowserFamily('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1')).toBe('mobile');

    expect(getBrowserAiHint('unavailable', 'firefox')).toMatch(/Chrome desktop/i);
    expect(getBrowserAiHint('available', 'chrome')).toMatch(/on-device AI active/i);
  });

  it('builds an enriched fact packet with live macro metrics, graph leverage, contagion paths & benchmarks', () => {
    const cubaPreset = SCENARIO_PRESETS.find((p) => p.id === 'cuba_caribbean_escalation')!;
    const cfg = { ...cubaPreset.config, activePresetId: cubaPreset.id };
    const sim = runSimulation(dataset, cfg);
    const jpnPaths = findContagionPaths(graph, countryNodeId('JPN'), 3, 3);

    const cubaPacket = buildCountryFactPacket(cuba, sim.countryImpacts.CUB, cfg, {
      simulation: sim,
      graphAnalytics,
    });
    expect(cubaPacket).toContain('Country: Cuba (CUB)');
    expect(cubaPacket).toContain('Active Simulation (6 months)');
    expect(cubaPacket).toContain('Primary causal drivers:');
    expect(cubaPacket).toContain('Historical yardstick:');

    const jpnPacket = buildCountryFactPacket(japan, sim.countryImpacts.JPN, cfg, {
      simulation: sim,
      graphScore: graphAnalytics.nodeScores[countryNodeId('JPN')],
      contagionPaths: jpnPaths,
      graphAnalytics,
    });
    expect(jpnPacket).toContain('Network Graph Leverage: Systemic PageRank');
    expect(jpnPacket).toContain('Top Multi-Hop Contagion Paths:');
  });

  it('produces distinct plain-English, household/socioeconomic, and political-science briefs', () => {
    const nucPreset = SCENARIO_PRESETS.find((p) => p.id === 'nuclear_renaissance_wave')!;
    const cfg = { ...nucPreset.config, activePresetId: nucPreset.id };
    const sim = runSimulation(dataset, cfg);

    const plain = buildDeterministicExplanation(japan, sim.countryImpacts.JPN, cfg, 'plain');
    const households = buildDeterministicExplanation(japan, sim.countryImpacts.JPN, cfg, 'socioeconomic');
    const politics = buildDeterministicExplanation(japan, sim.countryImpacts.JPN, cfg, 'political');

    expect(plain.headline).toContain('Japan');
    expect(households.paragraphs.join(' ')).toMatch(/households|workforce|aged 65\+/i);
    expect(politics.paragraphs.join(' ')).toMatch(/public debt|fiscal|legitimacy|diplomatic/i);
  });

  it('parses natural-language country comparisons and answers with head-to-head data instead of repeating the top brief', async () => {
    const hormuzPreset = SCENARIO_PRESETS.find((p) => p.id === 'hormuz_closure')!;
    const cfg = { ...hormuzPreset.config, activePresetId: hormuzPreset.id };
    const sim = runSimulation(dataset, cfg);

    const mentioned = findMentionedCountries('Why does Hormuz hurt Japan more than the US?', dataset.countries);
    expect(mentioned.map((c) => c.iso3)).toEqual(['JPN', 'USA']);

    const brief = buildDeterministicExplanation(japan, sim.countryImpacts.JPN, cfg, 'plain');
    const compareRes = await answerCountryQuestion({
      question: 'Compare Japan and Germany under this shock',
      country: japan,
      impact: sim.countryImpacts.JPN,
      simConfig: cfg,
      lens: 'plain',
      context: { simulation: sim, graphAnalytics },
    });

    expect(compareRes.engine).toBe('deterministic');
    expect(compareRes.text).toContain('Japan');
    expect(compareRes.text).toContain('Germany');
    expect(compareRes.text).toMatch(/percentage-point gap/i);
    expect(compareRes.text).not.toBe(brief.paragraphs.join(' '));

    const routeRes = await answerCountryQuestion({
      question: 'Which chokepoints and multi-hop graph paths expose Japan?',
      country: japan,
      impact: sim.countryImpacts.JPN,
      simConfig: cfg,
      lens: 'plain',
      context: {
        simulation: sim,
        graphAnalytics,
        contagionPaths: findContagionPaths(graph, countryNodeId('JPN'), 3, 3),
      },
    });
    expect(routeRes.text).toMatch(/Hormuz|Malacca/i);
    expect(routeRes.text).toMatch(/PageRank/i);
  });

  it('answers global overview questions (historical scale, bottlenecks, and two-country comparisons) and supports Chrome AI streaming', async () => {
    const hormuzPreset = SCENARIO_PRESETS.find((p) => p.id === 'hormuz_closure')!;
    const cfg = { ...hormuzPreset.config, activePresetId: hormuzPreset.id };
    const sim = runSimulation(dataset, cfg);

    const globalPacket = buildGlobalFactPacket(sim, cfg, graphAnalytics);
    expect(globalPacket).toContain('Top Chokepoint Bottlenecks');
    expect(globalPacket).toContain('Historical Yardstick:');

    const globalBrief = buildDeterministicGlobalBrief(sim, cfg, graphAnalytics, 'plain');
    expect(globalBrief.headline).toContain('world economy');

    const histRes = await answerGlobalQuestion({
      question: 'How big is this compared to 1973 or 2008?',
      simulation: sim,
      simConfig: cfg,
      graphAnalytics,
      lens: 'plain',
    });
    expect(histRes.engine).toBe('deterministic');
    expect(histRes.text).toMatch(/1973|2008|2020|2022/);

    const compareGlobal = await answerGlobalQuestion({
      question: 'Why does Hormuz hurt Japan more than the US?',
      simulation: sim,
      simConfig: cfg,
      graphAnalytics,
      lens: 'plain',
    });
    expect(compareGlobal.text).toContain('Japan');
    expect(compareGlobal.text).toContain('United States');

    // Mock Chrome/Edge LanguageModel streaming for Global Q&A
    let streamed = '';
    (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        promptStreaming: async function* () {
          yield 'Japan imports far more ';
          yield 'Hormuz energy than the US.';
        },
        prompt: async () => 'Fallback prompt',
        destroy: () => {},
      }),
    };

    const aiRes = await answerGlobalQuestion({
      question: 'Why does Hormuz hurt Japan more than the US?',
      simulation: sim,
      simConfig: cfg,
      graphAnalytics,
      lens: 'plain',
      onStreamChunk: (partial) => {
        streamed = partial;
      },
    });
    expect(aiRes.engine).toBe('browser_ai');
    expect(aiRes.text).toBe('Japan imports far more Hormuz energy than the US.');
    expect(streamed).toBe('Japan imports far more Hormuz energy than the US.');
  });

  it('uses on-device Chrome/Edge LanguageModel streaming for country Q&A when available', async () => {
    let streamed = '';
    (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        promptStreaming: async function* () {
          yield 'Lower energy costs ';
          yield 'ease household utility bills.';
        },
        prompt: async () => 'Fallback prompt',
        destroy: () => {},
      }),
    };

    const res = await answerCountryQuestion({
      question: 'How does this affect utility bills?',
      country: japan,
      impact: undefined,
      simConfig: EMPTY_SIMULATION,
      lens: 'socioeconomic',
      onStreamChunk: (partial) => {
        streamed = partial;
      },
    });

    expect(res.engine).toBe('browser_ai');
    expect(res.text).toBe('Lower energy costs ease household utility bills.');
    expect(streamed).toBe('Lower energy costs ease household utility bills.');
  });

  it('never hangs if Chromium LanguageModel.availability() stalls and falls back cleanly', async () => {
    (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel = {
      availability: () => new Promise(() => {}), // stalls forever
      create: async () => {
        throw new Error('should not be called');
      },
    };

    const res = await answerCountryQuestion({
      question: 'Compare Japan and Germany',
      country: japan,
      impact: undefined,
      simConfig: EMPTY_SIMULATION,
      lens: 'plain',
      skipBrowserAi: true,
    });

    expect(res.engine).toBe('deterministic');
    expect(res.text).toContain('Japan');
    expect(res.text).toContain('Germany');
  });
});
