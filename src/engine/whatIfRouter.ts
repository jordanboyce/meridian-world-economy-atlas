import { SCENARIO_PRESETS } from '../data/reference/scenarios';
import { TECH_SHIFTS } from '../data/reference/techShifts';
import type {
  CountryProfile,
  CountryShockOverride,
  CustomEventProfile,
  CustomEventRule,
  CustomEventSector,
  SavedCustomScenario,
  ScenarioPreset,
  SimulationConfig,
  WhatIfCatalogKind,
  WhatIfCatalogMatch,
  WhatIfResolution,
  WorldEconomyDataset,
} from '../types/economy';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'what', 'if', 'suppose', 'imagine', 'would', 'could', 'should', 'will',
  'happen', 'happens', 'happened', 'to', 'of', 'in', 'on', 'for', 'by', 'with', 'from', 'at',
  'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'it', 'its', 'this', 'that', 'these',
  'those', 'or', 'and', 'but', 'into', 'over', 'about', 'after', 'before', 'during', 'through',
  'how', 'does', 'do', 'did', 'economy', 'economic', 'global', 'world', 'countries', 'country',
  'nations', 'nation', 'trigger', 'triggers', 'cause', 'causes', 'create', 'creates', 'next',
]);

/** Curated domain synonyms expanding everyday user phrasing onto MERIDIAN's catalog vocabulary. */
const DOMAIN_SYNONYMS: Record<string, string[]> = {
  nuke: ['nuclear', 'smr', 'fission', 'reactor', 'uranium'],
  nukes: ['nuclear', 'smr', 'fission', 'reactor', 'uranium'],
  nuclear: ['smr', 'fission', 'reactor', 'uranium', 'baseload'],
  reactor: ['nuclear', 'smr', 'fission'],
  reactors: ['nuclear', 'smr', 'fission'],
  fusion: ['tokamak', 'baseload', 'energy', 'clean', 'power'],
  solar: ['storage', 'battery', 'batteries', 'renewable', 'grid'],
  battery: ['storage', 'lithium', 'cobalt', 'solidstate', 'solar'],
  batteries: ['storage', 'lithium', 'cobalt', 'solidstate', 'solar'],
  blackout: ['grid', 'overload', 'power', 'electricity', 'outage'],
  outage: ['grid', 'overload', 'power', 'electricity'],
  electricity: ['grid', 'power', 'energy'],
  chip: ['semiconductor', 'semiconductors', 'tsmc', 'foundry', 'wafer'],
  chips: ['semiconductor', 'semiconductors', 'tsmc', 'foundry', 'wafer'],
  tsmc: ['taiwan', 'semiconductor', 'semiconductors', 'foundry'],
  semiconductor: ['chips', 'foundry', 'taiwan', 'lithography'],
  semiconductors: ['chips', 'foundry', 'taiwan', 'lithography'],
  oil: ['crude', 'petroleum', 'hormuz', 'opec', 'fuel', 'energy'],
  petroleum: ['crude', 'oil', 'fuel'],
  gas: ['lng', 'natural', 'pipeline', 'fuel'],
  lng: ['natural', 'gas', 'qatar', 'hormuz'],
  hormuz: ['persian', 'gulf', 'oil', 'lng', 'tanker', 'iran'],
  suez: ['red', 'sea', 'houthi', 'canal', 'shipping'],
  houthi: ['suez', 'red', 'sea', 'shipping'],
  panama: ['canal', 'drought', 'shipping'],
  malacca: ['singapore', 'shipping', 'asia', 'strait'],
  bosporus: ['black', 'sea', 'grain', 'wheat', 'ukraine'],
  cuba: ['havana', 'caribbean', 'florida', 'blockade'],
  havana: ['cuba', 'caribbean', 'florida'],
  grain: ['wheat', 'food', 'cereal', 'staple', 'agriculture', 'crop'],
  grains: ['wheat', 'food', 'cereal', 'staple', 'agriculture', 'crop'],
  wheat: ['grain', 'food', 'staple', 'bosporus'],
  food: ['grain', 'agriculture', 'crop', 'fertilizer', 'agritech'],
  famine: ['food', 'grain', 'drought', 'agriculture'],
  drought: ['water', 'desalination', 'crop', 'food', 'panama'],
  water: ['desalination', 'arid', 'drought'],
  fertilizer: ['potash', 'ammonia', 'urea', 'agriculture', 'food'],
  fertilizers: ['potash', 'ammonia', 'urea', 'agriculture', 'food'],
  tariff: ['sanctions', 'trade', 'war', 'embargo'],
  tariffs: ['sanctions', 'trade', 'war', 'embargo'],
  sanction: ['sanctions', 'trade', 'war', 'embargo'],
  sanctions: ['tariff', 'trade', 'war', 'embargo'],
  embargo: ['sanctions', 'blockade', 'export', 'ban'],
  cyber: ['hack', 'black', 'swan', 'algorithmic', 'digital', 'worm'],
  hack: ['cyber', 'black', 'swan', 'subsea'],
  ransomware: ['cyber', 'black', 'swan'],
  cable: ['subsea', 'fiber', 'internet', 'sabotage'],
  cables: ['subsea', 'fiber', 'internet', 'sabotage'],
  satellite: ['orbital', 'leo', 'starlink', 'space', 'broadband'],
  starlink: ['orbital', 'leo', 'space', 'broadband'],
  robot: ['humanoid', 'robotics', 'automation', 'reshoring'],
  robots: ['humanoid', 'robotics', 'automation', 'reshoring'],
  humanoid: ['robotics', 'automation', 'reshoring'],
  layoffs: ['labor', 'displacement', 'automation', 'unemployment'],
  jobs: ['labor', 'displacement', 'automation', 'productivity'],
  pandemic: ['pathogen', 'virus', 'biosecurity', 'pharma', 'border'],
  virus: ['pandemic', 'pathogen', 'biosecurity'],
  plague: ['pandemic', 'pathogen', 'biosecurity'],
  longevity: ['biotech', 'healthspan', 'glp1', 'aging', 'pharma'],
  aging: ['biotech', 'longevity', 'healthspan', 'robotics'],
  glp1: ['biotech', 'longevity', 'healthspan', 'pharma'],
  ozempic: ['biotech', 'longevity', 'healthspan', 'glp1'],
  quantum: ['qday', 'encryption', 'crypto', 'banking'],
  dollar: ['swift', 'settlement', 'cbdc', 'brics', 'petrodollar', 'currency'],
  dedollarization: ['dollar', 'swift', 'settlement', 'brics', 'petrodollar'],
  brics: ['dollar', 'swift', 'settlement', 'cbdc'],
  swift: ['dollar', 'settlement', 'sanctions', 'banking'],
  gold: ['fort', 'knox', 'vault', 'dollar', 'reserve'],
  carbon: ['climate', 'cbam', 'emissions', 'tariff'],
  climate: ['carbon', 'cbam', 'drought', 'weather'],
  ufo: ['uap', 'disclosure', 'alien', 'reverse'],
  alien: ['uap', 'disclosure', 'reverse'],
  aliens: ['uap', 'disclosure', 'reverse'],
  magnet: ['rare', 'earth', 'materials', 'synthetic'],
  magnets: ['rare', 'earth', 'materials', 'synthetic'],
  minerals: ['rare', 'earth', 'copper', 'lithium', 'cobalt'],
  copper: ['minerals', 'grid', 'electrification', 'metals'],
  lithium: ['cobalt', 'battery', 'minerals', 'ev'],
  cobalt: ['lithium', 'battery', 'minerals'],
  pharma: ['medicine', 'drug', 'drugs', 'api', 'biotech', 'health'],
  medicine: ['pharma', 'api', 'drug', 'health'],
};

const COUNTRY_NAME_ALIASES: Record<string, string> = {
  us: 'USA',
  usa: 'USA',
  'united states': 'USA',
  america: 'USA',
  uk: 'GBR',
  britain: 'GBR',
  'united kingdom': 'GBR',
  china: 'CHN',
  taiwan: 'TWN',
  japan: 'JPN',
  germany: 'DEU',
  france: 'FRA',
  italy: 'ITA',
  spain: 'ESP',
  india: 'IND',
  russia: 'RUS',
  ukraine: 'UKR',
  iran: 'IRN',
  israel: 'ISR',
  saudi: 'SAU',
  'saudi arabia': 'SAU',
  uae: 'ARE',
  qatar: 'QAT',
  brazil: 'BRA',
  mexico: 'MEX',
  canada: 'CAN',
  australia: 'AUS',
  'south korea': 'KOR',
  korea: 'KOR',
  vietnam: 'VNM',
  indonesia: 'IDN',
  singapore: 'SGP',
  netherlands: 'NLD',
  poland: 'POL',
  turkey: 'TUR',
  turkiye: 'TUR',
  egypt: 'EGY',
  cuba: 'CUB',
  venezuela: 'VEN',
  argentina: 'ARG',
  chile: 'CHL',
  nigeria: 'NGA',
  'south africa': 'ZAF',
  switzerland: 'CHE',
  norway: 'NOR',
  sweden: 'SWE',
  ireland: 'IRL',
  panama: 'PAN',
  yemen: 'YEM',
};

const REGION_MATCHERS: { region: string; patterns: RegExp[] }[] = [
  {
    region: 'Europe & Central Asia',
    patterns: [/\beurope(?:an)?\b/i, /\beu\b/i, /\beurozone\b/i, /\bcentral asia\b/i],
  },
  {
    region: 'East Asia & Pacific',
    patterns: [/\beast asia\b/i, /\basia[- ]pacific\b/i, /\bindo[- ]pacific\b/i, /\basean\b/i],
  },
  {
    region: 'Middle East & North Africa',
    patterns: [/\bmiddle east\b/i, /\bmena\b/i, /\bpersian gulf\b/i, /\bgulf states?\b/i, /\bnorth africa\b/i],
  },
  {
    region: 'Sub-Saharan Africa',
    patterns: [/\bsub[- ]saharan\b/i, /\bafrica(?:n)?\b/i],
  },
  {
    region: 'Latin America & Caribbean',
    patterns: [/\blatin america\b/i, /\bsouth america\b/i, /\bcaribbean\b/i, /\bcentral america\b/i],
  },
  {
    region: 'North America',
    patterns: [/\bnorth america\b/i, /\busmca\b/i],
  },
  {
    region: 'South Asia',
    patterns: [/\bsouth asia\b/i, /\bindian subcontinent\b/i],
  },
];

const BOOM_CUES =
  /\b(boom|breakthrough|peace|treaty|ceasefire|accord|reopen\w*|lift(?:ed|s|ing)? sanctions|abundance|abundant|cheap(?:er)?|free energy|cure[sd]?|longevity|productivity|surplus|leap|renaissance|alliance|free trade|workweek|4-day|asteroid|mining|discover\w*|commercializ\w*|unlock\w*|revolution|miracle|golden age|harmony)\b/i;

const SHOCK_CUES =
  /\b(blockade|war|warfare|strike[sd]?|airstrike|invad\w*|invasion|attack\w*|ban[sned]*|embargo|sanction\w*|crisis|collapse[sd]?|crash\w*|halt\w*|freeze[sd]?|frozen|shortage|deficit|deplet\w*|sabotag\w*|cyber|hack\w*|blackout|outage|flare|storm|geomagnetic|pandemic|virus|pathogen|plague|drought|famine|ash|volcan\w*|supervolcano|earthquake|tsunami|tariff\w*|cut ?off|clos(?:e[sd]?|ure|ing)|mine[sd]?|sever\w*|recession|default|displacement|cliff|overload|crunch|knock(?:s|ed|ing)? out|fry|fries|fried|destroy\w*|bankrupt\w*|hyperinflation|coup)\b/i;

type SparseVector = Map<string, number>;

interface IndexedCatalogItem {
  id: string;
  kind: WhatIfCatalogKind;
  label: string;
  tagline: string;
  polarity: 'boom' | 'shock' | 'mixed';
  hubsIso3: Set<string>;
  vector: SparseVector;
  rawTextLower: string;
  preset?: ScenarioPreset;
  saved?: SavedCustomScenario;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lightStem(word: string): string {
  if (word.length <= 4) return word;
  if (word.endsWith('ies') && word.length > 5) return `${word.slice(0, -3)}y`;
  if (word.endsWith('ing') && word.length > 6) return word.slice(0, -3);
  if (word.endsWith('ed') && word.length > 5) return word.slice(0, -2);
  if (word.endsWith('es') && word.length > 5) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 4) return word.slice(0, -1);
  return word;
}

function tokenizeNormalized(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9-]+/g, ' ')
    .trim();
  if (!cleaned) return [];

  const raw = cleaned.split(/\s+/);
  const tokens: string[] = [];
  for (const w of raw) {
    const flat = w.replace(/-/g, '');
    if (flat.length < 2 || STOP_WORDS.has(flat)) continue;
    tokens.push(flat);
    const stemmed = lightStem(flat);
    if (stemmed !== flat && !STOP_WORDS.has(stemmed)) {
      tokens.push(stemmed);
    }
  }
  return tokens;
}

function extractTermCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (key: string, weight: number) => {
    counts.set(key, (counts.get(key) ?? 0) + weight);
  };

  const tokens = tokenizeNormalized(text);
  const uniqueBase = new Set<string>();

  for (const tok of tokens) {
    add(`w:${tok}`, 1.0);
    uniqueBase.add(tok);
    const syns = DOMAIN_SYNONYMS[tok];
    if (syns) {
      for (const s of syns) {
        add(`w:${s}`, 0.72);
      }
    }
  }

  // Word bigrams for crisp phrase precision (e.g. "taiwan strait", "solar flare", "trade war")
  const rawWords = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  for (let i = 0; i < rawWords.length - 1; i++) {
    add(`bi:${lightStem(rawWords[i])}_${lightStem(rawWords[i + 1])}`, 1.35);
  }

  // Character trigrams on core tokens for typo & morphological resilience
  for (const tok of uniqueBase) {
    if (tok.length < 4) continue;
    const padded = `^${tok}$`;
    for (let i = 0; i <= padded.length - 3; i++) {
      add(`c3:${padded.slice(i, i + 3)}`, 0.22);
    }
  }

  return counts;
}

function normalizeVector(vec: SparseVector): SparseVector {
  let normSq = 0;
  for (const v of vec.values()) normSq += v * v;
  const norm = Math.sqrt(normSq);
  if (norm <= 1e-12) return vec;
  const out: SparseVector = new Map();
  for (const [k, v] of vec.entries()) {
    out.set(k, v / norm);
  }
  return out;
}

/** Exact cosine similarity between two L2-normalized sparse vectors in [0, 1]. */
export function cosineSimilarity(a: SparseVector, b: SparseVector): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [k, v] of small.entries()) {
    const lv = large.get(k);
    if (lv !== undefined) dot += v * lv;
  }
  return clamp(dot, 0, 1);
}

interface CatalogIndex {
  items: IndexedCatalogItem[];
  idf: Map<string, number>;
}

function buildCatalogIndex(
  dataset: WorldEconomyDataset,
  savedScenarios: SavedCustomScenario[] = []
): CatalogIndex {
  const rawDocs: {
    id: string;
    kind: WhatIfCatalogKind;
    label: string;
    tagline: string;
    polarity: 'boom' | 'shock' | 'mixed';
    hubsIso3: Set<string>;
    text: string;
    preset?: ScenarioPreset;
    saved?: SavedCustomScenario;
  }[] = [];

  for (const p of SCENARIO_PRESETS) {
    const hubs = new Set<string>(p.config.countryShocks.map((c) => c.iso3));
    for (const tid of Object.keys(p.config.techShifts ?? {})) {
      const def = TECH_SHIFTS.find((t) => t.id === tid);
      def?.keyHubsIso3.forEach((iso) => hubs.add(iso));
    }
    const isBoomPreset =
      p.category === 'power' ||
      p.category === 'food' ||
      p.id === 'biotech_longevity_wave' ||
      p.id === 'humanoid_reshoring_wave' ||
      p.id === 'zero_point_energy_release' ||
      p.id === 'open_source_pharma_leak';
    rawDocs.push({
      id: p.id,
      kind: 'preset',
      label: p.name,
      tagline: p.tagline,
      polarity: isBoomPreset ? 'boom' : p.id === 'ai_singularity_divergence' ? 'mixed' : 'shock',
      hubsIso3: hubs,
      text: `${p.name} ${p.name} ${p.tagline} ${p.description} ${p.realWorldBasis}`,
      preset: p,
    });
  }

  for (const s of TECH_SHIFTS) {
    rawDocs.push({
      id: s.id,
      kind: 'tech',
      label: s.name,
      tagline: s.tagline,
      polarity: s.polarity === 'breakthrough' ? 'boom' : 'shock',
      hubsIso3: new Set(s.keyHubsIso3),
      text: `${s.name} ${s.shortName} ${s.tagline} ${s.description} ${(s.searchAliases ?? []).join(' ')}`,
    });
  }

  for (const cp of dataset.chokepoints) {
    const exposedHubs = new Set(
      dataset.countries
        .filter((c) => (c.chokepointExposure[cp.id] ?? 0) >= 0.35)
        .map((c) => c.iso3)
    );
    rawDocs.push({
      id: cp.id,
      kind: 'chokepoint',
      label: `${cp.name} Disruption`,
      tagline: `${cp.globalTradeSharePct}% world trade · ${cp.globalOilSharePct}% oil transit`,
      polarity: 'shock',
      hubsIso3: exposedHubs,
      text: `${cp.name} ${cp.shortName} ${cp.region} ${cp.description} shipping blockade canal strait maritime chokepoint`,
    });
  }

  for (const res of dataset.resources) {
    const prodHubs = new Set(res.topProducers.map((p) => p.iso3));
    rawDocs.push({
      id: res.id,
      kind: 'resource',
      label: `${res.name} Shortage`,
      tagline: `${res.category} supply shortfall · HHI ${res.concentrationHhi}`,
      polarity: 'shock',
      hubsIso3: prodHubs,
      text: `${res.name} ${res.shortName} ${res.category} ${res.dependentIndustries.join(' ')} ${res.depletionNarrative} shortage deficit depletion`,
    });
  }

  for (const sv of savedScenarios) {
    const hubs = new Set<string>(sv.config.countryShocks.map((c) => c.iso3));
    for (const ce of sv.config.customEvents ?? []) {
      ce.targetIso3?.forEach((iso) => hubs.add(iso));
    }
    const hasBoom = (sv.config.customEvents ?? []).some((e) => e.polarity === 'boom');
    const hasShock =
      Object.values(sv.config.chokepointShocks).some((v) => v > 0) ||
      Object.values(sv.config.resourceShocks).some((v) => v > 0) ||
      sv.config.countryShocks.length > 0 ||
      (sv.config.customEvents ?? []).some((e) => e.polarity === 'shock');
    rawDocs.push({
      id: sv.id,
      kind: 'saved',
      label: sv.name,
      tagline: sv.tagline || 'Saved custom scenario',
      polarity: hasBoom && !hasShock ? 'boom' : hasBoom && hasShock ? 'mixed' : 'shock',
      hubsIso3: hubs,
      text: `${sv.name} ${sv.name} ${sv.tagline} ${(sv.config.customEvents ?? []).map((e) => e.name).join(' ')}`,
      saved: sv,
    });
  }

  // Compute document frequency & IDF across catalog
  const docTermCounts = rawDocs.map((d) => extractTermCounts(d.text));
  const df = new Map<string, number>();
  for (const counts of docTermCounts) {
    for (const term of counts.keys()) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }
  const N = rawDocs.length;
  const idf = new Map<string, number>();
  for (const [term, freq] of df.entries()) {
    idf.set(term, Math.log((N + 1) / (freq + 1)) + 1);
  }

  const items: IndexedCatalogItem[] = rawDocs.map((doc, idx) => {
    const weighted: SparseVector = new Map();
    for (const [term, tf] of docTermCounts[idx].entries()) {
      weighted.set(term, tf * (idf.get(term) ?? 1));
    }
    return {
      id: doc.id,
      kind: doc.kind,
      label: doc.label,
      tagline: doc.tagline,
      polarity: doc.polarity,
      hubsIso3: doc.hubsIso3,
      vector: normalizeVector(weighted),
      rawTextLower: doc.text.toLowerCase(),
      preset: doc.preset,
      saved: doc.saved,
    };
  });

  return { items, idf };
}

function vectorizeQuery(query: string, idf: Map<string, number>): SparseVector {
  const counts = extractTermCounts(query);
  const weighted: SparseVector = new Map();
  for (const [term, tf] of counts.entries()) {
    // Unknown terms still carry strong IDF weight so novel queries naturally have lower cosine similarity
    const weight = idf.get(term) ?? 2.4;
    weighted.set(term, tf * weight);
  }
  return normalizeVector(weighted);
}

export function detectQueryPolarity(query: string): 'boom' | 'shock' | 'mixed' {
  const hasBoom = BOOM_CUES.test(query);
  const hasShock = SHOCK_CUES.test(query);
  if (hasBoom && hasShock) return 'mixed';
  if (hasBoom) return 'boom';
  if (hasShock) return 'shock';
  return 'mixed';
}

export function extractDurationMonths(query: string): number | null {
  const q = query.toLowerCase();
  const yrMatch = q.match(/\b(\d+(?:\.\d+)?)[\s-]+(?:years?|yrs?)\b/);
  if (yrMatch) return Math.round(clamp(Number(yrMatch[1]) * 12, 1, 24));

  const moMatch = q.match(/\b(\d+)[\s-]+(?:months?|mos?)\b/);
  if (moMatch) return Math.round(clamp(Number(moMatch[1]), 1, 24));

  const wkMatch = q.match(/\b(\d+)[\s-]+(?:weeks?|wks?)\b/);
  if (wkMatch) return Math.round(clamp(Math.max(1, Math.round(Number(wkMatch[1]) / 4)), 1, 24));

  const qtrMatch = q.match(/\b(\d+)[\s-]+quarters?\b/);
  if (qtrMatch) return Math.round(clamp(Number(qtrMatch[1]) * 3, 1, 24));

  if (/\b(two|2)\s+years?\b/.test(q) || /\bdecade\b|\bpermanent\b/.test(q)) return 24;
  if (/\b(one|a)\s+year\b|\bannual\b/.test(q)) return 12;
  if (/\bhalf\s+a\s+year\b/.test(q)) return 6;
  if (/\b(brief|short[- ]term|flash|temporary)\b/.test(q)) return 3;
  if (/\b(prolonged|extended|multi[- ]year|long[- ]term)\b/.test(q)) return 18;
  return null;
}

export function extractSeverityPct(query: string): number | null {
  const q = query.toLowerCase();
  const pctMatch = q.match(/\b(\d{1,3})\s*%/);
  if (pctMatch) {
    const val = Number(pctMatch[1]);
    if (val >= 10 && val <= 100) return val;
  }
  if (/\b(catastrophic|total|complete|full|apocalyptic|total collapse|global freeze|massive)\b/.test(q)) {
    return 90;
  }
  if (/\b(severe|major|sharp|acute|heavy|extreme|huge)\b/.test(q)) {
    return 80;
  }
  if (/\b(partial|moderate|significant|mid[- ]scale)\b/.test(q)) {
    return 60;
  }
  if (/\b(minor|mild|slight|small|limited|brief hiccup|modest)\b/.test(q)) {
    return 40;
  }
  return null;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractCountriesFromQuery(
  query: string,
  countries: CountryProfile[]
): CountryProfile[] {
  const byIso = new Map(countries.map((c) => [c.iso3, c]));
  const lower = query.toLowerCase();
  const seen = new Set<string>();
  const found: { country: CountryProfile; idx: number }[] = [];

  const aliases = Object.entries(COUNTRY_NAME_ALIASES).sort((a, b) => b[0].length - a[0].length);
  for (const [alias, iso3] of aliases) {
    if (seen.has(iso3)) continue;
    const target = byIso.get(iso3);
    if (!target) continue;
    const re = new RegExp(`(^|[^a-z])${escapeRegExp(alias)}([^a-z]|$)`, 'i');
    const m = re.exec(lower);
    if (m) {
      seen.add(iso3);
      found.push({ country: target, idx: m.index });
    }
  }

  for (const c of countries) {
    if (seen.has(c.iso3) || c.name.length < 4) continue;
    const re = new RegExp(`\\b${escapeRegExp(c.name.toLowerCase())}\\b`, 'i');
    const m = re.exec(lower);
    if (m) {
      seen.add(c.iso3);
      found.push({ country: c, idx: m.index });
    }
  }

  const isoMatches = query.match(/\b[A-Z]{3}\b/g) ?? [];
  for (const code of isoMatches) {
    if (seen.has(code)) continue;
    const target = byIso.get(code);
    if (target) {
      seen.add(code);
      found.push({ country: target, idx: query.indexOf(code) });
    }
  }

  found.sort((a, b) => a.idx - b.idx);
  return found.slice(0, 4).map((f) => f.country);
}

function extractRegionFromQuery(query: string): string | null {
  for (const entry of REGION_MATCHERS) {
    if (entry.patterns.some((re) => re.test(query))) {
      return entry.region;
    }
  }
  return null;
}

function detectDirectCountryShockType(query: string): CountryShockOverride['type'] | null {
  const q = query.toLowerCase();
  if (/\b(war|invad\w*|airstrike|missile|bomb\w*|military strike|attack\w*|conflict)\b/.test(q)) {
    return 'war_conflict';
  }
  if (
    /\b(?:export ban|embargo|(?:bans?|halts?|stops?|blocks?|freezes?|cuts?\s+off)\s+(?:[a-z0-9-]+\s+){0,2}exports?|stops?\s+exporting)\b/.test(
      q
    )
  ) {
    return 'export_ban';
  }
  if (/\b(industrial halt|factory halt|factories shut|strike shuts|port strike|earthquake halts|shutdown)\b/.test(q)) {
    return 'industrial_halt';
  }
  if (/\b(debt crisis|sovereign default|banking crisis|financial crisis|currency collapse|hyperinflation|defaults? on debt)\b/.test(q)) {
    return 'financial_crisis';
  }
  return null;
}

function cleanCustomEventTitle(query: string): string {
  const stripped = query
    .trim()
    .replace(/^(what\s+if|suppose|imagine\s+if|imagine|assume|simulate|model)\s+/i, '')
    .replace(/[?!.]+$/g, '')
    .trim();
  if (!stripped) return 'Custom What-If Force';
  const capitalized = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  return capitalized.length > 58 ? `${capitalized.slice(0, 55).trim()}…` : capitalized;
}

function inferSector(query: string): CustomEventSector {
  const q = query.toLowerCase();
  if (/\b(oil|gas|lng|power|grid|solar|nuclear|fusion|fuel|electricity|energy|transformer|pipeline|blackout)\b/.test(q)) {
    return 'energy';
  }
  if (/\b(food|grain|wheat|crop|farm|agricult|famine|drought|fertilizer|harvest|soy|beef|protein|ash winter|volcan)\b/.test(q)) {
    return 'agriculture';
  }
  if (/\b(chip|semiconductor|factory|manufactur|steel|auto|car|robot|mining|asteroid|rare earth|copper|cobalt|industrial)\b/.test(q)) {
    return 'manufacturing';
  }
  if (/\b(bank|financ|workweek|software|ai |tourism|travel|airline|shipping|internet|cloud|cyber|health|hospital|pharma|bpo|services)\b/.test(q)) {
    return 'services';
  }
  return 'broad';
}

function inferProfile(query: string): CustomEventProfile | null {
  const q = query.toLowerCase();
  if (/\b(oil exporter|petrostate|opec|energy exporter|fossil exporter)\b/.test(q)) return 'energy_exporters';
  if (/\b(energy importer|oil importer|fuel importer)\b/.test(q)) return 'energy_importers';
  if (/\b(manufacturing hub|factory|industrial giant|chipmaker|semiconductor|asteroid|mining)\b/.test(q)) {
    return 'manufacturing_hubs';
  }
  if (/\b(food importer|grain importer|famine|hunger)\b/.test(q)) return 'food_importers';
  if (/\b(high[- ]tech|r&d|workweek|4-day|ai leader|silicon|software|quantum|biotech)\b/.test(q)) {
    return 'high_tech_rd';
  }
  if (/\b(high[- ]debt|sovereign debt|bond yield|interest rate|default|fiscal crisis)\b/.test(q)) {
    return 'high_debt';
  }
  return null;
}

function synthesizeCustomEvent(
  query: string,
  countries: CountryProfile[],
  region: string | null,
  polarity: 'boom' | 'shock',
  severity: number,
  bestCosineScore: number
): CustomEventRule {
  const sector = inferSector(query);
  const profile = inferProfile(query);
  const q = query.toLowerCase();

  let targetKind: CustomEventRule['targetKind'] = 'global';
  if (countries.length > 0) {
    targetKind = 'countries';
  } else if (region) {
    targetKind = 'region';
  } else if (profile) {
    targetKind = 'profile';
  }

  let inflationEffect: CustomEventRule['inflationEffect'] =
    polarity === 'boom' ? 'down' : 'up';
  if (/\b(deflation|demand collapse|layoff|recession|banking crisis|workweek)\b/.test(q)) {
    inflationEffect = polarity === 'shock' ? 'down' : 'neutral';
  } else if (/\b(inflation|price spike|shortage|tariff|blackout|drought|volcan|flare|war|blockade)\b/.test(q)) {
    inflationEffect = 'up';
  } else if (/\b(cheap|abundant|free energy|breakthrough|cure|productivity)\b/.test(q)) {
    inflationEffect = 'down';
  }

  return {
    id: `whatif_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: cleanCustomEventTitle(query),
    polarity,
    targetKind,
    targetRegion: targetKind === 'region' ? region ?? undefined : undefined,
    targetIso3: targetKind === 'countries' ? countries.map((c) => c.iso3) : undefined,
    targetProfile: targetKind === 'profile' ? profile ?? undefined : undefined,
    sector,
    inflationEffect,
    severity: Math.round(clamp(severity, 20, 100)),
    epistemicNovelty: Number(clamp(1 - bestCosineScore, 0.15, 0.98).toFixed(2)),
  };
}

function splitCompoundClauses(query: string): string[] {
  const stripped = query
    .trim()
    .replace(/^(what\s+if|suppose|imagine\s+if|imagine)\s+/i, '')
    .replace(/\?+$/, '');
  const parts = stripped
    .split(/\b(?:while|alongside|combined with|plus|at the same time as)\b|\s*\+\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
  return parts.length >= 2 ? parts.slice(0, 3) : [stripped];
}

function scoreCatalog(
  query: string,
  index: CatalogIndex,
  queryPolarity: 'boom' | 'shock' | 'mixed',
  mentionedCountries: CountryProfile[]
): { item: IndexedCatalogItem; score: number; polarityBlocked: boolean; geographyMismatch: boolean }[] {
  const qVec = vectorizeQuery(query, index.idf);
  const qLower = query.toLowerCase();

  return index.items
    .map((item) => {
      let sim = cosineSimilarity(qVec, item.vector);

      // Verbatim strong phrase boost for explicit entity names (e.g. "hormuz", "fort knox", "panama canal")
      const labelCore = item.label.toLowerCase().replace(/\s*\([^)]*\)/g, '').trim();
      if (labelCore.length >= 6 && qLower.includes(labelCore)) {
        sim = Math.min(0.98, sim + 0.24);
      }

      const polarityBlocked =
        (queryPolarity === 'boom' && item.polarity === 'shock') ||
        (queryPolarity === 'shock' && item.polarity === 'boom');

      // Geography check: if user named explicit countries AND catalog item has specific hubs,
      // flag mismatch when zero mentioned countries overlap the item's hubs or text.
      let geographyMismatch = false;
      if (mentionedCountries.length > 0 && item.hubsIso3.size > 0) {
        const overlapsHub = mentionedCountries.some(
          (c) => item.hubsIso3.has(c.iso3) || item.rawTextLower.includes(c.name.toLowerCase())
        );
        if (!overlapsHub && (item.kind === 'preset' || item.kind === 'chokepoint')) {
          geographyMismatch = true;
        }
      }

      return { item, score: Number(sim.toFixed(3)), polarityBlocked, geographyMismatch };
    })
    .sort((a, b) => b.score - a.score);
}

function emptyConfig(durationMonths = 6): Omit<SimulationConfig, 'activePresetId'> {
  return {
    chokepointShocks: {},
    resourceShocks: {},
    techShifts: {},
    countryShocks: [],
    customEvents: [],
    durationMonths,
  };
}

function applyItemToConfig(
  cfg: Omit<SimulationConfig, 'activePresetId'>,
  item: IndexedCatalogItem,
  severityOverride: number | null
): string {
  const sev = severityOverride ?? 78;
  if (item.kind === 'preset' && item.preset) {
    for (const [k, v] of Object.entries(item.preset.config.chokepointShocks)) {
      cfg.chokepointShocks[k] = Math.max(
        cfg.chokepointShocks[k] ?? 0,
        severityOverride ? Math.round(clamp((v * severityOverride) / 80, 15, 100)) : v
      );
    }
    for (const [k, v] of Object.entries(item.preset.config.resourceShocks)) {
      cfg.resourceShocks[k] = Math.max(
        cfg.resourceShocks[k] ?? 0,
        severityOverride ? Math.round(clamp((v * severityOverride) / 80, 10, 100)) : v
      );
    }
    for (const [k, v] of Object.entries(item.preset.config.techShifts ?? {})) {
      cfg.techShifts[k] = Math.max(
        cfg.techShifts[k] ?? 0,
        severityOverride ? Math.round(clamp((v * severityOverride) / 80, 15, 100)) : v
      );
    }
    for (const cs of item.preset.config.countryShocks) {
      if (!cfg.countryShocks.some((existing) => existing.iso3 === cs.iso3)) {
        cfg.countryShocks.push({ ...cs });
      }
    }
    return item.label;
  }

  if (item.kind === 'saved' && item.saved) {
    for (const [k, v] of Object.entries(item.saved.config.chokepointShocks)) {
      cfg.chokepointShocks[k] = Math.max(cfg.chokepointShocks[k] ?? 0, v);
    }
    for (const [k, v] of Object.entries(item.saved.config.resourceShocks)) {
      cfg.resourceShocks[k] = Math.max(cfg.resourceShocks[k] ?? 0, v);
    }
    for (const [k, v] of Object.entries(item.saved.config.techShifts ?? {})) {
      cfg.techShifts[k] = Math.max(cfg.techShifts[k] ?? 0, v);
    }
    for (const cs of item.saved.config.countryShocks) {
      if (!cfg.countryShocks.some((existing) => existing.iso3 === cs.iso3)) {
        cfg.countryShocks.push({ ...cs });
      }
    }
    cfg.customEvents = [...(cfg.customEvents ?? []), ...(item.saved.config.customEvents ?? [])];
    return `Saved: ${item.label}`;
  }

  if (item.kind === 'chokepoint') {
    cfg.chokepointShocks[item.id] = Math.max(cfg.chokepointShocks[item.id] ?? 0, sev);
    return `${item.label} (${sev}%)`;
  }
  if (item.kind === 'resource') {
    const resSev = severityOverride ?? 55;
    cfg.resourceShocks[item.id] = Math.max(cfg.resourceShocks[item.id] ?? 0, resSev);
    return `${item.label} (${resSev}%)`;
  }
  cfg.techShifts[item.id] = Math.max(cfg.techShifts[item.id] ?? 0, sev);
  return `${item.label} (${sev}%)`;
}

/**
 * Resolves any free-form natural-language "What if…?" scenario question into a runnable
 * MERIDIAN SimulationConfig using TF-IDF + synonym-expanded cosine similarity, polarity
 * & geography guardrails, compound multi-force composition, and novel custom-force synthesis.
 */
export function resolveWhatIfQuery(
  query: string,
  dataset: WorldEconomyDataset,
  savedScenarios: SavedCustomScenario[] = []
): WhatIfResolution {
  const trimmed = query.trim();
  const index = buildCatalogIndex(dataset, savedScenarios);
  const queryPolarity = detectQueryPolarity(trimmed);
  const mentionedCountries = extractCountriesFromQuery(trimmed, dataset.countries);
  const mentionedRegion = extractRegionFromQuery(trimmed);
  const parsedDuration = extractDurationMonths(trimmed);
  const parsedSeverity = extractSeverityPct(trimmed);

  const scoredAll = scoreCatalog(trimmed, index, queryPolarity, mentionedCountries);
  const topMatches: WhatIfCatalogMatch[] = scoredAll.slice(0, 4).map((s) => ({
    id: s.item.id,
    kind: s.item.kind,
    label: s.item.label,
    tagline: s.item.tagline,
    cosineSimilarity: s.score,
    polarity: s.item.polarity,
    polarityBlocked: s.polarityBlocked || undefined,
    geographyMismatch: s.geographyMismatch || undefined,
  }));

  const validCandidates = scoredAll.filter((s) => !s.polarityBlocked && !s.geographyMismatch);
  const bestValid = validCandidates[0];
  const bestScore = bestValid?.score ?? 0;

  // 1. Compound multi-force detection ("What if Hormuz closes while fusion breaks through?")
  const clauses = splitCompoundClauses(trimmed);
  if (clauses.length >= 2) {
    const cfg = emptyConfig(parsedDuration ?? 12);
    const appliedLabels: string[] = [];
    const seenIds = new Set<string>();
    let matchedClauseCount = 0;
    let sumSim = 0;

    for (const clause of clauses) {
      const cPol = detectQueryPolarity(clause);
      const cCountries = extractCountriesFromQuery(clause, dataset.countries);
      const cSev = extractSeverityPct(clause) ?? parsedSeverity;
      const cScored = scoreCatalog(clause, index, cPol, cCountries).filter(
        (s) => !s.polarityBlocked && !s.geographyMismatch
      );
      const top = cScored[0];
      if (top && top.score >= 0.28 && !seenIds.has(top.item.id)) {
        seenIds.add(top.item.id);
        appliedLabels.push(applyItemToConfig(cfg, top.item, cSev));
        matchedClauseCount++;
        sumSim += top.score;
      } else {
        const customEv = synthesizeCustomEvent(
          clause,
          cCountries,
          extractRegionFromQuery(clause) ?? mentionedRegion,
          cPol === 'boom' ? 'boom' : 'shock',
          cSev ?? 70,
          top?.score ?? 0.15
        );
        cfg.customEvents = [...(cfg.customEvents ?? []), customEv];
        appliedLabels.push(`Custom: ${customEv.name}`);
      }
    }

    if (matchedClauseCount >= 2 || (matchedClauseCount >= 1 && (cfg.customEvents?.length ?? 0) > 0)) {
      const avgSim = matchedClauseCount > 0 ? Number((sumSim / matchedClauseCount).toFixed(3)) : bestScore;
      const hasCustom = (cfg.customEvents?.length ?? 0) > 0;
      return {
        query: trimmed,
        mode: hasCustom ? 'hybrid' : 'composed_forces',
        bestCosineScore: Math.max(bestScore, avgSim),
        topMatches,
        matchedPresetId: null,
        config: cfg,
        createdCustomEvent: cfg.customEvents?.[0] ?? null,
        appliedLabels,
        explanation: hasCustom
          ? `Blended ${matchedClauseCount} matched catalog force(s) with a custom event across ${cfg.durationMonths} months.`
          : `Composed ${matchedClauseCount} existing catalog forces simultaneously over ${cfg.durationMonths} months.`,
        epistemicNote: hasCustom
          ? 'Hybrid run combines grounded catalog elasticities with a novel custom force—Monte Carlo bands widened accordingly.'
          : 'All compound forces mapped directly to calibrated MERIDIAN drivers with automatic cross-system synergies.',
        usedOnDeviceAi: false,
      };
    }
  }

  // 2. Direct country-specific action (e.g. "What if Brazil halts grain exports?" or "Germany debt crisis")
  const directShockType = detectDirectCountryShockType(trimmed);
  if (
    mentionedCountries.length > 0 &&
    directShockType &&
    queryPolarity !== 'boom' &&
    (!bestValid || bestValid.score < 0.44 || bestValid.item.kind !== 'preset')
  ) {
    const cfg = emptyConfig(parsedDuration ?? 9);
    const sev = parsedSeverity ?? 80;
    const appliedLabels: string[] = [];

    for (const c of mentionedCountries.slice(0, 2)) {
      cfg.countryShocks.push({ iso3: c.iso3, type: directShockType, severity: sev });
      appliedLabels.push(`${c.name} (${directShockType.replace('_', ' ')} ${sev}%)`);
    }

    // If a relevant resource or chokepoint also matched closely, layer it gently as a hybrid
    const secondary = validCandidates.find(
      (s) => (s.item.kind === 'resource' || s.item.kind === 'chokepoint') && s.score >= 0.24
    );
    if (secondary) {
      appliedLabels.push(applyItemToConfig(cfg, secondary.item, Math.round(sev * 0.55)));
    }

    return {
      query: trimmed,
      mode: secondary ? 'hybrid' : 'composed_forces',
      bestCosineScore: Math.max(bestScore, 0.52),
      topMatches,
      matchedPresetId: null,
      config: cfg,
      createdCustomEvent: null,
      appliedLabels,
      explanation: `Targeted ${mentionedCountries.map((c) => c.name).join(' & ')} with ${directShockType.replace('_', ' ')} (${sev}%)${secondary ? ` + ${secondary.item.label}` : ''}.`,
      epistemicNote: 'Geography guardrail routed directly to the named economy rather than an unrelated regional preset.',
      usedOnDeviceAi: false,
    };
  }

  // 3. Strong single catalog match (cosine >= 0.34 for hybrid TF-IDF/trigram space)
  if (bestValid && bestValid.score >= 0.34) {
    const defaultDur =
      bestValid.item.preset?.config.durationMonths ??
      bestValid.item.saved?.config.durationMonths ??
      (bestValid.item.kind === 'tech' ? 12 : 6);
    const cfg = emptyConfig(parsedDuration ?? defaultDur);
    const appliedLabel = applyItemToConfig(cfg, bestValid.item, parsedSeverity);

    return {
      query: trimmed,
      mode: bestValid.item.kind === 'preset' || bestValid.item.kind === 'saved' ? 'matched_preset' : 'composed_forces',
      bestCosineScore: bestValid.score,
      topMatches,
      matchedPresetId:
        bestValid.item.kind === 'preset' || bestValid.item.kind === 'saved'
          ? bestValid.item.id
          : null,
      config: cfg,
      createdCustomEvent: null,
      appliedLabels: [appliedLabel],
      explanation: `Mapped via cosine similarity (${Math.round(bestValid.score * 100)}%) to ${bestValid.item.label} over ${cfg.durationMonths} months.`,
      epistemicNote: 'High catalog similarity—using calibrated structural elasticities in the Monte Carlo ensemble.',
      usedOnDeviceAi: false,
    };
  }

  // 4. Moderate hybrid match (0.21 <= cosine < 0.34): blend closest catalog force + custom event
  if (bestValid && bestValid.score >= 0.21 && !mentionedRegion && mentionedCountries.length === 0) {
    const cfg = emptyConfig(parsedDuration ?? 9);
    const sev = parsedSeverity ?? 72;
    const baseLabel = applyItemToConfig(cfg, bestValid.item, Math.round(sev * 0.6));
    const customEv = synthesizeCustomEvent(
      trimmed,
      mentionedCountries,
      mentionedRegion,
      queryPolarity === 'boom' ? 'boom' : 'shock',
      Math.round(sev * 0.8),
      bestValid.score
    );
    cfg.customEvents = [customEv];
    return {
      query: trimmed,
      mode: 'hybrid',
      bestCosineScore: bestValid.score,
      topMatches,
      matchedPresetId: null,
      config: cfg,
      createdCustomEvent: customEv,
      appliedLabels: [baseLabel, `Custom: ${customEv.name}`],
      explanation: `Partial match (${Math.round(bestValid.score * 100)}%)—blended ${bestValid.item.label} with a new custom force "${customEv.name}".`,
      epistemicNote: 'Moderate catalog similarity widens Monte Carlo uncertainty bounds automatically.',
      usedOnDeviceAi: false,
    };
  }

  // 5. Novel "What If" (low similarity or polarity/geography guarded) -> synthesize brand-new CustomEventRule
  const cfg = emptyConfig(parsedDuration ?? 9);
  const sev = parsedSeverity ?? 75;
  const effectivePolarity: 'boom' | 'shock' = queryPolarity === 'boom' ? 'boom' : 'shock';
  const customEv = synthesizeCustomEvent(
    trimmed,
    mentionedCountries,
    mentionedRegion,
    effectivePolarity,
    sev,
    bestScore
  );
  cfg.customEvents = [customEv];

  const guardedReason =
    scoredAll[0]?.polarityBlocked
      ? 'Polarity guardrail prevented an opposite-sign preset match; synthesized a dedicated custom force.'
      : scoredAll[0]?.geographyMismatch
        ? 'Geography guardrail preserved your named region/country by creating a targeted custom force.'
        : `Low catalog match (${Math.round(bestScore * 100)}%)—synthesized a brand-new custom force.`;

  return {
    query: trimmed,
    mode: 'created_custom',
    bestCosineScore: bestScore,
    topMatches,
    matchedPresetId: null,
    config: cfg,
    createdCustomEvent: customEv,
    appliedLabels: [`Custom: ${customEv.name}`],
    explanation: `${guardedReason} Target: ${
      customEv.targetKind === 'countries'
        ? (customEv.targetIso3 ?? []).join(', ')
        : customEv.targetKind === 'region'
          ? customEv.targetRegion
          : customEv.targetKind === 'profile'
            ? customEv.targetProfile?.replace(/_/g, ' ')
            : 'Global'
    } · ${customEv.sector} · CPI ${customEv.inflationEffect}.`,
    epistemicNote:
      'Novel custom scenario has no direct historical preset—Monte Carlo runs automatically widen into speculative fat-tail bounds.',
    usedOnDeviceAi: false,
  };
}

/**
 * Optional progressive refinement using Chrome/Edge's built-in on-device `LanguageModel`
 * (only when already downloaded & `available`—zero server cost, strict JSON validation,
 * and automatic 2.5s fallback to the instant deterministic cosine resolution).
 */
export async function refineWhatIfWithBrowserAi(
  base: WhatIfResolution
): Promise<WhatIfResolution> {
  if (!base.createdCustomEvent) return base;
  if (typeof globalThis === 'undefined') return base;

  const g = globalThis as unknown as {
    LanguageModel?: {
      availability(): Promise<string>;
      create(opts: {
        initialPrompts?: { role: 'system' | 'user'; content: string }[];
      }): Promise<{ prompt(q: string): Promise<string>; destroy?(): void }>;
    };
  };
  if (!g.LanguageModel || typeof g.LanguageModel.availability !== 'function') return base;

  try {
    const status = await g.LanguageModel.availability();
    if (status !== 'available') return base;

    const session = await g.LanguageModel.create({
      initialPrompts: [
        {
          role: 'system',
          content:
            'Convert a macroeconomic "What If" question into compact JSON ONLY with keys: name (max 45 chars), polarity ("boom"|"shock"), sector ("broad"|"manufacturing"|"energy"|"agriculture"|"services"), inflationEffect ("up"|"down"|"neutral"), severity (number 25-95). Output valid JSON only, no markdown.',
        },
      ],
    });

    try {
      const raw = await Promise.race<string>([
        session.prompt(`What-if scenario: ${base.query}`),
        new Promise<string>((resolve) => setTimeout(() => resolve(''), 2500)),
      ]);
      if (!raw) return base;
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return base;
      const parsed = JSON.parse(jsonMatch[0]) as Partial<CustomEventRule>;

      const validSectors = new Set<CustomEventSector>([
        'broad',
        'manufacturing',
        'energy',
        'agriculture',
        'services',
      ]);
      const validInf = new Set(['up', 'down', 'neutral']);

      const refinedEvent: CustomEventRule = {
        ...base.createdCustomEvent,
        name:
          typeof parsed.name === 'string' && parsed.name.trim().length >= 3
            ? parsed.name.trim().slice(0, 56)
            : base.createdCustomEvent.name,
        polarity:
          parsed.polarity === 'boom' || parsed.polarity === 'shock'
            ? parsed.polarity
            : base.createdCustomEvent.polarity,
        sector:
          parsed.sector && validSectors.has(parsed.sector)
            ? parsed.sector
            : base.createdCustomEvent.sector,
        inflationEffect:
          parsed.inflationEffect && validInf.has(parsed.inflationEffect)
            ? (parsed.inflationEffect as CustomEventRule['inflationEffect'])
            : base.createdCustomEvent.inflationEffect,
        severity:
          typeof parsed.severity === 'number' && Number.isFinite(parsed.severity)
            ? Math.round(clamp(parsed.severity, 20, 98))
            : base.createdCustomEvent.severity,
      };

      const nextCustomEvents = (base.config.customEvents ?? []).map((ev) =>
        ev.id === base.createdCustomEvent!.id ? refinedEvent : ev
      );

      return {
        ...base,
        createdCustomEvent: refinedEvent,
        config: { ...base.config, customEvents: nextCustomEvents },
        appliedLabels: base.appliedLabels.map((l) =>
          l.startsWith('Custom:') ? `Custom: ${refinedEvent.name}` : l
        ),
        usedOnDeviceAi: true,
      };
    } finally {
      session.destroy?.();
    }
  } catch {
    return base;
  }
}

/** Merges a What-If resolution config onto an existing SimulationConfig when in "Stack" mode. */
export function mergeWhatIfIntoConfig(
  current: SimulationConfig,
  incoming: Omit<SimulationConfig, 'activePresetId'>
): SimulationConfig {
  const chokepointShocks = { ...current.chokepointShocks };
  for (const [k, v] of Object.entries(incoming.chokepointShocks)) {
    if (v > 0) chokepointShocks[k] = Math.max(chokepointShocks[k] ?? 0, v);
  }
  const resourceShocks = { ...current.resourceShocks };
  for (const [k, v] of Object.entries(incoming.resourceShocks)) {
    if (v > 0) resourceShocks[k] = Math.max(resourceShocks[k] ?? 0, v);
  }
  const techShifts = { ...current.techShifts };
  for (const [k, v] of Object.entries(incoming.techShifts ?? {})) {
    if (v > 0) techShifts[k] = Math.max(techShifts[k] ?? 0, v);
  }
  const countryShocks = [...current.countryShocks];
  for (const cs of incoming.countryShocks) {
    const idx = countryShocks.findIndex((x) => x.iso3 === cs.iso3);
    if (idx >= 0) countryShocks[idx] = cs;
    else countryShocks.push(cs);
  }
  const customEvents = [...(current.customEvents ?? []), ...(incoming.customEvents ?? [])];
  return {
    chokepointShocks,
    resourceShocks,
    techShifts,
    countryShocks,
    customEvents,
    durationMonths: Math.max(current.durationMonths, incoming.durationMonths),
    activePresetId: null,
  };
}
