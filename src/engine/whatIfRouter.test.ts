import { describe, expect, it } from 'vitest';
import { WORLD_ECONOMY_DATA } from '../data/dataset';
import { classifyEpistemicTier } from './probabilistic';
import { EMPTY_SIMULATION, runSimulation } from './simulator';
import {
  extractDurationMonths,
  extractSeverityPct,
  mergeWhatIfIntoConfig,
  resolveWhatIfQuery,
} from './whatIfRouter';
import type { SavedCustomScenario } from '../types/economy';

describe('What-If Cosine Similarity Router & Guardrails', () => {
  it('maps a clear Strait of Hormuz blockade question to existing Hormuz catalog shock', () => {
    const res = resolveWhatIfQuery(
      'What if Iran closes the Strait of Hormuz for 9 months?',
      WORLD_ECONOMY_DATA
    );

    expect(res.bestCosineScore).toBeGreaterThanOrEqual(0.34);
    expect(res.mode === 'matched_preset' || res.mode === 'composed_forces').toBe(true);
    expect(res.config.chokepointShocks.hormuz).toBeGreaterThan(0);
    expect(res.config.durationMonths).toBe(9);
    expect(res.topMatches.length).toBeGreaterThan(0);
  });

  it('composes multiple existing forces for compound questions (Hormuz + Nuclear boom)', () => {
    const res = resolveWhatIfQuery(
      'What if Hormuz closes while a nuclear SMR renaissance breaks through?',
      WORLD_ECONOMY_DATA
    );

    expect(res.mode === 'composed_forces' || res.mode === 'hybrid').toBe(true);
    expect(res.config.chokepointShocks.hormuz).toBeGreaterThan(0);
    expect(res.config.techShifts.nuclear_renaissance).toBeGreaterThan(0);

    // Verify simulation produces cross-system synergy
    const sim = runSimulation(WORLD_ECONOMY_DATA, {
      ...res.config,
      activePresetId: null,
    });
    expect(sim.activeSynergies.length).toBeGreaterThan(0);
  });

  it('enforces polarity guardrail so a Taiwan peace & chip boom treaty does not fire a blockade shock', () => {
    const res = resolveWhatIfQuery(
      'What if China and Taiwan sign a historic peace treaty and chip free trade boom?',
      WORLD_ECONOMY_DATA
    );

    expect(res.config.chokepointShocks.taiwan_strait ?? 0).toBe(0);
    expect(res.config.countryShocks.some((c) => c.iso3 === 'TWN')).toBe(false);
    expect(res.topMatches.some((m) => m.polarityBlocked)).toBe(true);
    expect(res.createdCustomEvent?.polarity).toBe('boom');
  });

  it('enforces geography guardrail for country-specific actions like Brazil halting grain exports', () => {
    const res = resolveWhatIfQuery(
      'What if Brazil halts grain exports for 1 year?',
      WORLD_ECONOMY_DATA
    );

    expect(res.config.countryShocks.some((c) => c.iso3 === 'BRA' && c.type === 'export_ban')).toBe(
      true
    );
    expect(res.config.durationMonths).toBe(12);
    expect(res.config.chokepointShocks.bosporus ?? 0).toBe(0);
  });

  it('synthesizes a brand-new regional custom force for novel events and elevates Monte Carlo uncertainty tier', () => {
    const res = resolveWhatIfQuery(
      'What if a massive Carrington solar flare knocks out European power grids for 4 months?',
      WORLD_ECONOMY_DATA
    );

    expect(res.mode).toBe('created_custom');
    expect(res.createdCustomEvent).not.toBeNull();
    expect(res.createdCustomEvent?.polarity).toBe('shock');
    expect(res.createdCustomEvent?.targetKind).toBe('region');
    expect(res.createdCustomEvent?.targetRegion).toBe('Europe & Central Asia');
    expect(res.createdCustomEvent?.sector).toBe('energy');
    expect(res.createdCustomEvent?.inflationEffect).toBe('up');
    expect(res.config.durationMonths).toBe(4);
    expect((res.createdCustomEvent?.epistemicNovelty ?? 0)).toBeGreaterThanOrEqual(0.62);

    // Epistemic novelty should automatically widen Monte Carlo uncertainty to speculative
    const tier = classifyEpistemicTier({ ...res.config, activePresetId: null });
    expect(tier.tier).toBe('speculative');
  });

  it('matches user-saved custom scenarios via cosine similarity', () => {
    const saved: SavedCustomScenario[] = [
      {
        id: 'saved_asteroid_1',
        name: 'Asteroid Platinum Mining Boom',
        tagline: 'Orbital asteroid platinum extraction floods industrial metals',
        createdAt: '2026-12-29T00:00:00.000Z',
        config: {
          chokepointShocks: {},
          resourceShocks: {},
          techShifts: {},
          countryShocks: [],
          customEvents: [
            {
              id: 'ce_ast',
              name: 'Asteroid Platinum Mining Boom',
              polarity: 'boom',
              targetKind: 'profile',
              targetProfile: 'manufacturing_hubs',
              sector: 'manufacturing',
              inflationEffect: 'down',
              severity: 75,
            },
          ],
          durationMonths: 18,
        },
      },
    ];

    const res = resolveWhatIfQuery(
      'What if asteroid platinum mining booms?',
      WORLD_ECONOMY_DATA,
      saved
    );
    expect(res.matchedPresetId).toBe('saved_asteroid_1');
    expect(res.mode).toBe('matched_preset');
    expect(res.config.customEvents?.[0]?.name).toBe('Asteroid Platinum Mining Boom');
  });

  it('extracts duration and severity modifiers cleanly and stacks configs without clobbering', () => {
    expect(extractDurationMonths('for 18 months')).toBe(18);
    expect(extractDurationMonths('over 2 years')).toBe(24);
    expect(extractDurationMonths('a brief 2-week shock')).toBe(1);
    expect(extractSeverityPct('a minor oil hiccup')).toBe(40);
    expect(extractSeverityPct('a catastrophic 95% cutoff')).toBe(95);

    const base = {
      ...EMPTY_SIMULATION,
      chokepointShocks: { hormuz: 70 },
      durationMonths: 6,
    };
    const merged = mergeWhatIfIntoConfig(base, {
      chokepointShocks: {},
      resourceShocks: { copper: 45 },
      techShifts: { fusion_breakthrough: 80 },
      countryShocks: [],
      customEvents: [],
      durationMonths: 12,
    });
    expect(merged.chokepointShocks.hormuz).toBe(70);
    expect(merged.resourceShocks.copper).toBe(45);
    expect(merged.techShifts.fusion_breakthrough).toBe(80);
    expect(merged.durationMonths).toBe(12);
  });
});
