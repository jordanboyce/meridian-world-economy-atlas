import type {
  CountryProfile,
  CountrySimulationImpact,
  CriticalResource,
  GlobalSimulationResult,
  MaritimeChokepoint,
  SimulationConfig,
  SimulationPerturbation,
  WorldEconomyDataset,
} from '../types/economy';

export const EMPTY_SIMULATION: SimulationConfig = {
  chokepointShocks: {},
  resourceShocks: {},
  techShifts: {},
  countryShocks: [],
  customEvents: [],
  durationMonths: 6,
  activePresetId: null,
};

const NUCLEAR_ENGINEERING_HUBS = new Set(['FRA', 'KOR', 'USA', 'CHN', 'JPN', 'GBR', 'RUS', 'CAN', 'IND']);
const URANIUM_PRODUCER_WEIGHT: Record<string, number> = {
  KAZ: 1.0,
  CAN: 0.72,
  NAM: 0.85,
  AUS: 0.45,
  UZB: 0.65,
  NER: 0.6,
  ZAF: 0.25,
};
const HYPERSCALE_GRID_HUBS = new Set(['USA', 'IRL', 'SGP', 'NLD', 'DEU', 'GBR', 'JPN', 'CHN', 'KOR', 'TWN']);
const BPO_SERVICES_HUBS = new Set(['PHL', 'IND', 'POL', 'ROU', 'COL', 'CRI', 'ZAF', 'EGY', 'IRL', 'GBR', 'USA']);
const PHARMA_BIOTECH_HUBS = new Set(['USA', 'CHE', 'DNK', 'DEU', 'IRL', 'GBR', 'JPN', 'IND', 'BEL', 'FRA', 'KOR', 'CHN']);
const TOURISM_OPEN_HUBS = new Set(['THA', 'ESP', 'GRC', 'PRT', 'ITA', 'MEX', 'TUR', 'SGP', 'HRV', 'ISL', 'CRI', 'MAR', 'EGY']);
const ARID_WATER_HUBS = new Set(['ISR', 'SAU', 'ARE', 'QAT', 'KWT', 'OMN', 'EGY', 'JOR', 'MAR', 'DZA', 'TUN', 'AUS', 'CHL', 'PER', 'ESP', 'IND', 'MEX', 'NAM', 'ZAF']);
const LOW_WAGE_ASSEMBLY_HUBS = new Set(['BGD', 'VNM', 'KHM', 'IDN', 'MEX', 'MAR', 'PAK', 'LKA', 'PHL', 'THA', 'MYS', 'TUN', 'ETH']);
const FINANCIAL_CLEARING_HUBS = new Set(['USA', 'GBR', 'CHE', 'SGP', 'LUX', 'JPN', 'NLD', 'DEU', 'FRA', 'CAN', 'AUS', 'IRL', 'KOR']);
const SPACE_LAUNCH_HUBS = new Set(['USA', 'CHN', 'FRA', 'IND', 'JPN', 'DEU', 'GBR', 'KOR', 'NZL', 'ITA']);
const CLEAN_GRID_EXPORTERS = new Set(['NOR', 'SWE', 'FRA', 'CAN', 'CHE', 'ISL', 'CRI', 'BRA', 'NZL', 'AUT', 'FIN']);
const CARIBBEAN_BASIN_WEIGHT: Record<string, number> = {
  CUB: 1.4, BHS: 0.95, JAM: 0.9, HTI: 0.88, DOM: 0.8, TTO: 0.72, VEN: 0.78, NIC: 0.68,
  MEX: 0.52, COL: 0.48, PAN: 0.54, CRI: 0.48, HND: 0.5, GTM: 0.45, USA: 0.28, CAN: 0.2,
  RUS: 0.24, ESP: 0.18,
};
const SANCTION_CONNECTOR_HUBS = new Set(['MEX', 'IND', 'VNM', 'ARE', 'TUR', 'BRA', 'IDN', 'MAR', 'POL']);
const SUBSEA_CABLE_HUBS = new Set(['GBR', 'IRL', 'NOR', 'DEU', 'NLD', 'SGP', 'JPN', 'TWN', 'USA', 'EGY', 'FRA', 'ITA']);

function haversineKm(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function hasActiveShock(config: SimulationConfig): boolean {
  const anyCp = Object.values(config.chokepointShocks).some((v) => v > 0);
  const anyRes = Object.values(config.resourceShocks).some((v) => v > 0);
  const anyTech = Object.values(config.techShifts ?? {}).some((v) => v > 0);
  const anyCountry = config.countryShocks.some((c) => c.severity > 0);
  const anyCustom = (config.customEvents ?? []).some((e) => e.severity > 0);
  return anyCp || anyRes || anyTech || anyCountry || anyCustom;
}

function durationAmplifier(durationMonths: number, bufferMonths: number): number {
  if (durationMonths <= bufferMonths) {
    return 0.45 + 0.55 * (durationMonths / Math.max(0.5, bufferMonths));
  }
  const excess = durationMonths - bufferMonths;
  const ramp = 1.0 + Math.min(excess, 10) * 0.055;
  const adaptation = excess > 14 ? (excess - 14) * 0.015 : 0;
  return clamp(ramp - adaptation, 0.5, 1.55);
}

function techAdoptionCurve(durationMonths: number, fastRamp = false): number {
  // Tech/power transitions compound over 6-24 months; cyber/AI wildcards hit rapidly within 1-6 months
  if (fastRamp) {
    return clamp(0.65 + (Math.min(durationMonths, 9) / 9) * 0.55, 0.65, 1.2);
  }
  return clamp(0.45 + (Math.min(durationMonths, 24) / 24) * 0.85, 0.45, 1.3);
}

function substitutabilityWeight(sub: CriticalResource['substitutability']): number {
  switch (sub) {
    case 'very_low':
      return 1.38;
    case 'low':
      return 1.15;
    case 'moderate':
      return 0.92;
    case 'high':
      return 0.7;
  }
}

function stressFromImpact(
  postStability: number,
  gdpDeltaPct: number,
  inflationDeltaPct: number,
  stabilityDelta: number
): CountrySimulationImpact['stressLevel'] {
  if (gdpDeltaPct >= 2.0 && stabilityDelta >= 2) return 'booming';
  const compositeStress = Math.abs(Math.min(0, gdpDeltaPct)) * 2.2 + Math.max(0, inflationDeltaPct) * 1.05;
  if (compositeStress >= 20 || postStability < 24) return 'critical';
  if (compositeStress >= 14.5 || postStability < 34) return 'severe';
  if (compositeStress >= 8.0 || postStability < 48) return 'strained';
  if (compositeStress >= 2.5) return 'elevated';
  return 'stable';
}

function epistemicNoiseNormal(seed: number, iso3: string, salt: number): number {
  let h = (seed ^ (salt * 2654435761)) >>> 0;
  for (let i = 0; i < iso3.length; i++) {
    h = Math.imul(h ^ iso3.charCodeAt(i), 2246822519) >>> 0;
  }
  h ^= h >>> 13;
  h = Math.imul(h, 3266489917) >>> 0;
  h ^= h >>> 16;
  const u1 = Math.max(1e-6, (h & 0xffff) / 65536);
  const u2 = ((h >>> 16) & 0xffff) / 65536;
  return clamp(Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2), -2.5, 2.5);
}

/**
 * Bidirectional multi-order global supply-chain, resource depletion & tech/power paradigm shift engine.
 * - Cross-interactions: Nuclear/Fusion cushion active Oil/LNG/Hormuz shocks & relieve AI Grid Crunches;
 *   AI Materials Discovery neutralizes Rare Earth / Cobalt / Fertilizer shortages;
 *   AI Productivity Boom amplifies Semiconductor dependency; Solar+Storage amplifies Copper/Lithium needs.
 * - Optional `perturbation` enables Monte Carlo parameter/epistemic sampling & reflexive policy feedback.
 */
export function runSimulation(
  dataset: WorldEconomyDataset,
  config: SimulationConfig,
  perturbation?: SimulationPerturbation
): GlobalSimulationResult {
  const synergyScale = perturbation?.synergyDamperScale ?? 1.0;
  const durSensScale = perturbation?.durationSensitivityScale ?? 1.0;
  const spilloverScale = perturbation?.spilloverScale ?? 1.0;
  const fragilityScale = perturbation?.fragilityScale ?? 1.0;
  const cpiPassScale = perturbation?.inflationPassThroughScale ?? 1.0;
  const techAdoptScale = perturbation?.techAdoptionScale ?? 1.0;
  const noiseSeed = perturbation?.epistemicNoiseSeed ?? 0;
  const noiseScale = perturbation?.epistemicNoiseScale ?? 0;
  const reflexive = perturbation?.reflexive;

  const tech = config.techShifts ?? {};
  const nuclear = (tech.nuclear_renaissance ?? 0) / 100;
  const fusion = (tech.fusion_breakthrough ?? 0) / 100;
  const gridStorage = (tech.grid_storage_leap ?? 0) / 100;
  const gridOverload = (tech.grid_overload ?? 0) / 100;
  const aiProd = (tech.ai_productivity_boom ?? 0) / 100;
  const aiLabor = (tech.ai_labor_displacement ?? 0) / 100;
  const aiBlackSwan = (tech.ai_black_swan ?? 0) / 100;
  const aiMaterials = (tech.ai_materials_breakthrough ?? 0) / 100;
  const biotechHealth = (tech.biotech_healthspan_boom ?? 0) / 100;
  const bioPandemic = (tech.biosecurity_pandemic ?? 0) / 100;
  const agriTech = (tech.agritech_food_abundance ?? 0) / 100;
  const desalWater = (tech.desalination_water_tech ?? 0) / 100;
  const roboticsWave = (tech.humanoid_robotics_wave ?? 0) / 100;
  const quantumShock = (tech.quantum_crypto_shock ?? 0) / 100;
  const orbitalSpace = (tech.orbital_space_broadband ?? 0) / 100;
  const climateCbam = (tech.climate_carbon_shock ?? 0) / 100;
  const settlementSplit = (tech.settlement_fragmentation ?? 0) / 100;
  const caribbeanWar = (tech.caribbean_conflict ?? 0) / 100;
  const multiFrontWar = (tech.regional_war_escalation ?? 0) / 100;
  const sanctionsWar = (tech.sanctions_trade_war ?? 0) / 100;
  const subseaSabotage = (tech.subsea_sabotage ?? 0) / 100;

  // Viral Conspiracy / "What-If" Theory drivers
  const fortKnoxEmpty = (tech.fort_knox_empty ?? 0) / 100;
  const petrodollarCollapse = (tech.petrodollar_secret_pact ?? 0) / 100;
  const deadInternet = (tech.dead_internet_collapse ?? 0) / 100;
  const weatherControl = (tech.weather_geoengineering ?? 0) / 100;
  const zeroPointEnergy = (tech.suppressed_zero_point ?? 0) / 100;
  const uapDisclosure = (tech.uap_reverse_engineering ?? 0) / 100;
  const pharmaCureLeak = (tech.pharma_cure_leak ?? 0) / 100;
  const shadowCartel = (tech.blackrock_shadow_cartel ?? 0) / 100;

  // Cross-domain interaction multipliers (perturbed by synergyScale during Monte Carlo)
  const sprCushion = reflexive?.strategicReserveCushion ?? 0;
  const fossilShockDamper =
    1 -
    clamp(
      (nuclear * 0.45 + fusion * 0.65 + gridStorage * 0.3 + zeroPointEnergy * 0.75 + uapDisclosure * 0.35) *
        synergyScale +
        sprCushion * 0.16,
      0,
      0.88
    );
  const mineralShockDamper = 1 - clamp((aiMaterials * 0.6 + uapDisclosure * 0.25) * synergyScale, 0, 0.74);
  const foodShockDamper =
    1 - clamp((agriTech * 0.55 + desalWater * 0.2) * synergyScale + sprCushion * 0.08, 0, 0.72);
  const climateDamper =
    1 -
    clamp(
      (nuclear * 0.25 + fusion * 0.45 + gridStorage * 0.25 + agriTech * 0.25 + zeroPointEnergy * 0.45) * synergyScale,
      0,
      0.78
    );
  const gridCrunchMitigation =
    1 - clamp((nuclear * 0.55 + fusion * 0.85 + gridStorage * 0.35 + zeroPointEnergy * 0.9) * synergyScale, 0, 0.95);
  const subseaSpaceMitigation = 1 - clamp((orbitalSpace * 0.42 + uapDisclosure * 0.25) * synergyScale, 0, 0.6);
  const desalPowerSynergy =
    1 + clamp((nuclear * 0.35 + fusion * 0.55 + gridStorage * 0.25 + zeroPointEnergy * 0.6) * synergyScale, 0, 0.9);
  const aiSemiAmplifier = 1 + (aiProd * 0.35 + roboticsWave * 0.2) * synergyScale;
  const greenflationAmplifier = 1 + (gridStorage * 0.32 + roboticsWave * 0.25) * synergyScale;

  // Detect live cross-system synergies for crisp 1-line map callouts
  const activeSynergies: string[] = [];
  const hasFossilShock =
    (config.chokepointShocks.hormuz ?? 0) > 0 ||
    (config.resourceShocks.crude_oil ?? 0) > 0 ||
    (config.resourceShocks.natural_gas ?? 0) > 0;
  if (hasFossilShock && fossilShockDamper < 0.92) {
    activeSynergies.push(
      `${zeroPointEnergy > 0.2 ? 'Zero-Point / Clean power' : 'Clean power'} cushions active oil/gas shocks by ${Math.round((1 - fossilShockDamper) * 100)}%`
    );
  }
  const hasMineralShock =
    (config.resourceShocks.rare_earths ?? 0) > 0 || (config.resourceShocks.lithium_cobalt ?? 0) > 0;
  if (hasMineralShock && mineralShockDamper < 0.92) {
    activeSynergies.push(
      `AI Materials / Frontier tech neutralizes ${Math.round((1 - mineralShockDamper) * 100)}% of mineral bottlenecks`
    );
  }
  const hasFoodShock =
    (config.resourceShocks.staple_grains ?? 0) > 0 ||
    (config.resourceShocks.fertilizers ?? 0) > 0 ||
    (config.chokepointShocks.bosporus ?? 0) > 0;
  if (hasFoodShock && foodShockDamper < 0.92) {
    activeSynergies.push(
      `AgTech & Water neutralize ${Math.round((1 - foodShockDamper) * 100)}% of food/fertilizer shock`
    );
  }
  if (desalWater > 0.2 && desalPowerSynergy > 1.12) {
    activeSynergies.push(
      `Abundant power multiplies Desalination output by ${desalPowerSynergy.toFixed(2)}×`
    );
  }
  if (gridOverload > 0.2 && gridCrunchMitigation < 0.85) {
    activeSynergies.push(
      `Clean baseload relieves ${Math.round((1 - gridCrunchMitigation) * 100)}% of AI Grid Crunch`
    );
  }
  if (climateCbam > 0.2 && climateDamper < 0.88) {
    activeSynergies.push(
      `Clean power & AgTech cut Climate/CBAM damage by ${Math.round((1 - climateDamper) * 100)}%`
    );
  }
  if (subseaSabotage > 0.2 && subseaSpaceMitigation < 0.92) {
    activeSynergies.push(
      `LEO / Frontier comms offset ${Math.round((1 - subseaSpaceMitigation) * 100)}% of Subsea Cable sabotage`
    );
  }
  if ((config.resourceShocks.advanced_semiconductors ?? 0) > 0 && aiSemiAmplifier > 1.1) {
    activeSynergies.push(
      `AI/Robotics surge amplifies Semiconductor bottleneck by +${Math.round((aiSemiAmplifier - 1) * 100)}%`
    );
  }
  if (fortKnoxEmpty > 0.2 && (petrodollarCollapse > 0.2 || settlementSplit > 0.2)) {
    activeSynergies.push(
      'Gold-vault audit shock compounds Petrodollar flight into an acute sovereign yield repricing'
    );
  }
  if (deadInternet > 0.2 && (aiBlackSwan > 0.2 || aiLabor > 0.2)) {
    activeSynergies.push(
      'Dead Internet collapse + AI shock compound digital-ad and white-collar services recession'
    );
  }
  if (pharmaCureLeak > 0.2 && biotechHealth > 0.2) {
    activeSynergies.push(
      'Open-source chronic cures multiply Longevity & GLP-1 fiscal dividend across aging economies'
    );
  }

  const chokepointById = new Map<string, MaritimeChokepoint>(
    dataset.chokepoints.map((cp) => [cp.id, cp])
  );
  const resourceById = new Map<string, CriticalResource>(
    dataset.resources.map((r) => [r.id, r])
  );
  const countryByIso3 = new Map<string, CountryProfile>(
    dataset.countries.map((c) => [c.iso3, c])
  );

  // 1. Evaluate disruption ratio (0..1) on every bilateral trade corridor
  const corridorDisruptionMap: Record<string, number> = {};
  const severedCorridorIds: string[] = [];

  for (const corridor of dataset.corridors) {
    let disruption = 0;

    for (const cpId of corridor.chokepoints) {
      const sev = (config.chokepointShocks[cpId] ?? 0) / 100;
      const damp =
        corridor.category === 'energy'
          ? fossilShockDamper
          : corridor.category === 'food' || corridor.category === 'fertilizers'
            ? foodShockDamper
            : 1;
      disruption = Math.max(disruption, sev * damp);
    }

    for (const resId of corridor.resourceIds) {
      let def = (config.resourceShocks[resId] ?? 0) / 100;
      if (resId === 'crude_oil' || resId === 'natural_gas') def *= fossilShockDamper;
      if (resId === 'rare_earths' || resId === 'lithium_cobalt') def *= mineralShockDamper;
      if (resId === 'fertilizers') def *= mineralShockDamper * foodShockDamper;
      if (resId === 'staple_grains') def *= foodShockDamper;
      disruption = Math.max(disruption, def * 0.9);
    }

    if (corridor.category === 'pharma' && (config.resourceShocks.pharma_apis ?? 0) > 0) {
      disruption = Math.max(disruption, ((config.resourceShocks.pharma_apis ?? 0) / 100) * 0.9);
    }

    if (aiBlackSwan > 0 && (corridor.category === 'semiconductors' || corridor.category === 'manufacturing')) {
      disruption = Math.max(disruption, aiBlackSwan * 0.38);
    }
    if (bioPandemic > 0) {
      disruption = Math.max(disruption, bioPandemic * (corridor.category === 'pharma' ? 0.55 : 0.32));
    }
    if (settlementSplit > 0) {
      disruption = Math.max(disruption, settlementSplit * 0.24);
    }
    if (petrodollarCollapse > 0 && corridor.category === 'energy') {
      disruption = Math.max(disruption, petrodollarCollapse * 0.34);
    }
    if (multiFrontWar > 0 && corridor.chokepoints.length > 0) {
      disruption = Math.max(disruption, multiFrontWar * 0.35);
    }
    if (
      sanctionsWar > 0 &&
      (corridor.fromIso3 === 'CHN' ||
        corridor.toIso3 === 'CHN' ||
        corridor.fromIso3 === 'RUS' ||
        corridor.toIso3 === 'USA')
    ) {
      disruption = Math.max(disruption, sanctionsWar * 0.48);
    }
    if (caribbeanWar > 0 && corridor.chokepoints.includes('florida_caribbean')) {
      disruption = Math.max(disruption, caribbeanWar * 0.58);
    }

    for (const cs of config.countryShocks) {
      if (cs.iso3 === corridor.fromIso3) {
        const mult =
          cs.type === 'war_conflict'
            ? 0.95
            : cs.type === 'export_ban'
              ? 0.95
              : cs.type === 'industrial_halt'
                ? 0.85
                : 0.45;
        disruption = Math.max(disruption, (cs.severity / 100) * mult);
      } else if (cs.iso3 === corridor.toIso3 && (cs.type === 'financial_crisis' || cs.type === 'war_conflict')) {
        disruption = Math.max(disruption, (cs.severity / 100) * (cs.type === 'war_conflict' ? 0.8 : 0.5));
      }
    }

    corridorDisruptionMap[corridor.id] = clamp(disruption, 0, 1);
    if (disruption >= 0.2) severedCorridorIds.push(corridor.id);
  }

  const corridorInboundLossUsd = new Map<string, number>();
  const corridorOutboundLossUsd = new Map<string, number>();
  let globalTradeAtRiskBillionUsd = 0;

  for (const corridor of dataset.corridors) {
    const ratio = corridorDisruptionMap[corridor.id] || 0;
    if (ratio <= 0) continue;
    const lostB = corridor.annualValueBillionUsd * ratio;
    globalTradeAtRiskBillionUsd += lostB;
    corridorInboundLossUsd.set(
      corridor.toIso3,
      (corridorInboundLossUsd.get(corridor.toIso3) ?? 0) + lostB * 1e9
    );
    corridorOutboundLossUsd.set(
      corridor.fromIso3,
      (corridorOutboundLossUsd.get(corridor.fromIso3) ?? 0) + lostB * 1e9
    );
  }

  for (const [cpId, sevPct] of Object.entries(config.chokepointShocks)) {
    if (sevPct <= 0) continue;
    const cp = chokepointById.get(cpId);
    if (!cp) continue;
    const annualizedB = cp.dailyValueBillionUsd * 365 * (sevPct / 100) * 0.45;
    globalTradeAtRiskBillionUsd += annualizedB;
  }

  const active = hasActiveShock(config);
  const countryImpacts: Record<string, CountrySimulationImpact> = {};
  const firstPassGdpDelta = new Map<string, number>();

  for (const country of dataset.countries) {
    if (!active) {
      countryImpacts[country.iso3] = {
        iso3: country.iso3,
        baselineStability: country.stabilityScore,
        postShockStability: country.stabilityScore,
        stabilityDelta: 0,
        gdpDeltaPct: 0,
        inflationDeltaPct: 0,
        tradeDisruptedPct: 0,
        exportRevenueDeltaPct: 0,
        importCostSurgePct: 0,
        postShockImportCoverMonths: country.importCoverMonths,
        sectorImpacts: { manufacturing: 0, energyAndMining: 0, agriculture: 0, services: 0 },
        stressLevel:
          country.stabilityScore < 35
            ? 'severe'
            : country.stabilityScore < 48
              ? 'strained'
              : 'stable',
        transmissionChannels: [],
      };
      firstPassGdpDelta.set(country.iso3, 0);
      continue;
    }

    const m = country.metrics;
    // When running Monte Carlo, countries with missing (null) World Bank/IMF metrics receive
    // calibrated epistemic perturbations rather than artificially exact imputed defaults.
    const imputeWithNoise = (
      val: number | null,
      fallback: number,
      spread: number,
      minVal: number,
      maxVal: number,
      salt: number
    ): number => {
      if (val !== null) return val;
      if (noiseScale <= 0) return fallback;
      const z = epistemicNoiseNormal(noiseSeed, country.iso3, salt);
      return clamp(fallback + z * spread * noiseScale, minVal, maxVal);
    };

    const gdp = Math.max(m.gdpUsd ?? 25e9, 1e9);
    const tradeOpenFactor = clamp(
      imputeWithNoise(m.tradePctGdp, 62, 20, 22, 160, 1) / 65,
      0.45,
      2.2
    );
    const mfgShare = imputeWithNoise(m.manufacturingPctGdp, 13, 5.5, 3, 35, 2) / 100;
    const indShare = imputeWithNoise(m.industryPctGdp, 26, 7.5, 10, 55, 3) / 100;
    const agrShare = imputeWithNoise(m.agriculturePctGdp, 8, 5, 1, 38, 4) / 100;
    const srvShare = imputeWithNoise(m.servicesPctGdp, 56, 9, 24, 82, 5) / 100;
    const fuelImp = imputeWithNoise(m.fuelImportsPct, 12, 7.5, 2, 38, 6) / 100;
    const foodImp = imputeWithNoise(m.foodImportsPct, 10, 6.5, 2, 36, 7) / 100;
    const fuelExp = imputeWithNoise(m.fuelExportsPct, 8, 9, 0, 55, 8) / 100;
    const oresExp = imputeWithNoise(m.oresMetalsExportsPct, 4, 4, 0, 28, 9) / 100;
    const highTechExp = imputeWithNoise(m.highTechExportsPct, 10, 6, 1, 36, 10) / 100;
    const resourceRents = imputeWithNoise(m.resourceRentsPctGdp, 2.5, 3.2, 0, 24, 11) / 100;
    const incomeFactor = clamp(Math.log10(Math.max(800, m.gdpPerCapitaUsd ?? 8000)) / 4.8, 0.45, 1.15);

    // Real World Bank Tech, Digital, Energy, Demographic & Ag Readiness proxies
    const rdShare = clamp(
      imputeWithNoise(m.rdExpenditurePctGdp, incomeFactor > 0.85 ? 1.8 : 0.45, 0.55, 0.15, 4.2, 12) / 3.5,
      0.08,
      1.4
    );
    const digitalShare = clamp(
      imputeWithNoise(m.internetUsersPct, incomeFactor * 75, 12, 12, 99, 13) / 100,
      0.12,
      0.99
    );
    const renewableShare = clamp(imputeWithNoise(m.renewableEnergyPct, 20, 12, 2, 85, 14) / 100, 0, 0.95);
    const elecGap = clamp((100 - imputeWithNoise(m.electricityAccessPct, 95, 8, 25, 100, 15)) / 100, 0, 0.85);
    const pop65Share = clamp(
      imputeWithNoise(m.pop65PlusPct, incomeFactor > 0.8 ? 16 : 5, 3.5, 2, 31, 16) / 30,
      0.08,
      1.05
    );
    const healthSpend = clamp(
      imputeWithNoise(m.healthSpendPctGdp, incomeFactor > 0.8 ? 9.5 : 5.0, 1.8, 2, 18, 17) / 16,
      0.12,
      1.15
    );
    const arableScarcity = clamp(1 - imputeWithNoise(m.arableLandPct, 14, 7, 1, 45, 18) / 35, 0.15, 0.98);
    const foodExp = imputeWithNoise(m.foodExportsPct, 8, 5.5, 0, 40, 19) / 100;
    const absLat = Math.abs(country.coords[1] ?? 30);
    const sunBeltFactor = clamp(1 - absLat / 58, 0.25, 1.0);

    const channels: CountrySimulationImpact['transmissionChannels'] = [];

    let gdpHit = 0;
    let cpiShock = 0;
    let tradeDisruptedPct = 0;
    let exportRevDelta = 0;
    let importCostSurge = 0;
    let extraStabilityPenalty = 0;
    let extraStabilityBonus = 0;

    let mfgHit = 0;
    let energyHit = 0;
    let agrHit = 0;
    let srvHit = 0;

    // --- 1A. Maritime Chokepoint Shocks ---
    const anticipatoryPrem = reflexive?.anticipatoryRiskPremium ?? 0;
    for (const [cpId, sevPct] of Object.entries(config.chokepointShocks)) {
      if (sevPct <= 0) continue;
      const cp = chokepointById.get(cpId);
      if (!cp) continue;
      const sev = sevPct / 100;
      const exposure = country.chokepointExposure[cpId] ?? 0.03;
      const durMult = clamp(durationAmplifier(config.durationMonths, 2.2) * durSensScale, 0.4, 2.0);
      const energyCpDamper = cp.globalOilSharePct > 15 ? fossilShockDamper : 1;

      const cpTradeHit = exposure * sev * 100;
      tradeDisruptedPct += cpTradeHit * 0.72;

      const reroutePenalty = (cp.rerouteCostMultiplier - 1) * sev * exposure * (1 + anticipatoryPrem * 0.35);
      importCostSurge += reroutePenalty * 38 * energyCpDamper;

      const exportLock = exposure >= 0.55 ? exposure * sev * 9.5 * durMult : exposure * sev * 2.4 * durMult;
      exportRevDelta -= exportLock * (1 + fuelExp * 0.6);

      const cpGdpLoss =
        exposure *
        sev *
        tradeOpenFactor *
        durMult *
        (2.6 * (cp.id === 'taiwan_strait' ? aiSemiAmplifier : 1) +
          (cp.globalOilSharePct > 15 ? fuelImp * 8.5 * energyCpDamper : 0));
      gdpHit -= cpGdpLoss;

      const energyFreightCpi =
        sev *
        durMult *
        (1 + anticipatoryPrem * 0.28) *
        (cp.globalOilSharePct * 0.045 * (0.6 + fuelImp * 2.4) * energyCpDamper +
          cp.globalTradeSharePct * 0.035 * exposure * cp.rerouteCostMultiplier);
      cpiShock += energyFreightCpi;

      mfgHit -= cpGdpLoss * (1.25 + mfgShare);
      energyHit -= exposure * sev * (cp.globalOilSharePct > 10 ? 7.5 * energyCpDamper : 2.5) * durMult;
      srvHit -= cpGdpLoss * 0.55;

      if (cpGdpLoss >= 0.25 || energyFreightCpi >= 0.3) {
        channels.push({
          source: cp.shortName,
          label: `${cp.shortName} transit disruption (${Math.round(exposure * 100)}% trade exposure)`,
          contributionPct: Number((-cpGdpLoss).toFixed(2)),
          order: 1,
        });
      }
    }

    // --- 1B. Critical Resource Depletion / Shortfall Shocks ---
    for (const [resId, defPct] of Object.entries(config.resourceShocks)) {
      if (defPct <= 0) continue;
      const res = resourceById.get(resId);
      if (!res) continue;

      const def = defPct / 100;
      const subW = substitutabilityWeight(res.substitutability);
      const durMult = clamp(
        durationAmplifier(config.durationMonths, res.inventoryBufferMonths) * durSensScale,
        0.4,
        2.0
      );
      const isMajorProducer = country.resourceRoles.find((r) => r.resourceId === resId);

      let resGdpLoss = 0;
      let resCpi = 0;

      if (resId === 'crude_oil' || resId === 'natural_gas') {
        const netExporterCushion =
          fuelExp > 0.35 && !Object.values(config.chokepointShocks).some((v) => v > 50) ? 0.38 : 1.0;
        const energyIntensity = 0.45 + fuelImp * 3.1 + indShare * 1.1;
        resGdpLoss = def * subW * durMult * energyIntensity * 3.2 * netExporterCushion * fossilShockDamper;
        resCpi =
          def *
          subW *
          durMult *
          (2.6 + fuelImp * 7.2) *
          (netExporterCushion < 1 ? 0.55 : 1) *
          fossilShockDamper;
        importCostSurge += def * fuelImp * 85 * fossilShockDamper;
        energyHit -= def * durMult * 9.5 * fossilShockDamper;
        mfgHit -= resGdpLoss * 1.4;
        agrHit -= resGdpLoss * 0.85;
        srvHit -= resGdpLoss * 0.65;
      } else if (resId === 'uranium_nuclear_fuel') {
        const nucDependence = (NUCLEAR_ENGINEERING_HUBS.has(country.iso3) ? 0.85 : 0.18) * (1 + nuclear * 1.4);
        resGdpLoss = def * subW * durMult * nucDependence * 2.2;
        resCpi = def * subW * nucDependence * 1.5;
        energyHit -= def * durMult * nucDependence * 8.5;
        mfgHit -= resGdpLoss * 1.2;
      } else if (resId === 'advanced_semiconductors') {
        const techExposure = (0.22 + highTechExp * 2.4 + mfgShare * 2.6 + incomeFactor * 0.55) * aiSemiAmplifier;
        resGdpLoss = def * subW * durMult * techExposure * 3.4;
        if (country.iso3 === 'TWN' || country.iso3 === 'KOR') {
          resGdpLoss += def * durMult * 4.2;
        }
        resCpi = def * subW * (1.2 + incomeFactor * 1.1) * aiSemiAmplifier;
        mfgHit -= resGdpLoss * 2.1;
        srvHit -= resGdpLoss * 0.7;
      } else if (resId === 'rare_earths' || resId === 'copper' || resId === 'lithium_cobalt' || resId === 'iron_steel') {
        const damp = resId === 'rare_earths' || resId === 'lithium_cobalt' ? mineralShockDamper : 1;
        const amp = resId === 'copper' || resId === 'lithium_cobalt' ? greenflationAmplifier : 1;
        const metalExposure = 0.18 + mfgShare * 2.8 + indShare * 1.4 + highTechExp * 1.2;
        resGdpLoss = def * subW * durMult * metalExposure * 2.15 * damp * amp;
        resCpi = def * subW * (0.75 + mfgShare * 2.5) * damp * amp;
        mfgHit -= resGdpLoss * 1.85;
        energyHit -= resGdpLoss * 1.1;
        if (isMajorProducer && isMajorProducer.globalSharePct && isMajorProducer.globalSharePct >= 10) {
          const producerDrag = def * (isMajorProducer.globalSharePct / 100) * 4.5;
          resGdpLoss += producerDrag;
          exportRevDelta -= def * 12;
        }
      } else if (resId === 'fertilizers' || resId === 'staple_grains') {
        const damp = (resId === 'fertilizers' ? mineralShockDamper : 1) * foodShockDamper;
        const exportCurbAmp = 1 + (reflexive?.exportCurbContagion ?? 0) * (foodImp > 0.1 ? 0.35 : 0.12);
        const foodVulnerability = 0.2 + foodImp * 3.8 + agrShare * 2.4 + (1.15 - incomeFactor) * 0.75;
        resGdpLoss = def * subW * durMult * foodVulnerability * 2.35 * damp * exportCurbAmp;
        resCpi = def * subW * durMult * (1.8 + foodImp * 10.5 + (1.1 - incomeFactor) * 2.4) * damp * exportCurbAmp;
        importCostSurge += def * foodImp * 75 * damp * exportCurbAmp;
        agrHit -= def * subW * durMult * (resId === 'fertilizers' ? 11.5 : 9.0) * damp * exportCurbAmp;
        srvHit -= resGdpLoss * 0.5;
      } else if (resId === 'pharma_apis') {
        const pandemicAmp = 1 + bioPandemic * 0.75;
        const medicalDependence = 0.25 + pop65Share * 1.45 + healthSpend * 1.3;
        resGdpLoss = def * subW * durMult * medicalDependence * 1.85 * pandemicAmp;
        resCpi = def * subW * medicalDependence * 1.7 * pandemicAmp;
        srvHit -= resGdpLoss * 1.45;
        extraStabilityPenalty += def * medicalDependence * 4.5 * pandemicAmp;
      }

      gdpHit -= resGdpLoss;
      cpiShock += resCpi;

      if (resGdpLoss >= 0.3 || resCpi >= 0.4) {
        channels.push({
          source: res.shortName,
          label: `${res.shortName} shortfall (${defPct}% global deficit)`,
          contributionPct: Number((-resGdpLoss).toFixed(2)),
          order: 2,
        });
      }
    }

    // --- 1C. Tech, Power & AI Paradigm Shifts (Bidirectional Winners & Losers) ---
    const slowCurve = clamp(techAdoptionCurve(config.durationMonths, false) * techAdoptScale, 0.25, 1.85);
    const fastCurve = clamp(techAdoptionCurve(config.durationMonths, true) * techAdoptScale, 0.35, 1.75);

    if (nuclear > 0) {
      const petroExposure = clamp((fuelExp - 0.24) * 1.6 + resourceRents * 2.4, 0, 1.6);
      const importerGain =
        nuclear * slowCurve * (0.85 + fuelImp * 5.2 + mfgShare * 4.5 + rdShare * 1.4);
      const hubGain = NUCLEAR_ENGINEERING_HUBS.has(country.iso3) ? nuclear * slowCurve * 1.35 : 0;
      const uraniumBoom = (URANIUM_PRODUCER_WEIGHT[country.iso3] ?? 0) * nuclear * slowCurve * 5.2;
      const petroLoss = nuclear * slowCurve * petroExposure * 5.4;

      const netDelta = importerGain + hubGain + uraniumBoom - petroLoss;
      gdpHit += netDelta;
      cpiShock -= nuclear * slowCurve * (0.75 + fuelImp * 3.2) * (petroExposure > 0.5 ? 0.2 : 1);
      exportRevDelta += uraniumBoom * 3.2 - petroLoss * 3.5;

      mfgHit += importerGain * 1.5;
      energyHit += uraniumBoom * 2.4 + hubGain * 1.8 - petroLoss * 2.6;
      srvHit += netDelta * 0.45;
      if (netDelta > 1.0) extraStabilityBonus += Math.min(8, netDelta * 1.4);

      if (Math.abs(netDelta) >= 0.45) {
        channels.push({
          source: 'Nuclear / SMR',
          label:
            netDelta >= 0
              ? uraniumBoom > 1
                ? 'Uranium & nuclear fuel export surge'
                : 'SMR baseload power cuts energy imports & industrial costs'
              : 'Fossil export erosion from global nuclear power substitution',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (fusion > 0) {
      const petroExposure = clamp((fuelExp - 0.18) * 2.0 + resourceRents * 3.2, 0, 2.2);
      const abundanceGain =
        fusion * slowCurve * (1.8 + fuelImp * 7.5 + mfgShare * 7.2 + rdShare * 2.6 + (absLat < 32 ? 0.8 : 0));
      const strandedCollapse = fusion * slowCurve * petroExposure * 7.6;

      const netDelta = abundanceGain - strandedCollapse;
      gdpHit += netDelta;
      cpiShock -= fusion * slowCurve * (1.65 + fuelImp * 4.5);
      exportRevDelta += abundanceGain * 1.1 - strandedCollapse * 4.2;

      mfgHit += abundanceGain * 1.75;
      energyHit += abundanceGain * 0.8 - strandedCollapse * 3.2;
      agrHit += fusion * slowCurve * 2.2; // cheap desalination & synthetic fertilizers
      srvHit += netDelta * 0.6;
      if (netDelta > 1.5) extraStabilityBonus += Math.min(12, netDelta * 1.3);

      if (Math.abs(netDelta) >= 0.5) {
        channels.push({
          source: 'Fusion Power',
          label:
            netDelta >= 0
              ? 'Abundant net-gain fusion slashes power costs & lifts industry'
              : 'Stranded hydrocarbon reserves trigger petrostate fiscal collapse',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (gridStorage > 0) {
      const petroDrag = clamp((fuelExp - 0.28) * 1.3 + resourceRents * 1.5, 0, 1.3);
      const sunLeapfrog =
        gridStorage * slowCurve * (0.75 + sunBeltFactor * 1.9 + fuelImp * 3.8 + elecGap * 3.6);
      const mineralTailwind = oresExp > 0.15 ? gridStorage * slowCurve * oresExp * 6.5 : 0;
      const netDelta = sunLeapfrog + mineralTailwind - gridStorage * slowCurve * petroDrag * 3.2;

      gdpHit += netDelta;
      cpiShock -= gridStorage * slowCurve * (0.55 + fuelImp * 2.2);
      mfgHit += sunLeapfrog * 0.9;
      energyHit += sunLeapfrog * 1.1 + mineralTailwind * 2.2 - gridStorage * petroDrag * 4.5;
      srvHit += netDelta * 0.4;

      if (Math.abs(netDelta) >= 0.45) {
        channels.push({
          source: 'Solar + Storage',
          label:
            netDelta >= 0
              ? '24/7 solar-storage leapfrog lowers fuel imports & grid costs'
              : 'Hydrocarbon export demand softens under storage rollout',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (gridOverload > 0) {
      const effectiveOverload = gridOverload * gridCrunchMitigation;
      const isHub = HYPERSCALE_GRID_HUBS.has(country.iso3);
      const cleanSurplusCushion = renewableShare > 0.48 ? 0.45 : 1.0;
      const crunchHit =
        effectiveOverload *
        fastCurve *
        (isHub ? 2.6 : 0.45 + digitalShare * 1.4 + highTechExp * 2.2) *
        cleanSurplusCushion;

      gdpHit -= crunchHit;
      cpiShock += effectiveOverload * fastCurve * (isHub ? 2.4 : 0.7 + digitalShare * 1.2) * cleanSurplusCushion;
      energyHit -= crunchHit * 2.0;
      mfgHit -= crunchHit * 1.3;
      srvHit -= crunchHit * 0.9;

      if (crunchHit >= 0.35) {
        channels.push({
          source: 'Grid Crunch',
          label: 'AI data-center & electrification load outpaces grid baseload capacity',
          contributionPct: Number((-crunchHit).toFixed(2)),
          order: 2,
        });
      }
    }

    if (aiProd > 0) {
      const readiness = rdShare * 0.55 + digitalShare * 0.3 + highTechExp * 0.65 + srvShare * 0.35;
      const frontierBoom = aiProd * slowCurve * readiness * 4.4;
      const laggingLag = readiness < 0.45 ? aiProd * slowCurve * 0.45 : 0;
      const netDelta = frontierBoom - laggingLag;

      gdpHit += netDelta;
      cpiShock -= aiProd * slowCurve * readiness * 1.45;
      srvHit += frontierBoom * 1.45;
      mfgHit += frontierBoom * 1.15;
      if (netDelta > 1.2) extraStabilityBonus += Math.min(8, netDelta * 1.1);

      if (Math.abs(netDelta) >= 0.45) {
        channels.push({
          source: 'AI Productivity',
          label:
            netDelta >= 0
              ? 'Agentic AI accelerates R&D, software & services productivity'
              : 'Widening AI frontier gap erodes low-R&D export competitiveness',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (aiLabor > 0) {
      const bpoExposure = BPO_SERVICES_HUBS.has(country.iso3) ? 1.55 : 1.0;
      const whiteCollarShare = clamp(srvShare * digitalShare * bpoExposure, 0.12, 1.35);
      const laborCliffHit = aiLabor * fastCurve * whiteCollarShare * 4.6;

      gdpHit -= laborCliffHit;
      // Demand deflation (lower CPI) paired with sharp social/fiscal stability drag!
      cpiShock -= aiLabor * fastCurve * whiteCollarShare * 1.15;
      srvHit -= laborCliffHit * 1.85;
      extraStabilityPenalty += aiLabor * fastCurve * whiteCollarShare * 10.5;

      if (laborCliffHit >= 0.45) {
        channels.push({
          source: 'AI Labor Cliff',
          label: 'Rapid cognitive & BPO automation triggers demand & fiscal stress',
          contributionPct: Number((-laborCliffHit).toFixed(2)),
          order: 1,
        });
      }
    }

    if (aiBlackSwan > 0) {
      // Flips normal rich/poor vulnerability: hyper-digitized open economies take the sharpest hit
      const cyberSurface = Math.pow(digitalShare, 1.45) * (0.45 + srvShare * 0.95) * (0.7 + tradeOpenFactor * 0.45);
      const swanHit = aiBlackSwan * fastCurve * cyberSurface * 8.2;

      gdpHit -= swanHit;
      cpiShock += aiBlackSwan * fastCurve * cyberSurface * 2.1;
      tradeDisruptedPct += aiBlackSwan * digitalShare * 36;
      srvHit -= swanHit * 1.7;
      mfgHit -= swanHit * 1.3;
      extraStabilityPenalty += aiBlackSwan * fastCurve * cyberSurface * 9.0;

      if (swanHit >= 0.4) {
        channels.push({
          source: 'AI Black Swan',
          label: `Autonomous cyber/algorithmic cascade (${Math.round(digitalShare * 100)}% digital exposure)`,
          contributionPct: Number((-swanHit).toFixed(2)),
          order: 1,
        });
      }
    }

    if (aiMaterials > 0) {
      const monopolyDrag =
        country.iso3 === 'COD' || country.iso3 === 'MAR' || country.iso3 === 'BLR'
          ? aiMaterials * slowCurve * 3.8
          : oresExp > 0.35
            ? aiMaterials * slowCurve * oresExp * 3.4
            : 0;
      const discoveryGain =
        aiMaterials * slowCurve * (0.65 + mfgShare * 5.4 + foodImp * 2.8 + rdShare * 1.4);
      const netDelta = discoveryGain - monopolyDrag;

      gdpHit += netDelta;
      cpiShock -= aiMaterials * slowCurve * (0.65 + mfgShare * 2.1 + foodImp * 1.8);
      mfgHit += discoveryGain * 1.6;
      agrHit += aiMaterials * slowCurve * 2.1;
      energyHit -= monopolyDrag * 2.2;

      if (Math.abs(netDelta) >= 0.4) {
        channels.push({
          source: 'AI Materials',
          label:
            netDelta >= 0
              ? 'Synthetic magnets, batteries & catalysts cut industrial & crop input costs'
              : 'Synthetic substitutes erode mineral monopoly export rents',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 2,
        });
      }
    }

    if (biotechHealth > 0) {
      const isPharmaHub = PHARMA_BIOTECH_HUBS.has(country.iso3);
      const agingRelief = pop65Share * 3.6 + healthSpend * 2.4;
      const hubExportBoost = isPharmaHub ? 1.55 : 0;
      const aiBioSynergy = 1 + aiProd * 0.22;
      const gain = biotechHealth * slowCurve * (0.55 + agingRelief + hubExportBoost) * aiBioSynergy;

      gdpHit += gain;
      cpiShock -= biotechHealth * slowCurve * (0.45 + healthSpend * 1.4);
      srvHit += gain * 1.25;
      mfgHit += hubExportBoost * biotechHealth * 1.6;
      extraStabilityBonus += Math.min(11, gain * 1.55 + pop65Share * biotechHealth * 5.0);

      if (gain >= 0.45) {
        channels.push({
          source: 'Biotech & Health',
          label: isPharmaHub
            ? `Healthspan therapies expand aging workforce & pharma exports (${Math.round(pop65Share * 30)}% age 65+)`
            : `Chronic-disease cures ease fiscal health burden (${Math.round(pop65Share * 30)}% age 65+)`,
          contributionPct: Number(gain.toFixed(2)),
          order: 1,
        });
      }
    }

    if (bioPandemic > 0) {
      const isTourism = TOURISM_OPEN_HUBS.has(country.iso3);
      const weakHealthCapacity = healthSpend < 0.35 ? 1.38 : 1.0;
      const openExposure = (0.55 + tradeOpenFactor * 0.5 + srvShare * 0.85 + (isTourism ? 0.65 : 0)) * weakHealthCapacity;
      const pharmaBuffer = PHARMA_BIOTECH_HUBS.has(country.iso3) ? 0.82 : 1.0;
      const hit = bioPandemic * fastCurve * openExposure * 4.8 * pharmaBuffer;

      gdpHit -= hit;
      cpiShock += bioPandemic * fastCurve * (1.4 + (1 - healthSpend) * 2.4);
      tradeDisruptedPct += bioPandemic * tradeOpenFactor * 28;
      srvHit -= hit * 1.75;
      mfgHit -= hit * 0.95;
      extraStabilityPenalty += bioPandemic * fastCurve * openExposure * 6.5;

      if (hit >= 0.5) {
        channels.push({
          source: 'Biosecurity',
          label: isTourism
            ? 'Pandemic border closures freeze tourism, ports & services'
            : 'Novel pathogen strains healthcare capacity & labor supply',
          contributionPct: Number((-hit).toFixed(2)),
          order: 1,
        });
      }
    }

    if (agriTech > 0) {
      const isBulkAgroExporter = foodExp > 0.28 && foodImp < 0.12;
      const agroExporterDrag = foodExp > 0.25 ? clamp((foodExp - 0.22) * 11.5, 0, 7.2) : 0;
      const foodSecurityGain = isBulkAgroExporter
        ? agriTech * slowCurve * (0.25 + rdShare * 0.65)
        : agriTech * slowCurve * (0.35 + foodImp * 6.8 + arableScarcity * 1.9 + rdShare * 0.9);
      const netDelta = foodSecurityGain - agriTech * slowCurve * agroExporterDrag;

      gdpHit += netDelta;
      cpiShock -= agriTech * slowCurve * (0.75 + foodImp * 5.2);
      agrHit += foodSecurityGain * 1.4 - agriTech * agroExporterDrag * 4.2;
      mfgHit += agriTech * slowCurve * rdShare * 1.1;
      if (netDelta > 1.2) extraStabilityBonus += Math.min(9, netDelta * 1.4);
      if (netDelta < -1.0) extraStabilityPenalty += Math.abs(netDelta) * 1.7;

      if (Math.abs(netDelta) >= 0.45) {
        channels.push({
          source: 'AgTech / Alt-Food',
          label:
            netDelta >= 0
              ? 'CRISPR crops & precision fermentation slash food & fertilizer imports'
              : 'Alternative proteins & local bio-crops compress bulk agro-export rents',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (desalWater > 0) {
      const isAridHub = ARID_WATER_HUBS.has(country.iso3);
      const severeArableScarcity = (m.arableLandPct ?? 14) < 7 ? 1.1 : 0.15;
      const waterUrgency = isAridHub ? 1.7 + arableScarcity * 1.1 : severeArableScarcity * sunBeltFactor;
      const gain = desalWater * slowCurve * waterUrgency * 1.25 * desalPowerSynergy;

      gdpHit += gain;
      cpiShock -= desalWater * slowCurve * (isAridHub ? 1.25 : 0.2);
      agrHit += gain * 2.1;
      energyHit += isAridHub ? gain * 0.9 : 0;
      if (gain > 1.0) extraStabilityBonus += Math.min(7, gain * 1.3);

      if (gain >= 0.45) {
        channels.push({
          source: 'Desalination',
          label:
            desalPowerSynergy > 1.1
              ? 'Cheap power + graphene desalination unlock arid agriculture & mining'
              : 'Low-energy desalination relieves water stress & boosts arid output',
          contributionPct: Number(gain.toFixed(2)),
          order: 2,
        });
      }
    }

    if (roboticsWave > 0) {
      const isLowWageHub = LOW_WAGE_ASSEMBLY_HUBS.has(country.iso3);
      const agingMfgDividend = (pop65Share * 2.8 + rdShare * 1.8) * (0.45 + mfgShare * 4.2);
      const reshoringDisruption = isLowWageHub ? (1.8 + mfgShare * 8.5) * (1.25 - rdShare * 0.45) : 0;
      const netDelta = roboticsWave * slowCurve * (agingMfgDividend - reshoringDisruption);

      gdpHit += netDelta;
      cpiShock -= roboticsWave * slowCurve * (0.55 + mfgShare * 2.4);
      mfgHit += netDelta * 2.1;
      srvHit += roboticsWave * slowCurve * pop65Share * 1.4; // eldercare & warehouse logistics
      if (netDelta < -1.0) extraStabilityPenalty += Math.abs(netDelta) * 1.8;
      if (netDelta > 1.5) extraStabilityBonus += Math.min(9, netDelta * 1.25);

      if (Math.abs(netDelta) >= 0.45) {
        channels.push({
          source: 'Humanoid Robotics',
          label:
            netDelta >= 0
              ? 'Autonomous robots solve aging factory shortages & reshore production'
              : 'Factory reshoring erodes low-wage manual assembly export base',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (quantumShock > 0) {
      const isFinHub = FINANCIAL_CLEARING_HUBS.has(country.iso3);
      const cryptoExposure = (isFinHub ? 1.8 : 0.35) * digitalShare * (0.5 + srvShare);
      // Acute Q-Day shock peaks early; R&D leaders partly offset at 18-24mo horizon
      const rdRecovery = config.durationMonths >= 15 ? rdShare * 1.8 * quantumShock : 0;
      const netDelta = rdRecovery - quantumShock * fastCurve * cryptoExposure * 3.8;

      gdpHit += netDelta;
      cpiShock += quantumShock * fastCurve * cryptoExposure * 1.2;
      srvHit += netDelta * 1.6;
      if (netDelta < -0.8) extraStabilityPenalty += Math.abs(netDelta) * 2.1;

      if (Math.abs(netDelta) >= 0.45) {
        channels.push({
          source: 'Quantum / Q-Day',
          label:
            netDelta < 0
              ? 'Post-quantum cryptography panic disrupts financial clearing & digital assets'
              : 'Fault-tolerant quantum simulation accelerates drug & materials R&D',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (orbitalSpace > 0) {
      const digitalGap = clamp(1 - digitalShare, 0.02, 0.85);
      const isLaunchLeader = SPACE_LAUNCH_HUBS.has(country.iso3);
      const broadbandLeap = orbitalSpace * slowCurve * (digitalGap * 4.4 + (isLaunchLeader ? 1.55 : 0.35));

      gdpHit += broadbandLeap;
      cpiShock -= orbitalSpace * slowCurve * (0.25 + digitalGap * 0.9);
      srvHit += broadbandLeap * 1.3;
      mfgHit += isLaunchLeader ? orbitalSpace * slowCurve * 2.2 : 0;
      if (broadbandLeap > 1.2) extraStabilityBonus += Math.min(7, broadbandLeap * 1.2);

      if (broadbandLeap >= 0.45) {
        channels.push({
          source: 'Orbital & LEO',
          label: isLaunchLeader
            ? 'Reusable launch & satellite constellations drive aerospace & logistics boom'
            : 'Ubiquitous LEO broadband closes rural connectivity gap & lifts trade',
          contributionPct: Number(broadbandLeap.toFixed(2)),
          order: 1,
        });
      }
    }

    if (climateCbam > 0) {
      const co2Pc = clamp((m.co2PerCapitaTons ?? 4.5) / 14, 0.05, 1.5);
      const dirtyGrid = clamp(1 - renewableShare, 0.1, 0.98);
      const isCleanExporter = CLEAN_GRID_EXPORTERS.has(country.iso3);
      const cbamPenalty = isCleanExporter
        ? 0
        : climateCbam * slowCurve * (co2Pc * 2.1 + dirtyGrid * indShare * 5.2) * climateDamper;
      const heatCropHit =
        climateCbam * slowCurve * sunBeltFactor * (agrShare * 5.5 + foodImp * 2.5) * climateDamper;
      const cleanGridPremium = isCleanExporter ? climateCbam * slowCurve * (1.5 + indShare * 3.5) : 0;
      const netDelta = cleanGridPremium - cbamPenalty - heatCropHit;

      gdpHit += netDelta;
      cpiShock += climateCbam * slowCurve * (0.9 + (isCleanExporter ? 0 : cbamPenalty * 0.45 + heatCropHit * 0.65));
      agrHit -= heatCropHit * 2.4;
      mfgHit += cleanGridPremium * 1.4 - cbamPenalty * 1.6;
      if (netDelta < -1.2) extraStabilityPenalty += Math.abs(netDelta) * 1.6;

      if (Math.abs(netDelta) >= 0.45) {
        channels.push({
          source: 'Climate & CBAM',
          label:
            netDelta >= 0
              ? 'Clean-grid exporters win global market share under carbon border tariffs'
              : 'Carbon border tariffs & heat/monsoon stress hit carbon-heavy output',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (settlementSplit > 0) {
      const isFinHub = FINANCIAL_CLEARING_HUBS.has(country.iso3);
      const lowReserveFragility = (country.importCoverMonths ?? 5) < 4.5 ? 1.55 : 0.85;
      const clearingDrag =
        settlementSplit *
        fastCurve *
        ((isFinHub ? 2.8 : 0.6) + tradeOpenFactor * 1.45 * lowReserveFragility);
      const commoditySurplusBuffer =
        (m.currentAccountPctGdp ?? 0) > 4 && (oresExp > 0.15 || fuelExp > 0.25) ? 0.55 : 1.0;
      const hit = clearingDrag * commoditySurplusBuffer;

      gdpHit -= hit;
      cpiShock += settlementSplit * fastCurve * (1.1 + (lowReserveFragility > 1 ? 2.4 : 0.8));
      tradeDisruptedPct += settlementSplit * tradeOpenFactor * 18;
      srvHit -= hit * 1.35;
      extraStabilityPenalty += hit * 1.5;

      if (hit >= 0.5) {
        channels.push({
          source: 'SWIFT / CBDC Split',
          label: isFinHub
            ? 'Rival sovereign payment blocs fragment dollar/SWIFT clearing & capital flows'
            : 'Cross-border trade finance friction & FX liquidity squeeze',
          contributionPct: Number((-hit).toFixed(2)),
          order: 1,
        });
      }
    }

    if (caribbeanWar > 0) {
      const basinW = CARIBBEAN_BASIN_WEIGHT[country.iso3] ?? 0;
      const regionalHit =
        basinW > 0
          ? caribbeanWar * fastCurve * basinW * (country.iso3 === 'CUB' ? 5.8 : 3.2)
          : caribbeanWar * fastCurve * 0.22 * tradeOpenFactor;
      gdpHit -= regionalHit;
      cpiShock +=
        basinW > 0
          ? caribbeanWar * fastCurve * basinW * (country.iso3 === 'CUB' ? 6.5 : 2.1)
          : caribbeanWar * fastCurve * 0.25;
      tradeDisruptedPct += basinW * caribbeanWar * 34;
      srvHit -= regionalHit * 1.45;
      if (basinW >= 0.45) extraStabilityPenalty += regionalHit * 1.7;

      if (regionalHit >= 0.35) {
        channels.push({
          source: 'Cuba / Caribbean War',
          label:
            country.iso3 === 'CUB'
              ? 'Havana airstrikes, fuel blockade & airspace/port collapse'
              : basinW >= 0.45
                ? 'Caribbean airspace closures, war-risk marine insurance & tourism/migration spillover'
                : 'Secondary sanctions friction & Western Hemisphere risk-off repricing',
          contributionPct: Number((-regionalHit).toFixed(2)),
          order: 1,
        });
      }
    }

    if (multiFrontWar > 0) {
      const emFragility = (country.importCoverMonths ?? 5) < 4 ? 1.45 : 1.0;
      const energyHitMult = 0.55 + fuelImp * 2.4 + foodImp * 1.6;
      const warDrag = multiFrontWar * fastCurve * energyHitMult * tradeOpenFactor * 2.1 * emFragility;
      gdpHit -= warDrag;
      cpiShock += multiFrontWar * fastCurve * (1.8 + fuelImp * 4.5 + foodImp * 3.0);
      tradeDisruptedPct += multiFrontWar * 16;
      mfgHit -= warDrag * 1.3;
      srvHit -= warDrag * 0.9;
      extraStabilityPenalty += warDrag * 1.3;

      if (warDrag >= 0.5) {
        channels.push({
          source: 'Multi-Front War',
          label: 'Global marine war-risk insurance spike, energy inflation & flight-to-safety stress',
          contributionPct: Number((-warDrag).toFixed(2)),
          order: 1,
        });
      }
    }

    if (sanctionsWar > 0) {
      const isConnector = SANCTION_CONNECTOR_HUBS.has(country.iso3);
      const blocExposure = (0.45 + tradeOpenFactor * 0.95 + mfgShare * 2.4);
      const netDelta = isConnector
        ? sanctionsWar * slowCurve * (0.95 - blocExposure * 0.35)
        : -sanctionsWar * slowCurve * blocExposure * 1.65;
      gdpHit += netDelta;
      cpiShock += sanctionsWar * slowCurve * (1.2 + tradeOpenFactor * 1.1);
      tradeDisruptedPct += isConnector ? sanctionsWar * 8 : sanctionsWar * 24;
      mfgHit += netDelta * 1.6;

      if (Math.abs(netDelta) >= 0.4) {
        channels.push({
          source: 'Trade War / Sanctions',
          label:
            netDelta >= 0
              ? 'Neutral connector economy captures rerouted supply chains & assembly'
              : 'Retaliatory tariffs & secondary sanctions fracture export markets',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (subseaSabotage > 0) {
      const isSubseaHub = SUBSEA_CABLE_HUBS.has(country.iso3);
      const cableExposure = (isSubseaHub ? 1.85 : 0.35) * digitalShare * (0.5 + srvShare * 0.8);
      const hit = subseaSabotage * fastCurve * cableExposure * 3.6 * subseaSpaceMitigation;
      gdpHit -= hit;
      cpiShock += subseaSabotage * fastCurve * (isSubseaHub ? 1.6 : 0.45);
      srvHit -= hit * 1.65;
      energyHit -= isSubseaHub && country.region.includes('Europe') ? subseaSabotage * 5.0 : 0;
      extraStabilityPenalty += hit * 1.4;

      if (hit >= 0.45) {
        channels.push({
          source: 'Subsea Sabotage',
          label: 'Undersea fiber-optic & offshore pipeline sabotage disrupts clearing & grids',
          contributionPct: Number((-hit).toFixed(2)),
          order: 1,
        });
      }
    }

    // --- 1C-ii. Viral Conspiracies & "What-If" Hypothetical Stress Tests ---
    if (fortKnoxEmpty > 0) {
      const goldProducer = new Set(['AUS', 'CAN', 'CHN', 'RUS', 'ZAF', 'PER', 'GHA', 'UZB', 'MEX', 'IDN', 'BRA', 'CHE']);
      const reserveIssuer = new Set(['USA', 'GBR', 'DEU', 'FRA', 'JPN', 'ITA', 'ESP', 'NLD']);
      const debt = m.debtToGdpPct ?? 60;
      const isGold = goldProducer.has(country.iso3);
      const isIssuer = reserveIssuer.has(country.iso3);
      const bullionWindfall = isGold ? fortKnoxEmpty * fastCurve * (1.6 + oresExp * 6.5) : 0;
      const trustHit =
        fortKnoxEmpty *
        fastCurve *
        ((isIssuer ? 2.4 : 0.65) + clamp((debt - 65) / 85, 0, 1.5) * 1.65) *
        (1 + petrodollarCollapse * 0.3);
      const netDelta = bullionWindfall - trustHit;
      gdpHit += netDelta;
      cpiShock += fortKnoxEmpty * fastCurve * (isIssuer ? 3.2 : 1.45);
      energyHit += bullionWindfall * 2.2;
      srvHit -= trustHit * 1.1;
      if (netDelta < -0.5) extraStabilityPenalty += Math.abs(netDelta) * 1.45;
      if (netDelta > 0.6) extraStabilityBonus += Math.min(5, netDelta * 0.9);

      if (Math.abs(netDelta) >= 0.4) {
        channels.push({
          source: 'Fort Knox Audit (What-If)',
          label:
            netDelta >= 0
              ? 'Physical bullion & hard-asset rush lifts mining/gold export revenues'
              : 'Reserve-credibility shock spikes sovereign yields & fiat inflation',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (petrodollarCollapse > 0) {
      const bricsCommodity = new Set(['SAU', 'ARE', 'QAT', 'BRA', 'ZAF', 'CHN', 'RUS', 'IRN', 'KWT', 'IRQ', 'AUS', 'KAZ']);
      const usdCore = new Set(['USA', 'GBR', 'CAN', 'AUS', 'JPN', 'DEU', 'FRA', 'ITA', 'ESP']);
      const debt = m.debtToGdpPct ?? 60;
      const isBlocGain = bricsCommodity.has(country.iso3) && (fuelExp > 0.15 || oresExp > 0.12);
      const gain = isBlocGain
        ? petrodollarCollapse * slowCurve * (1.2 + fuelExp * 3.8 + oresExp * 2.8) * fossilShockDamper
        : 0;
      const drag =
        petrodollarCollapse *
        slowCurve *
        ((country.iso3 === 'USA' ? 3.4 : usdCore.has(country.iso3) ? 1.85 : 0.95) +
          clamp((debt - 70) / 90, 0, 1.3) * 1.4) *
        (1 + fortKnoxEmpty * 0.25);
      const netDelta = gain - drag;
      gdpHit += netDelta;
      cpiShock +=
        petrodollarCollapse *
        slowCurve *
        (country.iso3 === 'USA' ? 3.8 : 1.1 + fuelImp * 4.2);
      tradeDisruptedPct += petrodollarCollapse * 18;
      energyHit += gain * 1.6 - drag * 0.4;
      srvHit -= drag * 1.15;
      if (netDelta < -0.4) extraStabilityPenalty += Math.abs(netDelta) * 1.2;

      if (Math.abs(netDelta) >= 0.4) {
        channels.push({
          source: 'Petrodollar Collapse (What-If)',
          label:
            netDelta >= 0
              ? 'Commodity-backed settlement switch boosts hard-resource terms of trade'
              : 'Abrupt USD energy-clearing rupture lifts import costs & funding yields',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (deadInternet > 0) {
      const adTechHub = new Set(['USA', 'IRL', 'GBR', 'SGP', 'NLD', 'KOR', 'JPN', 'CAN', 'AUS', 'SWE', 'ISR']);
      const adExposure = (adTechHub.has(country.iso3) ? 1.6 : 0.55) * digitalShare * srvShare;
      const aiComp = 1 + (aiBlackSwan + aiLabor) * 0.35;
      const hit = deadInternet * fastCurve * adExposure * 4.8 * aiComp;
      gdpHit -= hit;
      cpiShock -= deadInternet * fastCurve * adExposure * 1.35; // deflationary digital-ad recession
      srvHit -= hit * 1.95;
      mfgHit += country.iso3 === 'TWN' || country.iso3 === 'KOR' ? deadInternet * 0.6 : -hit * 0.25;
      extraStabilityPenalty += hit * 1.05;

      if (hit >= 0.4) {
        channels.push({
          source: 'Dead Internet Crash (What-If)',
          label: 'Synthetic bot traffic revelation crashes digital ads, SaaS & online commerce',
          contributionPct: Number((-hit).toFixed(2)),
          order: 1,
        });
      }
    }

    if (weatherControl > 0) {
      const monsoonVulnerable = new Set(['IND', 'BGD', 'PAK', 'VNM', 'THA', 'IDN', 'PHL', 'MMR', 'BRA', 'EGY', 'ETH', 'NGA', 'KEN']);
      const temperateExporter = new Set(['CAN', 'USA', 'FRA', 'AUS', 'UKR', 'ARG']);
      const isMonsoon = monsoonVulnerable.has(country.iso3) || (sunBeltFactor > 0.65 && agrShare > 0.1);
      const isTempExp = temperateExporter.has(country.iso3) && foodExp > 0.08;
      const cropLoss =
        weatherControl *
        fastCurve *
        ((isMonsoon ? 2.6 + agrShare * 10.5 : 0.5 + foodImp * 4.5) * foodShockDamper);
      const expGain = isTempExp ? weatherControl * fastCurve * (0.85 + foodExp * 4.2) : 0;
      const netDelta = expGain - cropLoss;
      gdpHit += netDelta;
      cpiShock += weatherControl * fastCurve * (1.25 + foodImp * 9.5) * foodShockDamper;
      agrHit += expGain * 2.5 - cropLoss * 2.4;
      if (netDelta < -0.5) extraStabilityPenalty += Math.abs(netDelta) * 1.35;

      if (Math.abs(netDelta) >= 0.4) {
        channels.push({
          source: 'Rogue Weather Control (What-If)',
          label:
            netDelta >= 0
              ? 'Temperate irrigated grain exporter captures global food-price surge'
              : 'Geoengineered monsoon disruption hits harvests & spikes staple food CPI',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (zeroPointEnergy > 0) {
      const petroExposure = clamp((fuelExp - 0.16) * 2.2 + resourceRents * 3.6, 0, 2.5);
      const boom =
        zeroPointEnergy *
        slowCurve *
        (2.1 + fuelImp * 8.2 + mfgShare * 7.6 + elecGap * 4.8);
      const petroCrash = zeroPointEnergy * slowCurve * petroExposure * 8.4;
      const netDelta = boom - petroCrash;
      gdpHit += netDelta;
      cpiShock -= zeroPointEnergy * slowCurve * (2.1 + fuelImp * 5.2);
      mfgHit += boom * 1.85;
      energyHit += boom * 0.7 - petroCrash * 3.4;
      agrHit += zeroPointEnergy * slowCurve * 2.6;
      srvHit += netDelta * 0.55;
      if (netDelta > 1.2) extraStabilityBonus += Math.min(11, netDelta * 1.25);
      if (netDelta < -1.5) extraStabilityPenalty += Math.min(16, Math.abs(netDelta) * 1.6);

      if (Math.abs(netDelta) >= 0.45) {
        channels.push({
          source: 'Free-Energy Leak (What-If)',
          label:
            netDelta >= 0
              ? 'Near-zero marginal power slashes industrial costs & triggers disinflation boom'
              : 'Overnight fossil-fuel obsolescence collapses hydrocarbon fiscal revenue',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (uapDisclosure > 0) {
      const aerospaceHub = new Set(['USA', 'CHN', 'JPN', 'DEU', 'FRA', 'GBR', 'KOR', 'ISR', 'CHE', 'SWE', 'ITA', 'CAN']);
      const petroDrag = clamp((fuelExp - 0.22) * 1.7 + resourceRents * 2.4, 0, 1.8);
      const rdBoost =
        uapDisclosure *
        slowCurve *
        ((aerospaceHub.has(country.iso3) ? 1.85 : 0.4) + rdShare * 2.8 + highTechExp * 4.5);
      const fossilDrag = uapDisclosure * slowCurve * petroDrag * 4.6;
      const netDelta = rdBoost - fossilDrag;
      gdpHit += netDelta;
      cpiShock -= uapDisclosure * slowCurve * (0.65 + fuelImp * 2.4);
      mfgHit += rdBoost * 1.7;
      energyHit -= fossilDrag * 2.5;
      srvHit += rdBoost * 0.65;
      if (netDelta > 0.8) extraStabilityBonus += Math.min(8, netDelta * 1.1);

      if (Math.abs(netDelta) >= 0.45) {
        channels.push({
          source: 'UAP Tech Disclosure (What-If)',
          label:
            netDelta >= 0
              ? 'Declassified propulsion & metamaterials ignite frontier aerospace/R&D boom'
              : 'Legacy hydrocarbon & conventional transport exporters face disruption',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (pharmaCureLeak > 0) {
      const pharmaHub = new Set(['CHE', 'IRL', 'DNK', 'BEL', 'SVN']);
      const agingDividend =
        pharmaCureLeak *
        slowCurve *
        (0.55 + pop65Share * 3.4 + healthSpend * 3.2) *
        (1 + biotechHealth * 0.25);
      const pharmaSqueeze = pharmaHub.has(country.iso3) ? pharmaCureLeak * slowCurve * 3.2 : 0;
      const netDelta = agingDividend - pharmaSqueeze;
      gdpHit += netDelta;
      cpiShock -= pharmaCureLeak * slowCurve * (0.45 + healthSpend * 1.8);
      srvHit += agingDividend * 1.35 - pharmaSqueeze * 0.8;
      mfgHit -= pharmaSqueeze * 1.6;
      if (netDelta > 0.7) extraStabilityBonus += Math.min(7, netDelta * 1.3);

      if (Math.abs(netDelta) >= 0.4) {
        channels.push({
          source: 'Suppressed Cure Leak (What-If)',
          label:
            netDelta >= 0
              ? 'Open-source chronic cures slash healthcare deficits & extend workforce life'
              : 'Patent-pharma export hub experiences sharp legacy drug revenue compression',
          contributionPct: Number(netDelta.toFixed(2)),
          order: 1,
        });
      }
    }

    if (shadowCartel > 0) {
      const financialized = new Set(['USA', 'GBR', 'CAN', 'AUS', 'DEU', 'FRA', 'NLD', 'CHE', 'IRL', 'NZL', 'SWE']);
      const cartelExposure = (financialized.has(country.iso3) ? 1.55 : 0.65) * (0.45 + srvShare * 0.9);
      const realDrag = shadowCartel * slowCurve * cartelExposure * 2.4;
      const priceHike = shadowCartel * slowCurve * (1.8 + cartelExposure * 2.1);
      gdpHit -= realDrag;
      cpiShock += priceHike;
      srvHit -= realDrag * 1.4;
      extraStabilityPenalty += priceHike * 1.35;

      if (realDrag >= 0.35 || priceHike >= 0.8) {
        channels.push({
          source: 'Shadow Price Cartel (What-If)',
          label: 'Coordinated algorithmic rent & grocery pricing squeezes household demand',
          contributionPct: Number((-realDrag).toFixed(2)),
          order: 1,
        });
      }
    }

    // --- 1D. Country-Specific Direct Shocks + Geographic War Contagion ---
    for (const cs of config.countryShocks) {
      if (cs.severity <= 0) continue;
      const sev = cs.severity / 100;
      const durMult = durationAmplifier(config.durationMonths, 1.5);
      if (cs.iso3 === country.iso3) {
        const directHit =
          cs.type === 'war_conflict'
            ? 18.5 * sev * durMult
            : cs.type === 'industrial_halt'
              ? 14.5 * sev * durMult
              : cs.type === 'export_ban'
                ? 8.5 * sev * tradeOpenFactor * durMult
                : 10.5 * sev * durMult;
        gdpHit -= directHit;
        cpiShock += (cs.type === 'war_conflict' ? 9.5 : cs.type === 'financial_crisis' ? 7.5 : 4.2) * sev;
        tradeDisruptedPct += (cs.type === 'war_conflict' ? 72 : 55) * sev;
        exportRevDelta -= (cs.type === 'war_conflict' ? 60 : 42) * sev;
        mfgHit -= directHit * 1.45;
        srvHit -= directHit * 1.1;
        if (cs.type === 'war_conflict') extraStabilityPenalty += 14 * sev;
        channels.push({
          source: country.name,
          label:
            cs.type === 'war_conflict'
              ? `Direct kinetic conflict / military strike (${cs.severity}% intensity)`
              : `Epicenter ${cs.type.replace('_', ' ')} (${cs.severity}% severity)`,
          contributionPct: Number((-directHit).toFixed(2)),
          order: 1,
        });
      } else if (cs.type === 'war_conflict') {
        const epicenter = countryByIso3.get(cs.iso3);
        if (epicenter) {
          const distKm = haversineKm(country.coords, epicenter.coords);
          if (distKm <= 1850) {
            const prox = clamp(1 - distKm / 1850, 0.1, 1);
            const spilloverHit = prox * sev * 2.8 * (0.7 + tradeOpenFactor * 0.4);
            gdpHit -= spilloverHit;
            cpiShock += prox * sev * 1.35;
            srvHit -= spilloverHit * 1.3;
            if (spilloverHit >= 0.35) {
              channels.push({
                source: `${epicenter.name} Spillover`,
                label: `Regional conflict contagion (~${Math.round(distKm)} km from ${epicenter.name})`,
                contributionPct: Number((-spilloverHit).toFixed(2)),
                order: 2,
              });
            }
          }
        }
      }
    }

    // --- 1E. Direct Bilateral Trade Corridor Losses ---
    const inLoss = corridorInboundLossUsd.get(country.iso3) ?? 0;
    const outLoss = corridorOutboundLossUsd.get(country.iso3) ?? 0;
    const totalCorridorLoss = inLoss + outLoss;
    if (totalCorridorLoss > 0) {
      const ratioToGdp = totalCorridorLoss / gdp;
      const corridorGdpDrag = clamp(ratioToGdp * 42, 0, 7.5);
      gdpHit -= corridorGdpDrag;
      const merchTotal = (m.merchExportsUsd ?? 0) + (m.merchImportsUsd ?? 0);
      if (merchTotal > 0) {
        tradeDisruptedPct += clamp((totalCorridorLoss / merchTotal) * 100, 0, 55);
      }
      if (corridorGdpDrag >= 0.25) {
        channels.push({
          source: 'Trade Corridors',
          label: `Severed bilateral supply corridors (${(totalCorridorLoss / 1e9).toFixed(1)}B USD at risk)`,
          contributionPct: Number((-corridorGdpDrag).toFixed(2)),
          order: 2,
        });
      }
    }

    // --- 1F. User-Invented Custom Events & Forces ---
    for (const ev of config.customEvents ?? []) {
      if (ev.severity <= 0) continue;
      const sev = clamp(ev.severity, 0, 100) / 100;
      const sign = ev.polarity === 'boom' ? 1 : -1;

      let exposure = 0;
      if (ev.targetKind === 'global') {
        exposure = 0.72 + tradeOpenFactor * 0.28;
      } else if (ev.targetKind === 'region') {
        exposure =
          ev.targetRegion && country.region === ev.targetRegion
            ? 1.32
            : 0.14 * tradeOpenFactor;
      } else if (ev.targetKind === 'countries') {
        const targets = ev.targetIso3 ?? [];
        if (targets.includes(country.iso3)) {
          exposure = 1.55;
        } else {
          // Mild proximity spillover for neighbors of directly targeted nations
          let maxProx = 0;
          for (const tIso of targets) {
            const tCountry = countryByIso3.get(tIso);
            if (!tCountry) continue;
            const dKm = haversineKm(country.coords, tCountry.coords);
            if (dKm <= 1600) {
              maxProx = Math.max(maxProx, clamp(1 - dKm / 1600, 0.1, 1) * 0.35);
            }
          }
          exposure = maxProx;
        }
      } else if (ev.targetKind === 'profile') {
        switch (ev.targetProfile) {
          case 'energy_exporters':
            exposure = clamp((fuelExp - 0.12) * 3.1 + resourceRents * 3.2, 0, 1.85);
            break;
          case 'energy_importers':
            exposure = clamp((fuelImp - 0.08) * 5.0, 0, 1.7);
            break;
          case 'manufacturing_hubs':
            exposure = clamp((mfgShare - 0.1) * 6.4, 0, 1.75);
            break;
          case 'food_importers':
            exposure = clamp((foodImp - 0.07) * 5.8, 0, 1.7);
            break;
          case 'high_tech_rd':
            exposure = clamp(rdShare * 1.1 + highTechExp * 2.1, 0, 1.75);
            break;
          case 'high_debt':
            exposure = clamp(((m.debtToGdpPct ?? 55) - 65) / 55, 0, 1.75);
            break;
          default:
            exposure = 0.7;
        }
      }

      if (exposure <= 0.04) continue;

      const delta = sign * sev * slowCurve * exposure * 4.4;
      gdpHit += delta;

      if (ev.inflationEffect === 'up') {
        cpiShock += sev * slowCurve * exposure * 2.4;
      } else if (ev.inflationEffect === 'down') {
        cpiShock -= sev * slowCurve * exposure * 1.8;
      }

      if (ev.sector === 'manufacturing') {
        mfgHit += delta * 1.75;
        srvHit += delta * 0.45;
      } else if (ev.sector === 'energy') {
        energyHit += delta * 2.1;
        mfgHit += delta * 0.55;
      } else if (ev.sector === 'agriculture') {
        agrHit += delta * 2.2;
        srvHit += delta * 0.35;
      } else if (ev.sector === 'services') {
        srvHit += delta * 1.65;
      } else {
        mfgHit += delta * 1.05;
        energyHit += delta * 0.85;
        agrHit += delta * 0.75;
        srvHit += delta * 1.05;
      }

      if (delta > 0.6) extraStabilityBonus += Math.min(8, delta * 1.15);
      if (delta < -0.5) extraStabilityPenalty += Math.min(12, Math.abs(delta) * 1.3);

      if (Math.abs(delta) >= 0.35) {
        channels.push({
          source: ev.name,
          label: `Custom ${ev.polarity === 'boom' ? 'breakthrough' : 'shock'}: ${ev.name} (${ev.severity}%)`,
          contributionPct: Number(delta.toFixed(2)),
          order: 1,
        });
      }
    }

    const clampedGdp = clamp(gdpHit, -26, 12);
    firstPassGdpDelta.set(country.iso3, clampedGdp);

    countryImpacts[country.iso3] = {
      iso3: country.iso3,
      baselineStability: country.stabilityScore,
      postShockStability: country.stabilityScore,
      stabilityDelta: extraStabilityBonus - extraStabilityPenalty, // temp carry into pass 2
      gdpDeltaPct: Number(clampedGdp.toFixed(2)),
      inflationDeltaPct: Number(clamp(cpiShock, -4.5, 28).toFixed(2)),
      tradeDisruptedPct: Number(clamp(tradeDisruptedPct, 0, 92).toFixed(1)),
      exportRevenueDeltaPct: Number(clamp(exportRevDelta, -75, 45).toFixed(1)),
      importCostSurgePct: Number(clamp(importCostSurge, 0, 120).toFixed(1)),
      postShockImportCoverMonths: country.importCoverMonths,
      sectorImpacts: {
        manufacturing: Number(clamp(mfgHit, -38, 18).toFixed(1)),
        energyAndMining: Number(clamp(energyHit, -35, 24).toFixed(1)),
        agriculture: Number(clamp(agrHit, -30, 12).toFixed(1)),
        services: Number(clamp(srvHit, -22, 16).toFixed(1)),
      },
      stressLevel: 'stable',
      transmissionChannels: channels,
    };
  }

  // Pass 2: 3rd-order global demand spillover & bidirectional stability update
  let totalGdpUsd = 0;
  let weightedFirstPassDelta = 0;
  for (const c of dataset.countries) {
    const g = c.metrics.gdpUsd ?? 0;
    if (g > 0) {
      totalGdpUsd += g;
      weightedFirstPassDelta += g * (firstPassGdpDelta.get(c.iso3) ?? 0);
    }
  }
  const initialGlobalDemandShift = totalGdpUsd > 0 ? weightedFirstPassDelta / totalGdpUsd : 0;

  let finalWeightedGdpDelta = 0;
  let finalWeightedCpiDelta = 0;
  let countriesInSevereStress = 0;
  let countriesBooming = 0;

  for (const country of dataset.countries) {
    const imp = countryImpacts[country.iso3];
    if (!active) continue;

    const carryStabilityAdj = imp.stabilityDelta;
    const tradeOpen = clamp((country.metrics.tradePctGdp ?? 60) / 75, 0.35, 1.9);
    const spillover = initialGlobalDemandShift * 0.22 * spilloverScale * tradeOpen;

    const debt =
      country.metrics.debtToGdpPct !== null
        ? country.metrics.debtToGdpPct
        : noiseScale > 0
          ? clamp(60 + epistemicNoiseNormal(noiseSeed, country.iso3, 21) * 32 * noiseScale, 15, 170)
          : 60;
    const cover =
      country.importCoverMonths !== null
        ? country.importCoverMonths
        : noiseScale > 0
          ? clamp(5 + epistemicNoiseNormal(noiseSeed, country.iso3, 22) * 2.2 * noiseScale, 0.8, 12)
          : 5;
    // High debt/low reserves amplify negative shocks, not positive booms
    const baseFragilityBoost =
      (debt > 90 ? Math.min(0.28, (debt - 90) * 0.004) : 0) +
      (cover < 3.5 ? (3.5 - cover) * 0.08 : 0);
    const fragilityMult =
      imp.gdpDeltaPct + spillover < 0 ? 1 + baseFragilityBoost * fragilityScale : 1.0;

    // Reflexive central bank tightening: when CPI spikes sharply, rate hikes cool inflation
    // slightly at the cost of extra debt-sensitive growth drag (Lucas Critique / observer effect).
    const cbTight = reflexive?.centralBankTightening ?? 0;
    const rawCpiWithPass = imp.inflationDeltaPct * cpiPassScale;
    const cbActive = cbTight > 0 && rawCpiWithPass > 1.4;
    const cbGdpDrag = cbActive
      ? cbTight * Math.min(1.65, (rawCpiWithPass - 1.4) * 0.22) * (0.75 + Math.min(debt, 140) / 140)
      : 0;
    const cbCpiDamp = cbActive ? 1 - clamp(cbTight * 0.14, 0, 0.22) : 1.0;

    // Country-level idiosyncratic structural noise proportional to data opacity when running Monte Carlo
    let missingCount = 0;
    if (country.metrics.debtToGdpPct === null) missingCount++;
    if (country.importCoverMonths === null) missingCount++;
    if (country.metrics.fuelImportsPct === null) missingCount++;
    if (country.metrics.foodImportsPct === null) missingCount++;
    if (country.metrics.manufacturingPctGdp === null) missingCount++;
    const epistemicResidual =
      noiseScale > 0 && missingCount > 0 && Math.abs(imp.gdpDeltaPct) > 0.15
        ? epistemicNoiseNormal(noiseSeed, country.iso3, 23) *
          (0.08 + missingCount * 0.055) *
          noiseScale *
          Math.max(0.6, Math.abs(imp.gdpDeltaPct) * 0.35)
        : 0;

    const finalGdpDelta = clamp(
      (imp.gdpDeltaPct + spillover) * fragilityMult - cbGdpDrag + epistemicResidual,
      -28,
      13
    );
    const finalCpiDelta = clamp(
      rawCpiWithPass * (rawCpiWithPass > 0 && cover < 3 ? 1.25 : 1.0) * cbCpiDamp,
      -5.0,
      32
    );

    if (Math.abs(spillover) >= 0.3) {
      imp.transmissionChannels.push({
        source: 'Global Demand',
        label:
          spillover < 0
            ? '3rd-order global trade slowdown & financial tightening'
            : '3rd-order global demand & capital expansion tailwind',
        contributionPct: Number(spillover.toFixed(2)),
        order: 3,
      });
    }

    const postCover =
      country.importCoverMonths !== null
        ? Number(
            clamp(
              country.importCoverMonths /
                Math.max(
                  0.65,
                  1 +
                    imp.importCostSurgePct / 100 -
                    Math.max(0, imp.exportRevenueDeltaPct) / 140 +
                    Math.abs(Math.min(0, imp.exportRevenueDeltaPct)) / 180
                ),
              0.3,
              country.importCoverMonths * 1.45
            ).toFixed(1)
          )
        : null;

    // Bidirectional stability shift
    const negativeDrag =
      Math.abs(Math.min(0, finalGdpDelta)) * 2.5 +
      Math.max(0, finalCpiDelta) * 1.45 +
      (imp.tradeDisruptedPct / 100) * 11 +
      (postCover !== null && postCover < 2.5 ? (2.5 - postCover) * 3.5 : 0);

    const positiveLift =
      Math.max(0, finalGdpDelta) * 1.85 +
      Math.abs(Math.min(0, finalCpiDelta)) * 0.85;

    const postStability = Math.round(
      clamp(country.stabilityScore - negativeDrag + positiveLift + carryStabilityAdj, 6, 98)
    );

    imp.gdpDeltaPct = Number(finalGdpDelta.toFixed(2));
    imp.inflationDeltaPct = Number(finalCpiDelta.toFixed(2));
    imp.postShockStability = postStability;
    imp.stabilityDelta = postStability - country.stabilityScore;
    imp.postShockImportCoverMonths = postCover;
    imp.stressLevel = stressFromImpact(postStability, finalGdpDelta, finalCpiDelta, imp.stabilityDelta);
    imp.transmissionChannels.sort((a, b) => Math.abs(b.contributionPct) - Math.abs(a.contributionPct));

    const g = country.metrics.gdpUsd ?? 0;
    if (g > 0) {
      finalWeightedGdpDelta += g * finalGdpDelta;
      finalWeightedCpiDelta += g * finalCpiDelta;
    }
    if (imp.stressLevel === 'severe' || imp.stressLevel === 'critical') {
      countriesInSevereStress++;
    } else if (imp.stressLevel === 'booming') {
      countriesBooming++;
    }
  }

  const worldGdpDeltaPct = totalGdpUsd > 0 ? Number((finalWeightedGdpDelta / totalGdpUsd).toFixed(2)) : 0;
  // Positive = net loss ($B); Negative = net global gain ($B)
  const worldGdpLossBillionUsd = Number(((-totalGdpUsd * worldGdpDeltaPct) / 100 / 1e9).toFixed(0));
  const globalInflationSpikePct = totalGdpUsd > 0 ? Number((finalWeightedCpiDelta / totalGdpUsd).toFixed(2)) : 0;

  let wMfg = 0;
  let wEnergy = 0;
  let wAgr = 0;
  let wSrv = 0;
  for (const c of dataset.countries) {
    const g = c.metrics.gdpUsd ?? 0;
    if (g <= 0) continue;
    const imp = countryImpacts[c.iso3];
    wMfg += g * imp.sectorImpacts.manufacturing;
    wEnergy += g * imp.sectorImpacts.energyAndMining;
    wAgr += g * imp.sectorImpacts.agriculture;
    wSrv += g * imp.sectorImpacts.services;
  }

  const sectorGlobalImpacts = [
    { sector: 'Manufacturing & Tech', deltaPct: totalGdpUsd ? Number((wMfg / totalGdpUsd).toFixed(2)) : 0 },
    { sector: 'Energy & Extractives', deltaPct: totalGdpUsd ? Number((wEnergy / totalGdpUsd).toFixed(2)) : 0 },
    { sector: 'Agriculture & Food', deltaPct: totalGdpUsd ? Number((wAgr / totalGdpUsd).toFixed(2)) : 0 },
    { sector: 'Services & Logistics', deltaPct: totalGdpUsd ? Number((wSrv / totalGdpUsd).toFixed(2)) : 0 },
  ].sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct));

  const majorImpacts = Object.values(countryImpacts).filter((imp) => {
    const c = countryByIso3.get(imp.iso3);
    return c && (c.metrics.gdpUsd ?? 0) >= 20e9;
  });

  const mostAffectedCountries = [...majorImpacts]
    .filter((imp) => imp.gdpDeltaPct < -0.2)
    .sort((a, b) => a.gdpDeltaPct - b.gdpDeltaPct)
    .slice(0, 12);

  const topGainingCountries = [...majorImpacts]
    .filter((imp) => imp.gdpDeltaPct > 0.25)
    .sort((a, b) => b.gdpDeltaPct - a.gdpDeltaPct)
    .slice(0, 12);

  const isNetBoom = worldGdpDeltaPct > 0.2;
  const timelineProjection = [1, 2, 3, 6, 9, 12, 18, 24].map((month) => {
    if (!active) {
      return { month, worldGdpDeltaPct: 0, globalInflationSpikePct: 0, phaseLabel: 'Baseline Equilibrium' };
    }
    let intensity: number;
    let phaseLabel: string;
    if (isNetBoom) {
      if (month <= 3) {
        intensity = 0.35 + (month / 3) * 0.2;
        phaseLabel = 'Early Deployment & Capital Repricing';
      } else if (month <= 12) {
        intensity = 0.6 + ((month - 3) / 9) * 0.4;
        phaseLabel = 'Scale-Up & Stranded-Asset Divergence';
      } else {
        intensity = 1.0 + ((month - 12) / 12) * 0.2;
        phaseLabel = 'Structural Productivity & Power Shift';
      }
    } else {
      const peakMonth = Math.min(config.durationMonths, 12);
      if (month <= 2) {
        intensity = 0.42 + (month / 2) * 0.26;
        phaseLabel = 'Initial Shock & Spot Price Repricing';
      } else if (month <= Math.max(4, peakMonth * 0.6)) {
        intensity = 0.72 + ((month - 2) / Math.max(2, peakMonth * 0.6)) * 0.25;
        phaseLabel = 'Strategic Buffer Exhaustion';
      } else if (month <= config.durationMonths) {
        intensity = 1.0 + Math.min(0.15, (month - 5) * 0.02);
        phaseLabel = 'Industrial Cascade & Macro Peak';
      } else {
        const decay = (month - config.durationMonths) / 10;
        intensity = Math.max(0.28, 1.0 - decay * 0.55);
        phaseLabel = 'Rerouting & Structural Adaptation';
      }
    }

    return {
      month,
      worldGdpDeltaPct: Number((worldGdpDeltaPct * intensity).toFixed(2)),
      globalInflationSpikePct: Number((globalInflationSpikePct * Math.min(1.15, intensity * 1.05)).toFixed(2)),
      phaseLabel,
    };
  });

  return {
    config,
    worldGdpDeltaPct,
    worldGdpLossBillionUsd,
    globalTradeAtRiskBillionUsd: Number(globalTradeAtRiskBillionUsd.toFixed(0)),
    globalInflationSpikePct,
    countriesInSevereStress,
    countriesBooming,
    severedCorridorIds,
    corridorDisruptionMap,
    countryImpacts,
    mostAffectedCountries,
    topGainingCountries,
    activeSynergies,
    sectorGlobalImpacts,
    timelineProjection,
  };
}
