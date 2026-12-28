import type { ScenarioPreset } from '../../types/economy';

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'hormuz_closure',
    name: 'Strait of Hormuz Blockade',
    tagline: '21% of global oil & 20% of LNG severed for 6 months',
    category: 'chokepoint',
    description:
      'A full closure of the Strait of Hormuz halts Persian Gulf petroleum, Qatari LNG, and Gulf fertilizer exports. East & South Asian importers face immediate energy rationing while European gas prices spike.',
    realWorldBasis: 'U.S. EIA chokepoint vulnerability stress test (~20.5 Mb/d crude + 20% global LNG).',
    config: {
      chokepointShocks: { hormuz: 90 },
      resourceShocks: { crude_oil: 24, natural_gas: 22, fertilizers: 12 },
      countryShocks: [],
      durationMonths: 6,
    },
  },
  {
    id: 'taiwan_semiconductor_freeze',
    name: 'Taiwan Strait Semiconductor Freeze',
    tagline: 'Sub-7nm foundry halt + 21% global container route disrupted',
    category: 'compound',
    description:
      'Shipping through the Taiwan Strait ceases and leading-edge foundry output stops. Within 6 weeks, global automotive, cloud/AI infrastructure, electronics assembly, and precision manufacturing face cascading stoppages.',
    realWorldBasis: 'Bloomberg Economics / Rhodium Group semiconductor disruption models (>68% global foundry share).',
    config: {
      chokepointShocks: { taiwan_strait: 95, malacca: 35 },
      resourceShocks: { advanced_semiconductors: 82 },
      countryShocks: [{ iso3: 'TWN', type: 'industrial_halt', severity: 90 }],
      durationMonths: 12,
    },
  },
  {
    id: 'suez_panama_dual',
    name: 'Dual Canal Chokepoint Crisis',
    tagline: 'Red Sea closure + severe Panama drought simultaneously',
    category: 'chokepoint',
    description:
      'Simultaneous disruption of both the Suez/Red Sea route and Panama Canal forces global container, LNG, and grain fleets onto long southern detours, slashing vessel supply and driving worldwide trade inflation.',
    realWorldBasis: '2023–2024 Red Sea shipping diversions combined with 2023 Gatun Lake drought transit caps.',
    config: {
      chokepointShocks: { suez: 85, panama: 70 },
      resourceShocks: { natural_gas: 10, staple_grains: 8 },
      countryShocks: [],
      durationMonths: 9,
    },
  },
  {
    id: 'critical_minerals_cutoff',
    name: 'Rare Earths & Battery Metals Embargo',
    tagline: 'Refined rare earths, cobalt & copper supply squeeze',
    category: 'resource',
    description:
      'Export restrictions on rare earth refining paired with African/Andean copper and cobalt supply interruptions stall EV production, wind/solar deployment, defense electronics, and power-grid expansion.',
    realWorldBasis: 'USGS 2025 mineral concentration (~88% China REE refining, ~76% DRC cobalt, ~35% Chile/Peru copper).',
    config: {
      chokepointShocks: {},
      resourceShocks: { rare_earths: 80, lithium_cobalt: 60, copper: 35 },
      countryShocks: [],
      durationMonths: 15,
    },
  },
  {
    id: 'grain_fertilizer_shock',
    name: 'Global Breadbasket & Fertilizer Crunch',
    tagline: 'Bosporus blockade + 45% potash & grain export collapse',
    category: 'compound',
    description:
      'Black Sea export corridors shut down alongside severe fertilizer shortages and climate harvest failures. Food-importing economies across MENA, South Asia, and Sub-Saharan Africa experience acute CPI and fiscal stress.',
    realWorldBasis: '2022 Black Sea grain & fertilizer shock scaled to multi-breadbasket harvest failure (FAO AMIS).',
    config: {
      chokepointShocks: { bosporus: 90, danish_straits: 45 },
      resourceShocks: { fertilizers: 48, staple_grains: 34, natural_gas: 15 },
      countryShocks: [],
      durationMonths: 12,
    },
  },
  {
    id: 'resource_depletion_2040',
    name: 'Long-Term Resource Depletion Crunch',
    tagline: 'Structural crude oil, copper & phosphate exhaustion pressure',
    category: 'resource',
    description:
      'Models what occurs if conventional oil reserves, high-grade copper deposits, and critical battery/fertilizer minerals run structurally short without sufficient recycling or substitution—compressing global industrial output for 24 months.',
    realWorldBasis: 'USGS R/P horizon stress model (42-yr oil, 42-yr copper, 38-yr battery metals under accelerating demand).',
    config: {
      chokepointShocks: {},
      resourceShocks: {
        crude_oil: 45,
        natural_gas: 35,
        copper: 55,
        lithium_cobalt: 50,
        fertilizers: 30,
        iron_steel: 25,
      },
      countryShocks: [],
      durationMonths: 24,
    },
  },
];
