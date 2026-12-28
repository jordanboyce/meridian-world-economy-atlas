import React from 'react';
import {
  Activity,
  Factory,
  Flame,
  Globe2,
  RotateCcw,
  Scale,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  X,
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
  simConfig: SimulationConfig;
  simulation: GlobalSimulationResult;
  onApplyPreset: (preset: ScenarioPreset) => void;
  onResetSimulation: () => void;
  onRemoveChokepoint: (cpId: string) => void;
  onRemoveResource: (resId: string) => void;
  onRemoveTechShift: (shiftId: string) => void;
  onRemoveCountryShock: (iso3: string) => void;
  onOpenLab: () => void;
  onSelectCountry: (iso3: string) => void;
}

const LENS_OPTIONS: { id: MapLens; label: string; icon: React.ReactNode }[] = [
  { id: 'stability', label: 'Stability', icon: <Activity size={12} /> },
  { id: 'shock', label: 'Impact', icon: <Flame size={12} /> },
  { id: 'industry', label: 'Industry', icon: <Factory size={12} /> },
  { id: 'gdp', label: 'GDP', icon: <Globe2 size={12} /> },
  { id: 'trade', label: 'Trade', icon: <Scale size={12} /> },
  { id: 'vulnerability', label: 'Risk', icon: <ShieldAlert size={12} /> },
];

const FEATURED_PRESET_IDS = [
  'cuba_caribbean_escalation',
  'hormuz_closure',
  'nuclear_renaissance_wave',
  'commercial_fusion_shock',
  'ai_unexpected_black_swan',
  'agritech_food_revolution',
];

export const ControlDock: React.FC<ControlDockProps> = ({
  lens,
  onChangeLens,
  showCorridors,
  onToggleCorridors,
  showChokepoints,
  onToggleChokepoints,
  simConfig,
  simulation,
  onApplyPreset,
  onResetSimulation,
  onRemoveChokepoint,
  onRemoveResource,
  onRemoveTechShift,
  onRemoveCountryShock,
  onOpenLab,
  onSelectCountry,
}) => {
  const shockActive = hasActiveShock(simConfig);
  const isPositiveWorldShift = simulation.worldGdpDeltaPct > 0.1;

  const activePreset = SCENARIO_PRESETS.find((p) => p.id === simConfig.activePresetId) ?? null;

  // Gather active drivers as compact removable chips
  const activeDriverChips: { id: string; label: string; tone: 'good' | 'bad'; onRemove: () => void }[] = [];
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

  const featuredPresets = FEATURED_PRESET_IDS.map((id) =>
    SCENARIO_PRESETS.find((p) => p.id === id)
  ).filter((p): p is ScenarioPreset => Boolean(p));

  return (
    <aside className="control-dock" aria-label="Map controls and simulation launcher">
      {/* 1. Minimalist Lens & Overlays */}
      <div className="dock-section">
        <div className="lens-grid-3">
          {LENS_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              id={`lens-btn-${opt.id}`}
              type="button"
              className={`lens-btn ${lens === opt.id ? 'active' : ''}`}
              style={{ justifyContent: 'center', padding: '6px 5px', fontSize: 11 }}
              onClick={() => onChangeLens(opt.id)}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>

        <div className="layer-toggles" style={{ marginTop: 8 }}>
          <button
            type="button"
            className={`toggle-chip ${showCorridors ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={onToggleCorridors}
          >
            Trade Flows
          </button>
          <button
            type="button"
            className={`toggle-chip ${showChokepoints ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={onToggleChokepoints}
          >
            Chokepoints
          </button>
        </div>
      </div>

      {/* 2. Simple Scenario Launcher */}
      <div className="dock-section">
        <div className="section-header" style={{ marginBottom: 8 }}>
          <h2 className="section-title">Simulate Scenario</h2>
          {shockActive && (
            <button
              type="button"
              id="reset-simulation-btn"
              className="reset-btn"
              onClick={onResetSimulation}
            >
              <RotateCcw size={10} /> Reset
            </button>
          )}
        </div>

        <select
          id="scenario-select"
          className="simple-select"
          value={simConfig.activePresetId ?? ''}
          onChange={(e) => {
            const found = SCENARIO_PRESETS.find((p) => p.id === e.target.value);
            if (found) onApplyPreset(found);
          }}
          aria-label="Choose a global scenario preset"
        >
          <option value="">Choose any of {SCENARIO_PRESETS.length} global scenarios…</option>
          <optgroup label="War &amp; Geopolitics">
            {SCENARIO_PRESETS.filter((p) => p.category === 'war').map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Power &amp; Climate">
            {SCENARIO_PRESETS.filter((p) => p.category === 'power' || p.category === 'climate').map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="AI, Robotics &amp; Finance">
            {SCENARIO_PRESETS.filter((p) => p.category === 'ai' || p.category === 'finance').map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Healthcare, Bio &amp; Food">
            {SCENARIO_PRESETS.filter((p) => p.category === 'bio' || p.category === 'food').map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Supply Chain &amp; Resource Shocks">
            {SCENARIO_PRESETS.filter(
              (p) => p.category === 'chokepoint' || p.category === 'resource' || p.category === 'compound'
            ).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Viral Conspiracies (What-If Stress Tests)">
            {SCENARIO_PRESETS.filter((p) => p.category === 'conspiracy').map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
        </select>

        {/* Quick-Launch Featured Pills */}
        <div className="quick-preset-grid">
          {featuredPresets.map((preset) => {
            const isActive = simConfig.activePresetId === preset.id;
            const isGood = preset.category === 'power' || preset.category === 'food';
            return (
              <button
                key={preset.id}
                id={`preset-${preset.id}`}
                type="button"
                className={`quick-preset-btn ${isActive ? (isGood ? 'active-good' : 'active-bad') : ''}`}
                onClick={() => onApplyPreset(preset)}
              >
                {preset.name
                  .replace('Cuba Strike & Caribbean Escalation (Dec 2026)', 'Cuba Strike')
                  .replace('Global Nuclear Renaissance (SMR Takeoff)', 'Nuclear Takeoff')
                  .replace('Commercial Fusion Breakthrough', 'Fusion Power')
                  .replace('Strait of Hormuz Blockade', 'Hormuz Blockade')
                  .replace('Unexpected AI Black Swan (Cyber + Labor)', 'AI Black Swan')
                  .replace('Precision Fermentation & AgTech Revolution', 'AgTech & Food')}
              </button>
            );
          })}
        </div>

        {/* Active Drivers Chip Bar */}
        {activeDriverChips.length > 0 && (
          <div style={{ marginTop: 10 }}>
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
                  title="Remove from simulation"
                >
                  <span>{chip.label}</span>
                  <X size={10} />
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          id="open-lab-btn"
          className="open-lab-btn"
          onClick={onOpenLab}
        >
          <SlidersHorizontal size={12} />
          <span>Mix {TECH_SHIFTS.length} Forces, {WORLD_ECONOMY_DATA.resources.length} Reserves &amp; {WORLD_ECONOMY_DATA.chokepoints.length} Chokepoints</span>
        </button>
      </div>

      {/* 3. Above-the-Fold Live Impact Summary */}
      {shockActive ? (
        <div className="dock-section" id="global-cascade-summary" style={{ borderBottom: 'none' }}>
          {activePreset && (
            <p style={{ margin: '0 0 10px', fontSize: 11.5, color: '#9bb0c2', lineHeight: 1.45 }}>
              {activePreset.tagline}
            </p>
          )}

          <div className="metric-grid-2" style={{ marginBottom: 10 }}>
            <div className="metric-cell">
              <div className="metric-cell-label">
                {isPositiveWorldShift ? 'Net World Gain' : 'World GDP Hit'}
              </div>
              <div
                className="metric-cell-val"
                style={{ color: isPositiveWorldShift ? '#38c48d' : '#e0524c' }}
              >
                {formatPct(simulation.worldGdpDeltaPct, 2, true)}
              </div>
              <div style={{ fontSize: 10, color: '#657c91' }}>
                {isPositiveWorldShift ? '+' : '-'}
                {formatBillionsUsd(Math.abs(simulation.worldGdpLossBillionUsd))}/yr
              </div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Global CPI</div>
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
                {simulation.countriesBooming} boom · {simulation.countriesInSevereStress} stress
              </div>
            </div>
          </div>

          {simulation.activeSynergies.length > 0 && (
            <div className="synergy-mini-box">
              <Sparkles size={11} color="#e0a943" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{simulation.activeSynergies[0]}</span>
            </div>
          )}

          <div style={{ marginBottom: 10 }}>
            <div className="metric-cell-label" style={{ marginBottom: 5 }}>
              Global Sector Shifts
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {simulation.sectorGlobalImpacts.map((sec) => {
                const maxAbs = Math.max(
                  2.5,
                  ...simulation.sectorGlobalImpacts.map((s) => Math.abs(s.deltaPct))
                );
                const wPct = Math.min(100, (Math.abs(sec.deltaPct) / maxAbs) * 100);
                const isUp = sec.deltaPct >= 0;
                return (
                  <div key={sec.sector}>
                    <div className="slider-label-row" style={{ fontSize: 10.5, marginBottom: 2 }}>
                      <span style={{ color: '#9bb0c2' }}>{sec.sector}</span>
                      <span className="mono" style={{ fontSize: 10.5, color: isUp ? '#38c48d' : '#e0524c' }}>
                        {formatPct(sec.deltaPct, 1, true)}
                      </span>
                    </div>
                    <div className="sector-div-track">
                      <div className="sector-div-mid" />
                      <div
                        className="sector-div-fill"
                        style={
                          isUp
                            ? { left: '50%', width: `${wPct / 2}%`, background: '#2d9d78' }
                            : { right: '50%', width: `${wPct / 2}%`, background: '#cf3f3f' }
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {simulation.topGainingCountries.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div className="metric-cell-label" style={{ marginBottom: 5, color: '#45b88f' }}>
                Biggest Winners
              </div>
              <div className="impact-rank-list">
                {simulation.topGainingCountries.slice(0, 4).map((imp) => {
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
            <div>
              <div className="metric-cell-label" style={{ marginBottom: 5, color: '#e07a52' }}>
                Hardest Hit / Stranded
              </div>
              <div className="impact-rank-list">
                {simulation.mostAffectedCountries.slice(0, 4).map((imp) => {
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
                      <span className="mono" style={{ fontSize: 11, color: '#e0524c' }}>
                        {formatPct(imp.gdpDeltaPct, 1, true)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="dock-section" style={{ borderBottom: 'none' }}>
          <p style={{ margin: 0, fontSize: 12, color: '#657c91', lineHeight: 1.55 }}>
            Pick any scenario above or stack custom forces in the <strong style={{ color: '#9bb0c2' }}>Lab</strong> to watch trade flows, industries, and stability shift across 214 real economies.
          </p>
        </div>
      )}
    </aside>
  );
};
