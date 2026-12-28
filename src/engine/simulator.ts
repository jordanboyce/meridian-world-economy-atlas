import type {
  CountryProfile,
  CountrySimulationImpact,
  CriticalResource,
  GlobalSimulationResult,
  MaritimeChokepoint,
  SimulationConfig,
  WorldEconomyDataset,
} from '../types/economy';

export const EMPTY_SIMULATION: SimulationConfig = {
  chokepointShocks: {},
  resourceShocks: {},
  countryShocks: [],
  durationMonths: 6,
  activePresetId: null,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function hasActiveShock(config: SimulationConfig): boolean {
  const anyCp = Object.values(config.chokepointShocks).some((v) => v > 0);
  const anyRes = Object.values(config.resourceShocks).some((v) => v > 0);
  const anyCountry = config.countryShocks.some((c) => c.severity > 0);
  return anyCp || anyRes || anyCountry;
}

function durationAmplifier(durationMonths: number, bufferMonths: number): number {
  // Short shocks (< buffer) are partially cushioned by stockpiles; prolonged shocks compound sharply
  if (durationMonths <= bufferMonths) {
    return 0.45 + 0.55 * (durationMonths / Math.max(0.5, bufferMonths));
  }
  const excess = durationMonths - bufferMonths;
  // Peaks around 12–15 months, slight structural adaptation beyond 18 months
  const ramp = 1.0 + Math.min(excess, 10) * 0.055;
  const adaptation = excess > 14 ? (excess - 14) * 0.015 : 0;
  return clamp(ramp - adaptation, 0.5, 1.55);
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
  inflationDeltaPct: number
): CountrySimulationImpact['stressLevel'] {
  const compositeStress = Math.abs(Math.min(0, gdpDeltaPct)) * 2.2 + inflationDeltaPct * 1.05;
  if (compositeStress >= 20 || postStability < 24) return 'critical';
  if (compositeStress >= 14.5 || postStability < 34) return 'severe';
  if (compositeStress >= 8.0 || postStability < 48) return 'strained';
  if (compositeStress >= 2.5) return 'elevated';
  return 'stable';
}

/**
 * Multi-order global supply-chain & resource depletion propagation engine.
 * Order 1: Direct chokepoint transit halts, corridor severances, resource deficits & country epicenters.
 * Order 2: Industrial sector contractions weighted by real World Bank sector GDP shares & import structures.
 * Order 3: Macro feedback (CPI stagflation pass-through, bilateral trade demand spillover, FX reserve drawdown).
 */
export function runSimulation(
  dataset: WorldEconomyDataset,
  config: SimulationConfig
): GlobalSimulationResult {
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
      disruption = Math.max(disruption, sev);
    }

    for (const resId of corridor.resourceIds) {
      const def = (config.resourceShocks[resId] ?? 0) / 100;
      disruption = Math.max(disruption, def * 0.9);
    }

    for (const cs of config.countryShocks) {
      if (cs.iso3 === corridor.fromIso3) {
        const mult = cs.type === 'export_ban' ? 0.95 : cs.type === 'industrial_halt' ? 0.85 : 0.45;
        disruption = Math.max(disruption, (cs.severity / 100) * mult);
      } else if (cs.iso3 === corridor.toIso3 && cs.type === 'financial_crisis') {
        disruption = Math.max(disruption, (cs.severity / 100) * 0.5);
      }
    }

    corridorDisruptionMap[corridor.id] = clamp(disruption, 0, 1);
    if (disruption >= 0.2) severedCorridorIds.push(corridor.id);
  }

  // Pre-index bilateral corridor losses per country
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

  // Add unmodeled multilateral maritime trade at risk from chokepoints
  for (const [cpId, sevPct] of Object.entries(config.chokepointShocks)) {
    if (sevPct <= 0) continue;
    const cp = chokepointById.get(cpId);
    if (!cp) continue;
    // Annualized daily transit value * severity * non-corridor portion
    const annualizedB = cp.dailyValueBillionUsd * 365 * (sevPct / 100) * 0.45;
    globalTradeAtRiskBillionUsd += annualizedB;
  }

  const active = hasActiveShock(config);
  const countryImpacts: Record<string, CountrySimulationImpact> = {};

  // First pass: direct + resource + industrial impacts per country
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
    const gdp = Math.max(m.gdpUsd ?? 25e9, 1e9);
    const tradeOpenFactor = clamp((m.tradePctGdp ?? 62) / 65, 0.45, 2.2);
    const mfgShare = (m.manufacturingPctGdp ?? 13) / 100;
    const indShare = (m.industryPctGdp ?? 26) / 100;
    const agrShare = (m.agriculturePctGdp ?? 8) / 100;
    const fuelImp = (m.fuelImportsPct ?? 12) / 100;
    const foodImp = (m.foodImportsPct ?? 10) / 100;
    const fuelExp = (m.fuelExportsPct ?? 8) / 100;
    const highTechExp = (m.highTechExportsPct ?? 10) / 100;
    const incomeFactor = clamp(Math.log10(Math.max(800, m.gdpPerCapitaUsd ?? 8000)) / 4.8, 0.45, 1.15);

    const channels: CountrySimulationImpact['transmissionChannels'] = [];

    let gdpHit = 0;
    let cpiShock = 0;
    let tradeDisruptedPct = 0;
    let exportRevDelta = 0;
    let importCostSurge = 0;

    let mfgHit = 0;
    let energyHit = 0;
    let agrHit = 0;
    let srvHit = 0;

    // --- 1A. Maritime Chokepoint Shocks ---
    for (const [cpId, sevPct] of Object.entries(config.chokepointShocks)) {
      if (sevPct <= 0) continue;
      const cp = chokepointById.get(cpId);
      if (!cp) continue;
      const sev = sevPct / 100;
      const exposure = country.chokepointExposure[cpId] ?? 0.03;
      const durMult = durationAmplifier(config.durationMonths, 2.2);

      // Direct trade & freight shock
      const cpTradeHit = exposure * sev * 100;
      tradeDisruptedPct += cpTradeHit * 0.72;

      const reroutePenalty = (cp.rerouteCostMultiplier - 1) * sev * exposure;
      importCostSurge += reroutePenalty * 38;

      // Export choke for countries locked behind chokepoint (high exposure > 0.5)
      const exportLock = exposure >= 0.55 ? exposure * sev * 9.5 * durMult : exposure * sev * 2.4 * durMult;
      exportRevDelta -= exportLock * (1 + fuelExp * 0.6);

      // GDP impact from chokepoint
      const cpGdpLoss =
        exposure * sev * tradeOpenFactor * durMult * (2.6 + (cp.globalOilSharePct > 15 ? fuelImp * 8.5 : 0));
      gdpHit -= cpGdpLoss;

      // Inflation spike from energy + container freight rerouting
      const energyFreightCpi =
        sev *
        durMult *
        (cp.globalOilSharePct * 0.045 * (0.6 + fuelImp * 2.4) +
          cp.globalTradeSharePct * 0.035 * exposure * cp.rerouteCostMultiplier);
      cpiShock += energyFreightCpi;

      mfgHit -= cpGdpLoss * (1.25 + mfgShare);
      energyHit -= exposure * sev * (cp.globalOilSharePct > 10 ? 7.5 : 2.5) * durMult;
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
      const durMult = durationAmplifier(config.durationMonths, res.inventoryBufferMonths);
      const isMajorProducer = country.resourceRoles.find((r) => r.resourceId === resId);

      let resGdpLoss = 0;
      let resCpi = 0;

      if (resId === 'crude_oil' || resId === 'natural_gas') {
        const netExporterCushion = fuelExp > 0.35 && !Object.values(config.chokepointShocks).some((v) => v > 50) ? 0.38 : 1.0;
        const energyIntensity = 0.45 + fuelImp * 3.1 + indShare * 1.1;
        resGdpLoss = def * subW * durMult * energyIntensity * 3.2 * netExporterCushion;
        resCpi = def * subW * durMult * (2.6 + fuelImp * 7.2) * (netExporterCushion < 1 ? 0.55 : 1);
        importCostSurge += def * fuelImp * 85;
        energyHit -= def * durMult * 9.5;
        mfgHit -= resGdpLoss * 1.4;
        agrHit -= resGdpLoss * 0.85;
        srvHit -= resGdpLoss * 0.65;
      } else if (resId === 'advanced_semiconductors') {
        const techExposure = 0.22 + highTechExp * 2.4 + mfgShare * 2.6 + incomeFactor * 0.55;
        resGdpLoss = def * subW * durMult * techExposure * 3.4;
        if (country.iso3 === 'TWN' || country.iso3 === 'KOR') {
          resGdpLoss += def * durMult * 4.2;
        }
        resCpi = def * subW * (1.2 + incomeFactor * 1.1);
        mfgHit -= resGdpLoss * 2.1;
        srvHit -= resGdpLoss * 0.7;
      } else if (resId === 'rare_earths' || resId === 'copper' || resId === 'lithium_cobalt' || resId === 'iron_steel') {
        const metalExposure = 0.18 + mfgShare * 2.8 + indShare * 1.4 + highTechExp * 1.2;
        resGdpLoss = def * subW * durMult * metalExposure * 2.15;
        resCpi = def * subW * (0.75 + mfgShare * 2.5);
        mfgHit -= resGdpLoss * 1.85;
        energyHit -= resGdpLoss * 1.1;
        // Producer country feels direct extractive volume hit
        if (isMajorProducer && isMajorProducer.globalSharePct && isMajorProducer.globalSharePct >= 10) {
          const producerDrag = def * (isMajorProducer.globalSharePct / 100) * 4.5;
          resGdpLoss += producerDrag;
          exportRevDelta -= def * 12;
        }
      } else if (resId === 'fertilizers' || resId === 'staple_grains') {
        const foodVulnerability = 0.2 + foodImp * 3.8 + agrShare * 2.4 + (1.15 - incomeFactor) * 0.75;
        resGdpLoss = def * subW * durMult * foodVulnerability * 2.35;
        resCpi = def * subW * durMult * (1.8 + foodImp * 10.5 + (1.1 - incomeFactor) * 2.4);
        importCostSurge += def * foodImp * 75;
        agrHit -= def * subW * durMult * (resId === 'fertilizers' ? 11.5 : 9.0);
        srvHit -= resGdpLoss * 0.5;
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

    // --- 1C. Country-Specific Direct Shocks ---
    for (const cs of config.countryShocks) {
      if (cs.severity <= 0) continue;
      const sev = cs.severity / 100;
      const durMult = durationAmplifier(config.durationMonths, 1.5);
      if (cs.iso3 === country.iso3) {
        const directHit =
          cs.type === 'industrial_halt'
            ? 14.5 * sev * durMult
            : cs.type === 'export_ban'
              ? 8.5 * sev * tradeOpenFactor * durMult
              : 10.5 * sev * durMult;
        gdpHit -= directHit;
        cpiShock += (cs.type === 'financial_crisis' ? 7.5 : 4.2) * sev;
        tradeDisruptedPct += 55 * sev;
        exportRevDelta -= 42 * sev;
        mfgHit -= directHit * 1.4;
        srvHit -= directHit * 0.8;
        channels.push({
          source: country.name,
          label: `Epicenter ${cs.type.replace('_', ' ')} (${cs.severity}% severity)`,
          contributionPct: Number((-directHit).toFixed(2)),
          order: 1,
        });
      }
    }

    // --- 1D. Direct Bilateral Trade Corridor Losses ---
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

    firstPassGdpDelta.set(country.iso3, clamp(gdpHit, -26, 2));

    // Store interim structure; pass 2 adds 3rd-order global demand spillover
    countryImpacts[country.iso3] = {
      iso3: country.iso3,
      baselineStability: country.stabilityScore,
      postShockStability: country.stabilityScore,
      stabilityDelta: 0,
      gdpDeltaPct: Number(clamp(gdpHit, -26, 2).toFixed(2)),
      inflationDeltaPct: Number(clamp(cpiShock, 0, 28).toFixed(2)),
      tradeDisruptedPct: Number(clamp(tradeDisruptedPct, 0, 92).toFixed(1)),
      exportRevenueDeltaPct: Number(clamp(exportRevDelta, -75, 18).toFixed(1)),
      importCostSurgePct: Number(clamp(importCostSurge, 0, 120).toFixed(1)),
      postShockImportCoverMonths: country.importCoverMonths,
      sectorImpacts: {
        manufacturing: Number(clamp(mfgHit, -38, 4).toFixed(1)),
        energyAndMining: Number(clamp(energyHit, -35, 10).toFixed(1)),
        agriculture: Number(clamp(agrHit, -30, 4).toFixed(1)),
        services: Number(clamp(srvHit, -22, 2).toFixed(1)),
      },
      stressLevel: 'stable',
      transmissionChannels: channels,
    };
  }

  // Second pass: 3rd-order global demand & financial contagion feedback
  let totalGdpUsd = 0;
  let weightedFirstPassDelta = 0;
  for (const c of dataset.countries) {
    const g = c.metrics.gdpUsd ?? 0;
    if (g > 0) {
      totalGdpUsd += g;
      weightedFirstPassDelta += g * (firstPassGdpDelta.get(c.iso3) ?? 0);
    }
  }
  const initialGlobalDemandDrag = totalGdpUsd > 0 ? weightedFirstPassDelta / totalGdpUsd : 0;

  let finalWeightedGdpDelta = 0;
  let finalWeightedCpiDelta = 0;
  let countriesInSevereStress = 0;

  for (const country of dataset.countries) {
    const imp = countryImpacts[country.iso3];
    if (!active) continue;

    const tradeOpen = clamp((country.metrics.tradePctGdp ?? 60) / 75, 0.35, 1.9);
    const spilloverDrag = initialGlobalDemandDrag * 0.24 * tradeOpen;

    // Fiscal & external fragility multiplier (high debt or low FX reserves amplify macro contagion)
    const debt = country.metrics.debtToGdpPct ?? 60;
    const cover = country.importCoverMonths ?? 5;
    const fragilityMult =
      1 +
      (debt > 90 ? Math.min(0.28, (debt - 90) * 0.004) : 0) +
      (cover < 3.5 ? (3.5 - cover) * 0.08 : 0);

    const finalGdpDelta = clamp((imp.gdpDeltaPct + spilloverDrag) * fragilityMult, -28, 2);
    const finalCpiDelta = clamp(imp.inflationDeltaPct * (cover < 3 ? 1.25 : 1.0), 0, 32);

    if (Math.abs(spilloverDrag) >= 0.25) {
      imp.transmissionChannels.push({
        source: 'Global Demand',
        label: '3rd-order global trade slowdown & financial tightening',
        contributionPct: Number(spilloverDrag.toFixed(2)),
        order: 3,
      });
    }

    // Recompute post-shock import cover months
    const postCover =
      country.importCoverMonths !== null
        ? Number(
            clamp(
              country.importCoverMonths /
                (1 + imp.importCostSurgePct / 100 + Math.abs(Math.min(0, imp.exportRevenueDeltaPct)) / 180),
              0.3,
              country.importCoverMonths
            ).toFixed(1)
          )
        : null;

    // Stability deterioration score
    const stabilityDrop =
      Math.abs(Math.min(0, finalGdpDelta)) * 2.55 +
      finalCpiDelta * 1.45 +
      (imp.tradeDisruptedPct / 100) * 11 +
      (postCover !== null && postCover < 2.5 ? (2.5 - postCover) * 3.5 : 0);

    const postStability = Math.round(clamp(country.stabilityScore - stabilityDrop, 6, 96));

    imp.gdpDeltaPct = Number(finalGdpDelta.toFixed(2));
    imp.inflationDeltaPct = Number(finalCpiDelta.toFixed(2));
    imp.postShockStability = postStability;
    imp.stabilityDelta = postStability - country.stabilityScore;
    imp.postShockImportCoverMonths = postCover;
    imp.stressLevel = stressFromImpact(postStability, finalGdpDelta, finalCpiDelta);
    imp.transmissionChannels.sort((a, b) => a.contributionPct - b.contributionPct);

    const g = country.metrics.gdpUsd ?? 0;
    if (g > 0) {
      finalWeightedGdpDelta += g * finalGdpDelta;
      finalWeightedCpiDelta += g * finalCpiDelta;
    }
    if (imp.stressLevel === 'severe' || imp.stressLevel === 'critical') {
      countriesInSevereStress++;
    }
  }

  const worldGdpDeltaPct = totalGdpUsd > 0 ? Number((finalWeightedGdpDelta / totalGdpUsd).toFixed(2)) : 0;
  const worldGdpLossBillionUsd = Number(((totalGdpUsd * Math.abs(Math.min(0, worldGdpDeltaPct))) / 100 / 1e9).toFixed(0));
  const globalInflationSpikePct = totalGdpUsd > 0 ? Number((finalWeightedCpiDelta / totalGdpUsd).toFixed(2)) : 0;

  // Compute global weighted sector impacts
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
  ].sort((a, b) => a.deltaPct - b.deltaPct);

  // Rank most affected meaningful economies (GDP >= $20B so tiny microstates don't crowd the list)
  const mostAffectedCountries = Object.values(countryImpacts)
    .filter((imp) => {
      const c = countryByIso3.get(imp.iso3);
      return c && (c.metrics.gdpUsd ?? 0) >= 20e9;
    })
    .sort((a, b) => a.gdpDeltaPct - b.gdpDeltaPct)
    .slice(0, 12);

  // Build 24-month dynamic shockwave timeline curve
  const timelineProjection = [1, 2, 3, 6, 9, 12, 18, 24].map((month) => {
    if (!active) {
      return { month, worldGdpDeltaPct: 0, globalInflationSpikePct: 0, phaseLabel: 'Baseline Equilibrium' };
    }
    const peakMonth = Math.min(config.durationMonths, 12);
    let intensity;
    let phaseLabel;
    if (month <= 2) {
      intensity = 0.42 + (month / 2) * 0.26;
      phaseLabel = 'Transit Freeze & Spot Price Spike';
    } else if (month <= Math.max(4, peakMonth * 0.6)) {
      intensity = 0.72 + ((month - 2) / Math.max(2, peakMonth * 0.6)) * 0.25;
      phaseLabel = 'Strategic Buffer Exhaustion';
    } else if (month <= config.durationMonths) {
      intensity = 1.0 + Math.min(0.15, (month - 5) * 0.02);
      phaseLabel = 'Industrial Cascade & Stagflation Peak';
    } else {
      const decay = (month - config.durationMonths) / 10;
      intensity = Math.max(0.28, 1.0 - decay * 0.55);
      phaseLabel = 'Rerouting & Structural Adaptation';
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
    severedCorridorIds,
    corridorDisruptionMap,
    countryImpacts,
    mostAffectedCountries,
    sectorGlobalImpacts,
    timelineProjection,
  };
}
