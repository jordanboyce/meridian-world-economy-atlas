import { describe, expect, it } from 'vitest';
import rawDataset from '../data/generated/world-economy.json';
import { SCENARIO_PRESETS } from '../data/reference/scenarios';
import type { WorldEconomyDataset } from '../types/economy';
import { EMPTY_SIMULATION, runSimulation } from './simulator';

const dataset = rawDataset as unknown as WorldEconomyDataset;

describe('Real World Economy Dataset Integrity', () => {
  it('contains real macroeconomic, R&D, digital, and energy profiles from WB, IMF & UN Comtrade', () => {
    expect(dataset.countries.length).toBeGreaterThanOrEqual(170);
    expect(dataset.provenance.sources.length).toBeGreaterThanOrEqual(4);
    expect(dataset.provenance.comtradeRecordsFetched).toBeGreaterThan(200);
    expect(dataset.resources.some((r) => r.id === 'uranium_nuclear_fuel')).toBe(true);

    const usa = dataset.countries.find((c) => c.iso3 === 'USA');
    const chn = dataset.countries.find((c) => c.iso3 === 'CHN');
    const twn = dataset.countries.find((c) => c.iso3 === 'TWN');
    expect(usa?.metrics.gdpUsd).toBeGreaterThan(20e12);
    expect(usa?.metrics.rdExpenditurePctGdp).toBeGreaterThan(2.0);
    expect(usa?.metrics.internetUsersPct).toBeGreaterThan(80);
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

    expect(res.countryImpacts.QAT.gdpDeltaPct).toBeLessThan(-5);
    expect(res.countryImpacts.JPN.gdpDeltaPct).toBeLessThan(-2);
    expect(res.countryImpacts.IND.inflationDeltaPct).toBeGreaterThan(2);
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

describe('Tech, Power & AI Paradigm Shifts and Cross-Interactions', () => {
  it('models Nuclear Renaissance as a boom for energy importers & uranium miners while stranding petrostates', () => {
    const nucPreset = SCENARIO_PRESETS.find((p) => p.id === 'nuclear_renaissance_wave')!;
    const res = runSimulation(dataset, { ...nucPreset.config, activePresetId: nucPreset.id });

    expect(res.worldGdpDeltaPct).toBeGreaterThan(1.5);
    expect(res.globalInflationSpikePct).toBeLessThan(-0.5);
    expect(res.topGainingCountries.length).toBeGreaterThan(5);

    // Uranium powerhouse Namibia & energy-importing Japan boom; Kazakhstan stays net positive despite oil headwind
    expect(res.countryImpacts.NAM.gdpDeltaPct).toBeGreaterThan(3.5);
    expect(res.countryImpacts.KAZ.gdpDeltaPct).toBeGreaterThan(1.0);
    expect(res.countryImpacts.JPN.gdpDeltaPct).toBeGreaterThan(2.5);
    // Undiversified hydrocarbon petrostate Iraq contracts
    expect(res.countryImpacts.IRQ.gdpDeltaPct).toBeLessThan(-1.0);
  });

  it('cushions an active Strait of Hormuz oil shock when Nuclear Renaissance is deployed', () => {
    const hormuzPreset = SCENARIO_PRESETS.find((p) => p.id === 'hormuz_closure')!;
    const pureHormuz = runSimulation(dataset, { ...hormuzPreset.config, activePresetId: null });
    const cushioned = runSimulation(dataset, {
      ...hormuzPreset.config,
      techShifts: { nuclear_renaissance: 85 },
      activePresetId: null,
    });

    // Japan's GDP contraction and CPI shock are dramatically reduced with nuclear power
    expect(cushioned.countryImpacts.JPN.gdpDeltaPct).toBeGreaterThan(
      pureHormuz.countryImpacts.JPN.gdpDeltaPct + 3.0
    );
    expect(cushioned.countryImpacts.JPN.inflationDeltaPct).toBeLessThan(
      pureHormuz.countryImpacts.JPN.inflationDeltaPct
    );
  });

  it('inverts digital exposure under an AI Cyber Black Swan (digitized hubs hit harder than agrarian states)', () => {
    const swan = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      techShifts: { ai_black_swan: 85 },
      durationMonths: 6,
    });

    // Hyper-digitized Singapore / USA suffer much steeper contractions than low-internet agrarian Chad/Burundi
    expect(swan.countryImpacts.SGP.gdpDeltaPct).toBeLessThan(-5);
    expect(swan.countryImpacts.USA.gdpDeltaPct).toBeLessThan(-3);
    expect(swan.countryImpacts.SGP.gdpDeltaPct).toBeLessThan(swan.countryImpacts.TCD.gdpDeltaPct - 3);
  });

  it('neutralizes Rare Earths & Cobalt embargo impacts when AI Materials Discovery breaks through', () => {
    const embargoOnly = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      resourceShocks: { rare_earths: 85, lithium_cobalt: 70 },
      durationMonths: 12,
    });
    const withAiMaterials = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      resourceShocks: { rare_earths: 85, lithium_cobalt: 70 },
      techShifts: { ai_materials_breakthrough: 90 },
      durationMonths: 12,
    });

    expect(withAiMaterials.worldGdpDeltaPct).toBeGreaterThan(embargoOnly.worldGdpDeltaPct + 2.5);
  });

  it('gives aging high-health-spend nations a bigger Biotech Healthspan dividend than young economies', () => {
    const bio = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      techShifts: { biotech_healthspan_boom: 85 },
      durationMonths: 24,
    });

    expect(bio.countryImpacts.JPN.gdpDeltaPct).toBeGreaterThan(4.0);
    expect(bio.countryImpacts.USA.gdpDeltaPct).toBeGreaterThan(4.0);
    expect(bio.countryImpacts.JPN.gdpDeltaPct).toBeGreaterThan(bio.countryImpacts.NGA.gdpDeltaPct + 2.5);
  });

  it('neutralizes Global Breadbasket & Fertilizer Crunch when Precision Fermentation & AgTech scale', () => {
    const foodCrunch = SCENARIO_PRESETS.find((p) => p.id === 'grain_fertilizer_shock')!;
    const rawShock = runSimulation(dataset, { ...foodCrunch.config, activePresetId: null });
    const withAgTech = runSimulation(dataset, {
      ...foodCrunch.config,
      techShifts: { agritech_food_abundance: 90, desalination_water_tech: 70 },
      activePresetId: null,
    });

    // Egypt (arid, food-importing) sees dramatic GDP and CPI relief
    expect(withAgTech.countryImpacts.EGY.gdpDeltaPct).toBeGreaterThan(
      rawShock.countryImpacts.EGY.gdpDeltaPct + 4.0
    );
    expect(withAgTech.countryImpacts.EGY.inflationDeltaPct).toBeLessThan(
      rawShock.countryImpacts.EGY.inflationDeltaPct - 3.0
    );
  });

  it('amplifies Desalination gains in arid economies when combined with Nuclear or Fusion power', () => {
    const desalOnly = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      techShifts: { desalination_water_tech: 80 },
      durationMonths: 24,
    });
    const desalPlusNuclear = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      techShifts: { desalination_water_tech: 80, nuclear_renaissance: 80 },
      durationMonths: 24,
    });

    expect(desalPlusNuclear.countryImpacts.EGY.gdpDeltaPct).toBeGreaterThan(
      desalOnly.countryImpacts.EGY.gdpDeltaPct + 1.5
    );
  });

  it('models Humanoid Robotics as a boom for aging manufacturing giants and a reshoring headwind for low-wage assembly hubs', () => {
    const robots = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      techShifts: { humanoid_robotics_wave: 85 },
      durationMonths: 18,
    });

    expect(robots.countryImpacts.JPN.gdpDeltaPct).toBeGreaterThan(2.5);
    expect(robots.countryImpacts.DEU.gdpDeltaPct).toBeGreaterThan(2.0);
    expect(robots.countryImpacts.BGD.gdpDeltaPct).toBeLessThan(-1.0);
    expect(robots.countryImpacts.VNM.gdpDeltaPct).toBeLessThan(-1.0);
  });

  it('creates food-importer boom (Egypt) vs bulk agro-exporter pressure (Argentina, New Zealand) under AgTech Revolution', () => {
    const agPreset = SCENARIO_PRESETS.find((p) => p.id === 'agritech_food_revolution')!;
    const res = runSimulation(dataset, { ...agPreset.config, activePresetId: agPreset.id });

    expect(res.countryImpacts.EGY.gdpDeltaPct).toBeGreaterThan(5.0);
    expect(res.countryImpacts.ARG.gdpDeltaPct).toBeLessThan(-1.0);
    expect(res.countryImpacts.NZL.gdpDeltaPct).toBeLessThan(-1.0);
  });

  it('rewards clean-grid exporters (Norway, Sweden) and penalizes high-CO2 exporters under Climate & CBAM', () => {
    const cbamPreset = SCENARIO_PRESETS.find((p) => p.id === 'climate_cbam_crunch')!;
    const res = runSimulation(dataset, { ...cbamPreset.config, activePresetId: cbamPreset.id });

    expect(res.countryImpacts.NOR.gdpDeltaPct).toBeGreaterThan(1.0);
    expect(res.countryImpacts.SWE.gdpDeltaPct).toBeGreaterThan(0.3);
    expect(res.countryImpacts.ZAF.gdpDeltaPct).toBeLessThan(-2.0);
    expect(res.countryImpacts.IND.gdpDeltaPct).toBeLessThan(-1.5);
  });

  it('closes rural internet gaps under Orbital Space and reports active cross-system synergies when stacking', () => {
    const space = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      techShifts: { orbital_space_broadband: 90 },
      durationMonths: 24,
    });
    expect(space.countryImpacts.NGA.gdpDeltaPct).toBeGreaterThan(2.0);
    expect(space.countryImpacts.USA.gdpDeltaPct).toBeGreaterThan(1.0);

    const compound = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      chokepointShocks: { hormuz: 85 },
      resourceShocks: { staple_grains: 40 },
      techShifts: { nuclear_renaissance: 80, agritech_food_abundance: 80 },
      durationMonths: 12,
    });
    expect(compound.activeSynergies.length).toBeGreaterThanOrEqual(2);
  });

  it('models Dollar / SWIFT settlement fragmentation across financial centers and FX-thin importers', () => {
    const swiftPreset = SCENARIO_PRESETS.find((p) => p.id === 'swift_cbdc_split')!;
    const res = runSimulation(dataset, { ...swiftPreset.config, activePresetId: swiftPreset.id });

    expect(res.worldGdpDeltaPct).toBeLessThan(-1.5);
    expect(res.countryImpacts.SGP.gdpDeltaPct).toBeLessThan(-3.5);
    expect(res.countryImpacts.GBR.gdpDeltaPct).toBeLessThan(-2.5);
  });

  it('propagates Cuba Strike & Caribbean Escalation across Cuba, Caribbean neighbors, and Gulf LNG corridors', () => {
    const cubaPreset = SCENARIO_PRESETS.find((p) => p.id === 'cuba_caribbean_escalation')!;
    const res = runSimulation(dataset, { ...cubaPreset.config, activePresetId: cubaPreset.id });

    expect(res.countryImpacts.CUB.gdpDeltaPct).toBeLessThan(-18);
    expect(res.countryImpacts.JAM.gdpDeltaPct).toBeLessThan(-5);
    expect(res.countryImpacts.DOM.gdpDeltaPct).toBeLessThan(-4);
    expect(res.countryImpacts.MEX.gdpDeltaPct).toBeLessThan(-2);
    expect(res.severedCorridorIds).toContain('usa-dom-carib');
    expect(res.severedCorridorIds).toContain('usa-nld-lng');
  });

  it('spreads regional proximity contagion when War / Strike is triggered on any country', () => {
    const res = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      countryShocks: [{ iso3: 'CUB', type: 'war_conflict', severity: 85 }],
      durationMonths: 6,
    });

    // Nearby Jamaica & Bahamas receive geographic spillover; distant Australia barely affected
    expect(res.countryImpacts.CUB.gdpDeltaPct).toBeLessThan(-14);
    expect(res.countryImpacts.JAM.gdpDeltaPct).toBeLessThan(-1.5);
    expect(res.countryImpacts.JAM.gdpDeltaPct).toBeLessThan(res.countryImpacts.AUS.gdpDeltaPct - 1.0);
  });

  it('mitigates Undersea Cable sabotage when Orbital LEO Satellite Broadband is active', () => {
    const sabOnly = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      techShifts: { subsea_sabotage: 85 },
      durationMonths: 6,
    });
    const withLeo = runSimulation(dataset, {
      ...EMPTY_SIMULATION,
      techShifts: { subsea_sabotage: 85, orbital_space_broadband: 85 },
      durationMonths: 6,
    });

    expect(withLeo.countryImpacts.GBR.gdpDeltaPct).toBeGreaterThan(
      sabOnly.countryImpacts.GBR.gdpDeltaPct + 1.5
    );
    expect(withLeo.activeSynergies.some((s) => s.includes('Subsea Cable'))).toBe(true);
  });

  it('models Fort Knox Empty + Petrodollar Collapse synergy (gold/commodity windfall vs reserve-issuer shock)', () => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === 'fort_knox_petrodollar_shock')!;
    const res = runSimulation(dataset, { ...preset.config, activePresetId: preset.id });

    expect(res.countryImpacts.USA.gdpDeltaPct).toBeLessThan(-4.5);
    expect(res.countryImpacts.USA.inflationDeltaPct).toBeGreaterThan(4.0);
    expect(res.countryImpacts.ZAF.gdpDeltaPct).toBeGreaterThan(res.countryImpacts.USA.gdpDeltaPct + 4.0);
    expect(res.activeSynergies.some((s) => s.includes('Gold-vault audit'))).toBe(true);
  });

  it('hits hyper-digitized ad/services hubs harder under Dead Internet Collapse', () => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === 'dead_internet_ad_crash')!;
    const res = runSimulation(dataset, { ...preset.config, activePresetId: preset.id });

    expect(res.countryImpacts.USA.gdpDeltaPct).toBeLessThan(-4.0);
    expect(res.countryImpacts.IRL.gdpDeltaPct).toBeLessThan(-4.0);
    expect(res.countryImpacts.USA.gdpDeltaPct).toBeLessThan(res.countryImpacts.ETH.gdpDeltaPct - 2.0);
    expect(res.activeSynergies.some((s) => s.includes('Dead Internet'))).toBe(true);
  });

  it('booms energy importers and collapses petrostates under UAP Disclosure & Free-Energy Leak', () => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === 'uap_free_energy_disclosure')!;
    const res = runSimulation(dataset, { ...preset.config, activePresetId: preset.id });

    expect(res.worldGdpDeltaPct).toBeGreaterThan(3.0);
    expect(res.countryImpacts.JPN.gdpDeltaPct).toBeGreaterThan(4.0);
    expect(res.countryImpacts.IRQ.gdpDeltaPct).toBeLessThan(-5.0);
  });
});
