import type {
  CustomEventRule,
  SavedCustomScenario,
  SimulationConfig,
} from '../types/economy';

const STORAGE_KEY = 'meridian_custom_scenarios_v1';
const URL_HASH_PREFIX = '#sim=';

function isRecordOfNumbers(v: unknown): v is Record<string, number> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  return Object.values(v).every((x) => typeof x === 'number' && Number.isFinite(x));
}

export function sanitizeSimulationConfig(raw: unknown): SimulationConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const chokepointShocks: Record<string, number> = {};
  if (isRecordOfNumbers(obj.chokepointShocks)) {
    for (const [k, v] of Object.entries(obj.chokepointShocks)) {
      if (v > 0) chokepointShocks[k] = Math.min(100, Math.max(0, Math.round(v)));
    }
  }

  const resourceShocks: Record<string, number> = {};
  if (isRecordOfNumbers(obj.resourceShocks)) {
    for (const [k, v] of Object.entries(obj.resourceShocks)) {
      if (v > 0) resourceShocks[k] = Math.min(100, Math.max(0, Math.round(v)));
    }
  }

  const techShifts: Record<string, number> = {};
  if (isRecordOfNumbers(obj.techShifts)) {
    for (const [k, v] of Object.entries(obj.techShifts)) {
      if (v > 0) techShifts[k] = Math.min(100, Math.max(0, Math.round(v)));
    }
  }

  const validShockTypes = new Set(['war_conflict', 'export_ban', 'industrial_halt', 'financial_crisis']);
  const countryShocks = Array.isArray(obj.countryShocks)
    ? obj.countryShocks
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          iso3: String(item.iso3 ?? '').toUpperCase().slice(0, 3),
          type: validShockTypes.has(String(item.type))
            ? (String(item.type) as SimulationConfig['countryShocks'][number]['type'])
            : 'war_conflict',
          severity: Math.min(100, Math.max(0, Math.round(Number(item.severity ?? 80)))),
        }))
        .filter((item) => item.iso3.length === 3 && item.severity > 0)
    : [];

  const validTargetKinds = new Set(['global', 'region', 'countries', 'profile']);
  const validSectors = new Set(['broad', 'manufacturing', 'energy', 'agriculture', 'services']);
  const validInfl = new Set(['up', 'down', 'neutral']);

  const customEvents: CustomEventRule[] = Array.isArray(obj.customEvents)
    ? obj.customEvents
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx): CustomEventRule => ({
          id: String(item.id ?? `custom_${Date.now()}_${idx}`).slice(0, 64),
          name: String(item.name ?? 'Custom Force').trim().slice(0, 64) || 'Custom Force',
          polarity: item.polarity === 'boom' ? 'boom' : 'shock',
          targetKind: validTargetKinds.has(String(item.targetKind))
            ? (String(item.targetKind) as CustomEventRule['targetKind'])
            : 'global',
          targetRegion: item.targetRegion ? String(item.targetRegion).slice(0, 64) : undefined,
          targetIso3: Array.isArray(item.targetIso3)
            ? item.targetIso3.map((x) => String(x).toUpperCase().slice(0, 3)).filter((x) => x.length === 3)
            : undefined,
          targetProfile: item.targetProfile
            ? (String(item.targetProfile) as CustomEventRule['targetProfile'])
            : undefined,
          sector: validSectors.has(String(item.sector))
            ? (String(item.sector) as CustomEventRule['sector'])
            : 'broad',
          inflationEffect: validInfl.has(String(item.inflationEffect))
            ? (String(item.inflationEffect) as CustomEventRule['inflationEffect'])
            : 'neutral',
          severity: Math.min(100, Math.max(0, Math.round(Number(item.severity ?? 65)))),
        }))
        .filter((e) => e.severity > 0)
    : [];

  const rawMonths = Number(obj.durationMonths ?? 6);
  const durationMonths = Number.isFinite(rawMonths)
    ? Math.min(24, Math.max(1, Math.round(rawMonths)))
    : 6;

  return {
    chokepointShocks,
    resourceShocks,
    techShifts,
    countryShocks,
    customEvents,
    durationMonths,
    activePresetId: typeof obj.activePresetId === 'string' ? obj.activePresetId : null,
  };
}

export function loadSavedScenarios(): SavedCustomScenario[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean: SavedCustomScenario[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const cfg = sanitizeSimulationConfig((item as Record<string, unknown>).config);
      if (!cfg) continue;
      const { activePresetId: _ignored, ...restCfg } = cfg;
      clean.push({
        id: String((item as Record<string, unknown>).id ?? `saved_${clean.length}`),
        name: String((item as Record<string, unknown>).name ?? 'Untitled Scenario').slice(0, 80),
        tagline: String((item as Record<string, unknown>).tagline ?? '').slice(0, 140),
        createdAt: String((item as Record<string, unknown>).createdAt ?? new Date().toISOString()),
        config: restCfg,
      });
    }
    return clean;
  } catch {
    return [];
  }
}

export function persistSavedScenarios(scenarios: SavedCustomScenario[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(scenarios));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string {
  const pad = encoded.length % 4 === 0 ? '' : '='.repeat(4 - (encoded.length % 4));
  const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * Encodes any SimulationConfig (including custom invented events) into a compact,
 * URL-safe hash string (`#sim=...`) for 1-click sharing.
 */
export function encodeSimulationToHash(config: SimulationConfig, title?: string): string {
  const clean = sanitizeSimulationConfig(config);
  if (!clean) return '';
  const payload: Record<string, unknown> = {
    v: 1,
    d: clean.durationMonths,
  };
  if (title && title.trim()) payload.n = title.trim().slice(0, 64);
  if (Object.keys(clean.chokepointShocks).length > 0) payload.cp = clean.chokepointShocks;
  if (Object.keys(clean.resourceShocks).length > 0) payload.rs = clean.resourceShocks;
  if (Object.keys(clean.techShifts).length > 0) payload.ts = clean.techShifts;
  if (clean.countryShocks.length > 0) payload.cs = clean.countryShocks;
  if ((clean.customEvents?.length ?? 0) > 0) payload.ce = clean.customEvents;

  return `${URL_HASH_PREFIX}${toBase64Url(JSON.stringify(payload))}`;
}

export function decodeSimulationFromHash(
  hash: string
): { config: SimulationConfig; title?: string } | null {
  if (!hash || !hash.startsWith(URL_HASH_PREFIX)) return null;
  try {
    const raw = fromBase64Url(hash.slice(URL_HASH_PREFIX.length));
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const config = sanitizeSimulationConfig({
      chokepointShocks: parsed.cp ?? {},
      resourceShocks: parsed.rs ?? {},
      techShifts: parsed.ts ?? {},
      countryShocks: parsed.cs ?? [],
      customEvents: parsed.ce ?? [],
      durationMonths: parsed.d ?? 6,
      activePresetId: null,
    });
    if (!config) return null;
    const title = typeof parsed.n === 'string' ? parsed.n : undefined;
    return { config, title };
  } catch {
    return null;
  }
}

export function parseImportedScenarioJson(rawText: string): SavedCustomScenario | null {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const cfg = sanitizeSimulationConfig(parsed.config ?? parsed);
    if (!cfg) return null;
    const { activePresetId: _ignored, ...restCfg } = cfg;
    return {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: String(parsed.name ?? 'Imported Scenario').trim().slice(0, 80) || 'Imported Scenario',
      tagline: String(parsed.tagline ?? 'Imported custom simulation').trim().slice(0, 140),
      createdAt: new Date().toISOString(),
      config: restCfg,
    };
  } catch {
    return null;
  }
}
