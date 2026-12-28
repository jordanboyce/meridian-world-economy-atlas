export type CommodityCategory =
  | 'energy'
  | 'semiconductors'
  | 'minerals'
  | 'food'
  | 'fertilizers'
  | 'manufacturing'
  | 'pharma';

export type MapLens =
  | 'stability'
  | 'shock'
  | 'gdp'
  | 'industry'
  | 'trade'
  | 'vulnerability';

export type DominantSector =
  | 'services'
  | 'manufacturing'
  | 'extractive'
  | 'agriculture'
  | 'industrial';

export interface IndicatorValue {
  value: number | null;
  year: number | null;
  source: 'worldbank' | 'imf' | 'derived';
}

export interface CountryMacroMetrics {
  gdpUsd: number | null;
  gdpYear: number | null;
  gdpPerCapitaUsd: number | null;
  gdpGrowthPct: number | null;
  gdpGrowthSource: 'worldbank' | 'imf' | null;
  inflationPct: number | null;
  inflationSource: 'worldbank' | 'imf' | null;
  unemploymentPct: number | null;
  debtToGdpPct: number | null;
  currentAccountPctGdp: number | null;
  reservesUsd: number | null;
  tradePctGdp: number | null;
  merchExportsUsd: number | null;
  merchImportsUsd: number | null;
  agriculturePctGdp: number | null;
  industryPctGdp: number | null;
  manufacturingPctGdp: number | null;
  servicesPctGdp: number | null;
  fuelExportsPct: number | null;
  oresMetalsExportsPct: number | null;
  foodExportsPct: number | null;
  highTechExportsPct: number | null;
  fuelImportsPct: number | null;
  foodImportsPct: number | null;
  resourceRentsPctGdp: number | null;
  rdExpenditurePctGdp: number | null;
  internetUsersPct: number | null;
  renewableEnergyPct: number | null;
  electricityAccessPct: number | null;
  pop65PlusPct: number | null;
  healthSpendPctGdp: number | null;
  arableLandPct: number | null;
  co2PerCapitaTons: number | null;
}

export interface StabilityPillars {
  macroOutput: number;      // 0-100: GDP growth + income resilience
  priceStability: number;   // 0-100: CPI inflation distance from target
  fiscalExternal: number;   // 0-100: Debt/GDP, current account, reserve cover
  diversification: number;  // 0-100: Sector balance & non-extractive breadth
  supplyResilience: number; // 0-100: Inverse import vulnerability & openness shock buffer
}

export interface ComtradeCommodityBreakdown {
  hsCode: string;
  label: string;
  category: CommodityCategory;
  exportsUsd: number;
  importsUsd: number;
  year: number;
}

export interface CountryProfile {
  iso3: string;
  iso2: string;
  numericId: string;
  name: string;
  region: string;
  incomeLevel: string;
  capital: string;
  coords: [number, number]; // [lon, lat]
  metrics: CountryMacroMetrics;
  dominantSector: DominantSector;
  stabilityScore: number; // 0-100 composite
  stabilityPillars: StabilityPillars;
  importCoverMonths: number | null;
  keyExportsSummary: string[];
  keyImportsSummary: string[];
  comtradeCommodities: ComtradeCommodityBreakdown[];
  chokepointExposure: Record<string, number>; // chokepointId -> 0..1 share of trade exposed
  resourceRoles: {
    resourceId: string;
    role: 'producer' | 'processor' | 'importer';
    globalSharePct?: number;
  }[];
}

export interface MaritimeChokepoint {
  id: string;
  name: string;
  shortName: string;
  coords: [number, number]; // [lon, lat]
  region: string;
  globalTradeSharePct: number;
  globalOilSharePct: number;
  globalLngSharePct: number;
  dailyValueBillionUsd: number;
  primaryCommodities: CommodityCategory[];
  rerouteDaysAdded: number;
  rerouteCostMultiplier: number;
  sourceCitation: string;
  description: string;
  affectedRegions: string[];
}

export interface CriticalResource {
  id: string;
  name: string;
  shortName: string;
  category: CommodityCategory;
  unit: string;
  annualGlobalOutput: string;
  knownReserves: string;
  reserveToProductionYears: number | null; // null = manufactured/renewable bottleneck
  concentrationHhi: number; // 0-10000 Herfindahl-Hirschman Index
  substitutability: 'very_low' | 'low' | 'moderate' | 'high';
  inventoryBufferMonths: number;
  topProducers: {
    iso3: string;
    name: string;
    sharePct: number;
    stage: 'extraction' | 'refining' | 'fabrication';
  }[];
  dependentIndustries: string[];
  sourceCitation: string;
  depletionNarrative: string;
}

export interface TechShiftDefinition {
  id: string;
  name: string;
  shortName: string;
  domain: 'power' | 'ai' | 'bio' | 'food' | 'robotics' | 'materials' | 'climate' | 'space' | 'finance' | 'war' | 'conspiracy';
  polarity: 'breakthrough' | 'disruptive' | 'wildcard';
  tagline: string;
  description: string;
  winnersSummary: string;
  losersSummary: string;
  interactionNote: string;
  keyHubsIso3: string[];
  sourceBasis: string;
  realityCheck?: string;
  searchAliases?: string[];
}

export interface TradeCorridor {
  id: string;
  fromIso3: string;
  toIso3: string;
  category: CommodityCategory;
  label: string;
  annualValueBillionUsd: number;
  chokepoints: string[];
  resourceIds: string[];
  dataSource: 'comtrade' | 'comtrade_modeled';
  year: number;
}

export interface CountryShockOverride {
  iso3: string;
  type: 'war_conflict' | 'export_ban' | 'industrial_halt' | 'financial_crisis';
  severity: number; // 0..100
}

export type CustomEventTargetKind = 'global' | 'region' | 'countries' | 'profile';

export type CustomEventProfile =
  | 'energy_exporters'
  | 'energy_importers'
  | 'manufacturing_hubs'
  | 'food_importers'
  | 'high_tech_rd'
  | 'high_debt';

export type CustomEventSector = 'broad' | 'manufacturing' | 'energy' | 'agriculture' | 'services';

export interface CustomEventRule {
  id: string;
  name: string;
  polarity: 'boom' | 'shock';
  targetKind: CustomEventTargetKind;
  targetRegion?: string;
  targetIso3?: string[];
  targetProfile?: CustomEventProfile;
  sector: CustomEventSector;
  inflationEffect: 'up' | 'down' | 'neutral';
  severity: number; // 10..100
}

export interface SimulationConfig {
  chokepointShocks: Record<string, number>; // chokepointId -> severity 0..100
  resourceShocks: Record<string, number>;   // resourceId -> supply deficit 0..100
  techShifts: Record<string, number>;       // techShiftId -> adoption/intensity 0..100
  countryShocks: CountryShockOverride[];
  customEvents?: CustomEventRule[];
  durationMonths: number; // 1..24
  activePresetId: string | null;
}

export interface SavedCustomScenario {
  id: string;
  name: string;
  tagline: string;
  createdAt: string;
  config: Omit<SimulationConfig, 'activePresetId'>;
}

export interface CountrySimulationImpact {
  iso3: string;
  baselineStability: number;
  postShockStability: number;
  stabilityDelta: number; // negative = deterioration, positive = strengthening
  gdpDeltaPct: number;    // annualized GDP % impact (positive = boom, negative = contraction)
  inflationDeltaPct: number; // percentage-point CPI shift (negative = disinflation)
  tradeDisruptedPct: number; // % of merchandise trade hit
  exportRevenueDeltaPct: number;
  importCostSurgePct: number;
  postShockImportCoverMonths: number | null;
  sectorImpacts: {
    manufacturing: number;
    energyAndMining: number;
    agriculture: number;
    services: number;
  };
  stressLevel: 'booming' | 'stable' | 'elevated' | 'strained' | 'severe' | 'critical';
  transmissionChannels: {
    source: string;
    label: string;
    contributionPct: number;
    order: 1 | 2 | 3;
  }[];
}

export interface GlobalSimulationResult {
  config: SimulationConfig;
  worldGdpDeltaPct: number;
  worldGdpLossBillionUsd: number; // negative means net global gain
  globalTradeAtRiskBillionUsd: number;
  globalInflationSpikePct: number;
  countriesInSevereStress: number;
  countriesBooming: number;
  severedCorridorIds: string[];
  corridorDisruptionMap: Record<string, number>; // corridorId -> 0..1 disruption ratio
  countryImpacts: Record<string, CountrySimulationImpact>;
  mostAffectedCountries: CountrySimulationImpact[];
  topGainingCountries: CountrySimulationImpact[];
  activeSynergies: string[];
  sectorGlobalImpacts: {
    sector: string;
    deltaPct: number;
  }[];
  timelineProjection: {
    month: number;
    worldGdpDeltaPct: number;
    globalInflationSpikePct: number;
    phaseLabel: string;
  }[];
}

export interface ScenarioPreset {
  id: string;
  name: string;
  tagline: string;
  category: 'chokepoint' | 'resource' | 'compound' | 'power' | 'ai' | 'bio' | 'food' | 'climate' | 'finance' | 'war' | 'conspiracy';
  description: string;
  realWorldBasis: string;
  config: Omit<SimulationConfig, 'activePresetId'>;
}

export interface DataProvenance {
  generatedAt: string;
  sources: {
    name: string;
    endpoint: string;
    coverage: string;
    lastUpdated: string;
    indicators?: string[];
  }[];
  countryCount: number;
  corridorCount: number;
  comtradeRecordsFetched: number;
}

export interface WorldEconomyDataset {
  provenance: DataProvenance;
  countries: CountryProfile[];
  chokepoints: MaritimeChokepoint[];
  resources: CriticalResource[];
  corridors: TradeCorridor[];
}
