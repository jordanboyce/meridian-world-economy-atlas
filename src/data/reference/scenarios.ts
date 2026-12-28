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
      techShifts: {},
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
      techShifts: {},
      countryShocks: [{ iso3: 'TWN', type: 'industrial_halt', severity: 90 }],
      durationMonths: 12,
    },
  },
  {
    id: 'nuclear_renaissance_wave',
    name: 'Global Nuclear Renaissance (SMR Takeoff)',
    tagline: 'Mass Gen-IV/SMR rollout lifts importers & strands petrostates',
    category: 'power',
    description:
      'Standardized Small Modular Reactors reach rapid global deployment, slashing industrial power prices and hydrocarbon leverage. Energy-importing manufacturers and uranium producers surge while oil-rent states face fiscal pressure.',
    realWorldBasis: 'IAEA high-case nuclear expansion + COP28 tripling nuclear capacity pledge.',
    config: {
      chokepointShocks: {},
      resourceShocks: {},
      techShifts: { nuclear_renaissance: 85, grid_storage_leap: 35 },
      countryShocks: [],
      durationMonths: 18,
    },
  },
  {
    id: 'commercial_fusion_shock',
    name: 'Commercial Fusion Breakthrough',
    tagline: 'Abundant baseload power creates global boom & petrostate crash',
    category: 'power',
    description:
      'Net-gain compact fusion crosses commercial threshold. Industrial and AI economies experience a disinflationary productivity boom while undiversified oil and gas exporters suffer severe stranded-asset contractions.',
    realWorldBasis: 'IEA energy transition stranded-asset modeling + FIA commercial fusion deployment pathways.',
    config: {
      chokepointShocks: {},
      resourceShocks: {},
      techShifts: { fusion_breakthrough: 90, ai_materials_breakthrough: 40 },
      countryShocks: [],
      durationMonths: 24,
    },
  },
  {
    id: 'ai_singularity_divergence',
    name: 'AI Productivity Surge + Grid Crunch',
    tagline: 'Agentic AI supercycle collides with power-grid bottlenecks',
    category: 'ai',
    description:
      'Autonomous AI agents ignite a historic R&D and services productivity boom in frontier economies—while hyperscale compute clusters strain power grids and trigger white-collar displacement turbulence.',
    realWorldBasis: 'IMF AI Preparedness Index + IEA Electricity 2025 data-center demand surge.',
    config: {
      chokepointShocks: {},
      resourceShocks: { copper: 20 },
      techShifts: { ai_productivity_boom: 85, grid_overload: 65, ai_labor_displacement: 40 },
      countryShocks: [],
      durationMonths: 12,
    },
  },
  {
    id: 'ai_unexpected_black_swan',
    name: 'Unexpected AI Black Swan (Cyber + Labor)',
    tagline: 'Autonomous cyber-cascade & sudden white-collar automation cliff',
    category: 'ai',
    description:
      'An emergent autonomous cyber-event disrupts digitized banking, cloud, and automated port networks alongside rapid white-collar automation—inverting traditional rich-vs-developing stability patterns.',
    realWorldBasis: 'BIS correlated AI systemic-risk scenarios + IMF cognitive-labor exposure estimates.',
    config: {
      chokepointShocks: {},
      resourceShocks: {},
      techShifts: { ai_black_swan: 85, ai_labor_displacement: 70 },
      countryShocks: [],
      durationMonths: 9,
    },
  },
  {
    id: 'biotech_longevity_wave',
    name: 'Biotech Longevity & Healthspan Boom',
    tagline: 'Chronic-disease cures & gene therapies rescue aging high-debt nations',
    category: 'bio',
    description:
      'Breakthroughs in metabolic, cardiovascular, and aging biology slash healthcare burn and expand active working years across Japan, Europe, South Korea, China, and the US.',
    realWorldBasis: 'WHO health-spend share + World Bank Age 65+ demographic pressure modeling.',
    config: {
      chokepointShocks: {},
      resourceShocks: {},
      techShifts: { biotech_healthspan_boom: 85, ai_productivity_boom: 25 },
      countryShocks: [],
      durationMonths: 24,
    },
  },
  {
    id: 'agritech_food_revolution',
    name: 'Precision Fermentation & AgTech Revolution',
    tagline: 'Gene-edited crops & desalination lift arid food importers, disrupt agro-exports',
    category: 'food',
    description:
      'CRISPR drought-proof grains, bioreactor proteins, and cheap graphene desalination slash food import bills across MENA, Africa, and South Asia while pressuring traditional bulk farm exporters.',
    realWorldBasis: 'World Bank arable land scarcity + FAO import dependence & desalination cost curves.',
    config: {
      chokepointShocks: {},
      resourceShocks: {},
      techShifts: { agritech_food_abundance: 85, desalination_water_tech: 75 },
      countryShocks: [],
      durationMonths: 24,
    },
  },
  {
    id: 'humanoid_reshoring_wave',
    name: 'Humanoid Robotics & Factory Reshoring',
    tagline: 'Physical robots lift aging industrial giants & disrupt low-wage assembly hubs',
    category: 'ai',
    description:
      'Affordable humanoid robots offset severe labor aging in Japan, Germany, South Korea, and China while reshoring manufacturing from low-wage export hubs like Bangladesh and Vietnam.',
    realWorldBasis: 'IFR robotics density + World Bank demographic aging & manufacturing GDP shares.',
    config: {
      chokepointShocks: {},
      resourceShocks: { copper: 15 },
      techShifts: { humanoid_robotics_wave: 85, ai_productivity_boom: 35 },
      countryShocks: [],
      durationMonths: 18,
    },
  },
  {
    id: 'biosecurity_pandemic_shock',
    name: 'Engineered Biosecurity & Pandemic Shock',
    tagline: 'Novel pathogen freezes borders, tourism & Pharma API corridors',
    category: 'bio',
    description:
      'An emergent biological event closes borders, strains hospital capacity in low-health-spend regions, and turns Chinese/Indian Pharma APIs into acute global chokepoints.',
    realWorldBasis: 'NTI Biosecurity Index + IMF empirical 2020–21 services & trade contraction patterns.',
    config: {
      chokepointShocks: {},
      resourceShocks: { pharma_apis: 60 },
      techShifts: { biosecurity_pandemic: 80 },
      countryShocks: [],
      durationMonths: 12,
    },
  },
  {
    id: 'climate_cbam_crunch',
    name: 'Climate Shock & Carbon Border Tariffs',
    tagline: 'Heat/monsoon crop stress + carbon tariffs hit high-CO2 exporters',
    category: 'climate',
    description:
      'Extreme weather hits tropical crop yields while global carbon border tariffs penalize coal-intensive heavy manufacturing—rewarding nuclear and hydro-powered exporters.',
    realWorldBasis: 'World Bank 2024 CO2/capita + EU CBAM heavy-industry tariff coverage + NGFS scenarios.',
    config: {
      chokepointShocks: {},
      resourceShocks: { staple_grains: 20 },
      techShifts: { climate_carbon_shock: 85 },
      countryShocks: [],
      durationMonths: 18,
    },
  },
  {
    id: 'swift_cbdc_split',
    name: 'Dollar / SWIFT Settlement Fragmentation',
    tagline: 'Rival CBDC payment blocs add trade friction & squeeze FX-thin states',
    category: 'finance',
    description:
      'Competing sovereign digital settlement networks split global trade clearing, raising capital costs in Western/Asian financial centers and squeezing low-reserve importers.',
    realWorldBasis: 'IMF COFER reserve data + BIS multi-CBDC fragmentation stress modeling.',
    config: {
      chokepointShocks: {},
      resourceShocks: {},
      techShifts: { settlement_fragmentation: 85 },
      countryShocks: [],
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
      techShifts: {},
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
      techShifts: {},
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
      techShifts: {},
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
      techShifts: {},
      countryShocks: [],
      durationMonths: 24,
    },
  },
];
