import React, { useMemo, useState } from 'react';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { scaleLinear } from 'd3-scale';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldAtlasRaw from 'world-atlas/countries-110m.json';
import {
  Activity,
  ArrowRight,
  BookmarkPlus,
  Check,
  GitCompare,
  History,
  ImageDown,
  Link2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  COUNTRY_BY_ISO3,
  COUNTRY_BY_NUMERIC_ID,
  WORLD_ECONOMY_DATA,
} from '../data/dataset';
import { compareToHistoricalBenchmark } from '../data/reference/historicalBenchmarks';
import { SCENARIO_PRESETS } from '../data/reference/scenarios';
import { TECH_SHIFTS } from '../data/reference/techShifts';
import { hasActiveShock } from '../engine/simulator';
import type {
  GlobalSimulationResult,
  MonteCarloOptions,
  ProbabilisticSimulationResult,
  ScenarioPreset,
  SimulationConfig,
  UncertaintyRegime,
} from '../types/economy';
import { encodeSimulationToHash } from '../utils/customScenarios';
import { downloadSimulationSummaryCard } from '../utils/exportSummaryCard';
import { formatBillionsUsd, formatPct } from '../utils/format';
import { ProbabilisticRiskCard } from './ProbabilisticRiskCard';

interface SimulationImpactPanelProps {
  simConfig: SimulationConfig;
  simulation: GlobalSimulationResult;
  probabilistic: ProbabilisticSimulationResult;
  mcOptions: MonteCarloOptions;
  isComputingMc: boolean;
  onChangeMcRegime: (regime: UncertaintyRegime) => void;
  onToggleReflexive: () => void;
  onClearLivePriors: () => void;
  isPlayingTimeline: boolean;
  onTogglePlayTimeline: () => void;
  onChangeDuration: (months: number) => void;
  onRemoveChokepoint: (cpId: string) => void;
  onRemoveResource: (resId: string) => void;
  onRemoveTechShift: (shiftId: string) => void;
  onRemoveCountryShock: (iso3: string) => void;
  onRemoveCustomEvent: (id: string) => void;
  onSaveScenario: (name: string, tagline: string) => void;
  onApplyPreset: (preset: ScenarioPreset) => void;
  onResetAll: () => void;
  onInspectCountryOnMap: (iso3: string) => void;
  onReturnToMap: () => void;
}

const MINI_W = 310;
const MINI_H = 152;

const miniShockScale = scaleLinear<string>()
  .domain([-12, -5.5, -1.8, 0, 2.2, 6.5])
  .range(['#b82828', '#d45832', '#c98e2f', '#1c2d3d', '#2f9196', '#24b378'])
  .clamp(true);

const STARTER_PRESET_IDS = [
  'nuclear_renaissance_wave',
  'hormuz_closure',
  'cuba_caribbean_escalation',
];

function buildWorldNarrative(
  simulation: GlobalSimulationResult,
  durationMonths: number
): string {
  const gdp = simulation.worldGdpDeltaPct;
  const cpi = simulation.globalInflationSpikePct;
  const topSector = simulation.sectorGlobalImpacts[0];
  const topWinner = simulation.topGainingCountries[0]
    ? COUNTRY_BY_ISO3.get(simulation.topGainingCountries[0].iso3)?.name
    : null;
  const topLoser = simulation.mostAffectedCountries[0]
    ? COUNTRY_BY_ISO3.get(simulation.mostAffectedCountries[0].iso3)?.name
    : null;

  if (gdp > 0.25) {
    const cpiText =
      cpi <= -0.2
        ? `cooling global prices by ${Math.abs(cpi).toFixed(2)} pp`
        : cpi >= 0.2
          ? `adding +${cpi.toFixed(2)} pp inflation pressure`
          : 'keeping inflation near baseline';
    const divergence =
      topLoser && simulation.mostAffectedCountries[0].gdpDeltaPct < -1
        ? ` ${topLoser} and fossil/legacy exporters absorb the sharpest transition drag.`
        : '';
    return `Over ${durationMonths} months, world GDP expands ${formatPct(gdp, 2, true)}, ${cpiText} with ${simulation.countriesBooming} economies accelerating${topWinner ? ` (led by ${topWinner})` : ''}.${divergence}`;
  }

  if (gdp < -0.25) {
    const corridorText =
      simulation.severedCorridorIds.length > 0
        ? ` ${simulation.severedCorridorIds.length} strategic trade corridors face severe disruption ($${simulation.globalTradeAtRiskBillionUsd}B/yr at risk).`
        : '';
    const sectorText =
      topSector && Math.abs(topSector.deltaPct) >= 0.4
        ? ` ${topSector.sector} leads the contraction (${formatPct(topSector.deltaPct, 1, true)}).`
        : '';
    return `Over ${durationMonths} months, global output contracts ${formatPct(gdp, 2, true)} while inflation shifts ${cpi >= 0 ? '+' : ''}${cpi.toFixed(2)} pp, pushing ${simulation.countriesInSevereStress} nations into severe stress.${sectorText}${corridorText}`;
  }

  return `Mixed cross-currents over ${durationMonths} months leave net world GDP near ${formatPct(gdp, 2, true)}, with regional winners (${simulation.countriesBooming} booming) offsetting localized contractions (${simulation.countriesInSevereStress} in severe stress).`;
}

export const SimulationImpactPanel: React.FC<SimulationImpactPanelProps> = ({
  simConfig,
  simulation,
  probabilistic,
  mcOptions,
  isComputingMc,
  onChangeMcRegime,
  onToggleReflexive,
  onClearLivePriors,
  isPlayingTimeline,
  onTogglePlayTimeline,
  onChangeDuration,
  onRemoveChokepoint,
  onRemoveResource,
  onRemoveTechShift,
  onRemoveCountryShock,
  onRemoveCustomEvent,
  onSaveScenario,
  onApplyPreset,
  onResetAll,
  onInspectCountryOnMap,
  onReturnToMap,
}) => {
  const [showQuickSave, setShowQuickSave] = useState(false);
  const [quickSaveName, setQuickSaveName] = useState('');
  const [justSaved, setJustSaved] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [pinnedA, setPinnedA] = useState<{
    label: string;
    worldGdpDeltaPct: number;
    globalInflationSpikePct: number;
    countriesInSevereStress: number;
    globalTradeAtRiskBillionUsd: number;
  } | null>(null);

  const shockActive = hasActiveShock(simConfig);
  const isPositiveWorld = simulation.worldGdpDeltaPct > 0.1;

  // Lightweight precomputed Natural Earth paths for the live mini world preview
  const miniMapFeatures = useMemo(() => {
    const topo = worldAtlasRaw as unknown as Topology<{ countries: GeometryCollection }>;
    const fc = feature(topo, topo.objects.countries);
    const filtered = fc.features.filter((f) => String(f.id).padStart(3, '0') !== '010');
    const proj = geoNaturalEarth1().fitExtent(
      [
        [4, 4],
        [MINI_W - 4, MINI_H - 4],
      ],
      { type: 'FeatureCollection', features: filtered }
    );
    const pg = geoPath(proj);
    return filtered.map((f) => {
      const numericId = String(f.id).padStart(3, '0');
      const country = COUNTRY_BY_NUMERIC_ID.get(numericId);
      return {
        id: numericId,
        iso3: country?.iso3 ?? null,
        name: country?.name ?? '',
        d: pg(f) || '',
      };
    });
  }, []);

  // Active stacked drivers
  const activeDriverChips: { id: string; label: string; tone: 'good' | 'bad'; onRemove: () => void }[] = [];
  for (const [shiftId, val] of Object.entries(simConfig.techShifts ?? {})) {
    if (val <= 0) continue;
    const shift = TECH_SHIFTS.find((s) => s.id === shiftId);
    activeDriverChips.push({
      id: `tech-${shiftId}`,
      label: `${shift?.shortName ?? shiftId} ${val}%`,
      tone: shift?.polarity === 'breakthrough' ? 'good' : 'bad',
      onRemove: () => onRemoveTechShift(shiftId),
    });
  }
  for (const [resId, val] of Object.entries(simConfig.resourceShocks)) {
    if (val <= 0) continue;
    const res = WORLD_ECONOMY_DATA.resources.find((r) => r.id === resId);
    activeDriverChips.push({
      id: `res-${resId}`,
      label: `${res?.shortName ?? resId} -${val}%`,
      tone: 'bad',
      onRemove: () => onRemoveResource(resId),
    });
  }
  for (const [cpId, val] of Object.entries(simConfig.chokepointShocks)) {
    if (val <= 0) continue;
    const cp = WORLD_ECONOMY_DATA.chokepoints.find((c) => c.id === cpId);
    activeDriverChips.push({
      id: `cp-${cpId}`,
      label: `${cp?.shortName ?? cpId} -${val}%`,
      tone: 'bad',
      onRemove: () => onRemoveChokepoint(cpId),
    });
  }
  for (const cs of simConfig.countryShocks) {
    if (cs.severity <= 0) continue;
    const c = COUNTRY_BY_ISO3.get(cs.iso3);
    activeDriverChips.push({
      id: `cty-${cs.iso3}`,
      label: `${c?.name ?? cs.iso3} (${cs.type.replace('_', ' ')})`,
      tone: 'bad',
      onRemove: () => onRemoveCountryShock(cs.iso3),
    });
  }
  for (const ev of simConfig.customEvents ?? []) {
    if (ev.severity <= 0) continue;
    activeDriverChips.push({
      id: `ce-${ev.id}`,
      label: `${ev.name} ${ev.severity}%`,
      tone: ev.polarity === 'boom' ? 'good' : 'bad',
      onRemove: () => onRemoveCustomEvent(ev.id),
    });
  }

  const handleCopyShareLink = async () => {
    const hash = encodeSimulationToHash(simConfig);
    if (!hash) return;
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.location.hash = hash;
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  // Current phase from timelineProjection
  const currentPhase = useMemo(() => {
    const pts = simulation.timelineProjection;
    let best = pts[0];
    for (const pt of pts) {
      if (pt.month <= simConfig.durationMonths) best = pt;
    }
    return best;
  }, [simulation.timelineProjection, simConfig.durationMonths]);

  // SVG trajectory sparkline points
  const sparkline = useMemo(() => {
    const pts = simulation.timelineProjection;
    const maxAbs = Math.max(
      1.5,
      ...pts.map((p) => Math.abs(p.worldGdpDeltaPct))
    );
    const w = 286;
    const h = 58;
    const padX = 8;
    const padY = 8;
    const zeroY = h / 2;

    const coords = pts.map((p) => {
      const x = padX + ((p.month - 1) / 23) * (w - padX * 2);
      const y = zeroY - (p.worldGdpDeltaPct / maxAbs) * (h / 2 - padY);
      return { x, y, ...p };
    });

    const pathD = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const markerX = padX + ((simConfig.durationMonths - 1) / 23) * (w - padX * 2);
    return { w, h, zeroY, coords, pathD, markerX };
  }, [simulation.timelineProjection, simConfig.durationMonths]);

  const starterPresets = STARTER_PRESET_IDS.map((id) =>
    SCENARIO_PRESETS.find((p) => p.id === id)
  ).filter((p): p is ScenarioPreset => Boolean(p));

  const maxSectorAbs = Math.max(
    2.5,
    ...simulation.sectorGlobalImpacts.map((s) => Math.abs(s.deltaPct))
  );

  return (
    <aside className="lab-impact-panel" id="lab-impact-panel" aria-label="Live global simulation impact">
      {/* Header */}
      <div className="lab-impact-header">
        <div>
          <div className="section-title" style={{ marginBottom: 2 }}>
            <Activity size={12} color={shockActive ? (isPositiveWorld ? '#38c48d' : '#e0a943') : '#4c9cb2'} />
            Live World Impact
          </div>
          <div style={{ fontSize: 11, color: '#657c91' }}>
            {shockActive
              ? `${activeDriverChips.length} active ${activeDriverChips.length === 1 ? 'force' : 'forces'} · Month ${simConfig.durationMonths}`
              : 'Baseline equilibrium · move any slider'}
          </div>
        </div>
        {shockActive && (
          <button
            type="button"
            className="reset-btn"
            onClick={onResetAll}
            title="Clear all active forces"
          >
            <RotateCcw size={10} /> Reset
          </button>
        )}
      </div>

      {/* Live Mini Choropleth Map Preview */}
      <div className="mini-map-card">
        <svg
          viewBox={`0 0 ${MINI_W} ${MINI_H}`}
          className="mini-map-svg"
          role="img"
          aria-label="Live world impact preview map"
        >
          <rect x={0} y={0} width={MINI_W} height={MINI_H} fill="#0a141e" rx={6} />
          {miniMapFeatures.map((f) => {
            const imp = f.iso3 ? simulation.countryImpacts[f.iso3] : undefined;
            const fill =
              shockActive && imp ? miniShockScale(imp.gdpDeltaPct) : '#1a2c3d';
            return (
              <path
                key={f.id}
                d={f.d}
                fill={fill}
                stroke="#0c1824"
                strokeWidth={0.35}
                style={{ cursor: f.iso3 ? 'pointer' : 'default', transition: 'fill 160ms ease' }}
                onClick={() => f.iso3 && onInspectCountryOnMap(f.iso3)}
              >
                {f.name && (
                  <title>
                    {f.name}
                    {shockActive && imp ? `: ${formatPct(imp.gdpDeltaPct, 1, true)} GDP` : ''}
                  </title>
                )}
              </path>
            );
          })}
        </svg>

        <div className="mini-map-legend">
          <span className="mini-legend-label">Contracting</span>
          <span className="mini-legend-bar" />
          <span className="mini-legend-label">Booming</span>
          <button
            type="button"
            className="mini-map-open-btn"
            onClick={onReturnToMap}
          >
            Full Map <ArrowRight size={10} />
          </button>
        </div>
      </div>

      {!shockActive ? (
        <div className="lab-impact-empty">
          <p style={{ margin: '0 0 10px', fontSize: 12, color: '#9bb0c2', lineHeight: 1.5 }}>
            Drag any slider on the left — or stack multiple forces — to watch global GDP, inflation, sectors, and 214 economies react in real time.
          </p>
          <div className="metric-cell-label" style={{ marginBottom: 6 }}>
            Or try a quick starter scenario
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {starterPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="impact-rank-row"
                onClick={() => onApplyPreset(preset)}
              >
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: 11.5, color: '#eef0ea', fontWeight: 500 }}>
                    {preset.name}
                  </div>
                  <div style={{ fontSize: 10, color: '#657c91' }}>
                    {preset.tagline}
                  </div>
                </div>
                <ArrowRight size={12} color="#657c91" style={{ flexShrink: 0 }} />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Active Driver Chips */}
          {activeDriverChips.length > 0 && (
            <div className="tag-list">
              {activeDriverChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className="driver-chip"
                  style={
                    chip.tone === 'good'
                      ? { borderColor: 'rgba(45, 157, 120, 0.5)', color: '#9ee8cc' }
                      : { borderColor: 'rgba(207, 63, 63, 0.5)', color: '#f5bab3' }
                  }
                  onClick={chip.onRemove}
                  title="Remove force"
                >
                  <span>{chip.label}</span>
                  <X size={10} />
                </button>
              ))}
            </div>
          )}

          {/* Quick Save, Share Link, Compare A & PNG Card Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <button
              id="impact-quick-save-btn"
              type="button"
              className="builder-mini-btn"
              onClick={() => setShowQuickSave((v) => !v)}
            >
              {justSaved ? (
                <>
                  <Check size={11} color="#38c48d" /> Saved
                </>
              ) : (
                <>
                  <BookmarkPlus size={11} /> Save
                </>
              )}
            </button>
            <button
              id="impact-share-link-btn"
              type="button"
              className="builder-mini-btn"
              onClick={() => void handleCopyShareLink()}
            >
              {copiedLink ? (
                <>
                  <Check size={11} color="#38c48d" /> Copied
                </>
              ) : (
                <>
                  <Link2 size={11} /> Share Link
                </>
              )}
            </button>
            <button
              id="impact-pin-compare-btn"
              type="button"
              className="builder-mini-btn"
              onClick={() => {
                if (pinnedA) {
                  setPinnedA(null);
                  return;
                }
                const activePresetObj = SCENARIO_PRESETS.find((p) => p.id === simConfig.activePresetId);
                setPinnedA({
                  label: activePresetObj?.name ?? activeDriverChips.map((c) => c.label).slice(0, 2).join(' + '),
                  worldGdpDeltaPct: simulation.worldGdpDeltaPct,
                  globalInflationSpikePct: simulation.globalInflationSpikePct,
                  countriesInSevereStress: simulation.countriesInSevereStress,
                  globalTradeAtRiskBillionUsd: simulation.globalTradeAtRiskBillionUsd,
                });
              }}
            >
              <GitCompare size={11} color={pinnedA ? '#e0a943' : undefined} />
              {pinnedA ? 'Clear Baseline A' : 'Pin Compare A'}
            </button>
            <button
              id="impact-download-png-btn"
              type="button"
              className="builder-mini-btn"
              onClick={() => {
                const activePresetObj = SCENARIO_PRESETS.find((p) => p.id === simConfig.activePresetId);
                downloadSimulationSummaryCard({
                  title:
                    activePresetObj?.name ??
                    (activeDriverChips[0]?.label || 'Custom Global Simulation'),
                  driverLabels: activeDriverChips.map((c) => c.label),
                  simulation,
                  durationMonths: simConfig.durationMonths,
                });
              }}
            >
              <ImageDown size={11} /> PNG Card
            </button>
          </div>

          {showQuickSave && (
            <form
              style={{ display: 'flex', gap: 6 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickSaveName.trim()) return;
                onSaveScenario(quickSaveName.trim(), '');
                setQuickSaveName('');
                setShowQuickSave(false);
                setJustSaved(true);
                window.setTimeout(() => setJustSaved(false), 2200);
              }}
            >
              <input
                type="text"
                className="builder-input"
                style={{ flex: 1, padding: '5px 8px', fontSize: 11.5 }}
                placeholder="Scenario name..."
                value={quickSaveName}
                onChange={(e) => setQuickSaveName(e.target.value)}
                maxLength={80}
                autoFocus
              />
              <button
                type="submit"
                className="news-sim-btn"
                style={{ padding: '4px 10px', fontSize: 11 }}
                disabled={!quickSaveName.trim()}
              >
                Save
              </button>
            </form>
          )}

          {/* Side-by-Side A vs. B Delta Comparison Strip */}
          {pinnedA && (() => {
            const dGdp = simulation.worldGdpDeltaPct - pinnedA.worldGdpDeltaPct;
            const dCpi = simulation.globalInflationSpikePct - pinnedA.globalInflationSpikePct;
            const dStress = simulation.countriesInSevereStress - pinnedA.countriesInSevereStress;
            return (
              <div className="compare-delta-box" id="scenario-compare-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span className="mono" style={{ fontSize: 10, color: '#e0a943', fontWeight: 600 }}>
                    VS. BASELINE A ({pinnedA.label.slice(0, 26)})
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                  <span>
                    Δ GDP:{' '}
                    <strong className="mono" style={{ color: dGdp >= 0 ? '#38c48d' : '#e0524c' }}>
                      {dGdp >= 0 ? '+' : ''}
                      {dGdp.toFixed(2)} pp
                    </strong>
                  </span>
                  <span>
                    Δ CPI:{' '}
                    <strong className="mono" style={{ color: dCpi <= 0 ? '#4cc9b0' : '#e0a943' }}>
                      {dCpi >= 0 ? '+' : ''}
                      {dCpi.toFixed(2)} pp
                    </strong>
                  </span>
                  <span>
                    Stress:{' '}
                    <strong className="mono" style={{ color: dStress <= 0 ? '#38c48d' : '#e0524c' }}>
                      {dStress > 0 ? `+${dStress}` : dStress}
                    </strong>
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Plain-English World Narrative */}
          <p className="lab-world-narrative">
            {buildWorldNarrative(simulation, simConfig.durationMonths)}
          </p>

          {/* Historical Yardstick Benchmark */}
          {(() => {
            const bench = compareToHistoricalBenchmark(
              simulation.worldGdpDeltaPct,
              simulation.globalInflationSpikePct
            );
            return (
              <div className="historical-yardstick-box" id="historical-yardstick-box">
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#e0a943', fontWeight: 600, marginBottom: 3 }}>
                  <History size={11} />
                  <span className="mono">{bench.gdpRatioText}</span>
                </div>
                <div style={{ fontSize: 11, color: '#9bb0c2', lineHeight: 1.4 }}>
                  {bench.summary}
                </div>
              </div>
            );
          })()}

          {/* Active Synergy Callout */}
          {simulation.activeSynergies.length > 0 && (
            <div className="synergy-mini-box" style={{ marginBottom: 0 }}>
              <Sparkles size={11} color="#e0a943" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{simulation.activeSynergies.join(' · ')}</span>
            </div>
          )}

          {/* 4-Metric Headline World Telemetry */}
          <div className="metric-grid-2">
            <div className="metric-cell">
              <div className="metric-cell-label">
                {isPositiveWorld ? 'Net World Gain' : 'World GDP Shift'}
              </div>
              <div
                className="metric-cell-val"
                style={{ color: isPositiveWorld ? '#38c48d' : '#e0524c' }}
              >
                {formatPct(simulation.worldGdpDeltaPct, 2, true)}
              </div>
              <div style={{ fontSize: 10, color: '#657c91' }}>
                {isPositiveWorld ? '+' : '-'}
                {formatBillionsUsd(Math.abs(simulation.worldGdpLossBillionUsd))}/yr
              </div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Global Inflation</div>
              <div
                className="metric-cell-val"
                style={{
                  color:
                    simulation.globalInflationSpikePct > 0.2
                      ? '#e0a943'
                      : simulation.globalInflationSpikePct < -0.2
                        ? '#4cc9b0'
                        : '#eef0ea',
                }}
              >
                {simulation.globalInflationSpikePct > 0 ? '+' : ''}
                {simulation.globalInflationSpikePct.toFixed(2)} pp
              </div>
              <div style={{ fontSize: 10, color: '#657c91' }}>
                CPI shift vs. baseline
              </div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Economies Shifting</div>
              <div className="metric-cell-val" style={{ fontSize: 12 }}>
                <span style={{ color: '#38c48d' }}>{simulation.countriesBooming} boom</span>
                <span style={{ color: '#657c91', margin: '0 4px' }}>·</span>
                <span style={{ color: '#e0524c' }}>{simulation.countriesInSevereStress} stress</span>
              </div>
              <div style={{ fontSize: 10, color: '#657c91' }}>of 214 mapped</div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Trade at Risk</div>
              <div className="metric-cell-val" style={{ color: simulation.globalTradeAtRiskBillionUsd > 0 ? '#e0a943' : '#9bb0c2' }}>
                ${simulation.globalTradeAtRiskBillionUsd}B/yr
              </div>
              <div style={{ fontSize: 10, color: '#657c91' }}>
                {simulation.severedCorridorIds.length} corridors disrupted
              </div>
            </div>
          </div>

          <ProbabilisticRiskCard
            probabilistic={probabilistic}
            mcOptions={mcOptions}
            isComputing={isComputingMc}
            durationMonths={simConfig.durationMonths}
            compact={false}
            onChangeRegime={onChangeMcRegime}
            onToggleReflexive={onToggleReflexive}
            onClearLivePriors={onClearLivePriors}
          />

          {/* 24-Month Horizon & Trajectory Sparkline */}
          <div className="lab-impact-block">
            <div className="slider-label-row" style={{ marginBottom: 6 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="timeline-play-btn"
                  style={{ width: 20, height: 20 }}
                  onClick={onTogglePlayTimeline}
                  aria-label={isPlayingTimeline ? 'Pause timeline' : 'Play timeline'}
                >
                  {isPlayingTimeline ? <Pause size={10} /> : <Play size={10} />}
                </button>
                <span>Time Horizon</span>
              </span>
              <span className="mono" style={{ fontSize: 11, color: '#e0a943' }}>
                Month {simConfig.durationMonths} / 24
              </span>
            </div>

            <input
              type="range"
              min={1}
              max={24}
              step={1}
              value={simConfig.durationMonths}
              onChange={(e) => onChangeDuration(Number(e.target.value))}
              aria-label="Simulation duration in months"
            />

            <svg
              viewBox={`0 0 ${sparkline.w} ${sparkline.h}`}
              style={{ width: '100%', height: 54, marginTop: 6, display: 'block' }}
              aria-label="24-month world GDP trajectory"
            >
              <line
                x1={6}
                y1={sparkline.zeroY}
                x2={sparkline.w - 6}
                y2={sparkline.zeroY}
                stroke="#253a4d"
                strokeDasharray="2 3"
              />
              <line
                x1={sparkline.markerX}
                y1={4}
                x2={sparkline.markerX}
                y2={sparkline.h - 4}
                stroke="#e0a943"
                strokeWidth={1.2}
                strokeOpacity={0.75}
              />
              <path
                d={sparkline.pathD}
                fill="none"
                stroke={isPositiveWorld ? '#38c48d' : '#e0524c'}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {sparkline.coords.map((pt) => (
                <circle
                  key={pt.month}
                  cx={pt.x}
                  cy={pt.y}
                  r={pt.month === currentPhase?.month ? 3.2 : 1.8}
                  fill={isPositiveWorld ? '#38c48d' : '#e0524c'}
                />
              ))}
            </svg>
            <div style={{ fontSize: 10.5, color: '#657c91', marginTop: 2 }}>
              Phase: <span style={{ color: '#9bb0c2' }}>{currentPhase?.phaseLabel}</span>
            </div>
          </div>

          {/* Global Sector Shifts */}
          <div className="lab-impact-block">
            <div className="metric-cell-label" style={{ marginBottom: 7 }}>
              Global Sector Shifts
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {simulation.sectorGlobalImpacts.map((sec) => {
                const widthPct = Math.min(100, (Math.abs(sec.deltaPct) / maxSectorAbs) * 100);
                const isUp = sec.deltaPct >= 0;
                return (
                  <div key={sec.sector}>
                    <div className="slider-label-row" style={{ fontSize: 11, marginBottom: 3 }}>
                      <span style={{ color: '#cbd6e0' }}>{sec.sector}</span>
                      <span
                        className="mono"
                        style={{
                          fontSize: 11,
                          color: isUp ? '#38c48d' : '#e0524c',
                        }}
                      >
                        {formatPct(sec.deltaPct, 2, true)}
                      </span>
                    </div>
                    <div className="sector-div-track">
                      <div className="sector-div-mid" />
                      <div
                        className="sector-div-fill"
                        style={
                          isUp
                            ? {
                                left: '50%',
                                width: `${widthPct / 2}%`,
                                background: '#2d9d78',
                              }
                            : {
                                right: '50%',
                                width: `${widthPct / 2}%`,
                                background: '#cf3f3f',
                              }
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Biggest Winners & Hardest Hit */}
          {simulation.topGainingCountries.length > 0 && (
            <div className="lab-impact-block">
              <div className="metric-cell-label" style={{ marginBottom: 6, color: '#45b88f' }}>
                Biggest Winners (click to inspect)
              </div>
              <div className="impact-rank-list">
                {simulation.topGainingCountries.slice(0, 4).map((imp) => {
                  const c = COUNTRY_BY_ISO3.get(imp.iso3);
                  if (!c) return null;
                  return (
                    <button
                      key={`lab-win-${imp.iso3}`}
                      type="button"
                      className="impact-rank-row"
                      onClick={() => onInspectCountryOnMap(imp.iso3)}
                    >
                      <span className="impact-rank-name">{c.name}</span>
                      <span className="mono" style={{ fontSize: 11, color: '#38c48d' }}>
                        {formatPct(imp.gdpDeltaPct, 1, true)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {simulation.mostAffectedCountries.length > 0 && (
            <div className="lab-impact-block">
              <div className="metric-cell-label" style={{ marginBottom: 6, color: '#e07a52' }}>
                Hardest Hit / Stranded (click to inspect)
              </div>
              <div className="impact-rank-list">
                {simulation.mostAffectedCountries.slice(0, 4).map((imp) => {
                  const c = COUNTRY_BY_ISO3.get(imp.iso3);
                  if (!c) return null;
                  return (
                    <button
                      key={`lab-hit-${imp.iso3}`}
                      type="button"
                      className="impact-rank-row"
                      onClick={() => onInspectCountryOnMap(imp.iso3)}
                    >
                      <span className="impact-rank-name">{c.name}</span>
                      <span className="mono" style={{ fontSize: 11, color: '#e0524c' }}>
                        {formatPct(imp.gdpDeltaPct, 1, true)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </aside>
  );
};
