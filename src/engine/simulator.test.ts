import { describe, expect, it } from 'vitest';
import rawDataset from '../data/generated/world-economy.json';
import { SCENARIO_PRESETS } from '../data/reference/scenarios';
import type { WorldEconomyDataset } from '../types/economy';
import { EMPTY_SIMULATION, runSimulation } from './simulator';

const dataset = rawDataset as unknown as WorldEconomyDataset;

describe('Real World Economy Dataset Integrity', () => {
  it('contains real macroeconomic profiles from World Bank, IMF, and UN Comtrade', () => {
    expect(dataset.countries.length).toBeGreaterThanOrEqual(170);
    expect(dataset.provenance.sources.length).toBeGreaterThanOrEqual(4);
    expect(dataset.provenance.comtradeRecordsFetched).toBeGreaterThan(200);

    const usa = dataset.countries.find((c) => c.iso3 === 'USA');
    const chn = dataset.countries.find((c) => c.iso3 === 'CHN');
    const twn = dataset.countries.find((c) => c.iso3 === 'TWN');
    expect(usa?.metrics.gdpUsd).toBeGreaterThan(20e12);
    expect(chn?.metrics.gdpUsd).toBeGreaterThan(15e12);
    expect(twn?.metrics.gdpUsd).toBeGreaterThan(500e9);
  });

  it('produces valid 0-100 stability scores and pillar metrics for every country', () => {
    for (const c of dataset.countries) {
      expect(c.stabilityScore).toBeGreaterThanOrEqual(10);
      expect(c.stabilityScore).toBeLessThanOrEqual(96);
      expect(c.stabilityPillars.macroOutput).toBeGreaterThanOrEqual(0);
      expect(c.stabilityPillars.macroOutput).toBeLessThanOrEqual(100);
    }
  });
});

describe('Cascading Supply-Chain & Resource Depletion Engine', () => {
  it('returns zero shock deltas under baseline equilibrium', () => {
    const res = runSimulation(dataset, EMPTY_SIMULATION);
    expect(res.worldGdpDeltaPct).toBe(0);
    expect(res.globalInflationSpikePct).toBe(0);
    expect(res.severedCorridorIds).toHaveLength(0);
    expect(res.countryImpacts.USA.stabilityDelta).toBe(0);
  });

  it('propagates Strait of Hormuz blockade to Gulf exporters and Asian energy importers', () => {
    const hormuzPreset = SCENARIO_PRESETS.find((p) => p.id === 'hormuz_closure')!;
    const res = runSimulation(dataset, { ...hormuzPreset.config, activePresetId: hormuzPreset.id });

    expect(res.worldGdpDeltaPct).toBeLessThan(-1.0);
    expect(res.globalInflationSpikePct).toBeGreaterThan(1.0);
    expect(res.severedCorridorIds).toContain('sau-jpn-oil');
    expect(res.severedCorridorIds).toContain('qat-chn-lng');

    // Qatar and Japan should both experience significant negative stability & GDP shocks
    expect(res.countryImpacts.QAT.gdpDeltaPct).toBeLessThan(-5);
    expect(res.countryImpacts.JPN.gdpDeltaPct).toBeLessThan(-2);
    expect(res.countryImpacts.IND.inflationDeltaPct).toBeGreaterThan(2);
    // Transmission channels must explain why
    expect(res.countryImpacts.JPN.transmissionChannels.length).toBeGreaterThan(0);
  });

  it('scales impact monotonically with resource depletion severity and duration', () => {
    const mild = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      resourceShocks: { crude_oil: 20, copper: 20 },
      durationMonths: 3,
    });
    const severe = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      resourceShocks: { crude_oil: 70, copper: 70 },
      durationMonths: 15,
    });

    expect(severe.worldGdpDeltaPct).toBeLessThan(mild.worldGdpDeltaPct);
    expect(severe.globalInflationSpikePct).toBeGreaterThan(mild.globalInflationSpikePct);
    expect(severe.countriesInSevereStress).toBeGreaterThanOrEqual(mild.countriesInSevereStress);
  });

  it('hits high-tech manufacturing economies disproportionately during a Taiwan semiconductor freeze', () => {
    const twnPreset = SCENARIO_PRESETS.find((p) => p.id === 'taiwan_semiconductor_freeze')!;
    const res = runSimulation(dataset, { ...twnPreset.config, activePresetId: twnPreset.id });

    expect(res.countryImpacts.TWN.gdpDeltaPct).toBeLessThan(-10);
    expect(res.countryImpacts.KOR.gdpDeltaPct).toBeLessThan(-3);
    expect(res.countryImpacts.USA.gdpDeltaPct).toBeLessThan(-1.5);
    expect(res.sectorGlobalImpacts[0].sector).toBe('Manufacturing & Tech');
  });
});
