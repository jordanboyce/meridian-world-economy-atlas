import { useEffect, useMemo, useState } from 'react';
import { Database, Globe2, SlidersHorizontal, TrendingUp } from 'lucide-react';
import { ControlDock } from './components/ControlDock';
import { FrontierLabView } from './components/FrontierLabView';
import { InspectorDrawer } from './components/InspectorDrawer';
import type { SuggestedNewsShock } from './components/LiveNewsPanel';
import { MarketsView } from './components/MarketsView';
import { SourcesView } from './components/SourcesView';
import { WorldMap } from './components/WorldMap';
import {
  TOTAL_WORLD_GDP_USD,
  WEIGHTED_WORLD_STABILITY,
  WORLD_ECONOMY_DATA,
} from './data/dataset';
import { SCENARIO_PRESETS } from './data/reference/scenarios';
import {
  buildSupplyGraph,
  computeGlobalGraphAnalytics,
} from './engine/graphAnalytics';
import {
  type MarketAssumptionOverrides,
  runMarketProbabilisticSimulation,
} from './engine/marketSimulator';
import { runLivePriorMonteCarlo } from './engine/probabilistic';
import { EMPTY_SIMULATION, hasActiveShock, runSimulation } from './engine/simulator';
import { mergeWhatIfIntoConfig } from './engine/whatIfRouter';
import { useLiveMarkets } from './hooks/useLiveMarkets';
import {
  DEFAULT_MC_OPTIONS,
  useProbabilisticSimulation,
} from './hooks/useProbabilisticSimulation';
import type {
  CountryShockOverride,
  CustomEventRule,
  LivePriorSignal,
  MapLens,
  MonteCarloOptions,
  RiskDisplayMode,
  SavedCustomScenario,
  ScenarioPreset,
  SimulationConfig,
  UncertaintyRegime,
  WhatIfCatalogMatch,
  WhatIfResolution,
} from './types/economy';
import {
  decodeSimulationFromHash,
  loadSavedScenarios,
  persistSavedScenarios,
} from './utils/customScenarios';
import { formatPct, formatUsdCompact } from './utils/format';

type AppTab = 'atlas' | 'lab' | 'markets' | 'sources';

function readInitialSimulation(): { config: SimulationConfig; fromShare: boolean } {
  if (typeof window !== 'undefined' && window.location.hash) {
    const decoded = decodeSimulationFromHash(window.location.hash);
    if (decoded && hasActiveShock(decoded.config)) {
      return { config: decoded.config, fromShare: true };
    }
  }
  return { config: EMPTY_SIMULATION, fromShare: false };
}

export function App() {
  const initialSim = useMemo(() => readInitialSimulation(), []);
  const [activeTab, setActiveTab] = useState<AppTab>('atlas');
  const [lens, setLens] = useState<MapLens>(initialSim.fromShare ? 'shock' : 'stability');
  const [showCorridors, setShowCorridors] = useState(true);
  const [showChokepoints, setShowChokepoints] = useState(true);

  const [selectedCountryIso3, setSelectedCountryIso3] = useState<string | null>(null);
  const [selectedChokepointId, setSelectedChokepointId] = useState<string | null>(null);

  const [simConfig, setSimConfig] = useState<SimulationConfig>(initialSim.config);
  const [mcOptions, setMcOptions] = useState<MonteCarloOptions>(DEFAULT_MC_OPTIONS);
  const [marketOverrides, setMarketOverrides] = useState<MarketAssumptionOverrides>({
    empiricalBetaScale: 1.0,
    structuralShockScale: 1.0,
  });
  const [riskDisplayMode, setRiskDisplayMode] = useState<RiskDisplayMode>('median');
  const [livePriorSignals, setLivePriorSignals] = useState<LivePriorSignal[] | null>(null);
  const [lastWhatIf, setLastWhatIf] = useState<WhatIfResolution | null>(null);
  const [savedScenarios, setSavedScenarios] = useState<SavedCustomScenario[]>(() =>
    loadSavedScenarios()
  );
  const [isPlayingTimeline, setIsPlayingTimeline] = useState(false);

  const shockActive = hasActiveShock(simConfig);

  const simulation = useMemo(
    () => runSimulation(WORLD_ECONOMY_DATA, simConfig),
    [simConfig]
  );

  const { probabilistic, isComputing: isComputingMc } = useProbabilisticSimulation(
    simConfig,
    mcOptions,
    livePriorSignals
  );

  const liveMarkets = useLiveMarkets();

  const marketSim = useMemo(
    () =>
      runMarketProbabilisticSimulation(
        liveMarkets.quotes,
        simConfig,
        simulation,
        probabilistic,
        mcOptions,
        marketOverrides
      ),
    [liveMarkets.quotes, simConfig, simulation, probabilistic, mcOptions, marketOverrides]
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
    setLivePriorSignals(null);
    setSimConfig({
      chokepointShocks: { ...preset.config.chokepointShocks },
      resourceShocks: { ...preset.config.resourceShocks },
      techShifts: { ...preset.config.techShifts },
      countryShocks: preset.config.countryShocks.map((c) => ({ ...c })),
      customEvents: (preset.config.customEvents ?? []).map((e) => ({ ...e })),
      durationMonths: preset.config.durationMonths,
      activePresetId: preset.id,
    });
    setLens('shock');
    setIsPlayingTimeline(false);
  };

  const handleLoadSavedScenario = (scenario: SavedCustomScenario) => {
    setSimConfig({
      chokepointShocks: { ...scenario.config.chokepointShocks },
      resourceShocks: { ...scenario.config.resourceShocks },
      techShifts: { ...scenario.config.techShifts },
      countryShocks: scenario.config.countryShocks.map((c) => ({ ...c })),
      customEvents: (scenario.config.customEvents ?? []).map((e) => ({ ...e })),
      durationMonths: scenario.config.durationMonths,
      activePresetId: scenario.id,
    });
    setLens('shock');
    setIsPlayingTimeline(false);
  };

  const handleSaveCurrentScenario = (name: string, tagline: string) => {
    const cleanName = name.trim();
    if (!cleanName || !hasActiveShock(simConfig)) return;
    const { activePresetId: _ignored, ...restCfg } = simConfig;
    const newScenario: SavedCustomScenario = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName.slice(0, 80),
      tagline: tagline.trim().slice(0, 140),
      createdAt: new Date().toISOString(),
      config: {
        chokepointShocks: { ...restCfg.chokepointShocks },
        resourceShocks: { ...restCfg.resourceShocks },
        techShifts: { ...restCfg.techShifts },
        countryShocks: restCfg.countryShocks.map((c) => ({ ...c })),
        customEvents: (restCfg.customEvents ?? []).map((e) => ({ ...e })),
        durationMonths: restCfg.durationMonths,
      },
    };
    setSavedScenarios((prev) => {
      const next = [newScenario, ...prev];
      persistSavedScenarios(next);
      return next;
    });
    setSimConfig((prev) => ({ ...prev, activePresetId: newScenario.id }));
  };

  const handleImportScenario = (scenario: SavedCustomScenario) => {
    setSavedScenarios((prev) => {
      const next = [scenario, ...prev];
      persistSavedScenarios(next);
      return next;
    });
    handleLoadSavedScenario(scenario);
  };

  const handleDeleteSavedScenario = (id: string) => {
    setSavedScenarios((prev) => {
      const next = prev.filter((s) => s.id !== id);
      persistSavedScenarios(next);
      return next;
    });
    setSimConfig((prev) => (prev.activePresetId === id ? { ...prev, activePresetId: null } : prev));
  };

  const handleResetSimulation = () => {
    setLivePriorSignals(null);
    setLastWhatIf(null);
    setRiskDisplayMode('median');
    setSimConfig(EMPTY_SIMULATION);
    setIsPlayingTimeline(false);
    if (lens === 'shock') setLens('stability');
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#sim=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  const handleApplyWhatIf = (resolution: WhatIfResolution, stackMode: boolean) => {
    setLivePriorSignals(null);
    setLastWhatIf(resolution);
    setSimConfig((prev) =>
      stackMode
        ? mergeWhatIfIntoConfig(prev, resolution.config)
        : {
            chokepointShocks: { ...resolution.config.chokepointShocks },
            resourceShocks: { ...resolution.config.resourceShocks },
            techShifts: { ...resolution.config.techShifts },
            countryShocks: resolution.config.countryShocks.map((c) => ({ ...c })),
            customEvents: (resolution.config.customEvents ?? []).map((e) => ({ ...e })),
            durationMonths: resolution.config.durationMonths,
            activePresetId: resolution.matchedPresetId,
          }
    );
    setLens('shock');
    setIsPlayingTimeline(false);
  };

  const handleSelectWhatIfMatch = (match: WhatIfCatalogMatch, stackMode: boolean) => {
    setLivePriorSignals(null);
    if (match.kind === 'preset') {
      const preset = SCENARIO_PRESETS.find((p) => p.id === match.id);
      if (preset) {
        if (stackMode) {
          setSimConfig((prev) => mergeWhatIfIntoConfig(prev, preset.config));
        } else {
          handleApplyPreset(preset);
        }
      }
      return;
    }
    if (match.kind === 'saved') {
      const saved = savedScenarios.find((s) => s.id === match.id);
      if (saved) {
        if (stackMode) {
          setSimConfig((prev) => mergeWhatIfIntoConfig(prev, saved.config));
        } else {
          handleLoadSavedScenario(saved);
        }
      }
      return;
    }
    const baseCfg: Omit<SimulationConfig, 'activePresetId'> = {
      chokepointShocks: match.kind === 'chokepoint' ? { [match.id]: 80 } : {},
      resourceShocks: match.kind === 'resource' ? { [match.id]: 55 } : {},
      techShifts: match.kind === 'tech' ? { [match.id]: 80 } : {},
      countryShocks: [],
      customEvents: [],
      durationMonths: match.kind === 'tech' ? 12 : 6,
    };
    setSimConfig((prev) =>
      stackMode ? mergeWhatIfIntoConfig(prev, baseCfg) : { ...baseCfg, activePresetId: null }
    );
    setLens('shock');
    setIsPlayingTimeline(false);
  };

  const handleChangeMcRegime = (uncertaintyRegime: UncertaintyRegime) => {
    setMcOptions((prev) => ({ ...prev, uncertaintyRegime }));
  };

  const handleToggleReflexive = () => {
    setMcOptions((prev) => ({ ...prev, enableReflexiveFeedback: !prev.enableReflexiveFeedback }));
  };

  const handleRunLivePriors = (signals: LivePriorSignal[]) => {
    if (signals.length === 0) return;
    const { expectedConfig } = runLivePriorMonteCarlo(WORLD_ECONOMY_DATA, signals, {
      ...mcOptions,
      iterations: 60,
    });
    setLivePriorSignals(signals);
    setSimConfig(expectedConfig);
    setLens('shock');
    setIsPlayingTimeline(false);
  };

  const handleClearLivePriors = () => {
    setLivePriorSignals(null);
  };

  const handleApplyBreakingConfig = (cfg: Omit<SimulationConfig, 'activePresetId'>) => {
    setLivePriorSignals(null);
    setSimConfig({
      chokepointShocks: { ...cfg.chokepointShocks },
      resourceShocks: { ...cfg.resourceShocks },
      techShifts: { ...cfg.techShifts },
      countryShocks: cfg.countryShocks.map((c) => ({ ...c })),
      customEvents: (cfg.customEvents ?? []).map((e) => ({ ...e })),
      durationMonths: cfg.durationMonths,
      activePresetId: null,
    });
    setLens('shock');
    setIsPlayingTimeline(false);
  };

  const handleSetChokepointShock = (cpId: string, severity: number) => {
    setLivePriorSignals(null);
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      chokepointShocks: { ...prev.chokepointShocks, [cpId]: severity },
    }));
    if (severity > 0 && lens === 'stability') setLens('shock');
  };

  const handleSetResourceShock = (resId: string, deficit: number) => {
    setLivePriorSignals(null);
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      resourceShocks: { ...prev.resourceShocks, [resId]: deficit },
    }));
    if (deficit > 0 && lens === 'stability') setLens('shock');
  };

  const handleSetTechShift = (shiftId: string, intensity: number) => {
    setLivePriorSignals(null);
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      techShifts: { ...prev.techShifts, [shiftId]: intensity },
    }));
    if (intensity > 0 && lens === 'stability') setLens('shock');
  };

  const handleAddOrUpdateCountryShock = (shock: CountryShockOverride) => {
    setLivePriorSignals(null);
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      countryShocks: [
        ...prev.countryShocks.filter((s) => s.iso3 !== shock.iso3),
        shock,
      ],
    }));
    setLens('shock');
  };

  const handleToggleCountryShock = (
    iso3: string,
    type: CountryShockOverride['type']
  ) => {
    setLivePriorSignals(null);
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
    setLivePriorSignals(null);
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      countryShocks: prev.countryShocks.filter((s) => s.iso3 !== iso3),
    }));
  };

  const handleAddCustomEvent = (event: CustomEventRule) => {
    setLivePriorSignals(null);
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      customEvents: [...(prev.customEvents ?? []), event],
    }));
    setLens('shock');
  };

  const handleUpdateCustomEventSeverity = (id: string, severity: number) => {
    setLivePriorSignals(null);
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      customEvents: (prev.customEvents ?? []).map((e) =>
        e.id === id ? { ...e, severity } : e
      ),
    }));
  };

  const handleRemoveCustomEvent = (id: string) => {
    setLivePriorSignals(null);
    setSimConfig((prev) => ({
      ...prev,
      activePresetId: null,
      customEvents: (prev.customEvents ?? []).filter((e) => e.id !== id),
    }));
  };

  const handleApplyNewsShock = (shock: SuggestedNewsShock) => {
    setLivePriorSignals(null);
    if (shock.kind === 'chokepoint') {
      handleSetChokepointShock(shock.targetId, 70);
      setLens('shock');
    } else if (shock.kind === 'resource') {
      const normalized =
        shock.targetId === 'semiconductors'
          ? 'advanced_semiconductors'
          : shock.targetId === 'grains'
            ? 'staple_grains'
            : shock.targetId;
      handleSetResourceShock(normalized, 45);
      setLens('shock');
    } else if (shock.kind === 'tech') {
      const normalized =
        shock.targetId === 'trade_war_sanctions' ? 'sanctions_trade_war' : shock.targetId;
      handleSetTechShift(normalized, 65);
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
                <span className="kpi-label">
                  Δ World GDP{probabilistic.iterations > 0 ? ' (P10–P90)' : ''}
                </span>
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
                  {probabilistic.iterations > 0 && (
                    <span style={{ fontSize: 10, color: '#9bb0c2', marginLeft: 5, fontWeight: 400 }}>
                      [{formatPct(probabilistic.worldGdp.p10, 1, true)}..{formatPct(probabilistic.worldGdp.p90, 1, true)}]
                    </span>
                  )}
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
            id="tab-markets"
            type="button"
            className={`view-tab-btn ${activeTab === 'markets' ? 'active' : ''}`}
            onClick={() => setActiveTab('markets')}
          >
            <TrendingUp size={14} /> Markets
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
            probabilistic={probabilistic}
            marketSim={marketSim}
            mcOptions={mcOptions}
            isComputingMc={isComputingMc}
            onChangeMcRegime={handleChangeMcRegime}
            onToggleReflexive={handleToggleReflexive}
            onClearLivePriors={handleClearLivePriors}
            lastWhatIf={lastWhatIf}
            onApplyWhatIf={handleApplyWhatIf}
            onSelectWhatIfMatch={handleSelectWhatIfMatch}
            onDismissWhatIf={() => setLastWhatIf(null)}
            savedScenarios={savedScenarios}
            onApplyPreset={handleApplyPreset}
            onLoadSavedScenario={handleLoadSavedScenario}
            onSaveScenario={handleSaveCurrentScenario}
            onResetSimulation={handleResetSimulation}
            onRemoveChokepoint={(id) => handleSetChokepointShock(id, 0)}
            onRemoveResource={(id) => handleSetResourceShock(id, 0)}
            onRemoveTechShift={(id) => handleSetTechShift(id, 0)}
            onRemoveCountryShock={handleRemoveCountryShock}
            onRemoveCustomEvent={handleRemoveCustomEvent}
            onOpenLab={() => setActiveTab('lab')}
            onOpenMarkets={() => setActiveTab('markets')}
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
            probabilistic={probabilistic}
            riskDisplayMode={riskDisplayMode}
            onChangeRiskDisplayMode={setRiskDisplayMode}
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
            probabilistic={probabilistic}
            simConfig={simConfig}
            supplyGraph={supplyGraph}
            graphAnalytics={graphAnalytics}
            onSelectCountry={handleSelectCountry}
            onSelectChokepoint={handleSelectChokepoint}
            onClearSelection={handleClearSelection}
            onToggleCountryShock={handleToggleCountryShock}
            onSetChokepointShock={handleSetChokepointShock}
            onApplyNewsShock={handleApplyNewsShock}
            onRunLivePriors={handleRunLivePriors}
            onApplyBreakingConfig={handleApplyBreakingConfig}
          />
        </div>
      )}

      {activeTab === 'lab' && (
        <FrontierLabView
          simConfig={simConfig}
          simulation={simulation}
          probabilistic={probabilistic}
          mcOptions={mcOptions}
          isComputingMc={isComputingMc}
          onChangeMcRegime={handleChangeMcRegime}
          onToggleReflexive={handleToggleReflexive}
          onClearLivePriors={handleClearLivePriors}
          lastWhatIf={lastWhatIf}
          onApplyWhatIf={handleApplyWhatIf}
          onSelectWhatIfMatch={handleSelectWhatIfMatch}
          onDismissWhatIf={() => setLastWhatIf(null)}
          activeSynergies={simulation.activeSynergies}
          supplyGraph={supplyGraph}
          graphAnalytics={graphAnalytics}
          savedScenarios={savedScenarios}
          isPlayingTimeline={isPlayingTimeline}
          onTogglePlayTimeline={() => setIsPlayingTimeline((v) => !v)}
          onChangeDuration={(m) => setSimConfig((prev) => ({ ...prev, durationMonths: m }))}
          onSetTechShift={handleSetTechShift}
          onSetResourceShock={handleSetResourceShock}
          onSetChokepointShock={handleSetChokepointShock}
          onAddOrUpdateCountryShock={handleAddOrUpdateCountryShock}
          onRemoveCountryShock={handleRemoveCountryShock}
          onAddCustomEvent={handleAddCustomEvent}
          onUpdateCustomEventSeverity={handleUpdateCustomEventSeverity}
          onRemoveCustomEvent={handleRemoveCustomEvent}
          onSaveScenario={handleSaveCurrentScenario}
          onImportScenario={handleImportScenario}
          onLoadSavedScenario={handleLoadSavedScenario}
          onDeleteSavedScenario={handleDeleteSavedScenario}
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

      {activeTab === 'markets' && (
        <MarketsView
          simConfig={simConfig}
          simulation={simulation}
          marketSim={marketSim}
          mcOptions={mcOptions}
          marketOverrides={marketOverrides}
          onChangeMarketOverrides={setMarketOverrides}
          isLoadingQuotes={liveMarkets.isLoading}
          isAddingSymbol={liveMarkets.isAddingSymbol}
          lookupError={liveMarkets.lookupError}
          fetchedAt={liveMarkets.fetchedAt}
          liveCount={liveMarkets.liveCount}
          totalCount={liveMarkets.benchmarks.length}
          lastWhatIf={lastWhatIf}
          savedScenarios={savedScenarios}
          onAddSymbol={liveMarkets.addSymbol}
          onRemoveCustomSymbol={liveMarkets.removeCustomSymbol}
          onRefreshMarkets={liveMarkets.refresh}
          onClearLookupError={liveMarkets.clearLookupError}
          onChangeMcRegime={handleChangeMcRegime}
          onToggleReflexive={handleToggleReflexive}
          onChangeDuration={(m) => setSimConfig((prev) => ({ ...prev, durationMonths: m }))}
          onApplyPreset={handleApplyPreset}
          onResetSimulation={handleResetSimulation}
          onApplyWhatIf={handleApplyWhatIf}
          onSelectWhatIfMatch={handleSelectWhatIfMatch}
          onDismissWhatIf={() => setLastWhatIf(null)}
          onOpenMap={() => setActiveTab('atlas')}
        />
      )}

      {activeTab === 'sources' && (
        <SourcesView
          simulation={simulation}
          probabilistic={probabilistic}
          onApplyBacktestConfig={(cfg) => {
            setLivePriorSignals(null);
            setSimConfig({ ...cfg, activePresetId: null });
            setLens('shock');
            setActiveTab('markets');
          }}
        />
      )}
    </div>
  );
}

export default App;
