import React, { useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Download,
  Flame,
  Link2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { COUNTRY_BY_ISO3, WORLD_ECONOMY_DATA } from '../data/dataset';
import { hasActiveShock } from '../engine/simulator';
import type {
  CountryShockOverride,
  CustomEventProfile,
  CustomEventRule,
  CustomEventSector,
  CustomEventTargetKind,
  SavedCustomScenario,
  SimulationConfig,
} from '../types/economy';
import {
  encodeSimulationToHash,
  parseImportedScenarioJson,
} from '../utils/customScenarios';

interface CustomScenarioBuilderProps {
  simConfig: SimulationConfig;
  savedScenarios: SavedCustomScenario[];
  onAddCustomEvent: (event: CustomEventRule) => void;
  onUpdateCustomEventSeverity: (id: string, severity: number) => void;
  onRemoveCustomEvent: (id: string) => void;
  onAddOrUpdateCountryShock: (shock: CountryShockOverride) => void;
  onRemoveCountryShock: (iso3: string) => void;
  onSaveScenario: (name: string, tagline: string) => void;
  onImportScenario: (scenario: SavedCustomScenario) => void;
  onLoadSavedScenario: (scenario: SavedCustomScenario) => void;
  onDeleteSavedScenario: (id: string) => void;
}

const PROFILE_LABELS: Record<CustomEventProfile, string> = {
  energy_exporters: 'Energy Exporters (Oil / Gas)',
  energy_importers: 'Energy Importers',
  manufacturing_hubs: 'Manufacturing Hubs',
  food_importers: 'Food-Importing Nations',
  high_tech_rd: 'High-Tech & R&D Leaders',
  high_debt: 'High-Debt Economies',
};

const QUICK_CUSTOM_IDEAS: Omit<CustomEventRule, 'id'>[] = [
  {
    name: 'Global 4-Day Workweek',
    polarity: 'boom',
    targetKind: 'profile',
    targetProfile: 'high_tech_rd',
    sector: 'services',
    inflationEffect: 'neutral',
    severity: 65,
  },
  {
    name: 'Asteroid Platinum Mining',
    polarity: 'boom',
    targetKind: 'profile',
    targetProfile: 'manufacturing_hubs',
    sector: 'manufacturing',
    inflationEffect: 'down',
    severity: 75,
  },
  {
    name: 'Supervolcano Ash Winter',
    polarity: 'shock',
    targetKind: 'global',
    sector: 'agriculture',
    inflationEffect: 'up',
    severity: 85,
  },
];

export const CustomScenarioBuilder: React.FC<CustomScenarioBuilderProps> = ({
  simConfig,
  savedScenarios,
  onAddCustomEvent,
  onUpdateCustomEventSeverity,
  onRemoveCustomEvent,
  onAddOrUpdateCountryShock,
  onRemoveCountryShock,
  onSaveScenario,
  onImportScenario,
  onLoadSavedScenario,
  onDeleteSavedScenario,
}) => {
  // Custom Event Form State
  const [evName, setEvName] = useState('');
  const [evPolarity, setEvPolarity] = useState<'boom' | 'shock'>('shock');
  const [evTargetKind, setEvTargetKind] = useState<CustomEventTargetKind>('global');
  const [evRegion, setEvRegion] = useState('East Asia & Pacific');
  const [evProfile, setEvProfile] = useState<CustomEventProfile>('energy_importers');
  const [evCountries, setEvCountries] = useState<string[]>(['USA', 'CHN']);
  const [evCountryQuery, setEvCountryQuery] = useState('');
  const [evSector, setEvSector] = useState<CustomEventSector>('broad');
  const [evInflation, setEvInflation] = useState<'up' | 'down' | 'neutral'>('up');
  const [evSeverity, setEvSeverity] = useState(70);

  // Country Direct Shock Picker State
  const [csIso3, setCsIso3] = useState('DEU');
  const [csType, setCsType] = useState<CountryShockOverride['type']>('industrial_halt');
  const [csSeverity, setCsSeverity] = useState(75);

  // Save Scenario State
  const [saveName, setSaveName] = useState('');
  const [saveTagline, setSaveTagline] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const shockActive = hasActiveShock(simConfig);

  const regions = useMemo(() => {
    const set = new Set<string>();
    for (const c of WORLD_ECONOMY_DATA.countries) {
      if (c.region) set.add(c.region);
    }
    return Array.from(set).sort();
  }, []);

  const sortedCountries = useMemo(
    () => [...WORLD_ECONOMY_DATA.countries].sort((a, b) => a.name.localeCompare(b.name)),
    []
  );

  const matchingEventCountries = useMemo(() => {
    const q = evCountryQuery.trim().toLowerCase();
    if (!q) return [];
    return sortedCountries
      .filter(
        (c) =>
          !evCountries.includes(c.iso3) &&
          (c.name.toLowerCase().includes(q) || c.iso3.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [evCountryQuery, sortedCountries, evCountries]);

  const handleCreateCustomEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = evName.trim();
    if (!trimmed) return;
    if (evTargetKind === 'countries' && evCountries.length === 0) return;

    onAddCustomEvent({
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: trimmed.slice(0, 64),
      polarity: evPolarity,
      targetKind: evTargetKind,
      targetRegion: evTargetKind === 'region' ? evRegion : undefined,
      targetIso3: evTargetKind === 'countries' ? [...evCountries] : undefined,
      targetProfile: evTargetKind === 'profile' ? evProfile : undefined,
      sector: evSector,
      inflationEffect: evInflation,
      severity: evSeverity,
    });
    setEvName('');
  };

  const handleCopyShareLink = async (cfg: SimulationConfig, idKey: string, title?: string) => {
    const hash = encodeSimulationToHash(cfg, title);
    if (!hash) return;
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.location.hash = hash;
    }
    setCopiedId(idKey);
    window.setTimeout(() => setCopiedId((prev) => (prev === idKey ? null : prev)), 2200);
  };

  const handleExportScenarioJson = (scenario: SavedCustomScenario) => {
    const blob = new Blob([JSON.stringify(scenario, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${scenario.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'scenario'}.meridian.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File) => {
    setImportError(null);
    const text = await file.text();
    const parsed = parseImportedScenarioJson(text);
    if (!parsed) {
      setImportError('Invalid scenario JSON file.');
      return;
    }
    onImportScenario(parsed);
  };

  const customEvents = simConfig.customEvents ?? [];

  return (
    <div id="custom-scenario-builder" className="builder-grid">
      {/* Card 1: Invent Your Own Force / Event */}
      <article className="resource-card builder-card">
        <div>
          <div className="metric-cell-label" style={{ color: '#4c9cb2', marginBottom: 3 }}>
            CUSTOM FORCE ENGINE
          </div>
          <h2 className="serif" style={{ margin: 0, fontSize: 22, fontWeight: 400, color: '#eef0ea' }}>
            Invent Your Own Event or Force
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 11.5, color: '#9bb0c2' }}>
            Define any policy, tech leap, disaster, or theory — then stack it with built-in shocks and watch the world react live.
          </p>
        </div>

        {/* One-Click Starter Custom Ideas */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {QUICK_CUSTOM_IDEAS.map((idea) => (
            <button
              key={idea.name}
              type="button"
              className="toggle-chip"
              style={{ padding: '4px 8px', fontSize: 10.5 }}
              onClick={() =>
                onAddCustomEvent({
                  ...idea,
                  id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                })
              }
            >
              <Sparkles size={10} color="#e0a943" /> + {idea.name}
            </button>
          ))}
        </div>

        <form onSubmit={handleCreateCustomEvent} className="builder-form">
          <div>
            <label className="builder-label" htmlFor="custom-event-name">
              Event Name
            </label>
            <input
              id="custom-event-name"
              type="text"
              className="builder-input"
              placeholder="e.g. Global Carbon Tax, Solar Flare Grid Outage..."
              value={evName}
              onChange={(e) => setEvName(e.target.value)}
              maxLength={64}
            />
          </div>

          <div className="builder-row-2">
            <div>
              <span className="builder-label">Direction</span>
              <div className="builder-segmented">
                <button
                  type="button"
                  id="custom-polarity-boom"
                  className={`builder-seg-btn ${evPolarity === 'boom' ? 'active-good' : ''}`}
                  onClick={() => {
                    setEvPolarity('boom');
                    setEvInflation('down');
                  }}
                >
                  Boom / Gain
                </button>
                <button
                  type="button"
                  id="custom-polarity-shock"
                  className={`builder-seg-btn ${evPolarity === 'shock' ? 'active-bad' : ''}`}
                  onClick={() => {
                    setEvPolarity('shock');
                    setEvInflation('up');
                  }}
                >
                  Shock / Hit
                </button>
              </div>
            </div>

            <div>
              <label className="builder-label" htmlFor="custom-event-target">
                Who It Affects
              </label>
              <select
                id="custom-event-target"
                className="simple-select"
                value={evTargetKind}
                onChange={(e) => setEvTargetKind(e.target.value as CustomEventTargetKind)}
              >
                <option value="global">Whole World</option>
                <option value="region">Specific Region</option>
                <option value="countries">Specific Countries</option>
                <option value="profile">Economic Profile</option>
              </select>
            </div>
          </div>

          {evTargetKind === 'region' && (
            <div>
              <label className="builder-label" htmlFor="custom-event-region">
                Target Region
              </label>
              <select
                id="custom-event-region"
                className="simple-select"
                value={evRegion}
                onChange={(e) => setEvRegion(e.target.value)}
              >
                {regions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          )}

          {evTargetKind === 'profile' && (
            <div>
              <label className="builder-label" htmlFor="custom-event-profile">
                Target Economic Profile
              </label>
              <select
                id="custom-event-profile"
                className="simple-select"
                value={evProfile}
                onChange={(e) => setEvProfile(e.target.value as CustomEventProfile)}
              >
                {(Object.entries(PROFILE_LABELS) as [CustomEventProfile, string][]).map(
                  ([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  )
                )}
              </select>
            </div>
          )}

          {evTargetKind === 'countries' && (
            <div>
              <label className="builder-label" htmlFor="custom-event-country-search">
                Target Countries ({evCountries.length} selected)
              </label>
              <div className="tag-list" style={{ marginBottom: 6 }}>
                {evCountries.map((iso) => (
                  <button
                    key={iso}
                    type="button"
                    className="driver-chip"
                    onClick={() => setEvCountries((prev) => prev.filter((x) => x !== iso))}
                  >
                    <span>{COUNTRY_BY_ISO3.get(iso)?.name ?? iso}</span>
                    <X size={10} />
                  </button>
                ))}
              </div>
              <input
                id="custom-event-country-search"
                type="text"
                className="builder-input"
                placeholder="Type country name or ISO3 to add..."
                value={evCountryQuery}
                onChange={(e) => setEvCountryQuery(e.target.value)}
              />
              {matchingEventCountries.length > 0 && (
                <div className="builder-country-dropdown">
                  {matchingEventCountries.map((c) => (
                    <button
                      key={c.iso3}
                      type="button"
                      className="builder-country-option"
                      onClick={() => {
                        setEvCountries((prev) => [...prev, c.iso3]);
                        setEvCountryQuery('');
                      }}
                    >
                      <span>{c.name}</span>
                      <span className="mono" style={{ color: '#657c91', fontSize: 10.5 }}>
                        {c.iso3}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="builder-row-2">
            <div>
              <label className="builder-label" htmlFor="custom-event-sector">
                Primary Sector
              </label>
              <select
                id="custom-event-sector"
                className="simple-select"
                value={evSector}
                onChange={(e) => setEvSector(e.target.value as CustomEventSector)}
              >
                <option value="broad">Broad Economy</option>
                <option value="manufacturing">Manufacturing &amp; Tech</option>
                <option value="energy">Energy &amp; Mining</option>
                <option value="agriculture">Agriculture &amp; Food</option>
                <option value="services">Services &amp; Finance</option>
              </select>
            </div>

            <div>
              <label className="builder-label" htmlFor="custom-event-cpi">
                Inflation Effect
              </label>
              <select
                id="custom-event-cpi"
                className="simple-select"
                value={evInflation}
                onChange={(e) => setEvInflation(e.target.value as 'up' | 'down' | 'neutral')}
              >
                <option value="up">Spikes Prices (+CPI)</option>
                <option value="down">Cools Prices (-CPI)</option>
                <option value="neutral">Neutral</option>
              </select>
            </div>
          </div>

          <div>
            <div className="slider-label-row" style={{ marginBottom: 4 }}>
              <span>Intensity</span>
              <span className="mono" style={{ fontSize: 11.5, color: '#e0a943' }}>
                {evSeverity}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={evSeverity}
              onChange={(e) => setEvSeverity(Number(e.target.value))}
            />
          </div>

          <button
            id="add-custom-event-btn"
            type="submit"
            className="builder-primary-btn"
            disabled={!evName.trim() || (evTargetKind === 'countries' && evCountries.length === 0)}
          >
            <Plus size={13} /> Add Force to Simulation
          </button>
        </form>

        {/* Active User-Invented Forces List */}
        {customEvents.length > 0 && (
          <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-hairline)' }}>
            <div className="metric-cell-label" style={{ marginBottom: 6 }}>
              Active Custom Forces ({customEvents.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {customEvents.map((ev) => (
                <div key={ev.id} className="graph-path-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 500, color: ev.polarity === 'boom' ? '#9ee8cc' : '#f5bab3' }}>
                      {ev.name}
                    </span>
                    <button
                      type="button"
                      className="reset-btn"
                      onClick={() => onRemoveCustomEvent(ev.id)}
                      aria-label={`Remove ${ev.name}`}
                    >
                      <X size={10} />
                    </button>
                  </div>
                  <div className="slider-label-row" style={{ fontSize: 10.5, marginBottom: 4 }}>
                    <span style={{ color: '#657c91' }}>
                      {ev.targetKind === 'global'
                        ? 'Global'
                        : ev.targetKind === 'region'
                          ? ev.targetRegion
                          : ev.targetKind === 'countries'
                            ? (ev.targetIso3 ?? []).join(', ')
                            : PROFILE_LABELS[ev.targetProfile ?? 'energy_importers']}{' '}
                      · {ev.sector}
                    </span>
                    <span className="mono" style={{ color: '#e0a943' }}>
                      {ev.severity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    value={ev.severity}
                    onChange={(e) => onUpdateCustomEventSeverity(ev.id, Number(e.target.value))}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </article>

      {/* Right Column Stack: Direct Country Shocks + Save / Share My Scenarios */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Card 2: Target Any Country Directly */}
        <article className="resource-card builder-card">
          <div>
            <div className="metric-cell-label" style={{ color: '#e07a52', marginBottom: 3 }}>
              DIRECT COUNTRY SHOCKS
            </div>
            <h2 className="serif" style={{ margin: 0, fontSize: 21, fontWeight: 400, color: '#eef0ea' }}>
              Shock Any Economy Directly
            </h2>
          </div>

          <div className="builder-row-2">
            <div>
              <label className="builder-label" htmlFor="builder-country-select">
                Economy (214 mapped)
              </label>
              <select
                id="builder-country-select"
                className="simple-select"
                value={csIso3}
                onChange={(e) => setCsIso3(e.target.value)}
              >
                {sortedCountries.map((c) => (
                  <option key={c.iso3} value={c.iso3}>
                    {c.name} ({c.iso3})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="builder-label" htmlFor="builder-shock-type">
                Shock Type
              </label>
              <select
                id="builder-shock-type"
                className="simple-select"
                value={csType}
                onChange={(e) => setCsType(e.target.value as CountryShockOverride['type'])}
              >
                <option value="war_conflict">War / Military Strike</option>
                <option value="export_ban">Export Ban / Embargo</option>
                <option value="industrial_halt">Industrial Halt</option>
                <option value="financial_crisis">Sovereign Debt Crisis</option>
              </select>
            </div>
          </div>

          <div className="slider-label-row">
            <span>Severity</span>
            <span className="mono" style={{ fontSize: 11.5, color: '#e0524c' }}>
              {csSeverity}%
            </span>
          </div>
          <input
            type="range"
            min={20}
            max={100}
            step={5}
            value={csSeverity}
            onChange={(e) => setCsSeverity(Number(e.target.value))}
          />

          <button
            id="builder-add-country-shock-btn"
            type="button"
            className="builder-secondary-btn"
            onClick={() =>
              onAddOrUpdateCountryShock({
                iso3: csIso3,
                type: csType,
                severity: csSeverity,
              })
            }
          >
            <Flame size={12} /> Apply Country Shock
          </button>

          {simConfig.countryShocks.length > 0 && (
            <div className="tag-list">
              {simConfig.countryShocks.map((cs) => (
                <button
                  key={cs.iso3}
                  type="button"
                  className="driver-chip"
                  style={{ borderColor: 'rgba(207, 63, 63, 0.5)', color: '#f5bab3' }}
                  onClick={() => onRemoveCountryShock(cs.iso3)}
                >
                  <span>
                    {COUNTRY_BY_ISO3.get(cs.iso3)?.name ?? cs.iso3} · {cs.type.replace('_', ' ')} ({cs.severity}%)
                  </span>
                  <X size={10} />
                </button>
              ))}
            </div>
          )}
        </article>

        {/* Card 3: Save, Load, Share & Export My Scenarios */}
        <article className="resource-card builder-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <div className="metric-cell-label" style={{ color: '#2d9d78', marginBottom: 3 }}>
                MY SCENARIOS &amp; SHARING
              </div>
              <h2 className="serif" style={{ margin: 0, fontSize: 21, fontWeight: 400, color: '#eef0ea' }}>
                Save &amp; Share Scenarios
              </h2>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleImportFile(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="reset-btn"
                onClick={() => fileInputRef.current?.click()}
                title="Import a saved scenario JSON file"
              >
                <Upload size={11} /> Import
              </button>
            </div>
          </div>

          {importError && (
            <div style={{ fontSize: 11, color: '#e0524c' }}>{importError}</div>
          )}

          {/* Save Current Active Mix */}
          <form
            className="builder-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!saveName.trim() || !shockActive) return;
              onSaveScenario(saveName.trim(), saveTagline.trim());
              setSaveName('');
              setSaveTagline('');
            }}
          >
            <input
              id="save-scenario-name-input"
              type="text"
              className="builder-input"
              placeholder={
                shockActive
                  ? 'Name your current simulation...'
                  : 'Activate any force first to save a scenario...'
              }
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              disabled={!shockActive}
              maxLength={80}
            />
            <input
              id="save-scenario-note-input"
              type="text"
              className="builder-input"
              placeholder="Optional short note (e.g. Q4 oil + AI stress test)"
              value={saveTagline}
              onChange={(e) => setSaveTagline(e.target.value)}
              disabled={!shockActive}
              maxLength={140}
            />
            <div className="builder-row-2">
              <button
                id="save-scenario-submit-btn"
                type="submit"
                className="builder-primary-btn"
                disabled={!shockActive || !saveName.trim()}
              >
                <BookmarkPlus size={13} /> Save Scenario
              </button>
              <button
                id="copy-current-share-link-btn"
                type="button"
                className="builder-secondary-btn"
                disabled={!shockActive}
                onClick={() => void handleCopyShareLink(simConfig, '__current__', saveName)}
              >
                {copiedId === '__current__' ? (
                  <>
                    <Check size={12} color="#38c48d" /> Link Copied
                  </>
                ) : (
                  <>
                    <Link2 size={12} /> Copy Share Link
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Saved Scenarios List */}
          {savedScenarios.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, paddingTop: 6, borderTop: '1px solid var(--border-hairline)' }}>
              <div className="metric-cell-label">
                Saved on This Device ({savedScenarios.length})
              </div>
              {savedScenarios.map((sc) => (
                <div key={sc.id} className="graph-path-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 500, color: '#eef0ea' }}>{sc.name}</div>
                      {sc.tagline && (
                        <div style={{ fontSize: 10.5, color: '#657c91', marginTop: 1 }}>{sc.tagline}</div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="news-sim-btn"
                        onClick={() => onLoadSavedScenario(sc)}
                        title="Load this scenario"
                      >
                        <Play size={10} /> Run
                      </button>
                      <button
                        type="button"
                        className="reset-btn"
                        onClick={() =>
                          void handleCopyShareLink(
                            { ...sc.config, activePresetId: sc.id },
                            sc.id,
                            sc.name
                          )
                        }
                        title="Copy shareable link"
                      >
                        {copiedId === sc.id ? <Check size={10} color="#38c48d" /> : <Link2 size={10} />}
                      </button>
                      <button
                        type="button"
                        className="reset-btn"
                        onClick={() => handleExportScenarioJson(sc)}
                        title="Download JSON"
                      >
                        <Download size={10} />
                      </button>
                      <button
                        type="button"
                        className="reset-btn"
                        onClick={() => onDeleteSavedScenario(sc.id)}
                        title="Delete saved scenario"
                      >
                        <Trash2 size={10} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 11.5, color: '#657c91', paddingTop: 4 }}>
              Saved scenarios appear here and in the Map’s scenario dropdown automatically.
            </div>
          )}
        </article>
      </div>
    </div>
  );
};
