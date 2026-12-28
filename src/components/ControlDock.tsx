import React, { useState } from 'react';
import {
  Activity,
  Anchor,
  ChevronDown,
  ChevronRight,
  Factory,
  Flame,
  Globe2,
  Layers,
  Pickaxe,
  RotateCcw,
  Scale,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { COUNTRY_BY_ISO3, WORLD_ECONOMY_DATA } from '../data/dataset';
import { SCENARIO_PRESETS } from '../data/reference/scenarios';
import { TECH_SHIFTS } from '../data/reference/techShifts';
import { hasActiveShock } from '../engine/simulator';
import type {
  GlobalSimulationResult,
  MapLens,
  ScenarioPreset,
  SimulationConfig,
} from '../types/economy';
import { formatBillionsUsd, formatPct } from '../utils/format';

interface ControlDockProps {
  lens: MapLens;
  onChangeLens: (lens: MapLens) => void;
  showCorridors: boolean;
  onToggleCorridors: () => void;
  showChokepoints: boolean;
  onToggleChokepoints: () => void;
  showResourceHubs: boolean;
  onToggleResourceHubs: () => void;
  simConfig: SimulationConfig;
  simulation: GlobalSimulationResult;
  onApplyPreset: (preset: ScenarioPreset) => void;
  onResetSimulation: () => void;
  onSetChokepointShock: (cpId: string, severity: number) => void;
  onSetResourceShock: (resId: string, deficit: number) => void;
  onSetTechShift: (shiftId: string, intensity: number) => void;
  onChangeDuration: (months: number) => void;
  onSelectCountry: (iso3: string) => void;
}

const LENS_OPTIONS: { id: MapLens; label: string; icon: React.ReactNode }[] = [
  { id: 'stability', label: 'Stability Score', icon: <Activity size={13} /> },
  { id: 'shock', label: 'Shock & Shift', icon: <Flame size={13} /> },
  { id: 'gdp', label: 'GDP Scale', icon: <Globe2 size={13} /> },
  { id: 'industry', label: 'Core Industry', icon: <Factory size={13} /> },
  { id: 'trade', label: 'Trade Balance', icon: <Scale size={13} /> },
  { id: 'vulnerability', label: 'Import Risk', icon: <ShieldAlert size={13} /> },
];

type ScenarioFilter = 'all' | 'futures' | 'bio_food' | 'shocks';

export const ControlDock: React.FC<ControlDockProps> = ({
  lens,
  onChangeLens,
  showCorridors,
  onToggleCorridors,
  showChokepoints,
  onToggleChokepoints,
  showResourceHubs,
  onToggleResourceHubs,
  simConfig,
  simulation,
  onApplyPreset,
  onResetSimulation,
  onSetChokepointShock,
  onSetResourceShock,
  onSetTechShift,
  onChangeDuration,
  onSelectCountry,
}) => {
  const [scenarioFilter, setScenarioFilter] = useState<ScenarioFilter>('all');
  const [openTechShifts, setOpenTechShifts] = useState(false);
  const [openChokepoints, setOpenChokepoints] = useState(false);
  const [openResources, setOpenResources] = useState(false);

  const shockActive = hasActiveShock(simConfig);

  const visiblePresets = SCENARIO_PRESETS.filter((p) => {
    if (scenarioFilter === 'futures') return p.category === 'power' || p.category === 'ai';
    if (scenarioFilter === 'bio_food') return p.category === 'bio' || p.category === 'food';
    if (scenarioFilter === 'shocks') {
      return p.category === 'chokepoint' || p.category === 'resource' || p.category === 'compound';
    }
    return true;
  });

  const isPositiveWorldShift = simulation.worldGdpDeltaPct > 0.1;

  return (
    <aside className="control-dock" aria-label="Map lenses and shock simulator controls">
      {/* Section 1: Cartographic Lenses & Layers */}
      <div className="dock-section">
        <div className="section-header">
          <h2 className="section-title">
            <Layers size={12} /> Analytical Lens
          </h2>
        </div>

        <div className="lens-grid">
          {LENS_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              id={`lens-btn-${opt.id}`}
              type="button"
              className={`lens-btn ${lens === opt.id ? 'active' : ''}`}
              onClick={() => onChangeLens(opt.id)}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>

        <div className="layer-toggles">
          <button
            type="button"
            className={`toggle-chip ${showCorridors ? 'active' : ''}`}
            onClick={onToggleCorridors}
          >
            Trade Corridors
          </button>
          <button
            type="button"
            className={`toggle-chip ${showChokepoints ? 'active' : ''}`}
            onClick={onToggleChokepoints}
          >
            Chokepoints
          </button>
          <button
            type="button"
            className={`toggle-chip ${showResourceHubs ? 'active' : ''}`}
            onClick={onToggleResourceHubs}
          >
            Resource Hubs
          </button>
        </div>
      </div>

      {/* Section 2: Scenarios (Supply Shocks + Power, AI, Bio & Food Futures) */}
      <div className="dock-section">
        <div className="section-header">
          <h2 className="section-title">
            <Flame size={12} /> Scenarios &amp; Paradigm Shifts
          </h2>
          {shockActive && (
            <button
              type="button"
              id="reset-simulation-btn"
              className="reset-btn"
              onClick={onResetSimulation}
            >
              <RotateCcw size={11} /> Reset
            </button>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, marginBottom: 8 }}>
          {(
            [
              ['all', 'All'],
              ['futures', 'Power/AI'],
              ['bio_food', 'Bio/Food'],
              ['shocks', 'Shocks'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              id={`scenario-filter-${key}`}
              type="button"
              className={`toggle-chip ${scenarioFilter === key ? 'active' : ''}`}
              style={{ justifyContent: 'center', padding: '4px 4px', fontSize: 10.5 }}
              onClick={() => setScenarioFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="preset-list">
          {visiblePresets.map((preset) => {
            const isActive = simConfig.activePresetId === preset.id;
            const isBreakthrough =
              preset.category === 'power' ||
              preset.category === 'food' ||
              preset.id === 'biotech_longevity_wave';
            return (
              <button
                key={preset.id}
                id={`preset-${preset.id}`}
                type="button"
                className={`preset-card ${isActive ? 'active' : ''}`}
                style={
                  isActive && isBreakthrough
                    ? {
                        background: 'rgba(45, 157, 120, 0.14)',
                        borderColor: 'rgba(45, 157, 120, 0.7)',
                      }
                    : undefined
                }
                onClick={() => onApplyPreset(preset)}
              >
                <div className="preset-name">
                  <span>{preset.name}</span>
                  <span
                    className="preset-tag"
                    style={
                      preset.category === 'power' || preset.category === 'food'
                        ? { background: 'rgba(45, 157, 120, 0.2)', color: '#9ee8cc' }
                        : preset.category === 'ai' || preset.category === 'bio'
                          ? { background: 'rgba(76, 156, 178, 0.2)', color: '#b4e4f2' }
                          : undefined
                    }
                  >
                    {preset.category}
                  </span>
                </div>
                <div className="preset-tagline">{preset.tagline}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 3: Stackable Multi-Domain Custom Sliders */}
      <div className="dock-section">
        <div className="slider-row" style={{ marginBottom: 8 }}>
          <div className="slider-label-row">
            <span>Simulation Horizon</span>
            <span className="slider-val">{simConfig.durationMonths} months</span>
          </div>
          <input
            type="range"
            min={1}
            max={24}
            value={simConfig.durationMonths}
            onChange={(e) => onChangeDuration(Number(e.target.value))}
          />
        </div>

        {/* Tech, Power & AI Accordion */}
        <button
          type="button"
          id="accordion-tech-shifts"
          className="accordion-btn"
          onClick={() => setOpenTechShifts((v) => !v)}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Zap size={12} color="#38c48d" /> Tech, Power &amp; AI Shifts
          </span>
          {openTechShifts ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>

        {openTechShifts && (
          <div style={{ paddingTop: 6 }}>
            {TECH_SHIFTS.map((shift) => {
              const val = simConfig.techShifts?.[shift.id] ?? 0;
              return (
                <div key={shift.id} className="slider-row">
                  <div className="slider-label-row">
                    <span>{shift.shortName}</span>
                    <span
                      className="slider-val"
                      style={
                        val > 0
                          ? {
                              color: shift.polarity === 'breakthrough' ? '#38c48d' : '#e0524c',
                              fontWeight: 600,
                            }
                          : undefined
                      }
                    >
                      {val > 0 ? `${val}% active` : 'Off'}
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
              );
            })}
          </div>
        )}

        {/* Maritime Chokepoints Accordion */}
        <button
          type="button"
          className="accordion-btn"
          onClick={() => setOpenChokepoints((v) => !v)}
          style={{ marginTop: 4 }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Anchor size={12} /> Maritime Chokepoint Closures
          </span>
          {openChokepoints ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>

        {openChokepoints && (
          <div style={{ paddingTop: 6 }}>
            {WORLD_ECONOMY_DATA.chokepoints.map((cp) => {
              const val = simConfig.chokepointShocks[cp.id] ?? 0;
              return (
                <div key={cp.id} className="slider-row">
                  <div className="slider-label-row">
                    <span>{cp.shortName}</span>
                    <span className={`slider-val ${val > 0 ? 'hot' : ''}`}>
                      {val > 0 ? `${val}% blocked` : 'Open'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={val}
                    onChange={(e) => onSetChokepointShock(cp.id, Number(e.target.value))}
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Critical Resources Depletion Accordion */}
        <button
          type="button"
          className="accordion-btn"
          onClick={() => setOpenResources((v) => !v)}
          style={{ marginTop: 4 }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Pickaxe size={12} /> Resource Depletion / Shortfalls
          </span>
          {openResources ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>

        {openResources && (
          <div style={{ paddingTop: 6 }}>
            {WORLD_ECONOMY_DATA.resources.map((res) => {
              const val = simConfig.resourceShocks[res.id] ?? 0;
              return (
                <div key={res.id} className="slider-row">
                  <div className="slider-label-row">
                    <span>{res.shortName}</span>
                    <span className={`slider-val ${val > 0 ? 'hot' : ''}`}>
                      {val > 0 ? `-${val}% supply` : 'Normal'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={val}
                    onChange={(e) => onSetResourceShock(res.id, Number(e.target.value))}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 4: Live Bidirectional Global Cascade Output */}
      {shockActive && (
        <div className="dock-section" id="global-cascade-summary">
          <div className="section-header">
            <h2 className="section-title">Global Cascade Output</h2>
          </div>

          <div className="metric-grid-2" style={{ marginBottom: 12 }}>
            <div className="metric-cell">
              <div className="metric-cell-label">
                {isPositiveWorldShift ? 'Net World GDP Gain' : 'World GDP Loss'}
              </div>
              <div
                className="metric-cell-val"
                style={{ color: isPositiveWorldShift ? '#38c48d' : '#e0524c' }}
              >
                {formatPct(simulation.worldGdpDeltaPct, 2, true)}
              </div>
              <div style={{ fontSize: 10, color: '#657c91' }}>
                {isPositiveWorldShift
                  ? `+${formatBillionsUsd(Math.abs(simulation.worldGdpLossBillionUsd))}/yr`
                  : `-${formatBillionsUsd(Math.abs(simulation.worldGdpLossBillionUsd))}/yr`}
              </div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Divergence Spread</div>
              <div className="metric-cell-val" style={{ color: '#e0a943', fontSize: 12 }}>
                {simulation.countriesBooming} boom · {simulation.countriesInSevereStress} stress
              </div>
              <div style={{ fontSize: 10, color: '#657c91' }}>
                CPI {formatPct(simulation.globalInflationSpikePct, 2, true)}
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <div className="metric-cell-label" style={{ marginBottom: 6 }}>
              Global Sector Shift
            </div>
            {simulation.sectorGlobalImpacts.map((sec) => {
              const pos = sec.deltaPct >= 0;
              return (
                <div key={sec.sector} className="pillar-bar-row">
                  <div className="slider-label-row" style={{ fontSize: 11 }}>
                    <span>{sec.sector}</span>
                    <span className="mono" style={{ color: pos ? '#38c48d' : '#e07a52' }}>
                      {formatPct(sec.deltaPct, 1, true)}
                    </span>
                  </div>
                  <div className="pillar-bar-track">
                    <div
                      className="pillar-bar-fill"
                      style={{
                        width: `${Math.min(100, Math.abs(sec.deltaPct) * 6.5)}%`,
                        background: pos ? '#2d9d78' : '#cf5040',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {simulation.topGainingCountries.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div className="metric-cell-label" style={{ marginBottom: 6, color: '#45b88f' }}>
                Biggest Winners (GDP ≥ $20B)
              </div>
              <div className="impact-rank-list">
                {simulation.topGainingCountries.slice(0, 5).map((imp) => {
                  const c = COUNTRY_BY_ISO3.get(imp.iso3);
                  if (!c) return null;
                  return (
                    <button
                      key={`win-${imp.iso3}`}
                      type="button"
                      className="impact-rank-row"
                      onClick={() => onSelectCountry(imp.iso3)}
                    >
                      <span className="impact-rank-name">{c.name}</span>
                      <span className="impact-rank-metrics">
                        <span style={{ color: '#38c48d' }}>{formatPct(imp.gdpDeltaPct, 1, true)}</span>
                        <span style={{ color: '#4cc9b0' }}>
                          {imp.inflationDeltaPct > 0 ? '+' : ''}
                          {imp.inflationDeltaPct.toFixed(1)}pp
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {simulation.mostAffectedCountries.length > 0 && (
            <div>
              <div className="metric-cell-label" style={{ marginBottom: 6, color: '#e07a52' }}>
                Hardest-Hit / Stranded Economies (GDP ≥ $20B)
              </div>
              <div className="impact-rank-list">
                {simulation.mostAffectedCountries.slice(0, 6).map((imp) => {
                  const c = COUNTRY_BY_ISO3.get(imp.iso3);
                  if (!c) return null;
                  return (
                    <button
                      key={`hit-${imp.iso3}`}
                      type="button"
                      className="impact-rank-row"
                      onClick={() => onSelectCountry(imp.iso3)}
                    >
                      <span className="impact-rank-name">{c.name}</span>
                      <span className="impact-rank-metrics">
                        <span style={{ color: '#e0524c' }}>{formatPct(imp.gdpDeltaPct, 1, true)}</span>
                        <span style={{ color: '#d49a2a' }}>
                          {imp.inflationDeltaPct > 0 ? '+' : ''}
                          {imp.inflationDeltaPct.toFixed(1)}pp
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
