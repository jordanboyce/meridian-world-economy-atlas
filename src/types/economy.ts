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
  sourceAudit?: CountrySourceAudit;
}

export interface SourceDiscrepancy {
  metric: 'Nominal GDP' | 'Real GDP Growth' | 'CPI Inflation' | 'Unemployment';
  wbValue: number;
  wbYear: number;
  imfValue: number;
  imfYear: number;
  delta: number;
  unit: '%' | 'pp';
}

export interface CountrySourceAudit {
  gdpSource: 'worldbank' | 'imf' | null;
  gdpYear: number | null;
  growthYear: number | null;
  inflationYear: number | null;
  debtYear: number | null;
  reconciledStatus: 'verified' | 'divergent' | 'single_source';
  wbVsImfDiscrepancies: SourceDiscrepancy[];
  comtradeStatus: 'live' | 'preserved_verified' | 'not_hub';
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
  /** Optional 0..1 novelty score (1 - cosine similarity) used to widen Monte Carlo epistemic bounds */
  epistemicNovelty?: number;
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

export interface DatasetIntegrityCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface DatasetIntegrityReport {
  sha256: string;
  checkedAt: string;
  reconciledCountriesCount: number;
  divergentCountriesCount: number;
  singleSourceCountriesCount: number;
  comtradeLiveHubs: number;
  comtradePreservedHubs: number;
  checks: DatasetIntegrityCheck[];
  topDivergences: {
    iso3: string;
    countryName: string;
    metric: SourceDiscrepancy['metric'];
    wbValue: number;
    wbYear: number;
    imfValue: number;
    imfYear: number;
    delta: number;
    unit: '%' | 'pp';
  }[];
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
  integrity?: DatasetIntegrityReport;
}

export interface WorldEconomyDataset {
  provenance: DataProvenance;
  countries: CountryProfile[];
  chokepoints: MaritimeChokepoint[];
  resources: CriticalResource[];
  corridors: TradeCorridor[];
}

export type UncertaintyRegime = 'tight' | 'standard' | 'fat_tail';

export type RiskDisplayMode = 'median' | 'tail_p10' | 'uncertainty';

export interface SimulationPerturbation {
  /** Multiplier on cross-system synergy dampening (default 1.0) */
  synergyDamperScale?: number;
  /** Multiplier on duration / inventory buffer ramp sensitivity (default 1.0) */
  durationSensitivityScale?: number;
  /** Multiplier on 3rd-order global trade spillover (default 1.0) */
  spilloverScale?: number;
  /** Multiplier on high-debt / low-reserve fragility nonlinearity (default 1.0) */
  fragilityScale?: number;
  /** Multiplier on CPI inflation pass-through (default 1.0) */
  inflationPassThroughScale?: number;
  /** Multiplier on tech/power adoption speed (default 1.0) */
  techAdoptionScale?: number;
  /** Deterministic draw seed used for missing-indicator epistemic noise */
  epistemicNoiseSeed?: number;
  /** Magnitude of missing-indicator epistemic noise (0..1.5) */
  epistemicNoiseScale?: number;
  /** Endogenous reflexive / observer-effect feedback overrides */
  reflexive?: {
    /** Anticipatory war-risk / insurance freight surcharge (0..1) */
    anticipatoryRiskPremium?: number;
    /** Central bank monetary tightening growth drag & CPI cap (0..1) */
    centralBankTightening?: number;
    /** Retaliatory food/resource export curbs contagion (0..1) */
    exportCurbContagion?: number;
    /** Strategic reserve release & rapid rerouting cushion (0..1) */
    strategicReserveCushion?: number;
  };
}

export interface MonteCarloOptions {
  iterations: number;
  uncertaintyRegime: UncertaintyRegime;
  enableReflexiveFeedback: boolean;
  seed?: number;
}

export interface DistributionSummary {
  mean: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  /** Conditional Value-at-Risk: average of worst 10% outcomes (left tail for GDP/stability, right tail for CPI/stress) */
  cvar10: number;
  stdDev: number;
}

export interface DataConfidenceProfile {
  /** 0..100 composite epistemic data confidence */
  score: number;
  label: 'High' | 'Moderate' | 'Low';
  missingCoreIndicators: number;
  totalCoreIndicators: number;
  missingNames: string[];
  modeledCorridorShare: number;
  gdpYear: number | null;
  note: string;
}

export interface UncertaintyDriverContribution {
  id: string;
  label: string;
  /** Normalized 0..100 share of total outcome variance */
  sharePct: number;
  category: 'severity' | 'duration' | 'elasticity' | 'reflexive' | 'data_gaps';
}

export interface CountryProbabilisticImpact {
  iso3: string;
  gdp: DistributionSummary;
  inflation: DistributionSummary;
  stability: DistributionSummary;
  /** Probability (0..100%) of entering severe or critical stress */
  probSevereStress: number;
  /** Probability (0..100%) of FX import cover breaching IMF 3.5-month safety floor */
  probImportCoverBreach: number;
  /** Probability (0..100%) of GDP contracting by >= 2.0% */
  probRecessionHit: number;
  /** Probability (0..100%) of GDP booming by >= 2.0% */
  probBoom: number;
  /** P90 - P10 GDP spread width (percentage points) */
  gdpSpreadWidth: number;
  confidence: DataConfidenceProfile;
  topUncertaintyDrivers: UncertaintyDriverContribution[];
}

export interface TimelineFanPoint {
  month: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  cpiP10: number;
  cpiP50: number;
  cpiP90: number;
  /** Half-width (P90 - P10) / 2 illustrating temporal uncertainty growth */
  uncertaintyRadius: number;
  phaseLabel: string;
}

export interface ReflexivePolicyEvent {
  id: string;
  label: string;
  /** Percentage of Monte Carlo runs where this endogenous response triggered */
  triggerRatePct: number;
  effectSummary: string;
  polarity: 'dampener' | 'amplifier' | 'mixed';
}

export interface LivePriorSignal {
  id: string;
  question: string;
  probabilityPct: number;
  kind: 'chokepoint' | 'resource' | 'tech' | 'country_war';
  targetId: string;
  label: string;
}

export interface ProbabilisticSimulationResult {
  iterations: number;
  uncertaintyRegime: UncertaintyRegime;
  enableReflexiveFeedback: boolean;
  computeMs: number;
  isLivePriorMode: boolean;
  livePriorSignals: LivePriorSignal[];
  worldGdp: DistributionSummary;
  worldInflation: DistributionSummary;
  tradeAtRiskBillionUsd: DistributionSummary;
  severeStressCountries: DistributionSummary;
  /** Probability (0..100%) of a global recessionary contraction (world GDP <= -1.0%) */
  probGlobalRecession: number;
  /** Probability (0..100%) of global stagflation (world GDP <= -0.5% AND CPI >= +1.5 pp) */
  probGlobalStagflation: number;
  /** Probability (0..100%) of net global expansion (world GDP >= +0.5%) */
  probGlobalExpansion: number;
  /** Epistemic classification of active drivers */
  epistemicTier: 'grounded' | 'frontier' | 'speculative';
  epistemicHorizonNote: string;
  timelineFan: TimelineFanPoint[];
  countryRisk: Record<string, CountryProbabilisticImpact>;
  topTailRiskCountries: CountryProbabilisticImpact[];
  widestUncertaintyCountries: CountryProbabilisticImpact[];
  uncertaintyDrivers: UncertaintyDriverContribution[];
  reflexiveEvents: ReflexivePolicyEvent[];
}

export interface BreakingPointScenario {
  id: string;
  title: string;
  rationale: string;
  plausibility: 'High' | 'Moderate' | 'Tail';
  projectedMedianGdpPct: number;
  projectedTailP10GdpPct: number;
  projectedCpiPp: number;
  severeStressProbPct: number;
  config: Omit<SimulationConfig, 'activePresetId'>;
}

export type WhatIfCatalogKind = 'preset' | 'tech' | 'chokepoint' | 'resource' | 'saved';

export type WhatIfResolutionMode =
  | 'matched_preset'
  | 'composed_forces'
  | 'hybrid'
  | 'created_custom';

export interface WhatIfCatalogMatch {
  id: string;
  kind: WhatIfCatalogKind;
  label: string;
  tagline: string;
  /** Cosine similarity in 0..1 */
  cosineSimilarity: number;
  polarity: 'boom' | 'shock' | 'mixed';
  /** Why this candidate matched or was guarded against */
  polarityBlocked?: boolean;
  geographyMismatch?: boolean;
}

export interface WhatIfResolution {
  query: string;
  mode: WhatIfResolutionMode;
  bestCosineScore: number;
  topMatches: WhatIfCatalogMatch[];
  matchedPresetId: string | null;
  config: Omit<SimulationConfig, 'activePresetId'>;
  createdCustomEvent: CustomEventRule | null;
  appliedLabels: string[];
  explanation: string;
  epistemicNote: string;
  usedOnDeviceAi: boolean;
}

export type MarketAssetClass = 'equity' | 'sector' | 'commodity' | 'rates_fx';

export interface EmpiricalMarketMetrics {
  sampleDays: number;
  vol3mPct: number;
  vol1yPct: number;
  betaToSpx: number | null;
  corrToSpx: number | null;
  corrToOil: number | null;
  corrToGold: number | null;
  corrToYield10y: number | null;
  corrToDxy: number | null;
}

export interface MarketQuote {
  symbol: string;
  name: string;
  shortName: string;
  assetClass: MarketAssetClass;
  unit: string;
  currency: string;
  exchange: string;
  sector: string;
  industry: string;
  isYield: boolean;
  isCustom: boolean;
  isLive: boolean;
  price: number;
  change1dPct: number;
  change1mPct: number;
  annualizedVolPct: number;
  sparkline: number[];
  marketTime: string;
  empirical?: EmpiricalMarketMetrics;
}

export interface MarketDriverContribution {
  label: string;
  impactPct: number;
  basis?: 'empirical' | 'structural' | 'reflexive';
}

export interface MarketHorizonPoint {
  month: number;
  p10Price: number;
  p25Price: number;
  p50Price: number;
  p75Price: number;
  p90Price: number;
  p50ReturnPct: number;
}

export interface AssetProbabilisticForecast {
  quote: MarketQuote;
  /** Projected return distribution in % (or percentage-point yield change for yields) */
  returnDist: DistributionSummary;
  /** Projected price distribution in asset's native unit (or % yield level for ^TNX) */
  priceDist: DistributionSummary;
  /** For yields like ^TNX, median shift in basis points (e.g. +45 bps) */
  yieldChangeBpsP50?: number;
  yieldChangeBpsP10?: number;
  yieldChangeBpsP90?: number;
  /** Probability (0..100%) of a >=10% drawdown (or >=50bps yield spike for yields) */
  probDrawdown10Pct: number;
  /** Probability (0..100%) of a >=10% rally (or >=50bps yield drop for yields) */
  probRally10Pct: number;
  /** Effective volatility used in Monte Carlo (realized Yahoo vol * regime stress factor) */
  stressedVolPct: number;
  /** Macro vs idiosyncratic mapping profile label */
  factorProfileLabel: string;
  /** Effective common-factor correlation (blended with 1Y Yahoo empirical corr when live) */
  effectiveCorrToSpx: number;
  /** Whether live 1Y empirical Yahoo beta/correlation calibrated this asset */
  usedEmpiricalCalibration: boolean;
  /** Breakdown of expected shift into empirical market-beta vs structural macro overlay */
  empiricalBetaComponentPct: number;
  structuralOverlayComponentPct: number;
  topDrivers: MarketDriverContribution[];
  horizonFan: MarketHorizonPoint[];
}

export interface PortfolioAllocation {
  symbol: string;
  weightPct: number;
}

export interface PortfolioStressResult {
  allocations: PortfolioAllocation[];
  returnDist: DistributionSummary;
  probDrawdown10Pct: number;
  probDrawdown20Pct: number;
  probGain10Pct: number;
  stressedVolPct: number;
  worstContributor: { symbol: string; shortName: string; weightedImpactPct: number } | null;
  bestContributor: { symbol: string; shortName: string; weightedImpactPct: number } | null;
}

export interface MarketSimulationResult {
  hasActiveScenario: boolean;
  iterations: number;
  durationMonths: number;
  uncertaintyRegime: UncertaintyRegime;
  enableReflexiveFeedback: boolean;
  /** Cross-asset regime classification */
  marketRegimeLabel: string;
  marketRegimeTone: 'bullish' | 'defensive' | 'stagflation' | 'mixed' | 'neutral';
  /** Implied VIX-style volatility stress multiplier (1.0 = calm baseline) */
  volatilityRegimeMultiplier: number;
  /** Reflexive policy-rate shift estimate in basis points */
  impliedPolicyRateShiftBps: number;
  forecasts: AssetProbabilisticForecast[];
  topBeneficiaries: AssetProbabilisticForecast[];
  mostExposed: AssetProbabilisticForecast[];
}



