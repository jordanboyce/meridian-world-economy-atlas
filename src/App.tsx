import { useEffect, useMemo, useState } from 'react';
import { Database, Globe2, SlidersHorizontal } from 'lucide-react';
import { ControlDock } from './components/ControlDock';
import { FrontierLabView } from './components/FrontierLabView';
import { InspectorDrawer } from './components/InspectorDrawer';
import type { SuggestedNewsShock } from './components/LiveNewsPanel';
import { SourcesView } from './components/SourcesView';
import { WorldMap } from './components/WorldMap';
import {
  TOTAL_WORLD_GDP_USD,
  WEIGHTED_WORLD_STABILITY,
  WORLD_ECONOMY_DATA,
} from './data/dataset';
import {
  buildSupplyGraph,
  computeGlobalGraphAnalytics,
} from './engine/graphAnalytics';
import { EMPTY_SIMULATION, hasActiveShock, runSimulation } from './engine/simulator';
import type {
  CountryShockOverride,
  MapLens,
  ScenarioPreset,
  SimulationConfig,
} from './types/economy';
import { formatPct, formatUsdCompact } from './utils/format';

type AppTab = 'atlas' | 'lab' | 'sources';

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('atlas');
  const [lens, setLens] = useState<MapLens>('stability');
  const [showCorridors, setShowCorridors] = useState(true);
  const [showChokepoints, setShowChokepoints] = useState(true);

  const [selectedCountryIso3, setSelectedCountryIso3] = useState<string | null>(null);
  const [selectedChokepointId, setSelectedChokepointId] = useState<string | null>(null);

  const [simConfig, setSimConfig] = useState<SimulationConfig>(EMPTY_SIMULATION);
  const [isPlayingTimeline, setIsPlayingTimeline] = useState(false);

  const shockActive = hasActiveShock(simConfig);

  const simulation = useMemo(
    () => runSimulation(WORLD_ECONOMY_DATA, simConfig),
    [simConfig]
  );

  const supplyGraph = useMemo(
    () => buildSupplyGraph(WORLD_ECONOMY_DATA, simConfig),
    [simConfig]
  );

  const graphAnalytics = useMemo(
    () => computeGlobalGraphAnalytics(WORLD_ECONOMY_DATA, simConfig),
    [simConfig]
  );

  useEffect(() => {
    if (!isPlayingTimeline || !shockActive) return;
    const timer = window.setInterval(() => {
      setSimConfig((prev) => ({
        ...prev,
        durationMonths: prev.durationMonths >= 24 ? 1 : prev.durationMonths + 1,
      }));
    }, 650);
    return () => window.clearInterval(timer);
  }, [isPlayingTimeline, shockActive]);

  const handleApplyPreset = (preset: ScenarioPreset) => {
    setSimConfig({
      chokepointShocks: { ...preset.config.chokepointShocks },
      resourceShocks: { ...preset.config.resourceShocks },
      techShifts: { ...preset.config.techShifts },
      countryShocks: preset.config.countryShocks.map((c) => ({ ...c })),
      durationMonths: preset.config.durationMonths,
      activePresetId: preset.id,
    });
    setLens('shock');
    setIsPlayingTimeline(false);
  };

  const handleResetSimulation = () => {
    setSimConfig(EMPTY_SIMULATION);
    setIsPlayingTimeline(false);
    if (lens === 'shock') setLens('stability');
  };

  const handleSetChokepointShock = (cpId: string, severity: number) => {
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      chokepointShocks: { ...prev.chokepointShocks, [cpId]: severity },
    }));
    if (severity > 0 && lens === 'stability') setLens('shock');
  };

  const handleSetResourceShock = (resId: string, deficit: number) => {
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      resourceShocks: { ...prev.resourceShocks, [resId]: deficit },
    }));
    if (deficit > 0 && lens === 'stability') setLens('shock');
  };

  const handleSetTechShift = (shiftId: string, intensity: number) => {
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      techShifts: { ...prev.techShifts, [shiftId]: intensity },
    }));
    if (intensity > 0 && lens === 'stability') setLens('shock');
  };

  const handleToggleCountryShock = (
    iso3: string,
    type: CountryShockOverride['type']
  ) => {
    setSimConfig((prev) => {
      const existing = prev.countryShocks.find((s) => s.iso3 === iso3);
      const nextShocks =
        existing && existing.type === type
          ? prev.countryShocks.filter((s) => s.iso3 !== iso3)
          : [
              ...prev.countryShocks.filter((s) => s.iso3 !== iso3),
              { iso3, type, severity: 80 },
            ];
      return { ...prev, activePresetId: null, countryShocks: nextShocks };
    });
    setLens('shock');
  };

  const handleRemoveCountryShock = (iso3: string) => {
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      countryShocks: prev.countryShocks.filter((s) => s.iso3 !== iso3),
    }));
  };

  const handleApplyNewsShock = (shock: SuggestedNewsShock) => {
    if (shock.kind === 'chokepoint') {
      handleSetChokepointShock(shock.targetId, 70);
      setLens('shock');
    } else if (shock.kind === 'resource') {
      handleSetResourceShock(shock.targetId, 45);
      setLens('shock');
    } else if (shock.kind === 'tech') {
      handleSetTechShift(shock.targetId, 65);
      setLens('shock');
    } else if (shock.kind === 'country_war') {
      handleToggleCountryShock(shock.targetId, 'war_conflict');
    }
  };

  const handleSelectCountry = (iso3: string) => {
    setSelectedChokepointId(null);
    setSelectedCountryIso3(iso3);
  };

  const handleSelectChokepoint = (cpId: string) => {
    setSelectedCountryIso3(null);
    setSelectedChokepointId(cpId);
  };

  const handleClearSelection = () => {
    setSelectedCountryIso3(null);
    setSelectedChokepointId(null);
  };

  const postShockWeightedStability = useMemo(() => {
    if (!shockActive) return WEIGHTED_WORLD_STABILITY;
    let total = 0;
    let weighted = 0;
    for (const c of WORLD_ECONOMY_DATA.countries) {
      const g = c.metrics.gdpUsd ?? 0;
      if (g <= 0) continue;
      total += g;
      weighted += g * (simulation.countryImpacts[c.iso3]?.postShockStability ?? c.stabilityScore);
    }
    return Math.round(weighted / Math.max(1, total));
  }, [shockActive, simulation.countryImpacts]);

  const stabilityDeltaWorld = postShockWeightedStability - WEIGHTED_WORLD_STABILITY;

  return (
    <div className="atlas-shell">
      {/* Ultra-Clean Top Bar */}
      <header className="top-bar">
        <div className="brand-lockup">
          <h1 className="brand-title">MERIDIAN</h1>
          <span className="brand-subtitle">World Economy Atlas</span>
        </div>

        <div className="kpi-strip" aria-label="Live global economic telemetry">
          <div className="kpi-chip">
            <span className="kpi-label">Global GDP</span>
            <span className="kpi-value">{formatUsdCompact(TOTAL_WORLD_GDP_USD)}</span>
          </div>
          <div className="kpi-chip">
            <span className="kpi-label">Stability</span>
            <span
              className={`kpi-value ${
                postShockWeightedStability >= 65
                  ? 'positive'
                  : postShockWeightedStability >= 50
                    ? 'warning'
                    : 'negative'
              }`}
            >
              {postShockWeightedStability}/100
              {shockActive && stabilityDeltaWorld !== 0 && (
                <span
                  style={{
                    fontSize: 11,
                    color: stabilityDeltaWorld > 0 ? '#38c48d' : '#e0524c',
                  }}
                >
                  ({stabilityDeltaWorld > 0 ? `+${stabilityDeltaWorld}` : stabilityDeltaWorld})
                </span>
              )}
            </span>
          </div>
          {shockActive ? (
            <>
              <div className="kpi-chip">
                <span className="kpi-label">Δ World GDP</span>
                <span
                  className={`kpi-value ${
                    simulation.worldGdpDeltaPct > 0.1
                      ? 'positive'
                      : simulation.worldGdpDeltaPct < -0.1
                        ? 'negative'
                        : ''
                  }`}
                >
                  {formatPct(simulation.worldGdpDeltaPct, 2, true)}
                </span>
              </div>
              <div className="kpi-chip">
                <span className="kpi-label">CPI Shift</span>
                <span
                  className={`kpi-value ${
                    simulation.globalInflationSpikePct > 0.2
                      ? 'warning'
                      : simulation.globalInflationSpikePct < -0.2
                        ? 'positive'
                        : ''
                  }`}
                >
                  {simulation.globalInflationSpikePct > 0 ? '+' : ''}
                  {simulation.globalInflationSpikePct.toFixed(2)} pp
                </span>
              </div>
            </>
          ) : (
            <div className="kpi-chip">
              <span className="kpi-label">Live Data</span>
              <span className="kpi-value" style={{ fontSize: 11.5, color: '#9bb0c2' }}>
                214 Economies · WB / IMF / Comtrade
              </span>
            </div>
          )}
        </div>

        <nav className="view-tabs" aria-label="Primary views">
          <button
            id="tab-atlas"
            type="button"
            className={`view-tab-btn ${activeTab === 'atlas' ? 'active' : ''}`}
            onClick={() => setActiveTab('atlas')}
          >
            <Globe2 size={14} /> Map
          </button>
          <button
            id="tab-lab"
            type="button"
            className={`view-tab-btn ${activeTab === 'lab' ? 'active' : ''}`}
            onClick={() => setActiveTab('lab')}
          >
            <SlidersHorizontal size={14} /> Lab
          </button>
          <button
            id="tab-sources"
            type="button"
            className={`view-tab-btn ${activeTab === 'sources' ? 'active' : ''}`}
            onClick={() => setActiveTab('sources')}
          >
            <Database size={14} /> Sources
          </button>
        </nav>
      </header>

      {activeTab === 'atlas' && (
        <div className="atlas-workspace">
          <ControlDock
            lens={lens}
            onChangeLens={setLens}
            showCorridors={showCorridors}
            onToggleCorridors={() => setShowCorridors((v) => !v)}
            showChokepoints={showChokepoints}
            onToggleChokepoints={() => setShowChokepoints((v) => !v)}
            simConfig={simConfig}
            simulation={simulation}
            onApplyPreset={handleApplyPreset}
            onResetSimulation={handleResetSimulation}
            onRemoveChokepoint={(id) => handleSetChokepointShock(id, 0)}
            onRemoveResource={(id) => handleSetResourceShock(id, 0)}
            onRemoveTechShift={(id) => handleSetTechShift(id, 0)}
            onRemoveCountryShock={handleRemoveCountryShock}
            onOpenLab={() => setActiveTab('lab')}
            onSelectCountry={handleSelectCountry}
          />

          <WorldMap
            lens={lens}
            showCorridors={showCorridors}
            showChokepoints={showChokepoints}
            showResourceHubs={false}
            selectedCountryIso3={selectedCountryIso3}
            selectedChokepointId={selectedChokepointId}
            simulation={simulation}
            simConfig={simConfig}
            isPlayingTimeline={isPlayingTimeline}
            onTogglePlayTimeline={() => setIsPlayingTimeline((v) => !v)}
            onChangeDuration={(m) => setSimConfig((prev) => ({ ...prev, durationMonths: m }))}
            onSelectCountry={handleSelectCountry}
            onSelectChokepoint={handleSelectChokepoint}
          />

          <InspectorDrawer
            selectedCountryIso3={selectedCountryIso3}
            selectedChokepointId={selectedChokepointId}
            simulation={simulation}
            simConfig={simConfig}
            supplyGraph={supplyGraph}
            graphAnalytics={graphAnalytics}
            onSelectCountry={handleSelectCountry}
            onSelectChokepoint={handleSelectChokepoint}
            onClearSelection={handleClearSelection}
            onToggleCountryShock={handleToggleCountryShock}
            onSetChokepointShock={handleSetChokepointShock}
            onApplyNewsShock={handleApplyNewsShock}
          />
        </div>
      )}

      {activeTab === 'lab' && (
        <FrontierLabView
          simConfig={simConfig}
          simulation={simulation}
          activeSynergies={simulation.activeSynergies}
          supplyGraph={supplyGraph}
          graphAnalytics={graphAnalytics}
          isPlayingTimeline={isPlayingTimeline}
          onTogglePlayTimeline={() => setIsPlayingTimeline((v) => !v)}
          onChangeDuration={(m) => setSimConfig((prev) => ({ ...prev, durationMonths: m }))}
          onSetTechShift={handleSetTechShift}
          onSetResourceShock={handleSetResourceShock}
          onSetChokepointShock={handleSetChokepointShock}
          onRemoveCountryShock={handleRemoveCountryShock}
          onApplyPreset={handleApplyPreset}
          onResetAll={handleResetSimulation}
          onInspectCountryOnMap={(iso3) => {
            if (hasActiveShock(simConfig)) setLens('shock');
            handleSelectCountry(iso3);
            setActiveTab('atlas');
          }}
          onInspectChokepointOnMap={(cpId) => {
            if (hasActiveShock(simConfig)) setLens('shock');
            handleSelectChokepoint(cpId);
            setActiveTab('atlas');
          }}
          onReturnToMap={() => {
            if (hasActiveShock(simConfig)) setLens('shock');
            setActiveTab('atlas');
          }}
        />
      )}

      {activeTab === 'sources' && <SourcesView />}
    </div>
  );
}

export default App;
