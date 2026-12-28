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
} from 'lucide-react';
import { COUNTRY_BY_ISO3, WORLD_ECONOMY_DATA } from '../data/dataset';
import { SCENARIO_PRESETS } from '../data/reference/scenarios';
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
  onChangeDuration: (months: number) => void;
  onSelectCountry: (iso3: string) => void;
}

const LENS_OPTIONS: { id: MapLens; label: string; icon: React.ReactNode }[] = [
  { id: 'stability', label: 'Stability Score', icon: <Activity size={13} /> },
  { id: 'shock', label: 'Shock Cascade', icon: <Flame size={13} /> },
  { id: 'gdp', label: 'GDP Scale', icon: <Globe2 size={13} /> },
  { id: 'industry', label: 'Core Industry', icon: <Factory size={13} /> },
  { id: 'trade', label: 'Trade Balance', icon: <Scale size={13} /> },
  { id: 'vulnerability', label: 'Import Risk', icon: <ShieldAlert size={13} /> },
];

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
  onChangeDuration,
  onSelectCountry,
}) => {
  const [openChokepoints, setOpenChokepoints] = useState(false);
  const [openResources, setOpenResources] = useState(false);

  const shockActive = hasActiveShock(simConfig);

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

      {/* Section 2: Supply Chain & Depletion Stress Tests */}
      <div className="dock-section">
        <div className="section-header">
          <h2 className="section-title">
            <Flame size={12} /> Disruption &amp; Depletion Scenarios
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

        <div className="preset-list">
          {SCENARIO_PRESETS.map((preset) => {
            const isActive = simConfig.activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                id={`preset-${preset.id}`}
                type="button"
                className={`preset-card ${isActive ? 'active' : ''}`}
                onClick={() => onApplyPreset(preset)}
              >
                <div className="preset-name">
                  <span>{preset.name}</span>
                  <span className="preset-tag">{preset.category}</span>
                </div>
                <div className="preset-tagline">{preset.tagline}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 3: Custom Multi-Shock Controls */}
      <div className="dock-section">
        <div className="slider-row" style={{ marginBottom: 8 }}>
          <div className="slider-label-row">
            <span>Disruption Duration</span>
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

        {/* Maritime Chokepoints Accordion */}
        <button
          type="button"
          className="accordion-btn"
          onClick={() => setOpenChokepoints((v) => !v)}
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

      {/* Section 4: Live Global Cascade Impact Summary */}
      {shockActive && (
        <div className="dock-section" id="global-cascade-summary">
          <div className="section-header">
            <h2 className="section-title">Global Cascade Output</h2>
          </div>

          <div className="metric-grid-2" style={{ marginBottom: 12 }}>
            <div className="metric-cell">
              <div className="metric-cell-label">World GDP Loss</div>
              <div className="metric-cell-val" style={{ color: '#e0524c' }}>
                {formatPct(simulation.worldGdpDeltaPct, 2, true)}
              </div>
              <div style={{ fontSize: 10, color: '#657c91' }}>
                ~{formatBillionsUsd(simulation.worldGdpLossBillionUsd)}/yr
              </div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Trade at Risk</div>
              <div className="metric-cell-val" style={{ color: '#e0a943' }}>
                {formatBillionsUsd(simulation.globalTradeAtRiskBillionUsd)}
              </div>
              <div style={{ fontSize: 10, color: '#657c91' }}>
                {simulation.countriesInSevereStress} states in severe stress
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <div className="metric-cell-label" style={{ marginBottom: 6 }}>
              Global Sector Contraction
            </div>
            {simulation.sectorGlobalImpacts.map((sec) => (
              <div key={sec.sector} className="pillar-bar-row">
                <div className="slider-label-row" style={{ fontSize: 11 }}>
                  <span>{sec.sector}</span>
                  <span className="mono" style={{ color: '#e07a52' }}>
                    {formatPct(sec.deltaPct, 1, true)}
                  </span>
                </div>
                <div className="pillar-bar-track">
                  <div
                    className="pillar-bar-fill"
                    style={{
                      width: `${Math.min(100, Math.abs(sec.deltaPct) * 6.5)}%`,
                      background: '#cf5040',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div>
            <div className="metric-cell-label" style={{ marginBottom: 6 }}>
              Hardest-Hit Major Economies (GDP ≥ $20B)
            </div>
            <div className="impact-rank-list">
              {simulation.mostAffectedCountries.slice(0, 7).map((imp) => {
                const c = COUNTRY_BY_ISO3.get(imp.iso3);
                if (!c) return null;
                return (
                  <button
                    key={imp.iso3}
                    type="button"
                    className="impact-rank-row"
                    onClick={() => onSelectCountry(imp.iso3)}
                  >
                    <span className="impact-rank-name">{c.name}</span>
                    <span className="impact-rank-metrics">
                      <span style={{ color: '#e0524c' }}>{formatPct(imp.gdpDeltaPct, 1, true)}</span>
                      <span style={{ color: '#d49a2a' }}>+{imp.inflationDeltaPct.toFixed(1)}pp CPI</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
