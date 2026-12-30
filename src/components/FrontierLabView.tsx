import React, { useMemo, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Bot,
  Eye,
  HeartPulse,
  Landmark,
  Network,
  Pickaxe,
  RotateCcw,
  Search,
  Wrench,
  Zap,
} from 'lucide-react';
import { WORLD_ECONOMY_DATA } from '../data/dataset';
import { TECH_SHIFTS } from '../data/reference/techShifts';
import {
  chokepointNodeId,
  countryNodeId,
  findContagionPaths,
  type GlobalGraphAnalytics,
  type SupplyGraph,
} from '../engine/graphAnalytics';
import type {
  CountryShockOverride,
  CustomEventRule,
  GlobalSimulationResult,
  MonteCarloOptions,
  ProbabilisticSimulationResult,
  SavedCustomScenario,
  ScenarioPreset,
  SimulationConfig,
  UncertaintyRegime,
  WhatIfCatalogMatch,
  WhatIfResolution,
} from '../types/economy';
import { CustomScenarioBuilder } from './CustomScenarioBuilder';
import { SimulationImpactPanel } from './SimulationImpactPanel';
import { WhatIfOmnibar } from './WhatIfOmnibar';

interface FrontierLabViewProps {
  simConfig: SimulationConfig;
  simulation: GlobalSimulationResult;
  probabilistic: ProbabilisticSimulationResult;
  mcOptions: MonteCarloOptions;
  isComputingMc: boolean;
  onChangeMcRegime: (regime: UncertaintyRegime) => void;
  onToggleReflexive: () => void;
  onClearLivePriors: () => void;
  lastWhatIf: WhatIfResolution | null;
  onApplyWhatIf: (resolution: WhatIfResolution, stackMode: boolean) => void;
  onSelectWhatIfMatch: (match: WhatIfCatalogMatch, stackMode: boolean) => void;
  onDismissWhatIf: () => void;
  activeSynergies: string[];
  supplyGraph: SupplyGraph;
  graphAnalytics: GlobalGraphAnalytics;
  savedScenarios: SavedCustomScenario[];
  isPlayingTimeline: boolean;
  onTogglePlayTimeline: () => void;
  onChangeDuration: (months: number) => void;
  onSetTechShift: (shiftId: string, intensity: number) => void;
  onSetResourceShock: (resId: string, deficit: number) => void;
  onSetChokepointShock: (cpId: string, severity: number) => void;
  onAddOrUpdateCountryShock: (shock: CountryShockOverride) => void;
  onRemoveCountryShock: (iso3: string) => void;
  onAddCustomEvent: (event: CustomEventRule) => void;
  onUpdateCustomEventSeverity: (id: string, severity: number) => void;
  onRemoveCustomEvent: (id: string) => void;
  onSaveScenario: (name: string, tagline: string) => void;
  onImportScenario: (scenario: SavedCustomScenario) => void;
  onLoadSavedScenario: (scenario: SavedCustomScenario) => void;
  onDeleteSavedScenario: (id: string) => void;
  onApplyPreset: (preset: ScenarioPreset) => void;
  onResetAll: () => void;
  onInspectCountryOnMap: (iso3: string) => void;
  onInspectChokepointOnMap: (cpId: string) => void;
  onReturnToMap: () => void;
}

type LabTab =
  | 'builder'
  | 'power_climate'
  | 'ai_space'
  | 'bio_food'
  | 'finance'
  | 'conspiracy'
  | 'reserves'
  | 'chokepoints'
  | 'graph';

export const FrontierLabView: React.FC<FrontierLabViewProps> = ({
  simConfig,
  simulation,
  probabilistic,
  mcOptions,
  isComputingMc,
  onChangeMcRegime,
  onToggleReflexive,
  onClearLivePriors,
  lastWhatIf,
  onApplyWhatIf,
  onSelectWhatIfMatch,
  onDismissWhatIf,
  activeSynergies,
  supplyGraph,
  graphAnalytics,
  savedScenarios,
  isPlayingTimeline,
  onTogglePlayTimeline,
  onChangeDuration,
  onSetTechShift,
  onSetResourceShock,
  onSetChokepointShock,
  onAddOrUpdateCountryShock,
  onRemoveCountryShock,
  onAddCustomEvent,
  onUpdateCustomEventSeverity,
  onRemoveCustomEvent,
  onSaveScenario,
  onImportScenario,
  onLoadSavedScenario,
  onDeleteSavedScenario,
  onApplyPreset,
  onResetAll,
  onInspectCountryOnMap,
  onInspectChokepointOnMap,
  onReturnToMap,
}) => {
  const [tab, setTab] = useState<LabTab>('power_climate');
  const [query, setQuery] = useState('');
  const [blastOriginId, setBlastOriginId] = useState<string>(countryNodeId('TWN'));

  const blastPaths = useMemo(
    () => findContagionPaths(supplyGraph, blastOriginId, 3, 6),
    [supplyGraph, blastOriginId]
  );

  const activeCount =
    Object.values(simConfig.techShifts ?? {}).filter((v) => v > 0).length +
    Object.values(simConfig.resourceShocks).filter((v) => v > 0).length +
    Object.values(simConfig.chokepointShocks).filter((v) => v > 0).length +
    simConfig.countryShocks.filter((c) => c.severity > 0).length +
    (simConfig.customEvents ?? []).filter((e) => e.severity > 0).length;

  const q = query.trim().toLowerCase();

  const filteredShifts = TECH_SHIFTS.filter((s) => {
    if (q) {
      return (
        s.name.toLowerCase().includes(q) ||
        s.tagline.toLowerCase().includes(q) ||
        s.domain.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        (s.realityCheck?.toLowerCase().includes(q) ?? false) ||
        (s.searchAliases?.some((alias) => alias.toLowerCase().includes(q)) ?? false)
      );
    }
    if (tab === 'power_climate') return s.domain === 'power' || s.domain === 'climate';
    if (tab === 'ai_space') {
      return s.domain === 'ai' || s.domain === 'robotics' || s.domain === 'space' || s.domain === 'materials';
    }
    if (tab === 'bio_food') return s.domain === 'bio' || s.domain === 'food';
    if (tab === 'finance') return s.domain === 'war' || s.domain === 'finance';
    if (tab === 'conspiracy') return s.domain === 'conspiracy';
    return false;
  });

  const filteredResources = WORLD_ECONOMY_DATA.resources.filter(
    (r) => !q || r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q)
  );

  const filteredChokepoints = WORLD_ECONOMY_DATA.chokepoints.filter(
    (cp) => !q || cp.name.toLowerCase().includes(q) || cp.region.toLowerCase().includes(q)
  );

  const showShifts = q
    ? filteredShifts.length > 0
    : tab !== 'reserves' && tab !== 'chokepoints' && tab !== 'graph' && tab !== 'builder';
  const showResources = q ? filteredResources.length > 0 : tab === 'reserves';
  const showChokepoints = q ? filteredChokepoints.length > 0 : tab === 'chokepoints';
  const showGraph = !q && tab === 'graph';
  const showBuilder = !q && tab === 'builder';

  return (
    <main className="lab-workspace" id="frontier-lab-view">
      <div className="lab-main-scroll">
        <div className="lab-main-inner">
          {/* Clean Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 14,
              marginBottom: 18,
            }}
          >
          <div>
            <h1 className="page-heading" style={{ marginBottom: 4 }}>
              Simulation Lab
            </h1>
            <p className="page-lead" style={{ marginBottom: 0 }}>
              Combine any mix of frontier breakthroughs, physical resource shortages, and maritime chokepoint closures.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {activeCount > 0 && (
              <button
                type="button"
                className="reset-btn"
                style={{ padding: '7px 12px' }}
                onClick={onResetAll}
              >
                <RotateCcw size={13} /> Reset ({activeCount})
              </button>
            )}
            <button
              type="button"
              id="lab-view-map-btn"
              className="view-tab-btn active"
              style={{ border: '1px solid var(--tone-accent)', padding: '8px 14px' }}
              onClick={onReturnToMap}
            >
              View on Map <ArrowRight size={13} />
            </button>
          </div>
        </div>

        <WhatIfOmnibar
          savedScenarios={savedScenarios}
          hasActiveSimulation={activeCount > 0}
          lastResolution={lastWhatIf}
          compact={false}
          onApplyResolution={onApplyWhatIf}
          onSelectCatalogMatch={onSelectWhatIfMatch}
          onDismissResolution={onDismissWhatIf}
        />

        {/* Live Active Synergies Strip */}
        {activeSynergies.length > 0 && (
          <div
            style={{
              marginBottom: 16,
              padding: '9px 13px',
              borderRadius: 8,
              background: 'rgba(224, 169, 67, 0.09)',
              border: '1px solid rgba(224, 169, 67, 0.35)',
              fontSize: 12,
              color: '#f0d8a8',
            }}
          >
            <strong>Active Cross-System Interactions:</strong> {activeSynergies.join(' · ')}
          </div>
        )}

        {/* Simple Category Tabs + Search */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(
              [
                ['builder', 'Build Your Own', <Wrench size={12} key="w" />],
                ['power_climate', 'Power & Climate', <Zap size={12} key="z" />],
                ['ai_space', 'AI, Robots & Space', <Bot size={12} key="b" />],
                ['bio_food', 'Bio & Food', <HeartPulse size={12} key="h" />],
                ['finance', 'War & Finance', <Landmark size={12} key="f" />],
                ['conspiracy', 'Conspiracies', <Eye size={12} key="c" />],
                ['reserves', `Reserves (${WORLD_ECONOMY_DATA.resources.length})`, <Pickaxe size={12} key="p" />],
                ['chokepoints', `Chokepoints (${WORLD_ECONOMY_DATA.chokepoints.length})`, <Anchor size={12} key="a" />],
                ['graph', 'Graph Theory', <Network size={12} key="g" />],
              ] as const
            ).map(([key, label, icon]) => (
              <button
                key={key}
                id={`lab-tab-${key}`}
                type="button"
                className={`toggle-chip ${!q && tab === key ? 'active' : ''}`}
                style={{ padding: '6px 11px', fontSize: 12 }}
                onClick={() => {
                  setQuery('');
                  setTab(key);
                }}
              >
                {icon} {label}
              </button>
            ))}
          </div>

          <div className="map-search-box" style={{ width: 245, padding: '5px 10px' }}>
            <Search size={13} color="#657c91" />
            <input
              id="lab-search-input"
              type="text"
              className="map-search-input"
              placeholder="Search forces or theories (e.g. gold, ufo, bots)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        {!q && tab === 'conspiracy' && (
          <div
            id="conspiracy-framing-banner"
            style={{
              marginBottom: 16,
              padding: '10px 13px',
              borderRadius: 8,
              background: 'rgba(76, 156, 178, 0.08)',
              border: '1px solid rgba(76, 156, 178, 0.28)',
              fontSize: 12,
              color: '#b8cddc',
              lineHeight: 1.5,
            }}
          >
            <strong style={{ color: '#eef0ea' }}>Viral Theories &amp; “What-If” Stress Tests:</strong>{' '}
            Popular social-media theories modeled strictly as hypothetical economic experiments. Each card includes a factual reality check—drag any slider (or stack with real-world shocks) to watch the world react on the right.
          </div>
        )}

        {/* Clean Minimalist Cards */}
        <div className="resource-grid">
          {showShifts &&
            filteredShifts.map((shift) => {
              const val = simConfig.techShifts?.[shift.id] ?? 0;
              const isGood = shift.polarity === 'breakthrough';
              return (
                <article
                  key={shift.id}
                  className="resource-card"
                  style={
                    val > 0
                      ? {
                          borderColor: isGood
                            ? 'rgba(45, 157, 120, 0.7)'
                            : 'rgba(207, 63, 63, 0.65)',
                        }
                      : undefined
                  }
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 3,
                      }}
                    >
                      <span
                        className="mono"
                        style={{
                          fontSize: 10,
                          textTransform: 'uppercase',
                          color: isGood
                            ? '#38c48d'
                            : shift.polarity === 'wildcard'
                              ? '#e0524c'
                              : '#e0a943',
                        }}
                      >
                        {shift.domain === 'conspiracy' ? `what-if · ${shift.polarity}` : shift.polarity}
                      </span>
                      <span className="preset-tag">
                        {shift.domain === 'conspiracy' ? 'viral theory' : shift.domain}
                      </span>
                    </div>
                    <h2
                      className="serif"
                      style={{ margin: 0, fontSize: 21, fontWeight: 400, color: '#eef0ea' }}
                    >
                      {shift.name}
                    </h2>
                    <div style={{ fontSize: 12, color: '#9bb0c2', marginTop: 4 }}>{shift.tagline}</div>
                  </div>

                  <div style={{ fontSize: 11.5, color: '#9bb0c2', lineHeight: 1.45 }}>
                    <span style={{ color: '#45b88f', fontWeight: 600 }}>Wins: </span>
                    {shift.winnersSummary}
                    <br />
                    <span style={{ color: '#e07a52', fontWeight: 600 }}>Exposed: </span>
                    {shift.losersSummary}
                  </div>

                  {shift.realityCheck && (
                    <div
                      style={{
                        fontSize: 11,
                        color: '#9bb0c2',
                        lineHeight: 1.45,
                        padding: '7px 9px',
                        borderRadius: 6,
                        background: 'rgba(11, 20, 29, 0.75)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      {shift.realityCheck}
                    </div>
                  )}

                  <div style={{ fontSize: 11, color: '#8ab4cc' }}>
                    <strong style={{ color: '#e0a943' }}>Synergy:</strong> {shift.interactionNote}
                  </div>

                  <div
                    style={{
                      marginTop: 'auto',
                      paddingTop: 10,
                      borderTop: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div className="slider-label-row" style={{ marginBottom: 6 }}>
                      <span>Intensity</span>
                      <span
                        className="slider-val"
                        style={
                          val > 0
                            ? { color: isGood ? '#38c48d' : '#e0524c', fontWeight: 600 }
                            : undefined
                        }
                      >
                        {val > 0 ? `${val}%` : 'Off'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={val}
                      onChange={(e) => onSetTechShift(shift.id, Number(e.target.value))}
                    />
                  </div>
                </article>
              );
            })}

          {showResources &&
            filteredResources.map((res) => {
              const deficit = simConfig.resourceShocks[res.id] ?? 0;
              return (
                <article key={res.id} className={`resource-card ${deficit > 0 ? 'shocked' : ''}`}>
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10.5,
                        color: '#9bb0c2',
                        marginBottom: 3,
                      }}
                    >
                      <span className="mono">
                        {res.reserveToProductionYears !== null
                          ? `R/P ~${res.reserveToProductionYears} yrs`
                          : 'Supply Bottleneck'}
                      </span>
                      <span className="mono">Buffer {res.inventoryBufferMonths}mo · HHI {res.concentrationHhi}</span>
                    </div>
                    <h2
                      className="serif"
                      style={{ margin: 0, fontSize: 21, fontWeight: 400, color: '#eef0ea' }}
                    >
                      {res.name}
                    </h2>
                  </div>

                  <p style={{ margin: 0, fontSize: 11.5, color: '#9bb0c2', lineHeight: 1.45 }}>
                    {res.depletionNarrative}
                  </p>

                  <div className="tag-list">
                    {res.topProducers.slice(0, 4).map((p) => (
                      <button
                        key={`${res.id}-${p.iso3}`}
                        type="button"
                        className="info-tag"
                        style={{ cursor: 'pointer' }}
                        onClick={() => onInspectCountryOnMap(p.iso3)}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>

                  <div
                    style={{
                      marginTop: 'auto',
                      paddingTop: 10,
                      borderTop: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div className="slider-label-row" style={{ marginBottom: 6 }}>
                      <span>Supply Shortfall</span>
                      <span className={`slider-val ${deficit > 0 ? 'hot' : ''}`}>
                        {deficit > 0 ? `-${deficit}%` : 'Normal'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={deficit}
                      onChange={(e) => onSetResourceShock(res.id, Number(e.target.value))}
                    />
                  </div>
                </article>
              );
            })}

          {showChokepoints &&
            filteredChokepoints.map((cp) => {
              const sev = simConfig.chokepointShocks[cp.id] ?? 0;
              return (
                <article key={cp.id} className={`resource-card ${sev > 0 ? 'shocked' : ''}`}>
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10.5,
                        color: '#e0a943',
                        marginBottom: 3,
                      }}
                    >
                      <span className="mono">{cp.globalTradeSharePct}% World Trade</span>
                      <span className="mono">
                        Oil {cp.globalOilSharePct}% · LNG {cp.globalLngSharePct}%
                      </span>
                    </div>
                    <h2
                      className="serif"
                      style={{ margin: 0, fontSize: 21, fontWeight: 400, color: '#eef0ea' }}
                    >
                      {cp.name}
                    </h2>
                  </div>

                  <p style={{ margin: 0, fontSize: 11.5, color: '#9bb0c2', lineHeight: 1.45 }}>
                    {cp.description}
                  </p>

                  <div
                    style={{
                      marginTop: 'auto',
                      paddingTop: 10,
                      borderTop: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div className="slider-label-row" style={{ marginBottom: 6 }}>
                      <span>Closure Severity</span>
                      <span className={`slider-val ${sev > 0 ? 'hot' : ''}`}>
                        {sev > 0 ? `${sev}% blocked` : 'Open'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={sev}
                      onChange={(e) => onSetChokepointShock(cp.id, Number(e.target.value))}
                    />
                  </div>
                </article>
              );
            })}
        </div>

        {showGraph && (
          <div id="graph-theory-lab" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="metric-grid-2" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
              <div className="metric-cell">
                <div className="metric-cell-label">Graph Nodes</div>
                <div className="metric-cell-val">{graphAnalytics.nodeCount}</div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Directed Edges</div>
                <div className="metric-cell-val">{graphAnalytics.edgeCount}</div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">#1 Bottleneck</div>
                <div className="metric-cell-val" style={{ fontSize: 13, color: '#e0a943' }}>
                  {graphAnalytics.topChokepoints[0]?.shortName ?? '—'}
                </div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Schema Mode</div>
                <div className="metric-cell-val" style={{ fontSize: 12, color: '#4c9cb2' }}>
                  Spanner-Ready GQL
                </div>
              </div>
            </div>

            <div className="resource-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))' }}>
              {/* Card 1: Chokepoint Betweenness & Min-Cut */}
              <article className="resource-card">
                <div>
                  <div className="metric-cell-label" style={{ color: '#e0a943', marginBottom: 3 }}>
                    BRANDES SHORTEST-PATH CENTRALITY
                  </div>
                  <h2 className="serif" style={{ margin: 0, fontSize: 21, fontWeight: 400, color: '#eef0ea' }}>
                    Chokepoint Bottlenecks &amp; Min-Cut
                  </h2>
                  <p style={{ margin: '4px 0 0', fontSize: 11.5, color: '#9bb0c2' }}>
                    Ranked by the share of weighted shortest supply paths traversing each maritime strait.
                  </p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {graphAnalytics.topChokepoints.map((cp) => (
                    <button
                      key={cp.chokepointId}
                      type="button"
                      className="impact-rank-row"
                      onClick={() => onInspectChokepointOnMap(cp.chokepointId)}
                    >
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontSize: 12, color: '#eef0ea' }}>
                          #{cp.betweennessRank} {cp.name}
                        </div>
                        <div style={{ fontSize: 10.5, color: '#657c91' }}>
                          {cp.singlePointCorridorCount > 0
                            ? `${cp.singlePointCorridorCount} min-cut corridor · $${cp.minCutBillionUsd}B/yr no bypass`
                            : `${cp.totalTransitingCorridors} corridors · reroutable`}
                        </div>
                      </div>
                      <span className="mono" style={{ fontSize: 12, color: '#e0a943', fontWeight: 600 }}>
                        {cp.betweennessScore}/100
                      </span>
                    </button>
                  ))}
                </div>
              </article>

              {/* Card 2: Hidden Leverage Hubs (PageRank vs GDP) */}
              <article className="resource-card">
                <div>
                  <div className="metric-cell-label" style={{ color: '#2d9d78', marginBottom: 3 }}>
                    WEIGHTED SYSTEMIC PAGERANK VS. GDP
                  </div>
                  <h2 className="serif" style={{ margin: 0, fontSize: 21, fontWeight: 400, color: '#eef0ea' }}>
                    Hidden Leverage Economies
                  </h2>
                  <p style={{ margin: '4px 0 0', fontSize: 11.5, color: '#9bb0c2' }}>
                    Nations whose structural supply-chain centrality dramatically exceeds their raw nominal GDP rank.
                  </p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {graphAnalytics.hiddenLeverageHubs.map((hub) => (
                    <button
                      key={hub.nodeId}
                      type="button"
                      className="impact-rank-row"
                      onClick={() => hub.iso3 && onInspectCountryOnMap(hub.iso3)}
                    >
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontSize: 12, color: '#eef0ea' }}>
                          {hub.label}{' '}
                          <span className="mono" style={{ fontSize: 10, color: '#657c91' }}>
                            ({hub.iso3})
                          </span>
                        </div>
                        <div style={{ fontSize: 10.5, color: '#657c91' }}>
                          PageRank #{hub.pageRankRank} vs. GDP #{hub.gdpRank}
                        </div>
                      </div>
                      <span className="mono" style={{ fontSize: 12, color: '#38c48d', fontWeight: 600 }}>
                        +{hub.leverageDelta} ranks
                      </span>
                    </button>
                  ))}
                </div>
              </article>

              {/* Card 3: Interactive Multi-Hop Blast Radius Explorer */}
              <article className="resource-card">
                <div>
                  <div className="metric-cell-label" style={{ color: '#4c9cb2', marginBottom: 3 }}>
                    MULTI-HOP TRAVERSAL (1–3 HOPS)
                  </div>
                  <h2 className="serif" style={{ margin: 0, fontSize: 21, fontWeight: 400, color: '#eef0ea' }}>
                    Blast-Radius Contagion Paths
                  </h2>
                  <p style={{ margin: '4px 0 0', fontSize: 11.5, color: '#9bb0c2' }}>
                    Trace downstream economies exposed through chokepoints and critical resources.
                  </p>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {(
                    [
                      [countryNodeId('TWN'), 'Taiwan'],
                      [chokepointNodeId('hormuz'), 'Hormuz'],
                      [chokepointNodeId('suez'), 'Suez / Red Sea'],
                      [chokepointNodeId('florida_caribbean'), 'Caribbean / Cuba'],
                      [countryNodeId('SAU'), 'Saudi Arabia'],
                      [countryNodeId('CHN'), 'China'],
                      [countryNodeId('USA'), 'United States'],
                    ] as const
                  ).map(([nid, label]) => (
                    <button
                      key={nid}
                      type="button"
                      className={`toggle-chip ${blastOriginId === nid ? 'active' : ''}`}
                      style={{ padding: '4px 9px', fontSize: 11 }}
                      onClick={() => setBlastOriginId(nid)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {blastPaths.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="graph-path-row graph-path-btn"
                      onClick={() => p.targetIso3 && onInspectCountryOnMap(p.targetIso3)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                        <span style={{ color: '#eef0ea' }}>
                          {supplyGraph.nodes.get(blastOriginId)?.shortLabel} →{' '}
                          {p.hops.map((h) => h.toLabel).join(' → ')}
                        </span>
                        <span className="mono" style={{ color: '#e0a943', flexShrink: 0, marginLeft: 8 }}>
                          {p.impactScore}/100
                        </span>
                      </div>
                      <div style={{ fontSize: 10.5, color: '#657c91', marginTop: 2 }}>
                        {p.hops[0]?.edgeLabel}
                      </div>
                    </button>
                  ))}
                </div>
              </article>
            </div>
          </div>
        )}

        {showBuilder && (
          <CustomScenarioBuilder
            simConfig={simConfig}
            savedScenarios={savedScenarios}
            onAddCustomEvent={onAddCustomEvent}
            onUpdateCustomEventSeverity={onUpdateCustomEventSeverity}
            onRemoveCustomEvent={onRemoveCustomEvent}
            onAddOrUpdateCountryShock={onAddOrUpdateCountryShock}
            onRemoveCountryShock={onRemoveCountryShock}
            onSaveScenario={onSaveScenario}
            onImportScenario={onImportScenario}
            onLoadSavedScenario={onLoadSavedScenario}
            onDeleteSavedScenario={onDeleteSavedScenario}
          />
        )}
        </div>
      </div>

      <SimulationImpactPanel
        simConfig={simConfig}
        simulation={simulation}
        probabilistic={probabilistic}
        mcOptions={mcOptions}
        isComputingMc={isComputingMc}
        onChangeMcRegime={onChangeMcRegime}
        onToggleReflexive={onToggleReflexive}
        onClearLivePriors={onClearLivePriors}
        isPlayingTimeline={isPlayingTimeline}
        onTogglePlayTimeline={onTogglePlayTimeline}
        onChangeDuration={onChangeDuration}
        onRemoveChokepoint={(id) => onSetChokepointShock(id, 0)}
        onRemoveResource={(id) => onSetResourceShock(id, 0)}
        onRemoveTechShift={(id) => onSetTechShift(id, 0)}
        onRemoveCountryShock={onRemoveCountryShock}
        onRemoveCustomEvent={onRemoveCustomEvent}
        onSaveScenario={onSaveScenario}
        onApplyPreset={onApplyPreset}
        onResetAll={onResetAll}
        onInspectCountryOnMap={onInspectCountryOnMap}
        onReturnToMap={onReturnToMap}
      />
    </main>
  );
};
