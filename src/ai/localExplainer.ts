import {
  COUNTRY_BY_ISO3,
  TOTAL_WORLD_GDP_USD,
  WEIGHTED_WORLD_STABILITY,
  WORLD_ECONOMY_DATA,
} from '../data/dataset';
import { compareToHistoricalBenchmark } from '../data/reference/historicalBenchmarks';
import {
  countryNodeId,
  type ContagionPath,
  type GlobalGraphAnalytics,
  type NodeCentralityScore,
} from '../engine/graphAnalytics';
import { hasActiveShock } from '../engine/simulator';
import type {
  CountryProfile,
  CountrySimulationImpact,
  GlobalSimulationResult,
  ProbabilisticSimulationResult,
  SimulationConfig,
} from '../types/economy';
import { formatPct, formatUsdCompact, sectorDisplayName, stabilityLabel } from '../utils/format';

export type ExplainerLens = 'plain' | 'socioeconomic' | 'political';

export type BrowserAiAvailability =
  | 'available'
  | 'downloadable'
  | 'downloading'
  | 'unavailable';

export type BrowserFamily = 'chrome' | 'edge' | 'firefox' | 'safari' | 'mobile' | 'other';

export interface CountryExplainerContext {
  simulation?: GlobalSimulationResult;
  probabilistic?: ProbabilisticSimulationResult;
  graphScore?: NodeCentralityScore;
  contagionPaths?: ContagionPath[];
  graphAnalytics?: GlobalGraphAnalytics;
  allCountries?: CountryProfile[];
}

// Minimal TypeScript surface for W3C / Chrome 138–148+ Built-in AI APIs
interface BuiltInLanguageModelSession {
  prompt(input: string, options?: { signal?: AbortSignal }): Promise<string>;
  promptStreaming?(input: string, options?: { signal?: AbortSignal }): AsyncIterable<string>;
  destroy?(): void;
}

interface BuiltInLanguageModelStatic {
  availability(): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
  create(options?: {
    initialPrompts?: { role: 'system' | 'user' | 'assistant'; content: string }[];
    expectedInputs?: { type: 'text'; languages?: string[] }[];
    expectedOutputs?: { type: 'text'; languages?: string[] }[];
    signal?: AbortSignal;
    monitor?: (m: EventTarget) => void;
  }): Promise<BuiltInLanguageModelSession>;
}

interface BuiltInTranslatorStatic {
  availability?(options: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(options: { sourceLanguage: string; targetLanguage: string }): Promise<{
    translate(text: string): Promise<string>;
  }>;
}

function getLanguageModelApi(): BuiltInLanguageModelStatic | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as { LanguageModel?: BuiltInLanguageModelStatic };
  return g.LanguageModel && typeof g.LanguageModel.availability === 'function'
    ? g.LanguageModel
    : null;
}

export function hasNativeTranslator(): boolean {
  if (typeof globalThis === 'undefined') return false;
  const g = globalThis as unknown as { Translator?: BuiltInTranslatorStatic };
  return Boolean(g.Translator && typeof g.Translator.create === 'function');
}

export function detectBrowserFamily(userAgent?: string): BrowserFamily {
  const ua =
    userAgent ??
    (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string'
      ? navigator.userAgent
      : '');
  if (!ua) return 'other';
  if (/Mobi|Android|iPhone|iPad|iPod/i.test(ua)) return 'mobile';
  if (/Firefox\/|FxiOS\//i.test(ua)) return 'firefox';
  if (/Edg\//i.test(ua)) return 'edge';
  if (/Chrome\//i.test(ua) && !/OPR\//i.test(ua)) return 'chrome';
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return 'safari';
  return 'other';
}

export function getBrowserAiHint(
  status: BrowserAiAvailability,
  browser: BrowserFamily
): string {
  if (status === 'available') {
    return 'Chrome/Edge on-device AI active · private & grounded in live data';
  }
  if (status === 'downloading') {
    return 'Downloading Chrome on-device AI model…';
  }
  if (status === 'downloadable') {
    return 'Instant data brief · Chrome on-device AI ready to enable';
  }
  if (browser === 'firefox' || browser === 'safari') {
    return 'Instant data brief · Interactive on-device AI Q&A works best in Chrome desktop.';
  }
  if (browser === 'mobile') {
    return 'Instant data brief · On-device AI Q&A is available on desktop Chrome.';
  }
  if (browser === 'chrome' || browser === 'edge') {
    return 'Instant data brief · Live on-device AI requires Chrome 148+ desktop with built-in AI enabled.';
  }
  return 'Instant data brief · Open in Chrome desktop for live on-device AI Q&A.';
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    promise.then(
      (val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      },
      () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallback);
        }
      }
    );
  });
}

export async function detectBrowserAi(timeoutMs = 1200): Promise<BrowserAiAvailability> {
  const lm = getLanguageModelApi();
  if (!lm) return 'unavailable';
  try {
    const status = await withTimeout(lm.availability(), timeoutMs, 'unavailable');
    if (
      status === 'available' ||
      status === 'downloadable' ||
      status === 'downloading'
    ) {
      return status;
    }
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

const COUNTRY_ALIASES: Record<string, string> = {
  us: 'USA',
  usa: 'USA',
  'u.s.': 'USA',
  'u.s.a.': 'USA',
  america: 'USA',
  'united states': 'USA',
  uk: 'GBR',
  'u.k.': 'GBR',
  britain: 'GBR',
  'united kingdom': 'GBR',
  'south korea': 'KOR',
  korea: 'KOR',
  uae: 'ARE',
  emirates: 'ARE',
  russia: 'RUS',
  china: 'CHN',
  taiwan: 'TWN',
  iran: 'IRN',
  vietnam: 'VNM',
  venezuela: 'VEN',
  egypt: 'EGY',
  turkey: 'TUR',
  turkiye: 'TUR',
  saudi: 'SAU',
  'saudi arabia': 'SAU',
  germany: 'DEU',
  japan: 'JPN',
  india: 'IND',
  france: 'FRA',
  italy: 'ITA',
  spain: 'ESP',
  brazil: 'BRA',
  mexico: 'MEX',
  canada: 'CAN',
  australia: 'AUS',
  indonesia: 'IDN',
  cuba: 'CUB',
  israel: 'ISR',
  ukraine: 'UKR',
  poland: 'POL',
  netherlands: 'NLD',
  singapore: 'SGP',
  qatar: 'QAT',
  norway: 'NOR',
  switzerland: 'CHE',
  nigeria: 'NGA',
  'south africa': 'ZAF',
  argentina: 'ARG',
  chile: 'CHL',
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extracts up to 2 countries mentioned in natural-language questions (e.g.
 * "Compare Japan and Germany" or "Why does Hormuz hurt Japan more than the US?").
 */
export function findMentionedCountries(
  question: string,
  countries: CountryProfile[] = WORLD_ECONOMY_DATA.countries,
  excludeIso3?: string
): CountryProfile[] {
  const byIso = new Map<string, CountryProfile>(countries.map((c) => [c.iso3, c]));
  const lower = question.toLowerCase();
  const hits: { country: CountryProfile; index: number }[] = [];
  const seen = new Set<string>();
  if (excludeIso3) seen.add(excludeIso3);

  // 1. Check curated common aliases (longest first so "united states" wins over "us")
  const aliasEntries = Object.entries(COUNTRY_ALIASES).sort((a, b) => b[0].length - a[0].length);
  for (const [alias, iso3] of aliasEntries) {
    if (seen.has(iso3)) continue;
    const target = byIso.get(iso3);
    if (!target) continue;
    const re = new RegExp(`(^|[^a-z])${escapeRegExp(alias)}([^a-z]|$)`, 'i');
    const match = re.exec(lower);
    if (match) {
      seen.add(iso3);
      hits.push({ country: target, index: match.index });
    }
  }

  // 2. Match full country names (length >= 4 to avoid accidental word collisions)
  for (const c of countries) {
    if (seen.has(c.iso3) || c.name.length < 4) continue;
    const re = new RegExp(`\\b${escapeRegExp(c.name.toLowerCase())}\\b`, 'i');
    const match = re.exec(lower);
    if (match) {
      seen.add(c.iso3);
      hits.push({ country: c, index: match.index });
    }
  }

  // 3. Match explicit uppercase ISO-3 codes (e.g. "JPN vs DEU")
  const isoTokens = question.match(/\b[A-Z]{3}\b/g) ?? [];
  for (const code of isoTokens) {
    if (seen.has(code)) continue;
    const target = byIso.get(code);
    if (target) {
      seen.add(code);
      hits.push({ country: target, index: question.indexOf(code) });
    }
  }

  hits.sort((a, b) => a.index - b.index);
  return hits.slice(0, 2).map((h) => h.country);
}

function getChokepointLabel(cpId: string): string {
  return WORLD_ECONOMY_DATA.chokepoints.find((cp) => cp.id === cpId)?.shortName ?? cpId;
}

function summarizeCountryCompact(
  c: CountryProfile,
  impact: CountrySimulationImpact | undefined,
  active: boolean
): string {
  const m = c.metrics;
  const score = active && impact ? impact.postShockStability : c.stabilityScore;
  const base = `${c.name} (${c.iso3}): GDP ${formatUsdCompact(m.gdpUsd)}, Stability ${score}/100, Fuel imports ${formatPct(m.fuelImportsPct, 0)}, Food imports ${formatPct(m.foodImportsPct, 0)}, Debt/GDP ${formatPct(m.debtToGdpPct, 0)}`;
  if (!active || !impact) return base;
  const driver = impact.transmissionChannels[0]
    ? `, #1 driver: ${impact.transmissionChannels[0].label} (${formatPct(impact.transmissionChannels[0].contributionPct, 1, true)})`
    : '';
  return `${base}; Sim ΔGDP ${formatPct(impact.gdpDeltaPct, 2, true)}, CPI ${impact.inflationDeltaPct > 0 ? '+' : ''}${impact.inflationDeltaPct.toFixed(1)} pp${driver}`;
}

/**
 * Compact, strictly grounded fact packet serialized for Chrome/Edge's on-device SLM so it
 * can explain cause-and-effect from real World Bank/IMF, simulation, graph & benchmark numbers.
 */
export function buildCountryFactPacket(
  country: CountryProfile,
  impact: CountrySimulationImpact | undefined,
  simConfig: SimulationConfig,
  context?: CountryExplainerContext
): string {
  const m = country.metrics;
  const active = hasActiveShock(simConfig);
  const score = active && impact ? impact.postShockStability : country.stabilityScore;

  const lines = [
    `Country: ${country.name} (${country.iso3}), Region: ${country.region}, Income: ${country.incomeLevel}.`,
    `Dominant sector: ${sectorDisplayName(country.dominantSector)}.`,
    `GDP: ${formatUsdCompact(m.gdpUsd)} (${m.gdpYear ?? 'latest'}), GDP/capita: ${formatUsdCompact(m.gdpPerCapitaUsd)}, Growth: ${formatPct(m.gdpGrowthPct, 1, true)}, CPI Inflation: ${formatPct(m.inflationPct, 1)}, Public Debt/GDP: ${formatPct(m.debtToGdpPct, 0)}.`,
    `FX Reserve Import Cover: ${country.importCoverMonths !== null ? `${country.importCoverMonths} months` : 'unknown'}.`,
    `Sector GDP shares: Services ${formatPct(m.servicesPctGdp, 0)}, Manufacturing ${formatPct(m.manufacturingPctGdp, 0)}, Industry ${formatPct(m.industryPctGdp, 0)}, Agriculture ${formatPct(m.agriculturePctGdp, 0)}.`,
    `Trade dependencies: Fuel exports ${formatPct(m.fuelExportsPct, 0)}, Fuel imports ${formatPct(m.fuelImportsPct, 0)}, Food imports ${formatPct(m.foodImportsPct, 0)}, Resource rents ${formatPct(m.resourceRentsPctGdp, 1)} of GDP.`,
    `Frontier readiness: R&D ${formatPct(m.rdExpenditurePctGdp, 2)} of GDP, Internet ${formatPct(m.internetUsersPct, 0)}, Renewables ${formatPct(m.renewableEnergyPct, 0)}, Age 65+ ${formatPct(m.pop65PlusPct, 1)}, Health spend ${formatPct(m.healthSpendPctGdp, 1)} of GDP, Arable land ${formatPct(m.arableLandPct, 1)}.`,
    `Top exports: ${country.keyExportsSummary.join(', ')}. Top imports: ${country.keyImportsSummary.join(', ')}.`,
    `Stability Score: ${score}/100 (${stabilityLabel(score).label}).`,
  ];

  const topCps = Object.entries(country.chokepointExposure)
    .filter(([, v]) => v >= 0.15)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  if (topCps.length > 0) {
    lines.push(
      `Maritime chokepoint exposure: ${topCps.map(([id, v]) => `${getChokepointLabel(id)} ${Math.round(v * 100)}%`).join(', ')}.`
    );
  }

  const graphScore =
    context?.graphScore ?? context?.graphAnalytics?.nodeScores[countryNodeId(country.iso3)];
  if (graphScore) {
    const lev = graphScore.leverageDelta ?? 0;
    const levText =
      lev > 0
        ? `punches +${lev} ranks above GDP weight`
        : lev < 0
          ? `${lev} ranks relative to GDP weight`
          : 'in line with GDP weight';
    lines.push(
      `Network Graph Leverage: Systemic PageRank #${graphScore.pageRankRank ?? 'N/A'} (${graphScore.pageRankScore}/100, ${levText}; ${graphScore.inDegree} incoming, ${graphScore.outDegree} outgoing links).`
    );
  }

  if (context?.contagionPaths && context.contagionPaths.length > 0) {
    const pathText = context.contagionPaths
      .slice(0, 3)
      .map((p) => `${country.iso3} -> ${p.hops.map((h) => h.toLabel).join(' -> ')} (${p.hops.length} hops)`)
      .join('; ');
    lines.push(`Top Multi-Hop Contagion Paths: ${pathText}.`);
  }

  if (active && impact) {
    lines.push(
      `Active Simulation (${simConfig.durationMonths} months): GDP shift ${formatPct(impact.gdpDeltaPct, 2, true)}, CPI shift ${impact.inflationDeltaPct > 0 ? '+' : ''}${impact.inflationDeltaPct.toFixed(1)} percentage points, Stability shift ${impact.stabilityDelta > 0 ? '+' : ''}${impact.stabilityDelta} pts, Stress tier: ${impact.stressLevel}.`
    );
    lines.push(
      `Modeled sector shifts: Manufacturing ${formatPct(impact.sectorImpacts.manufacturing, 1, true)}, Energy/Mining ${formatPct(impact.sectorImpacts.energyAndMining, 1, true)}, Agriculture ${formatPct(impact.sectorImpacts.agriculture, 1, true)}, Services ${formatPct(impact.sectorImpacts.services, 1, true)}.`
    );
    if (impact.transmissionChannels.length > 0) {
      const topDrivers = impact.transmissionChannels
        .slice(0, 4)
        .map((ch) => `${ch.label} (${formatPct(ch.contributionPct, 1, true)})`)
        .join('; ');
      lines.push(`Primary causal drivers: ${topDrivers}.`);
    }
    if (context?.simulation) {
      const bench = compareToHistoricalBenchmark(
        context.simulation.worldGdpDeltaPct,
        context.simulation.globalInflationSpikePct
      );
      lines.push(
        `Global context: World GDP ${formatPct(context.simulation.worldGdpDeltaPct, 2, true)}, Global CPI ${context.simulation.globalInflationSpikePct > 0 ? '+' : ''}${context.simulation.globalInflationSpikePct.toFixed(1)} pp. Historical yardstick: ${bench.summary}`
      );
      if (context.simulation.activeSynergies.length > 0) {
        lines.push(`Active compound synergies: ${context.simulation.activeSynergies.join(' | ')}.`);
      }
    }
  }

  const cRisk = context?.probabilistic?.countryRisk[country.iso3];
  if (cRisk) {
    lines.push(
      `Epistemic Data Confidence: ${cRisk.confidence.score}/100 (${cRisk.confidence.label}). ${cRisk.confidence.note}`
    );
    if (active && context?.probabilistic && context.probabilistic.iterations > 0) {
      lines.push(
        `Monte Carlo Risk Ensemble (${context.probabilistic.iterations} runs, ${context.probabilistic.uncertaintyRegime} tails${context.probabilistic.enableReflexiveFeedback ? ', reflexive policy loop ON' : ''}): GDP P10..P90 ${formatPct(cRisk.gdp.p10, 2, true)} to ${formatPct(cRisk.gdp.p90, 2, true)} (median ${formatPct(cRisk.gdp.p50, 2, true)}, worst-10% CVaR ${formatPct(cRisk.gdp.cvar10, 2, true)}); CPI P10..P90 ${cRisk.inflation.p10 > 0 ? '+' : ''}${cRisk.inflation.p10.toFixed(1)} to ${cRisk.inflation.p90 > 0 ? '+' : ''}${cRisk.inflation.p90.toFixed(1)} pp.`
      );
      lines.push(
        `Threshold Breach Odds: Severe stress ${cRisk.probSevereStress}%, FX cover <3.5mo breach ${cRisk.probImportCoverBreach}%, recession hit (<= -2% GDP) ${cRisk.probRecessionHit}%.`
      );
      if (cRisk.topUncertaintyDrivers.length > 0) {
        lines.push(
          `Top Uncertainty Variance Drivers: ${cRisk.topUncertaintyDrivers
            .map((d) => `${d.label} (${d.sharePct}%)`)
            .join(', ')}.`
        );
      }
    }
  }

  return lines.join('\n');
}

/**
 * Deterministic, zero-hallucination country editorial brief that works instantaneously in 100% of browsers.
 */
export function buildDeterministicExplanation(
  country: CountryProfile,
  impact: CountrySimulationImpact | undefined,
  simConfig: SimulationConfig,
  lens: ExplainerLens,
  probabilistic?: ProbabilisticSimulationResult
): { headline: string; paragraphs: string[] } {
  const m = country.metrics;
  const active = hasActiveShock(simConfig);
  const gdpDelta = active && impact ? impact.gdpDeltaPct : 0;
  const cpiDelta = active && impact ? impact.inflationDeltaPct : 0;
  const score = active && impact ? impact.postShockStability : country.stabilityScore;
  const topDriver = impact?.transmissionChannels[0];
  const fuelImp = m.fuelImportsPct ?? 12;
  const foodImp = m.foodImportsPct ?? 10;
  const fuelExp = m.fuelExportsPct ?? 8;
  const rents = m.resourceRentsPctGdp ?? 2;
  const debt = m.debtToGdpPct ?? 60;
  const cover = (active && impact ? impact.postShockImportCoverMonths : country.importCoverMonths) ?? null;
  const pop65 = m.pop65PlusPct ?? 10;
  const mfg = m.manufacturingPctGdp ?? 13;
  const cRisk = probabilistic?.countryRisk[country.iso3];
  const hasMc = Boolean(active && probabilistic && probabilistic.iterations > 0 && cRisk);

  // --- LENS 1: PLAIN ENGLISH ---
  if (lens === 'plain') {
    if (!active) {
      const backbone =
        country.dominantSector === 'extractive'
          ? `relies heavily on selling natural resources (${formatPct(rents, 1)} of its economy comes from resource rents)`
          : country.dominantSector === 'manufacturing'
            ? `is anchored by factories and industrial exports (manufacturing makes up ${formatPct(mfg, 0)} of GDP)`
            : country.dominantSector === 'agriculture'
              ? `depends closely on farming and raw commodities (${formatPct(m.agriculturePctGdp, 0)} of GDP)`
              : `runs primarily on services, finance, and domestic commerce (${formatPct(m.servicesPctGdp, 0)} of GDP)`;

      const bufferLine =
        cover !== null
          ? cover >= 6
            ? `It holds a strong rainy-day cash cushion of ${cover} months of foreign-currency import cover.`
            : cover < 3.5
              ? `Its foreign-currency reserves cover only ${cover} months of imports, leaving thin room if import prices jump.`
              : `Its foreign-currency reserves cover roughly ${cover} months of imports—an adequate middle-ground buffer.`
          : `Its external stability hinges on keeping export earnings aligned with essential fuel and food imports.`;

      const confSuffix =
        cRisk && cRisk.confidence.label !== 'High'
          ? ` Data confidence is ${cRisk.confidence.label.toLowerCase()} (${cRisk.confidence.score}/100) because ${cRisk.confidence.missingCoreIndicators} core indicators are unreported.`
          : '';

      return {
        headline: `How ${country.name}'s economy stays afloat`,
        paragraphs: [
          `${country.name} (${formatUsdCompact(m.gdpUsd)} GDP) ${backbone}. Its top export pillars are ${country.keyExportsSummary.slice(0, 2).join(' and ').toLowerCase()}, while it relies on global trade for ${country.keyImportsSummary.slice(0, 2).join(' and ').toLowerCase()}.`,
          `${bufferLine} Overall baseline stability sits at ${score}/100 (${stabilityLabel(score).label}).${confSuffix}`,
        ],
      };
    }

    const direction =
      gdpDelta >= 1.5
        ? `gains roughly ${formatPct(gdpDelta, 1, true)} in economic output`
        : gdpDelta <= -1.5
          ? `contracts by roughly ${formatPct(gdpDelta, 1, true)}`
          : `sees a modest shift (${formatPct(gdpDelta, 1, true)} GDP)`;

    const mcRangeLine =
      hasMc && cRisk
        ? ` Across ${probabilistic!.iterations} Monte Carlo paths, the 80% range runs ${formatPct(cRisk.gdp.p10, 1, true)} to ${formatPct(cRisk.gdp.p90, 1, true)} (worst-10% tail ${formatPct(cRisk.gdp.cvar10, 1, true)}, ${cRisk.probSevereStress}% odds of severe stress).`
        : '';

    const priceLine =
      cpiDelta >= 1.5
        ? `Everyday prices jump by about +${cpiDelta.toFixed(1)} percentage points as energy, food, or shipping costs surge.`
        : cpiDelta <= -0.8
          ? `Prices ease by about ${cpiDelta.toFixed(1)} percentage points because lower energy, food, or production costs filter through the economy.`
          : `Consumer inflation moves only slightly (${cpiDelta > 0 ? '+' : ''}${cpiDelta.toFixed(1)} pp).`;

    const driverLine = topDriver
      ? `The #1 reason is: ${topDriver.label.toLowerCase()} (${formatPct(topDriver.contributionPct, 1, true)} GDP effect).`
      : `Impacts filter primarily through global trade demand and financial conditions.`;

    return {
      headline: `Why ${country.name} shifts under this scenario`,
      paragraphs: [
        `Over ${simConfig.durationMonths} months, ${country.name} ${direction}.${mcRangeLine} ${driverLine}`,
        `${priceLine} Its stability index moves from ${country.stabilityScore} to ${score}/100.`,
      ],
    };
  }

  // --- LENS 2: HOUSEHOLD / SOCIOECONOMIC IMPACT ---
  if (lens === 'socioeconomic') {
    const groceryPressure =
      active && cpiDelta > 1.2
        ? foodImp >= 12
          ? `Because ${formatPct(foodImp, 0)} of ${country.name}'s imports are food, lower- and middle-income families feel the +${cpiDelta.toFixed(1)} pp inflation surge immediately at the grocery store.`
          : `Even with moderate food self-sufficiency, higher transport and energy bills (+${cpiDelta.toFixed(1)} pp CPI) squeeze household purchasing power and real wages.`
        : active && cpiDelta <= -0.8
          ? `Falling energy, food, or service costs (${cpiDelta.toFixed(1)} pp CPI) act like a broad tax cut for working households, freeing disposable income.`
          : `Baseline consumer inflation (${formatPct(m.inflationPct, 1)}) and income levels (${formatUsdCompact(m.gdpPerCapitaUsd)} per person) set how much cushion families have against price swings.`;

    const tailCpiNote =
      hasMc && cRisk && cRisk.inflation.p90 >= 2.2
        ? ` In a 1-in-10 upside inflation tail, price pressure reaches +${cRisk.inflation.p90.toFixed(1)} pp.`
        : '';

    const jobLine =
      active && gdpDelta <= -2.5
        ? mfg >= 16
          ? `Factory and supply-chain workers face overtime cuts or layoffs as industrial output shrinks (${formatPct(impact?.sectorImpacts.manufacturing, 1)}).`
          : `Service, retail, and tourism workers absorb the brunt of the downturn as household spending tightens.`
        : active && gdpDelta >= 2.0
          ? pop65 >= 18
            ? `With ${formatPct(pop65, 1)} of residents aged 65+, productivity gains help offset a shrinking workforce and relieve eldercare and pension strain.`
            : `Expanding output creates strong hiring and wage tailwinds across industry and services.`
          : pop65 >= 20
            ? `An aging population (${formatPct(pop65, 1)} aged 65+) puts steady long-term upward pressure on healthcare and pension costs.`
            : `Household living standards depend heavily on keeping employment steady across ${sectorDisplayName(country.dominantSector).toLowerCase()} jobs.`;

    return {
      headline: `What everyday households experience in ${country.name}`,
      paragraphs: [`${groceryPressure}${tailCpiNote}`, jobLine],
    };
  }

  // --- LENS 3: POLITICAL SCIENCE & GEOPOLITICS ---
  const fiscalLeverage =
    rents >= 10 || fuelExp >= 35
      ? `As a resource-rent state (${formatPct(fuelExp, 0)} fuel exports), government budgets and social subsidies track global commodity revenues directly—making energy transitions or chokepoint blockades an acute political risk.`
      : m.debtToGdpPct === null
        ? `Because official IMF public debt data is not reported for ${country.name}, fiscal strain tends to surface directly through hard-currency import shortages, fuel rationing, and state subsidy stress.`
        : debt >= 95
          ? `With public debt at ${formatPct(debt, 0)} of GDP, policymakers have narrow fiscal space to subsidize fuel or food without triggering bond-market pressure.`
          : `Moderate public debt (${formatPct(debt, 0)} of GDP) gives the government meaningful fiscal room to cushion shocks with targeted relief or industrial policy.`;

  const politicsImpact = active
    ? gdpDelta <= -3.5 || cpiDelta >= 3.5
      ? `Sharp economic pain (${formatPct(gdpDelta, 1, true)} GDP, +${cpiDelta.toFixed(1)} pp inflation) historically triggers voter backlash, coalition instability, or emergency capital/export controls—raising domestic political tension and prompting rapid alliance or supply-chain realignments.`
      : gdpDelta >= 2.0
        ? `Sustained economic gains (${formatPct(gdpDelta, 1, true)} GDP) strengthen incumbent legitimacy and give ${country.name} greater diplomatic and trade leverage in its region.`
        : `Moderate external spillovers typically push leadership toward defensive industrial subsidies, friend-shoring, and bilateral supply treaties rather than systemic political upheaval.`
    : fuelImp >= 16 || foodImp >= 14
      ? `Reliance on imported energy (${formatPct(fuelImp, 0)}) or food (${formatPct(foodImp, 0)}) creates strategic vulnerability to maritime chokepoints and sanctions, shaping ${country.name}'s foreign alliances.`
      : `Broad economic diversification gives ${country.name} stronger diplomatic insulation against single-commodity coercion.`;

  return {
    headline: `Political economy & governance stakes in ${country.name}`,
    paragraphs: [fiscalLeverage, politicsImpact],
  };
}

export function getSuggestedQuestions(
  country: CountryProfile,
  active: boolean
): string[] {
  const peer =
    country.iso3 === 'USA'
      ? 'China'
      : country.iso3 === 'JPN'
        ? 'Germany'
        : country.iso3 === 'CHN'
          ? 'the US'
          : 'the US';

  if (active) {
    return [
      `What is the worst-case tail risk and confidence for ${country.name}?`,
      `Compare ${country.name} and ${peer} under this scenario`,
      `How does this hit everyday bills, borrowing rates, and jobs in ${country.name}?`,
    ];
  }
  return [
    `Which chokepoints or supply links could break ${country.name} fastest?`,
    `Compare ${country.name} and ${peer}'s economic resilience`,
    `How reliable is the underlying economic data for ${country.name}?`,
  ];
}

function buildCountryComparisonAnswer(
  a: CountryProfile,
  b: CountryProfile,
  simConfig: SimulationConfig,
  simulation?: GlobalSimulationResult,
  graphAnalytics?: GlobalGraphAnalytics
): string {
  const active = hasActiveShock(simConfig);
  const impA = simulation?.countryImpacts[a.iso3];
  const impB = simulation?.countryImpacts[b.iso3];

  if (active && impA && impB) {
    const worse = impA.gdpDeltaPct <= impB.gdpDeltaPct ? a : b;
    const better = worse.iso3 === a.iso3 ? b : a;
    const impWorse = worse.iso3 === a.iso3 ? impA : impB;
    const impBetter = better.iso3 === a.iso3 ? impA : impB;
    const gap = Math.abs(impA.gdpDeltaPct - impB.gdpDeltaPct);

    const driverWorse = impWorse.transmissionChannels[0]?.label.toLowerCase();
    const driverBetter = impBetter.transmissionChannels[0]?.label.toLowerCase();

    const fuelDiff = (worse.metrics.fuelImportsPct ?? 10) - (better.metrics.fuelImportsPct ?? 10);
    const foodDiff = (worse.metrics.foodImportsPct ?? 10) - (better.metrics.foodImportsPct ?? 10);
    const topCpWorse = Object.entries(worse.chokepointExposure).sort((x, y) => y[1] - x[1])[0];
    const topCpBetter = Object.entries(better.chokepointExposure).sort((x, y) => y[1] - x[1])[0];

    const structuralReason =
      fuelDiff >= 5
        ? `${worse.name} imports more of its energy (${formatPct(worse.metrics.fuelImportsPct, 0)} fuel import share vs. ${formatPct(better.metrics.fuelImportsPct, 0)} for ${better.name})`
        : topCpWorse && (topCpWorse[1] - (topCpBetter?.[1] ?? 0)) >= 0.15
          ? `${worse.name} has heavier maritime chokepoint exposure (${Math.round(topCpWorse[1] * 100)}% via ${getChokepointLabel(topCpWorse[0])})`
          : foodDiff >= 4
            ? `${worse.name} relies more heavily on imported food (${formatPct(worse.metrics.foodImportsPct, 0)} vs. ${formatPct(better.metrics.foodImportsPct, 0)})`
            : `${worse.name}'s ${sectorDisplayName(worse.dominantSector).toLowerCase()} sector mix is more directly exposed`;

    return [
      `Under this ${simConfig.durationMonths}-month scenario, ${worse.name} takes the sharper hit (${formatPct(impWorse.gdpDeltaPct, 2, true)} GDP, ${impWorse.inflationDeltaPct > 0 ? '+' : ''}${impWorse.inflationDeltaPct.toFixed(1)} pp CPI) compared to ${better.name} (${formatPct(impBetter.gdpDeltaPct, 2, true)} GDP, ${impBetter.inflationDeltaPct > 0 ? '+' : ''}${impBetter.inflationDeltaPct.toFixed(1)} pp CPI)—a ${gap.toFixed(1)} percentage-point gap.`,
      `Why: ${structuralReason}.${driverWorse ? ` ${worse.name}'s #1 drag is ${driverWorse}` : ''}${driverBetter ? `, while ${better.name}'s main channel is ${driverBetter}` : ''}.`,
      `Stability ends at ${impWorse.postShockStability}/100 for ${worse.name} vs. ${impBetter.postShockStability}/100 for ${better.name}.`,
    ].join(' ');
  }

  // Baseline structural comparison
  const higherStab = a.stabilityScore >= b.stabilityScore ? a : b;
  const lowerStab = higherStab.iso3 === a.iso3 ? b : a;
  const scoreA = graphAnalytics?.nodeScores[countryNodeId(a.iso3)];
  const scoreB = graphAnalytics?.nodeScores[countryNodeId(b.iso3)];
  const graphNote =
    scoreA?.pageRankRank && scoreB?.pageRankRank
      ? ` In the global trade graph, ${a.name} ranks #${scoreA.pageRankRank} in systemic PageRank vs. #${scoreB.pageRankRank} for ${b.name}.`
      : '';

  return [
    `${a.name} (${formatUsdCompact(a.metrics.gdpUsd)} GDP, ${a.stabilityScore}/100 stability) is anchored by ${sectorDisplayName(a.dominantSector).toLowerCase()}, while ${b.name} (${formatUsdCompact(b.metrics.gdpUsd)} GDP, ${b.stabilityScore}/100 stability) leans on ${sectorDisplayName(b.dominantSector).toLowerCase()}.`,
    `${higherStab.name} holds the stronger baseline buffer (Debt/GDP ${formatPct(higherStab.metrics.debtToGdpPct, 0)}, FX cover ${higherStab.importCoverMonths !== null ? `${higherStab.importCoverMonths} mo` : 'N/A'}) versus ${lowerStab.name} (Debt/GDP ${formatPct(lowerStab.metrics.debtToGdpPct, 0)}, FX cover ${lowerStab.importCoverMonths !== null ? `${lowerStab.importCoverMonths} mo` : 'N/A'}).`,
    `Import exposure: ${a.name} buys ${formatPct(a.metrics.fuelImportsPct, 0)} fuel / ${formatPct(a.metrics.foodImportsPct, 0)} food vs. ${b.name} at ${formatPct(b.metrics.fuelImportsPct, 0)} fuel / ${formatPct(b.metrics.foodImportsPct, 0)} food.${graphNote}`,
  ].join(' ');
}

function buildDeterministicCountryAnswer(params: {
  question: string;
  country: CountryProfile;
  impact: CountrySimulationImpact | undefined;
  simConfig: SimulationConfig;
  lens: ExplainerLens;
  context?: CountryExplainerContext;
}): string {
  const { question, country, impact, simConfig, context } = params;
  const q = question.toLowerCase();
  const active = hasActiveShock(simConfig);
  const m = country.metrics;
  const allCountries = context?.allCountries ?? WORLD_ECONOMY_DATA.countries;

  // 1. Two-country comparison (e.g., "Compare Japan and Germany" or "Why does this hit JPN harder than USA?")
  const mentioned = findMentionedCountries(question, allCountries, country.iso3);
  if (mentioned.length > 0) {
    return buildCountryComparisonAnswer(
      country,
      mentioned[0],
      simConfig,
      context?.simulation,
      context?.graphAnalytics
    );
  }

  // 1B. Probabilistic risk, Monte Carlo tail risk, confidence & uncertainty drivers
  if (/uncertain|confiden|monte carlo|tail|worst|cvar|p10|p90|probab|reliab|range|spread|odds|reflexiv|data quality/.test(q)) {
    const cRisk = context?.probabilistic?.countryRisk[country.iso3];
    if (cRisk && active && context?.probabilistic && context.probabilistic.iterations > 0) {
      const topVar = cRisk.topUncertaintyDrivers[0];
      return [
        `Across ${context.probabilistic.iterations} Monte Carlo runs (${context.probabilistic.uncertaintyRegime} tails), ${country.name}'s GDP shift spans ${formatPct(cRisk.gdp.p10, 2, true)} to ${formatPct(cRisk.gdp.p90, 2, true)} (median ${formatPct(cRisk.gdp.p50, 2, true)}), with a worst-10% tail (CVaR) of ${formatPct(cRisk.gdp.cvar10, 2, true)}.`,
        `Breach odds: ${cRisk.probSevereStress}% probability of severe/critical stress and ${cRisk.probImportCoverBreach}% odds of FX reserves dropping below 3.5 months.`,
        `Data confidence sits at ${cRisk.confidence.score}/100 (${cRisk.confidence.label}—${cRisk.confidence.note})${topVar ? `, and the #1 variance driver is ${topVar.label.toLowerCase()} (${topVar.sharePct}% of spread).` : '.'}`,
      ].join(' ');
    }
    if (cRisk) {
      return `Data confidence for ${country.name} is ${cRisk.confidence.score}/100 (${cRisk.confidence.label}). ${cRisk.confidence.note} Activate a scenario or Live Market Odds to sample P10–P90 outcome intervals and tail risk.`;
    }
  }

  // 2. Chokepoints, trade routes, graph PageRank & multi-hop contagion
  if (/chokepoint|strait|canal|route|ship|supply|graph|contagion|hop|network|hub|corridor|reroute|bottleneck|break|vulnerab/.test(q)) {
    const topCps = Object.entries(country.chokepointExposure)
      .filter(([, v]) => v >= 0.1)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    const cpLine =
      topCps.length > 0
        ? `${country.name}'s sharpest maritime bottlenecks are ${topCps.map(([id, v]) => `${getChokepointLabel(id)} (${Math.round(v * 100)}% exposure)`).join(', ')}.`
        : `${country.name} has low direct maritime chokepoint concentration, so shocks mainly arrive through global commodity prices and trade partners.`;

    const graphScore =
      context?.graphScore ?? context?.graphAnalytics?.nodeScores[countryNodeId(country.iso3)];
    const graphLine = graphScore
      ? ` In MERIDIAN's supply-chain graph it sits at Systemic PageRank #${graphScore.pageRankRank ?? 'N/A'} (${graphScore.pageRankScore}/100${graphScore.leverageDelta && graphScore.leverageDelta > 0 ? `, +${graphScore.leverageDelta} ranks above its GDP size` : ''}).`
      : '';

    const paths = context?.contagionPaths ?? [];
    const pathLine =
      paths.length > 0
        ? ` Top multi-hop spillover chain: ${country.iso3} → ${paths[0].hops.map((h) => h.toLabel).join(' → ')} (${paths[0].hops.length} hops via ${paths[0].hops[0]?.edgeLabel.toLowerCase() ?? 'trade'}).`
        : ` Key external lifelines are ${country.keyImportsSummary.slice(0, 2).join(' and ').toLowerCase()} imports versus ${country.keyExportsSummary.slice(0, 2).join(' and ').toLowerCase()} exports.`;

    return `${cpLine}${graphLine}${pathLine}`;
  }

  // 3. Historical scale / crisis comparison
  if (/history|historical|1973|2008|2020|2022|covid|embargo|precedent|how big|scale/.test(q)) {
    if (active && context?.simulation) {
      const bench = compareToHistoricalBenchmark(
        context.simulation.worldGdpDeltaPct,
        context.simulation.globalInflationSpikePct
      );
      const localDelta = impact ? formatPct(impact.gdpDeltaPct, 2, true) : '0.0%';
      const worldDelta = formatPct(context.simulation.worldGdpDeltaPct, 2, true);
      const rel =
        impact && impact.gdpDeltaPct < context.simulation.worldGdpDeltaPct - 0.5
          ? `${country.name} is hit harder than the global average (${localDelta} vs. ${worldDelta} world GDP).`
          : impact && impact.gdpDeltaPct > context.simulation.worldGdpDeltaPct + 0.5
            ? `${country.name} outperforms the global average (${localDelta} vs. ${worldDelta} world GDP).`
            : `${country.name} tracks close to the global average (${localDelta} vs. ${worldDelta} world GDP).`;
      return `${bench.summary} ${rel} For reference, the ${bench.closest.name} (${bench.closest.year}) ${bench.closest.note.toLowerCase()}`;
    }
    return `No shock is active right now—${country.name} is at its live World Bank/IMF baseline (${formatPct(m.gdpGrowthPct, 1, true)} growth, ${formatPct(m.inflationPct, 1)} CPI, ${country.stabilityScore}/100 stability). Activate any scenario preset or Lab shift to benchmark ${country.name} against 1973, 2008, 2020, and 2022.`;
  }

  // 4. Household bills, groceries, fuel, borrowing rates & jobs
  if (/grocer|food|fuel|gas|utilit|bill|rent|mortgage|rate|wage|job|worker|household|cost of living|inflat|price/.test(q)) {
    const cpiDelta = active && impact ? impact.inflationDeltaPct : 0;
    const gdpDelta = active && impact ? impact.gdpDeltaPct : 0;
    const fuelImp = m.fuelImportsPct ?? 12;
    const foodImp = m.foodImportsPct ?? 10;

    if (active && impact) {
      const rateCall =
        cpiDelta >= 1.5
          ? 'central banks face pressure to keep mortgage and loan rates higher for longer'
          : gdpDelta <= -2.0 && cpiDelta < 1.0
            ? 'weak growth gives central banks room to cut borrowing rates'
            : 'borrowing rates stay broadly anchored near baseline';

      const sectors = [
        ['manufacturing', impact.sectorImpacts.manufacturing],
        ['energy & mining', impact.sectorImpacts.energyAndMining],
        ['agriculture', impact.sectorImpacts.agriculture],
        ['services', impact.sectorImpacts.services],
      ] as const;
      const worstSector = [...sectors].sort((a, b) => a[1] - b[1])[0];
      const bestSector = [...sectors].sort((a, b) => b[1] - a[1])[0];

      return [
        `For families in ${country.name}, consumer prices shift by ${cpiDelta > 0 ? '+' : ''}${cpiDelta.toFixed(1)} pp (on top of ${formatPct(m.inflationPct, 1)} baseline CPI), transmitting through ${formatPct(fuelImp, 0)} fuel and ${formatPct(foodImp, 0)} food import shares.`,
        `Borrowing & credit: ${rateCall}.`,
        `Jobs: ${worstSector[0]} faces the sharpest drag (${formatPct(worstSector[1], 1, true)}), while ${bestSector[0]} is the relative bright spot (${formatPct(bestSector[1], 1, true)}).`,
      ].join(' ');
    }

    return [
      `At baseline, ${country.name} households earn ${formatUsdCompact(m.gdpPerCapitaUsd)} per capita against ${formatPct(m.inflationPct, 1)} CPI inflation.`,
      `Cost-of-living sensitivity comes from ${formatPct(fuelImp, 0)} fuel imports and ${formatPct(foodImp, 0)} food imports, while employment is anchored in ${sectorDisplayName(country.dominantSector).toLowerCase()} (${formatPct(m.servicesPctGdp, 0)} services, ${formatPct(m.manufacturingPctGdp, 0)} manufacturing).`,
      m.pop65PlusPct !== null && m.pop65PlusPct >= 18
        ? `Demographics also matter: ${formatPct(m.pop65PlusPct, 1)} of residents are aged 65+, tightening labor supply and pension budgets.`
        : `Trigger a scenario in the dock or Frontier Lab to model exact bill and wage shifts.`,
    ].join(' ');
  }

  // 5. Politics, elections, sanctions, leverage, debt & adaptation
  if (/politic|elect|voter|regime|sanction|war|strike|military|leverage|debt|subsid|ally|alliance|adapt|diplom/.test(q)) {
    const cover = (active && impact ? impact.postShockImportCoverMonths : country.importCoverMonths) ?? null;
    const debtText =
      m.debtToGdpPct === null
        ? 'official IMF public debt is unreported, meaning pressure shows up directly in FX rationing and subsidy shortages'
        : `public debt sits at ${formatPct(m.debtToGdpPct, 0)} of GDP (${m.debtToGdpPct >= 95 ? 'narrow fiscal subsidy room' : 'usable fiscal buffer'})`;
    const coverText =
      cover !== null
        ? `FX reserves cover ${cover} months of imports (${cover < 3.5 ? 'below the 3.5-month IMF safety threshold' : 'healthy external cushion'})`
        : 'FX reserve cover is opaque';
    const adaptLine =
      active && impact && impact.transmissionChannels.length > 0
        ? `Policy adaptation focuses on offsetting ${impact.transmissionChannels[0].label.toLowerCase()} via strategic reserves, bilateral trade reroutes, or targeted energy/food subsidies.`
        : `Long-run leverage depends on diversifying away from ${country.keyImportsSummary[0]?.toLowerCase() ?? 'key imports'} while strengthening R&D (${formatPct(m.rdExpenditurePctGdp, 2)} of GDP) and renewables (${formatPct(m.renewableEnergyPct, 0)}).`;
    return `Politically, ${country.name}'s ${debtText}, and ${coverText}. ${adaptLine}`;
  }

  // 6. Sectors, industries, tech readiness & exports
  if (/sector|industr|export|import|factory|manufactur|tech|ai|nuclear|power|energy|farm|agricult|service/.test(q)) {
    const sectorLine =
      active && impact
        ? `Under this scenario, ${country.name}'s sectors diverge: Manufacturing ${formatPct(impact.sectorImpacts.manufacturing, 1, true)}, Energy/Mining ${formatPct(impact.sectorImpacts.energyAndMining, 1, true)}, Agriculture ${formatPct(impact.sectorImpacts.agriculture, 1, true)}, Services ${formatPct(impact.sectorImpacts.services, 1, true)}.`
        : `${country.name}'s GDP mix is ${formatPct(m.servicesPctGdp, 0)} services, ${formatPct(m.manufacturingPctGdp, 0)} manufacturing, ${formatPct(m.industryPctGdp, 0)} total industry, and ${formatPct(m.agriculturePctGdp, 0)} agriculture.`;
    return `${sectorLine} Core exports are ${country.keyExportsSummary.slice(0, 3).join(', ')}; frontier readiness sits at ${formatPct(m.rdExpenditurePctGdp, 2)} R&D/GDP, ${formatPct(m.internetUsersPct, 0)} internet access, and ${formatPct(m.renewableEnergyPct, 0)} renewable power.`;
  }

  // 7. General / open-ended synthesis (adds fresh causal & network insight beyond the top brief)
  if (active && impact) {
    const channels = impact.transmissionChannels
      .slice(0, 3)
      .map((c) => `${c.label.toLowerCase()} (${formatPct(c.contributionPct, 1, true)})`)
      .join(', ');
    const synergyNote =
      context?.simulation && context.simulation.activeSynergies.length > 0
        ? ` Compound effect in play: ${context.simulation.activeSynergies[0]}.`
        : '';
    return `${country.name} moves ${formatPct(impact.gdpDeltaPct, 2, true)} in GDP and ${impact.inflationDeltaPct > 0 ? '+' : ''}${impact.inflationDeltaPct.toFixed(1)} pp in CPI over ${simConfig.durationMonths} months, disrupting roughly ${impact.tradeDisruptedPct.toFixed(0)}% of merchandise trade.${channels ? ` Main drivers: ${channels}.` : ''}${synergyNote}`;
  }

  const graphScore =
    context?.graphScore ?? context?.graphAnalytics?.nodeScores[countryNodeId(country.iso3)];
  const topCp = Object.entries(country.chokepointExposure).sort((a, b) => b[1] - a[1])[0];
  return [
    `${country.name} (${formatUsdCompact(m.gdpUsd)} GDP, ${formatPct(m.gdpGrowthPct, 1, true)} real growth) relies on ${country.keyExportsSummary.slice(0, 2).join(' and ').toLowerCase()} while importing ${country.keyImportsSummary.slice(0, 2).join(' and ').toLowerCase()}.`,
    graphScore?.pageRankRank
      ? `In the global trade graph it ranks #${graphScore.pageRankRank} by systemic PageRank`
      : `Its macro cushion reflects ${formatPct(m.debtToGdpPct, 0)} Debt/GDP`,
    topCp && topCp[1] >= 0.15
      ? `, with primary shipping exposure through ${getChokepointLabel(topCp[0])} (${Math.round(topCp[1] * 100)}%).`
      : `. Try asking to compare ${country.name} with another country (e.g. "Compare ${country.name} and Germany").`,
  ].join('');
}

async function runBrowserLanguageModel(params: {
  question: string;
  systemPrompt: string;
  allowDownload: boolean;
  skipBrowserAi?: boolean;
  onDownloadProgress?: (pct: number) => void;
  onStreamChunk?: (partialText: string) => void;
  signal?: AbortSignal;
}): Promise<string | null> {
  const {
    question,
    systemPrompt,
    allowDownload,
    skipBrowserAi = false,
    onDownloadProgress,
    onStreamChunk,
    signal,
  } = params;
  if (skipBrowserAi && !allowDownload) return null;
  const lm = getLanguageModelApi();
  if (!lm) return null;

  try {
    const availability = await withTimeout(lm.availability(), 1200, 'unavailable');
    if (availability !== 'available' && !(allowDownload && availability === 'downloadable')) {
      return null;
    }

    const createPromise = lm.create({
      signal,
      expectedInputs: [{ type: 'text', languages: ['en'] }],
      expectedOutputs: [{ type: 'text', languages: ['en'] }],
      initialPrompts: [{ role: 'system', content: systemPrompt }],
      monitor: onDownloadProgress
        ? (m) => {
            m.addEventListener('downloadprogress', (e) => {
              const ev = e as Event & { loaded?: number };
              if (typeof ev.loaded === 'number') {
                onDownloadProgress(Math.round(ev.loaded * 100));
              }
            });
          }
        : undefined,
    });

    const session =
      availability === 'available'
        ? await withTimeout(createPromise, 6000, null)
        : await createPromise;
    if (!session) return null;

    try {
      if (session.promptStreaming && onStreamChunk) {
        let full = '';
        for await (const chunk of session.promptStreaming(question, { signal })) {
          full = chunk.startsWith(full) && full.length > 0 ? chunk : full + chunk;
          onStreamChunk(full);
        }
        if (full.trim().length > 0) {
          return full.trim();
        }
      }
      const result = await withTimeout(session.prompt(question, { signal }), 15000, '');
      if (result && result.trim().length > 0) {
        return result.trim();
      }
    } finally {
      session.destroy?.();
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Answers a country-level user question using Chrome/Edge built-in on-device `LanguageModel` when available,
 * streaming chunks live. Falls back cleanly to a smart, intent-aware deterministic answer on
 * Firefox, Safari, mobile, or if the local model is not yet enabled.
 */
export async function answerCountryQuestion(params: {
  question: string;
  country: CountryProfile;
  impact: CountrySimulationImpact | undefined;
  simConfig: SimulationConfig;
  lens: ExplainerLens;
  context?: CountryExplainerContext;
  allowDownload?: boolean;
  skipBrowserAi?: boolean;
  onDownloadProgress?: (pct: number) => void;
  onStreamChunk?: (partialText: string) => void;
  signal?: AbortSignal;
}): Promise<{ text: string; engine: 'browser_ai' | 'deterministic' }> {
  const {
    question,
    country,
    impact,
    simConfig,
    lens,
    context,
    allowDownload = false,
    skipBrowserAi = false,
    onDownloadProgress,
    onStreamChunk,
    signal,
  } = params;

  const active = hasActiveShock(simConfig);
  const allCountries = context?.allCountries ?? WORLD_ECONOMY_DATA.countries;
  const mentioned = findMentionedCountries(question, allCountries, country.iso3);
  const extraComparisonPacket =
    mentioned.length > 0
      ? `\nCOMPARISON COUNTRY:\n${summarizeCountryCompact(
          mentioned[0],
          context?.simulation?.countryImpacts[mentioned[0].iso3],
          active
        )}`
      : '';

  const factPacket = buildCountryFactPacket(country, impact, simConfig, context) + extraComparisonPacket;
  const lensGuide =
    lens === 'socioeconomic'
      ? 'Focus on everyday household living standards: groceries, rent, energy bills, borrowing rates, wages, and jobs.'
      : lens === 'political'
        ? 'Focus on political science: fiscal capacity, voter/regime pressure, sanctions leverage, and geopolitical alliances.'
        : 'Use plain, jargon-free English accessible to a non-economist.';

  const systemPrompt = [
    'You are a concise, neutral political-economy & risk analyst embedded inside MERIDIAN, a world economic atlas.',
    'Answer in 3 to 4 crisp sentences using ONLY the verified facts below. When Monte Carlo P10–P90 ranges, tail risk (CVaR), or data confidence gaps are present, cite ranges honestly instead of pretending point estimates are exact. Never invent statistics, dates, or events.',
    lensGuide,
    '',
    'VERIFIED LIVE DATA:',
    factPacket,
  ].join('\n');

  const aiText = await runBrowserLanguageModel({
    question,
    systemPrompt,
    allowDownload,
    skipBrowserAi,
    onDownloadProgress,
    onStreamChunk,
    signal,
  });

  if (aiText) {
    return { text: aiText, engine: 'browser_ai' };
  }

  const text = buildDeterministicCountryAnswer({
    question,
    country,
    impact,
    simConfig,
    lens,
    context,
  });
  onStreamChunk?.(text);
  return { text, engine: 'deterministic' };
}

// =========================================================================
// GLOBAL OVERVIEW & SCENARIO EXPLAINER (Chrome On-Device AI + Smart Fallback)
// =========================================================================

export function buildGlobalFactPacket(
  simulation: GlobalSimulationResult,
  simConfig: SimulationConfig,
  graphAnalytics: GlobalGraphAnalytics,
  mentionedCountries: CountryProfile[] = [],
  probabilistic?: ProbabilisticSimulationResult
): string {
  const active = hasActiveShock(simConfig);
  const lines = [
    `Global Baseline: Mapped GDP ${formatUsdCompact(TOTAL_WORLD_GDP_USD)}, GDP-weighted stability ${WEIGHTED_WORLD_STABILITY}/100, ${WORLD_ECONOMY_DATA.countries.length} countries mapped.`,
    `Supply Graph: ${graphAnalytics.nodeCount} nodes, ${graphAnalytics.edgeCount} weighted edges.`,
    `Top Chokepoint Bottlenecks (Betweenness): ${graphAnalytics.topChokepoints
      .slice(0, 4)
      .map(
        (cp) =>
          `#${cp.betweennessRank} ${cp.shortName} (score ${cp.betweennessScore}/100, $${cp.minCutBillionUsd}B/yr min-cut)`
      )
      .join('; ')}.`,
    `Top Hidden-Leverage Hubs (Network rank vs GDP rank): ${graphAnalytics.hiddenLeverageHubs
      .slice(0, 4)
      .map((h) => `${h.label} (+${h.leverageDelta ?? 0} ranks, PageRank #${h.pageRankRank})`)
      .join('; ')}.`,
  ];

  if (active) {
    const bench = compareToHistoricalBenchmark(
      simulation.worldGdpDeltaPct,
      simulation.globalInflationSpikePct
    );
    lines.push(
      `Active Scenario (${simConfig.durationMonths} months): World GDP ${formatPct(simulation.worldGdpDeltaPct, 2, true)} (${simulation.worldGdpLossBillionUsd > 0 ? `-$${Math.round(simulation.worldGdpLossBillionUsd)}B` : `+$${Math.round(Math.abs(simulation.worldGdpLossBillionUsd))}B`}), Global CPI ${simulation.globalInflationSpikePct > 0 ? '+' : ''}${simulation.globalInflationSpikePct.toFixed(1)} pp, Trade at Risk $${Math.round(simulation.globalTradeAtRiskBillionUsd)}B, Severe Stress Nations: ${simulation.countriesInSevereStress}, Booming Nations: ${simulation.countriesBooming}.`
    );
    lines.push(`Historical Yardstick: ${bench.summary}`);
    if (probabilistic && probabilistic.iterations > 0) {
      lines.push(
        `Monte Carlo Global Ensemble (${probabilistic.iterations} runs, ${probabilistic.uncertaintyRegime} tails${probabilistic.isLivePriorMode ? ', driven by Live Polymarket Odds' : ''}): World GDP P10..P90 ${formatPct(probabilistic.worldGdp.p10, 2, true)} to ${formatPct(probabilistic.worldGdp.p90, 2, true)} (median ${formatPct(probabilistic.worldGdp.p50, 2, true)}, worst-10% CVaR ${formatPct(probabilistic.worldGdp.cvar10, 2, true)}); Global CPI P10..P90 ${probabilistic.worldInflation.p10 > 0 ? '+' : ''}${probabilistic.worldInflation.p10.toFixed(1)} to ${probabilistic.worldInflation.p90 > 0 ? '+' : ''}${probabilistic.worldInflation.p90.toFixed(1)} pp.`
      );
      lines.push(
        `Regime Probabilities: Global recession (<= -1% GDP) ${probabilistic.probGlobalRecession}%, Stagflation ${probabilistic.probGlobalStagflation}%, Net Expansion ${probabilistic.probGlobalExpansion}%. Epistemic tier: ${probabilistic.epistemicTier}.`
      );
      if (probabilistic.uncertaintyDrivers.length > 0) {
        lines.push(
          `Top Global Variance Drivers: ${probabilistic.uncertaintyDrivers
            .slice(0, 3)
            .map((d) => `${d.label} (${d.sharePct}%)`)
            .join(', ')}.`
        );
      }
      if (probabilistic.reflexiveEvents.length > 0) {
        lines.push(
          `Reflexive Policy Triggers: ${probabilistic.reflexiveEvents
            .map((e) => `${e.label} (${e.triggerRatePct}% of runs)`)
            .join('; ')}.`
        );
      }
    }
    if (simulation.sectorGlobalImpacts.length > 0) {
      lines.push(
        `Global Sector Shifts: ${simulation.sectorGlobalImpacts
          .map((s) => `${s.sector} ${formatPct(s.deltaPct, 1, true)}`)
          .join(', ')}.`
      );
    }
    const worst = simulation.mostAffectedCountries
      .slice(0, 5)
      .map((c) => `${COUNTRY_BY_ISO3.get(c.iso3)?.name ?? c.iso3} (${formatPct(c.gdpDeltaPct, 1, true)})`)
      .join(', ');
    if (worst) lines.push(`Hardest-hit nations: ${worst}.`);
    const winners = simulation.topGainingCountries
      .slice(0, 4)
      .map((c) => `${COUNTRY_BY_ISO3.get(c.iso3)?.name ?? c.iso3} (${formatPct(c.gdpDeltaPct, 1, true)})`)
      .join(', ');
    if (winners) lines.push(`Top gaining nations: ${winners}.`);
    if (simulation.activeSynergies.length > 0) {
      lines.push(`Active compound synergies: ${simulation.activeSynergies.join(' | ')}.`);
    }
  }

  for (const c of mentionedCountries) {
    lines.push(`Mentioned country -> ${summarizeCountryCompact(c, simulation.countryImpacts[c.iso3], active)}`);
  }

  return lines.join('\n');
}

export function buildDeterministicGlobalBrief(
  simulation: GlobalSimulationResult,
  simConfig: SimulationConfig,
  graphAnalytics: GlobalGraphAnalytics,
  lens: ExplainerLens,
  probabilistic?: ProbabilisticSimulationResult
): { headline: string; paragraphs: string[] } {
  const active = hasActiveShock(simConfig);
  const topCp = graphAnalytics.topChokepoints[0];
  const topHub = graphAnalytics.hiddenLeverageHubs[0];
  const hasMc = Boolean(active && probabilistic && probabilistic.iterations > 0);

  if (!active) {
    if (lens === 'socioeconomic') {
      return {
        headline: 'Global household & cost-of-living baseline',
        paragraphs: [
          `Across ${WORLD_ECONOMY_DATA.countries.length} mapped economies (${formatUsdCompact(TOTAL_WORLD_GDP_USD)} GDP), everyday living costs are most sensitive to imported energy and grain flowing through narrow maritime corridors.`,
          `Baseline weighted stability is ${WEIGHTED_WORLD_STABILITY}/100—emerging food and fuel importers carry the thinnest household buffers when freight or commodity prices spike.`,
        ],
      };
    }
    if (lens === 'political') {
      return {
        headline: 'Where global economic leverage concentrates',
        paragraphs: [
          topCp
            ? `In MERIDIAN's supply-chain graph, ${topCp.name} is the #1 global bottleneck (${topCp.betweennessScore}/100 betweenness, ${topCp.minCutBillionUsd > 0 ? `$${topCp.minCutBillionUsd}B/yr min-cut exposure` : `${topCp.totalTransitingCorridors} strategic corridors`}) where disruptions carry outsized geopolitical weight.`
            : `Global economic leverage concentrates in maritime chokepoints and specialized refining hubs.`,
          topHub
            ? `Hidden-leverage hubs like ${topHub.label} (Systemic PageRank #${topHub.pageRankRank}, +${topHub.leverageDelta ?? 0} ranks above GDP weight) punch far above their domestic size in trade diplomacy.`
            : `Select any preset or Lab shift to test how leverage shifts under stress.`,
        ],
      };
    }
    return {
      headline: 'How the global economy hangs together',
      paragraphs: [
        `MERIDIAN tracks ${formatUsdCompact(TOTAL_WORLD_GDP_USD)} in global GDP across ${graphAnalytics.nodeCount} economic, chokepoint, and resource nodes linked by ${graphAnalytics.edgeCount} weighted supply edges.`,
        topCp
          ? `Baseline global stability sits at ${WEIGHTED_WORLD_STABILITY}/100, with ${topCp.shortName} standing out as the #1 structural bottleneck (${topCp.minCutBillionUsd > 0 ? `$${topCp.minCutBillionUsd}B/yr single-point exposure` : `${topCp.totalTransitingCorridors} strategic corridors · ${topCp.betweennessScore}/100 betweenness`}).`
          : `Baseline global stability sits at ${WEIGHTED_WORLD_STABILITY}/100. Run a shock or paradigm shift to trace global spillovers.`,
      ],
    };
  }

  const bench = compareToHistoricalBenchmark(
    simulation.worldGdpDeltaPct,
    simulation.globalInflationSpikePct
  );
  const worst = simulation.mostAffectedCountries[0];
  const best = simulation.topGainingCountries[0];
  const worstName = worst ? COUNTRY_BY_ISO3.get(worst.iso3)?.name ?? worst.iso3 : null;
  const bestName = best ? COUNTRY_BY_ISO3.get(best.iso3)?.name ?? best.iso3 : null;
  const sortedSectors = [...simulation.sectorGlobalImpacts].sort((a, b) => a.deltaPct - b.deltaPct);
  const worstSector = sortedSectors[0];
  const bestSector = sortedSectors[sortedSectors.length - 1];

  if (lens === 'socioeconomic') {
    const cpi = simulation.globalInflationSpikePct;
    const priceDesc =
      cpi >= 1.5
        ? `Global consumer inflation climbs by +${cpi.toFixed(1)} pp, pushing up fuel, freight, and grocery bills while keeping central-bank borrowing rates elevated.`
        : cpi <= -0.6
          ? `Global inflation cools by ${cpi.toFixed(1)} pp, delivering broad cost-of-living relief as cheaper energy, tech, or logistics lower household bills.`
          : `Global price pressure shifts modestly (${cpi > 0 ? '+' : ''}${cpi.toFixed(1)} pp CPI), concentrating pain in directly exposed import markets.`;
    const stagLine =
      hasMc && probabilistic && probabilistic.probGlobalStagflation >= 15
        ? ` Monte Carlo runs flag a ${probabilistic.probGlobalStagflation}% probability of global stagflation.`
        : '';
    const sectorDesc =
      worstSector && bestSector
        ? `Across industries, ${worstSector.sector} takes the heaviest job/output hit (${formatPct(worstSector.deltaPct, 1, true)}) while ${bestSector.sector} leads (${formatPct(bestSector.deltaPct, 1, true)}).`
        : `${simulation.countriesInSevereStress} economies enter severe macro stress over the ${simConfig.durationMonths}-month horizon.`;
    return {
      headline: 'Global cost of living & industry jobs under this scenario',
      paragraphs: [`${priceDesc}${stagLine}`, sectorDesc],
    };
  }

  if (lens === 'political') {
    const tradeRisk = Math.round(simulation.globalTradeAtRiskBillionUsd);
    const synLine =
      simulation.activeSynergies.length > 0
        ? ` Compounding interaction: ${simulation.activeSynergies[0]}.`
        : '';
    const refEvent = hasMc ? probabilistic?.reflexiveEvents[0] : null;
    const refLine = refEvent
      ? ` Reflexive policy risk: ${refEvent.label.toLowerCase()} triggers in ${refEvent.triggerRatePct}% of runs.`
      : '';
    return {
      headline: 'Geopolitical winners, losers & supply leverage',
      paragraphs: [
        `Roughly $${tradeRisk}B in annual trade flows are disrupted, putting ${simulation.countriesInSevereStress} nations under severe stress while ${simulation.countriesBooming} economies gain output.${synLine}${refLine}`,
        `${worstName ? `${worstName} (${formatPct(worst.gdpDeltaPct, 1, true)}) faces acute fiscal and diplomatic pressure` : 'Import-reliant economies face acute strain'}${bestName ? `, whereas ${bestName} (${formatPct(best.gdpDeltaPct, 1, true)}) gains relative strategic leverage.` : '.'}`,
      ],
    };
  }

  const mcRangeNote =
    hasMc && probabilistic
      ? ` Across ${probabilistic.iterations} Monte Carlo paths, the 80% range runs ${formatPct(probabilistic.worldGdp.p10, 2, true)} to ${formatPct(probabilistic.worldGdp.p90, 2, true)} (worst-10% tail ${formatPct(probabilistic.worldGdp.cvar10, 2, true)}).`
      : '';

  return {
    headline: 'Why the world economy shifts under this scenario',
    paragraphs: [
      `Over ${simConfig.durationMonths} months, world GDP shifts ${formatPct(simulation.worldGdpDeltaPct, 2, true)} with global inflation at ${simulation.globalInflationSpikePct > 0 ? '+' : ''}${simulation.globalInflationSpikePct.toFixed(1)} pp.${mcRangeNote} ${bench.summary}`,
      `${worstName ? `Hardest hit: ${worstName} (${formatPct(worst.gdpDeltaPct, 1, true)})` : ''}${worstName && bestName ? ' · ' : ''}${bestName ? `Top gainer: ${bestName} (${formatPct(best.gdpDeltaPct, 1, true)})` : ''}.${simulation.activeSynergies.length > 0 ? ` Synergy: ${simulation.activeSynergies[0]}.` : ''}`,
    ],
  };
}

export function getGlobalSuggestedQuestions(
  active: boolean,
  simulation: GlobalSimulationResult
): string[] {
  if (active) {
    const worst = simulation.mostAffectedCountries[0];
    const worstName = worst ? COUNTRY_BY_ISO3.get(worst.iso3)?.name : null;
    const comparePrompt =
      worstName && worstName !== 'United States'
        ? `Why does this hit ${worstName} harder than the US?`
        : 'Compare the US and China under this scenario';
    return [
      'What is the worst-case tail risk and what drives uncertainty?',
      comparePrompt,
      'How big is this compared to 1973, 2008, or 2020?',
    ];
  }
  return [
    'Which chokepoint is the biggest single point of failure?',
    'Compare the US and China’s economic resilience',
    'Which smaller nations have hidden global leverage?',
  ];
}

function buildDeterministicGlobalAnswer(params: {
  question: string;
  simulation: GlobalSimulationResult;
  simConfig: SimulationConfig;
  graphAnalytics: GlobalGraphAnalytics;
  lens: ExplainerLens;
  probabilistic?: ProbabilisticSimulationResult;
}): string {
  const { question, simulation, simConfig, graphAnalytics, probabilistic } = params;
  const q = question.toLowerCase();
  const active = hasActiveShock(simConfig);

  // 1. Two-country comparison from Global Overview
  const mentioned = findMentionedCountries(question, WORLD_ECONOMY_DATA.countries);
  if (mentioned.length >= 2) {
    return buildCountryComparisonAnswer(
      mentioned[0],
      mentioned[1],
      simConfig,
      simulation,
      graphAnalytics
    );
  }
  if (mentioned.length === 1) {
    const target = mentioned[0];
    return buildDeterministicCountryAnswer({
      question,
      country: target,
      impact: simulation.countryImpacts[target.iso3],
      simConfig,
      lens: params.lens,
      context: {
        simulation,
        probabilistic,
        graphAnalytics,
        graphScore: graphAnalytics.nodeScores[countryNodeId(target.iso3)],
      },
    });
  }

  // 1B. Probabilistic tail risk, Monte Carlo uncertainty & reflexive feedback
  if (/uncertain|confiden|monte carlo|tail|worst|cvar|p10|p90|probab|range|spread|odds|reflexiv|stagflat|recession/.test(q)) {
    if (active && probabilistic && probabilistic.iterations > 0) {
      const topDriver = probabilistic.uncertaintyDrivers[0];
      const topRef = probabilistic.reflexiveEvents[0];
      return [
        `Across ${probabilistic.iterations} Monte Carlo paths (${probabilistic.uncertaintyRegime} tails), world GDP spans ${formatPct(probabilistic.worldGdp.p10, 2, true)} to ${formatPct(probabilistic.worldGdp.p90, 2, true)} (median ${formatPct(probabilistic.worldGdp.p50, 2, true)}), with a worst-10% tail (CVaR) of ${formatPct(probabilistic.worldGdp.cvar10, 2, true)}.`,
        `Global recession odds sit at ${probabilistic.probGlobalRecession}% and stagflation odds at ${probabilistic.probGlobalStagflation}%.`,
        `${topDriver ? `The #1 uncertainty driver is ${topDriver.label.toLowerCase()} (${topDriver.sharePct}% of variance)` : probabilistic.epistemicHorizonNote}${topRef ? `, while ${topRef.label.toLowerCase()} activates in ${topRef.triggerRatePct}% of runs.` : '.'}`,
      ].join(' ');
    }
    return `Activate any scenario or click "Run Live Odds Monte Carlo" inside Live Market Odds to sample P10–P90 intervals, worst-10% tail risk (CVaR), and reflexive policy feedback across all 214 economies.`;
  }

  // 2. Historical comparison
  if (/history|historical|1973|2008|2020|2022|covid|embargo|precedent|how big|scale/.test(q)) {
    if (!active) {
      return `No simulation is active yet—the world map is displaying live baseline data (${formatUsdCompact(TOTAL_WORLD_GDP_USD)} GDP, ${WEIGHTED_WORLD_STABILITY}/100 weighted stability). Select a scenario preset or Frontier Lab shift to compare its scale directly against 1973, 2008, 2020, and 2022.`;
    }
    const bench = compareToHistoricalBenchmark(
      simulation.worldGdpDeltaPct,
      simulation.globalInflationSpikePct
    );
    return `${bench.summary} Today's active scenario models ${formatPct(simulation.worldGdpDeltaPct, 2, true)} world GDP and ${simulation.globalInflationSpikePct > 0 ? '+' : ''}${simulation.globalInflationSpikePct.toFixed(1)} pp global CPI, compared to ${bench.closest.name} (${bench.closest.year}: ${bench.closest.worldGdpDeltaPct > 0 ? '+' : ''}${bench.closest.worldGdpDeltaPct}% GDP, ${bench.closest.globalCpiShiftPp > 0 ? '+' : ''}${bench.closest.globalCpiShiftPp} pp CPI).`;
  }

  // 3. Chokepoints, graph bottlenecks & hidden-leverage hubs
  if (/chokepoint|bottleneck|min-cut|failure|hub|leverage|smaller|graph|corridor|route/.test(q)) {
    if (/smaller|hidden|leverage|hub|pagerank/.test(q)) {
      const hubs = graphAnalytics.hiddenLeverageHubs
        .slice(0, 4)
        .map((h) => `${h.label} (PageRank #${h.pageRankRank}, +${h.leverageDelta ?? 0} ranks vs GDP)`)
        .join(', ');
      return `MERIDIAN's weighted PageRank flags smaller economies whose chokepoint or critical-material links give them far more systemic leverage than GDP alone suggests: ${hubs}. Disrupting these nodes sends multi-hop ripples across much larger industrial buyers.`;
    }
    const top = graphAnalytics.topChokepoints.slice(0, 3);
    const list = top
      .map(
        (cp) =>
          `#${cp.betweennessRank} ${cp.name} (${cp.betweennessScore}/100 betweenness, ${cp.minCutBillionUsd > 0 ? `$${cp.minCutBillionUsd}B/yr min-cut across ${cp.singlePointCorridorCount} single-point corridors` : `${cp.totalTransitingCorridors} strategic corridors`})`
      )
      .join('; ');
    return `By weighted betweenness centrality across ${graphAnalytics.edgeCount} trade links, the biggest global bottlenecks are: ${list}.`;
  }

  // 4. Sectors, industries & household cost of living
  if (/sector|industr|grocer|food|fuel|job|worker|household|cost|bill|inflat|price/.test(q)) {
    if (!active) {
      return `At baseline, global inflation and household bills are most vulnerable to energy and grain shocks because top shipping lanes carry over 20% of global oil and LNG. Run any scenario to see exact industry-by-industry GDP shifts and household cost pressure.`;
    }
    const sorted = [...simulation.sectorGlobalImpacts].sort((a, b) => a.deltaPct - b.deltaPct);
    const sectorSummary = sorted
      .map((s) => `${s.sector} (${formatPct(s.deltaPct, 1, true)})`)
      .join(', ');
    return `Globally, consumer inflation moves ${simulation.globalInflationSpikePct > 0 ? '+' : ''}${simulation.globalInflationSpikePct.toFixed(1)} pp over ${simConfig.durationMonths} months, directly hitting fuel, freight, and grocery budgets. Sector breakdown from hardest hit to strongest: ${sectorSummary}.`;
  }

  // 5. Winners vs. losers, synergies, geopolitics
  if (active) {
    const losers = simulation.mostAffectedCountries
      .slice(0, 3)
      .map((c) => `${COUNTRY_BY_ISO3.get(c.iso3)?.name ?? c.iso3} (${formatPct(c.gdpDeltaPct, 1, true)})`)
      .join(', ');
    const winners = simulation.topGainingCountries
      .slice(0, 3)
      .map((c) => `${COUNTRY_BY_ISO3.get(c.iso3)?.name ?? c.iso3} (${formatPct(c.gdpDeltaPct, 1, true)})`)
      .join(', ');
    const syn =
      simulation.activeSynergies.length > 0
        ? ` Active synergies: ${simulation.activeSynergies.join('; ')}.`
        : '';
    return `World GDP shifts ${formatPct(simulation.worldGdpDeltaPct, 2, true)} with $${Math.round(simulation.globalTradeAtRiskBillionUsd)}B of trade at risk. Hardest hit: ${losers || 'none'}.${winners ? ` Biggest gainers: ${winners}.` : ''}${syn}`;
  }

  return `Global mapped GDP stands at ${formatUsdCompact(TOTAL_WORLD_GDP_USD)} with ${WEIGHTED_WORLD_STABILITY}/100 weighted stability. Ask to compare any two countries (e.g. "Compare Japan and Germany"), ask about graph bottlenecks, or activate a scenario in the dock to explore live spillovers.`;
}

export async function answerGlobalQuestion(params: {
  question: string;
  simulation: GlobalSimulationResult;
  simConfig: SimulationConfig;
  graphAnalytics: GlobalGraphAnalytics;
  lens: ExplainerLens;
  probabilistic?: ProbabilisticSimulationResult;
  allowDownload?: boolean;
  skipBrowserAi?: boolean;
  onDownloadProgress?: (pct: number) => void;
  onStreamChunk?: (partialText: string) => void;
  signal?: AbortSignal;
}): Promise<{ text: string; engine: 'browser_ai' | 'deterministic' }> {
  const {
    question,
    simulation,
    simConfig,
    graphAnalytics,
    lens,
    probabilistic,
    allowDownload = false,
    skipBrowserAi = false,
    onDownloadProgress,
    onStreamChunk,
    signal,
  } = params;

  const mentioned = findMentionedCountries(question, WORLD_ECONOMY_DATA.countries);
  const factPacket = buildGlobalFactPacket(
    simulation,
    simConfig,
    graphAnalytics,
    mentioned,
    probabilistic
  );
  const lensGuide =
    lens === 'socioeconomic'
      ? 'Focus on everyday household bills, inflation, borrowing rates, and industry jobs worldwide.'
      : lens === 'political'
        ? 'Focus on geopolitical leverage, trade chokepoints, winners vs. losers, and policy realignments.'
        : 'Use plain, jargon-free English accessible to a non-economist.';

  const systemPrompt = [
    'You are a concise, neutral global macro & probabilistic-risk analyst embedded inside MERIDIAN, a world economic atlas.',
    'Answer in 3 to 4 crisp sentences using ONLY the verified facts below. When Monte Carlo P10–P90 intervals, CVaR tail risk, or reflexive policy triggers are present, communicate ranges honestly instead of false point certainty. Never invent statistics, dates, or events.',
    lensGuide,
    '',
    'VERIFIED LIVE GLOBAL DATA:',
    factPacket,
  ].join('\n');

  const aiText = await runBrowserLanguageModel({
    question,
    systemPrompt,
    allowDownload,
    skipBrowserAi,
    onDownloadProgress,
    onStreamChunk,
    signal,
  });

  if (aiText) {
    return { text: aiText, engine: 'browser_ai' };
  }

  const text = buildDeterministicGlobalAnswer({
    question,
    simulation,
    simConfig,
    graphAnalytics,
    lens,
    probabilistic,
  });
  onStreamChunk?.(text);
  return { text, engine: 'deterministic' };
}
