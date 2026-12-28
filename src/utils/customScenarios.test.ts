import { describe, expect, it } from 'vitest';
import { WORLD_ECONOMY_DATA } from '../data/dataset';
import { EMPTY_SIMULATION, hasActiveShock, runSimulation } from '../engine/simulator';
import type { CustomEventRule, SimulationConfig } from '../types/economy';
import {
  decodeSimulationFromHash,
  encodeSimulationToHash,
  parseImportedScenarioJson,
} from './customScenarios';
import { compareToHistoricalBenchmark } from '../data/reference/historicalBenchmarks';

describe('Custom Scenario Builder & Share Codec', () => {
  it('simulates user-invented custom events across targeted countries, profiles, and regions', () => {
    const boomEvent: CustomEventRule = {
      id: 'ce_asteroid',
      name: 'Asteroid Platinum Mining',
      polarity: 'boom',
      targetKind: 'profile',
      targetProfile: 'manufacturing_hubs',
      sector: 'manufacturing',
      inflationEffect: 'down',
      severity: 80,
    };

    const cfg: SimulationConfig = {
      ...EMPTY_SIMULATION,
      customEvents: [boomEvent],
      durationMonths: 12,
    };

    expect(hasActiveShock(cfg)).toBe(true);
    const res = runSimulation(WORLD_ECONOMY_DATA, cfg);
    expect(res.worldGdpDeltaPct).toBeGreaterThan(0.5);
    expect(res.countryImpacts.KOR.gdpDeltaPct).toBeGreaterThan(2.5);
    expect(res.countryImpacts.KOR.inflationDeltaPct).toBeLessThan(0);
    expect(
      res.countryImpacts.KOR.transmissionChannels.some((ch) =>
        ch.label.includes('Asteroid Platinum Mining')
      )
    ).toBe(true);
  });

  it('round-trips a full custom simulation (including customEvents) through a shareable URL hash', () => {
    const cfg: SimulationConfig = {
      chokepointShocks: { hormuz: 65 },
      resourceShocks: { crude_oil: 20 },
      techShifts: { fort_knox_empty: 80 },
      countryShocks: [{ iso3: 'DEU', type: 'industrial_halt', severity: 75 }],
      customEvents: [
        {
          id: 'ce_volcano',
          name: 'Supervolcano Ash Winter',
          polarity: 'shock',
          targetKind: 'global',
          sector: 'agriculture',
          inflationEffect: 'up',
          severity: 85,
        },
      ],
      durationMonths: 15,
      activePresetId: null,
    };

    const hash = encodeSimulationToHash(cfg, 'My Stress Test');
    expect(hash.startsWith('#sim=')).toBe(true);

    const decoded = decodeSimulationFromHash(hash);
    expect(decoded).not.toBeNull();
    expect(decoded!.title).toBe('My Stress Test');
    expect(decoded!.config.durationMonths).toBe(15);
    expect(decoded!.config.chokepointShocks.hormuz).toBe(65);
    expect(decoded!.config.techShifts.fort_knox_empty).toBe(80);
    expect(decoded!.config.countryShocks[0].iso3).toBe('DEU');
    expect(decoded!.config.customEvents?.[0].name).toBe('Supervolcano Ash Winter');
  });

  it('validates and parses imported scenario JSON safely', () => {
    const validJson = JSON.stringify({
      name: 'Custom Oil & Solar',
      tagline: 'Imported test',
      config: {
        chokepointShocks: { suez: 50 },
        resourceShocks: {},
        techShifts: { grid_storage_leap: 70 },
        countryShocks: [],
        customEvents: [],
        durationMonths: 12,
      },
    });
    const imported = parseImportedScenarioJson(validJson);
    expect(imported).not.toBeNull();
    expect(imported!.name).toBe('Custom Oil & Solar');
    expect(imported!.config.chokepointShocks.suez).toBe(50);

    expect(parseImportedScenarioJson('not valid json')).toBeNull();
  });

  it('matches simulated shocks and booms to the closest real historical macro yardstick', () => {
    const stagflation = compareToHistoricalBenchmark(-1.9, 4.0);
    expect(stagflation.closest.id).toBe('oil_1973');

    const techBoom = compareToHistoricalBenchmark(2.8, -1.1);
    expect(techBoom.closest.id).toBe('internet_1990s');
    expect(techBoom.gdpRatioText).toContain('2.0×');
  });
});
