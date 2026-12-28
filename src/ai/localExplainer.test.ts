import { afterEach, describe, expect, it } from 'vitest';
import rawDataset from '../data/generated/world-economy.json';
import { SCENARIO_PRESETS } from '../data/reference/scenarios';
import { EMPTY_SIMULATION, runSimulation } from '../engine/simulator';
import type { WorldEconomyDataset } from '../types/economy';
import {
  answerCountryQuestion,
  buildCountryFactPacket,
  buildDeterministicExplanation,
} from './localExplainer';

const dataset = rawDataset as unknown as WorldEconomyDataset;
const japan = dataset.countries.find((c) => c.iso3 === 'JPN')!;
const cuba = dataset.countries.find((c) => c.iso3 === 'CUB')!;

afterEach(() => {
  delete (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel;
});

describe('Local Browser AI & Deterministic Socioeconomic / Political Explainer', () => {
  it('builds a strictly grounded fact packet with live macro metrics and simulation drivers', () => {
    const cubaPreset = SCENARIO_PRESETS.find((p) => p.id === 'cuba_caribbean_escalation')!;
    const cfg = { ...cubaPreset.config, activePresetId: cubaPreset.id };
    const sim = runSimulation(dataset, cfg);

    const packet = buildCountryFactPacket(cuba, sim.countryImpacts.CUB, cfg);
    expect(packet).toContain('Country: Cuba (CUB)');
    expect(packet).toContain('Active Simulation (6 months)');
    expect(packet).toContain('Primary causal drivers:');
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

  it('falls back cleanly to grounded deterministic answers when browser LanguageModel is absent', async () => {
    const res = await answerCountryQuestion({
      question: 'What political risks does this create?',
      country: japan,
      impact: undefined,
      simConfig: EMPTY_SIMULATION,
      lens: 'plain',
    });

    expect(res.engine).toBe('deterministic');
    expect(res.text.length).toBeGreaterThan(40);
  });

  it('uses on-device Chrome/Edge LanguageModel streaming when available', async () => {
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
});
