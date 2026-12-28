import type {
  CountryProfile,
  CountrySimulationImpact,
  SimulationConfig,
} from '../types/economy';
import { hasActiveShock } from '../engine/simulator';
import { formatPct, formatUsdCompact, sectorDisplayName, stabilityLabel } from '../utils/format';

export type ExplainerLens = 'plain' | 'socioeconomic' | 'political';

export type BrowserAiAvailability =
  | 'available'
  | 'downloadable'
  | 'downloading'
  | 'unavailable';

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

export async function detectBrowserAi(): Promise<BrowserAiAvailability> {
  const lm = getLanguageModelApi();
  if (!lm) return 'unavailable';
  try {
    const status = await lm.availability();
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

/**
 * Compact, strictly grounded fact packet serialized for the on-device SLM so it
 * can only explain cause-and-effect from real World Bank/IMF/simulation numbers.
 */
export function buildCountryFactPacket(
  country: CountryProfile,
  impact: CountrySimulationImpact | undefined,
  simConfig: SimulationConfig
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

  if (active && impact) {
    lines.push(
      `Active Simulation (${simConfig.durationMonths} months): GDP shift ${formatPct(impact.gdpDeltaPct, 2, true)}, CPI shift ${impact.inflationDeltaPct > 0 ? '+' : ''}${impact.inflationDeltaPct.toFixed(1)} percentage points, Stability shift ${impact.stabilityDelta > 0 ? '+' : ''}${impact.stabilityDelta} pts, Stress tier: ${impact.stressLevel}.`
    );
    if (impact.transmissionChannels.length > 0) {
      const topDrivers = impact.transmissionChannels
        .slice(0, 4)
        .map((ch) => `${ch.label} (${formatPct(ch.contributionPct, 1, true)})`)
        .join('; ');
      lines.push(`Primary causal drivers: ${topDrivers}.`);
    }
  }

  return lines.join('\n');
}

/**
 * Deterministic, zero-hallucination explainer that works instantaneously in 100% of browsers
 * (Firefox, Safari, mobile, and desktop) even without an on-device LLM.
 */
export function buildDeterministicExplanation(
  country: CountryProfile,
  impact: CountrySimulationImpact | undefined,
  simConfig: SimulationConfig,
  lens: ExplainerLens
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

      return {
        headline: `How ${country.name}'s economy stays afloat`,
        paragraphs: [
          `${country.name} (${formatUsdCompact(m.gdpUsd)} GDP) ${backbone}. Its top export pillars are ${country.keyExportsSummary.slice(0, 2).join(' and ').toLowerCase()}, while it relies on global trade for ${country.keyImportsSummary.slice(0, 2).join(' and ').toLowerCase()}.`,
          `${bufferLine} Overall baseline stability sits at ${score}/100 (${stabilityLabel(score).label}).`,
        ],
      };
    }

    const direction =
      gdpDelta >= 1.5
        ? `gains roughly ${formatPct(gdpDelta, 1, true)} in economic output`
        : gdpDelta <= -1.5
          ? `contracts by roughly ${formatPct(gdpDelta, 1, true)}`
          : `sees a modest shift (${formatPct(gdpDelta, 1, true)} GDP)`;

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
        `Over ${simConfig.durationMonths} months, ${country.name} ${direction}. ${driverLine}`,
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
      paragraphs: [groceryPressure, jobLine],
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
  if (active) {
    return [
      `How does this hit everyday grocery & utility bills in ${country.name}?`,
      `What political or election risks could this trigger in ${country.name}?`,
      `Who has leverage over ${country.name} right now, and how could it adapt?`,
    ];
  }
  return [
    `What could break ${country.name}'s economy fastest?`,
    `How does ${country.name}'s industry mix affect regular workers?`,
    `Why do global chokepoints matter for ${country.name}'s politics?`,
  ];
}

/**
 * Answers a user question using Chrome/Edge built-in on-device `LanguageModel` when available,
 * streaming chunks live. Falls back cleanly to a strictly grounded deterministic answer on
 * Firefox, Safari, mobile, or if the local model is not yet downloaded.
 */
export async function answerCountryQuestion(params: {
  question: string;
  country: CountryProfile;
  impact: CountrySimulationImpact | undefined;
  simConfig: SimulationConfig;
  lens: ExplainerLens;
  allowDownload?: boolean;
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
    allowDownload = false,
    onDownloadProgress,
    onStreamChunk,
    signal,
  } = params;

  const lm = getLanguageModelApi();
  if (lm) {
    try {
      const availability = await lm.availability();
      if (availability === 'available' || (allowDownload && availability === 'downloadable')) {
        const factPacket = buildCountryFactPacket(country, impact, simConfig);
        const lensGuide =
          lens === 'socioeconomic'
            ? 'Focus on everyday household living standards: groceries, rent, energy bills, wages, and jobs.'
            : lens === 'political'
              ? 'Focus on political science: fiscal capacity, voter/regime pressure, sanctions leverage, and geopolitical alliances.'
              : 'Use plain, jargon-free English accessible to a non-economist.';

        const session = await lm.create({
          signal,
          expectedInputs: [{ type: 'text', languages: ['en'] }],
          expectedOutputs: [{ type: 'text', languages: ['en'] }],
          initialPrompts: [
            {
              role: 'system',
              content: [
                'You are a concise, neutral political-economy explainer embedded inside a world economic atlas.',
                'Answer in 3 to 4 short sentences using ONLY the verified facts below. Never invent statistics, dates, or events.',
                lensGuide,
                '',
                'VERIFIED LIVE DATA:',
                factPacket,
              ].join('\n'),
            },
          ],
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

        try {
          if (session.promptStreaming && onStreamChunk) {
            let full = '';
            for await (const chunk of session.promptStreaming(question, { signal })) {
              // Chrome Prompt API streaming may emit deltas or cumulative text depending on build
              full = chunk.startsWith(full) && full.length > 0 ? chunk : full + chunk;
              onStreamChunk(full);
            }
            if (full.trim().length > 0) {
              return { text: full.trim(), engine: 'browser_ai' };
            }
          }
          const result = await session.prompt(question, { signal });
          if (result && result.trim().length > 0) {
            return { text: result.trim(), engine: 'browser_ai' };
          }
        } finally {
          session.destroy?.();
        }
      }
    } catch {
      // Gracefully fall back to deterministic grounded answer below
    }
  }

  // Deterministic grounded fallback (100% browser coverage, instant, zero hallucination)
  const q = question.toLowerCase();
  const asksPolitics = /politic|elect|regime|leverage|sanction|war|stabil|govern/.test(q);
  const asksHouseholds = /grocer|food|job|worker|bill|household|rent|wage|price|inflat/.test(q);

  let text: string;
  if (asksPolitics && asksHouseholds) {
    const h = buildDeterministicExplanation(country, impact, simConfig, 'socioeconomic');
    const p = buildDeterministicExplanation(country, impact, simConfig, 'political');
    text = `${h.paragraphs[0]} ${p.paragraphs[1]}`;
  } else {
    const pickedLens: ExplainerLens = asksPolitics
      ? 'political'
      : asksHouseholds
        ? 'socioeconomic'
        : lens;
    const det = buildDeterministicExplanation(country, impact, simConfig, pickedLens);
    text = det.paragraphs.join(' ');
  }
  onStreamChunk?.(text);
  return { text, engine: 'deterministic' };
}
