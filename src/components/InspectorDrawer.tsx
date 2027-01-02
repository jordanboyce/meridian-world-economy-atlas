import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Anchor,
  ArrowDownLeft,
  ArrowUpRight,
  Crosshair,
  Factory,
  Flame,
  Globe,
  Layers,
  Network,
  Shield,
  X,
} from 'lucide-react';
import {
  COUNTRY_BY_ISO3,
  TOTAL_WORLD_GDP_USD,
  WEIGHTED_WORLD_STABILITY,
  WORLD_ECONOMY_DATA,
} from '../data/dataset';
import {
  countryNodeId,
  findContagionPaths,
  type GlobalGraphAnalytics,
  type SupplyGraph,
} from '../engine/graphAnalytics';
import { findCountryBreakingScenarios } from '../engine/probabilistic';
import { hasActiveShock } from '../engine/simulator';
import type {
  CountryProfile,
  CountryShockOverride,
  GlobalSimulationResult,
  LivePriorSignal,
  MaritimeChokepoint,
  ProbabilisticSimulationResult,
  SimulationConfig,
} from '../types/economy';
import {
  commodityDisplayName,
  formatPct,
  formatUsdCompact,
  sectorDisplayName,
  stabilityLabel,
} from '../utils/format';
import { CountryExplainer, GlobalExplainer } from './CountryExplainer';
import { HouseholdImpactCard } from './HouseholdImpactCard';
import { LiveNewsPanel, type SuggestedNewsShock } from './LiveNewsPanel';
import { LivePulsePanel } from './LivePulsePanel';

interface InspectorDrawerProps {
  selectedCountryIso3: string | null;
  selectedChokepointId: string | null;
  simulation: GlobalSimulationResult;
  probabilistic: ProbabilisticSimulationResult;
  simConfig: SimulationConfig;
  supplyGraph: SupplyGraph;
  graphAnalytics: GlobalGraphAnalytics;
  onSelectCountry: (iso3: string) => void;
  onSelectChokepoint: (cpId: string) => void;
  onClearSelection: () => void;
  onToggleCountryShock: (iso3: string, type: CountryShockOverride['type']) => void;
  onSetChokepointShock: (cpId: string, severity: number) => void;
  onApplyNewsShock: (shock: SuggestedNewsShock) => void;
  onRunLivePriors: (signals: LivePriorSignal[]) => void;
  onApplyBreakingConfig: (cfg: Omit<SimulationConfig, 'activePresetId'>) => void;
}

const RedTeamBreakerPanel: React.FC<{
  country: CountryProfile;
  onApplyBreakingConfig: (cfg: Omit<SimulationConfig, 'activePresetId'>) => void;
}> = ({ country, onApplyBreakingConfig }) => {
  const [open, setOpen] = useState(false);

  const scenarios = useMemo(
    () => (open ? findCountryBreakingScenarios(WORLD_ECONOMY_DATA, country) : []),
    [open, country]
  );

  return (
    <details
      className="clean-details"
      id="country-redteam-details"
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Crosshair size={11} color="#e0a943" /> Red-Team: What Breaks {country.name}?
        </span>
      </summary>
      <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div style={{ fontSize: 10.5, color: '#657c91', lineHeight: 1.4 }}>
          Inverse Monte Carlo stress tests ranked by tail contraction &amp; severe-stress probability.
        </div>
        {scenarios.map((sc) => (
          <div key={sc.id} className="redteam-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: '#eef0ea' }}>{sc.title}</span>
              <span className={`mc-tier-pill tier-${sc.plausibility === 'High' ? 'grounded' : sc.plausibility === 'Moderate' ? 'frontier' : 'speculative'}`}>
                {sc.plausibility}
              </span>
            </div>
            <div style={{ fontSize: 10.5, color: '#9bb0c2', margin: '3px 0 6px', lineHeight: 1.4 }}>
              {sc.rationale}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <span className="mono" style={{ fontSize: 10.5, color: '#e0524c' }}>
                P50 {formatPct(sc.projectedMedianGdpPct, 1, true)} · P10 {formatPct(sc.projectedTailP10GdpPct, 1, true)} · {sc.severeStressProbPct}% severe
              </span>
              <button
                type="button"
                className="news-sim-btn"
                onClick={() => onApplyBreakingConfig(sc.config)}
              >
                Stress Test
              </button>
            </div>
          </div>
        ))}
      </div>
    </details>
  );
};

function tierColor(tier: ReturnType<typeof stabilityLabel>['tier']): string {
  switch (tier) {
    case 'high':
      return '#2d9d78';
    case 'moderate':
      return '#4c9cb2';
    case 'guarded':
      return '#d49a2a';
    case 'fragile':
      return '#d86b38';
    case 'critical':
      return '#cf3f3f';
  }
}

export const InspectorDrawer: React.FC<InspectorDrawerProps> = ({
  selectedCountryIso3,
  selectedChokepointId,
  simulation,
  probabilistic,
  simConfig,
  supplyGraph,
  graphAnalytics,
  onSelectCountry,
  onSelectChokepoint,
  onClearSelection,
  onToggleCountryShock,
  onSetChokepointShock,
  onApplyNewsShock,
  onRunLivePriors,
  onApplyBreakingConfig,
}) => {
  const shockActive = hasActiveShock(simConfig);
  const selectedCountry: CountryProfile | null = selectedCountryIso3
    ? COUNTRY_BY_ISO3.get(selectedCountryIso3) ?? null
    : null;
  const selectedChokepoint: MaritimeChokepoint | null = selectedChokepointId
    ? WORLD_ECONOMY_DATA.chokepoints.find((c) => c.id === selectedChokepointId) ?? null
    : null;

  // ===========================
  // MODE A: CHOKEPOINT BRIEF
  // ===========================
  if (selectedChokepoint) {
    const sev = simConfig.chokepointShocks[selectedChokepoint.id] ?? 0;
    const transitingCorridors = WORLD_ECONOMY_DATA.corridors.filter((c) =>
      c.chokepoints.includes(selectedChokepoint.id)
    );
    const exposedCountries = WORLD_ECONOMY_DATA.countries
      .filter((c) => (c.chokepointExposure[selectedChokepoint.id] ?? 0) >= 0.25)
      .sort(
        (a, b) =>
          (b.chokepointExposure[selectedChokepoint.id] ?? 0) -
          (a.chokepointExposure[selectedChokepoint.id] ?? 0)
      )
      .slice(0, 8);

    return (
      <aside className="inspector-drawer" id="inspector-drawer">
        <div className="inspector-hero">
          <div className="inspector-eyebrow">
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Anchor size={12} color="#e0a943" /> Maritime Chokepoint
            </span>
            <button type="button" className="reset-btn" onClick={onClearSelection}>
              <X size={11} /> Close
            </button>
          </div>
          <h2 className="inspector-title">{selectedChokepoint.name}</h2>
          <div className="inspector-sub">{selectedChokepoint.region}</div>
          <p style={{ margin: '10px 0 0', fontSize: 12, color: '#9bb0c2', lineHeight: 1.5 }}>
            {selectedChokepoint.description}
          </p>
        </div>

        <div className="dock-section">
          <div className="section-header">
            <h3 className="section-title">
              <Flame size={12} /> Simulate Chokepoint Closure
            </h3>
            <span className={`mono ${sev > 0 ? '' : ''}`} style={{ fontSize: 12, color: sev > 0 ? '#e0524c' : '#2d9d78' }}>
              {sev > 0 ? `${sev}% Blocked` : 'Open Transit'}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={sev}
            onChange={(e) => onSetChokepointShock(selectedChokepoint.id, Number(e.target.value))}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, gap: 6 }}>
            {[0, 40, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                className={`shock-action-btn ${sev === pct ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => onSetChokepointShock(selectedChokepoint.id, pct)}
              >
                {pct === 0 ? 'Open' : `${pct}%`}
              </button>
            ))}
          </div>
        </div>

        <div className="dock-section">
          <div className="section-header">
            <h3 className="section-title">Real Transit Throughput</h3>
          </div>
          <div className="metric-grid-2">
            <div className="metric-cell">
              <div className="metric-cell-label">World Seaborne Trade</div>
              <div className="metric-cell-val">{selectedChokepoint.globalTradeSharePct}%</div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Daily Cargo Value</div>
              <div className="metric-cell-val">${selectedChokepoint.dailyValueBillionUsd}B/day</div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Global Oil Transit</div>
              <div className="metric-cell-val">{selectedChokepoint.globalOilSharePct}%</div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Global LNG Transit</div>
              <div className="metric-cell-val">{selectedChokepoint.globalLngSharePct}%</div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Reroute Delay</div>
              <div className="metric-cell-val">+{selectedChokepoint.rerouteDaysAdded} days</div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Freight Cost Surge</div>
              <div className="metric-cell-val">{selectedChokepoint.rerouteCostMultiplier}×</div>
            </div>
          </div>
          <div style={{ marginTop: 8, fontSize: 10.5, color: '#657c91' }}>
            Source: {selectedChokepoint.sourceCitation}
          </div>
        </div>

        <div className="dock-section">
          <div className="section-header">
            <h3 className="section-title">Most Exposed Economies</h3>
          </div>
          <div className="impact-rank-list">
            {exposedCountries.map((c) => {
              const exp = Math.round((c.chokepointExposure[selectedChokepoint.id] ?? 0) * 100);
              const imp = simulation.countryImpacts[c.iso3];
              return (
                <button
                  key={c.iso3}
                  type="button"
                  className="impact-rank-row"
                  onClick={() => onSelectCountry(c.iso3)}
                >
                  <span className="impact-rank-name">{c.name}</span>
                  <span className="impact-rank-metrics">
                    <span style={{ color: '#e0a943' }}>{exp}% exposed</span>
                    {shockActive && imp && (
                      <span style={{ color: '#e0524c' }}>{formatPct(imp.gdpDeltaPct, 1, true)}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {(() => {
          const cpGraph = graphAnalytics.chokepointAnalysisById[selectedChokepoint.id];
          if (!cpGraph) return null;
          return (
            <div className="dock-section">
              <div className="section-header">
                <h3 className="section-title">
                  <Network size={12} /> Graph Criticality &amp; Min-Cut
                </h3>
                <span className="mono" style={{ fontSize: 11, color: '#e0a943' }}>
                  Rank #{cpGraph.betweennessRank} / {graphAnalytics.topChokepoints.length}
                </span>
              </div>
              <div className="metric-grid-2" style={{ marginBottom: 8 }}>
                <div className="metric-cell">
                  <div className="metric-cell-label">Betweenness</div>
                  <div className="metric-cell-val">{cpGraph.betweennessScore}/100</div>
                </div>
                <div className="metric-cell">
                  <div className="metric-cell-label">Min-Cut At Risk</div>
                  <div className="metric-cell-val" style={{ color: cpGraph.minCutBillionUsd > 0 ? '#e0524c' : '#2d9d78' }}>
                    ${cpGraph.minCutBillionUsd}B/yr
                  </div>
                </div>
              </div>
              {cpGraph.reroutes.slice(0, 3).map((rr) => (
                <div key={rr.corridorId} className="graph-path-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                    <span style={{ color: '#eef0ea' }}>
                      {rr.fromName} → {rr.toName}
                    </span>
                    <span className="mono" style={{ color: rr.hasAlternatePath ? '#4c9cb2' : '#e0524c' }}>
                      {rr.hasAlternatePath ? 'Reroute' : 'No bypass'}
                    </span>
                  </div>
                  <div style={{ fontSize: 10.5, color: '#657c91', marginTop: 2 }}>
                    {rr.hasAlternatePath
                      ? `Alt: ${rr.alternateNodeLabels.join(' → ')} (+${rr.rerouteDaysAdded}d)`
                      : `Single-point min-cut · $${rr.annualValueBillionUsd}B/yr severed`}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        <div className="dock-section">
          <LiveNewsPanel
            chokepoint={selectedChokepoint.id}
            name={selectedChokepoint.name}
            title="Live Strait Headlines"
            defaultOpen={true}
            onApplyShock={onApplyNewsShock}
          />
        </div>

        <div className="dock-section">
          <div className="section-header">
            <h3 className="section-title">Dependent Strategic Corridors ({transitingCorridors.length})</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {transitingCorridors.map((cor) => (
              <div
                key={cor.id}
                style={{
                  padding: '8px 10px',
                  borderRadius: 6,
                  background: 'var(--bg-inset)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 500 }}>
                  <span>
                    {COUNTRY_BY_ISO3.get(cor.fromIso3)?.name ?? cor.fromIso3} →{' '}
                    {COUNTRY_BY_ISO3.get(cor.toIso3)?.name ?? cor.toIso3}
                  </span>
                  <span className="mono" style={{ color: '#e0a943' }}>
                    ${cor.annualValueBillionUsd}B/yr
                  </span>
                </div>
                <div style={{ fontSize: 11, color: '#657c91', marginTop: 2 }}>{cor.label}</div>
              </div>
            ))}
          </div>
        </div>
      </aside>
    );
  }

  // ===========================
  // MODE B: COUNTRY INTELLIGENCE BRIEF
  // ===========================
  if (selectedCountry) {
    const m = selectedCountry.metrics;
    const imp = simulation.countryImpacts[selectedCountry.iso3];
    const displayScore = shockActive && imp ? imp.postShockStability : selectedCountry.stabilityScore;
    const tier = stabilityLabel(displayScore);
    const activeCountryShock = simConfig.countryShocks.find((s) => s.iso3 === selectedCountry.iso3);

    // Compute normalized sector bar segments
    const srv = m.servicesPctGdp ?? 55;
    const mfg = m.manufacturingPctGdp ?? 12;
    const otherInd = Math.max(0, (m.industryPctGdp ?? 25) - mfg);
    const agr = m.agriculturePctGdp ?? 8;
    const totalSec = Math.max(1, srv + mfg + otherInd + agr);

    const countryCorridors = WORLD_ECONOMY_DATA.corridors.filter(
      (c) => c.fromIso3 === selectedCountry.iso3 || c.toIso3 === selectedCountry.iso3
    );

    const topChokepoints = Object.entries(selectedCountry.chokepointExposure)
      .filter(([, v]) => v >= 0.12)
      .sort((a, b) => b[1] - a[1]);

    return (
      <aside className="inspector-drawer" id="inspector-drawer">
        {/* Hero */}
        <div className="inspector-hero">
          <div className="inspector-eyebrow">
            <span>
              {selectedCountry.iso3} · {selectedCountry.region}
            </span>
            <button type="button" className="reset-btn" onClick={onClearSelection}>
              <X size={11} /> Overview
            </button>
          </div>
          <h2 className="inspector-title">{selectedCountry.name}</h2>
          <div className="inspector-sub">
            {sectorDisplayName(selectedCountry.dominantSector)} · {selectedCountry.incomeLevel}
            {selectedCountry.capital ? ` · ${selectedCountry.capital}` : ''}
          </div>

          <div className="stability-badge-row">
            <div>
              <div className="metric-cell-label">
                {shockActive ? 'Post-Shock Stability' : 'Economic Stability Index'}
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 3 }}>
                <span className="stability-big-num" style={{ color: tierColor(tier.tier) }}>
                  {displayScore}
                  <span style={{ fontSize: 13, color: '#657c91' }}>/100</span>
                </span>
                <span style={{ fontSize: 12, fontWeight: 600, color: tierColor(tier.tier) }}>
                  {tier.label}
                </span>
              </div>
            </div>
            {shockActive && imp && imp.stabilityDelta !== 0 && (
              <div style={{ textAlign: 'right' }}>
                <div className="metric-cell-label">Stability Shift</div>
                <div
                  className="mono"
                  style={{
                    fontSize: 15,
                    fontWeight: 600,
                    color: imp.stabilityDelta > 0 ? '#38c48d' : '#e0524c',
                  }}
                >
                  {imp.stabilityDelta > 0 ? `+${imp.stabilityDelta}` : imp.stabilityDelta} pts
                </div>
              </div>
            )}
          </div>

          {(() => {
            const cRisk = probabilistic.countryRisk[selectedCountry.iso3];
            const audit = selectedCountry.sourceAudit;
            if (!cRisk) return null;
            const confColor =
              cRisk.confidence.label === 'High'
                ? '#4cc9b0'
                : cRisk.confidence.label === 'Moderate'
                  ? '#e0a943'
                  : '#d86b38';
            const auditBadge =
              audit?.reconciledStatus === 'verified'
                ? { text: 'WB/IMF Reconciled', color: '#38c48d' }
                : audit?.reconciledStatus === 'divergent'
                  ? { text: `WB/IMF Divergent (${audit.wbVsImfDiscrepancies.length})`, color: '#e0a943' }
                  : { text: 'Single Source', color: '#9bb0c2' };
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 8 }}>
                <div className="epistemic-conf-bar" title={cRisk.confidence.note} style={{ marginTop: 0 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Activity size={10} color={confColor} />
                    <span>Data Confidence</span>
                  </span>
                  <span className="mono" style={{ color: confColor, fontWeight: 600 }}>
                    {cRisk.confidence.score}/100 · {cRisk.confidence.label}
                  </span>
                </div>

                {audit && (
                  <div className="source-audit-strip">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: 10, color: auditBadge.color, fontWeight: 600 }}>
                        ● {auditBadge.text}
                      </span>
                      <span style={{ display: 'inline-flex', gap: 8, fontSize: 10 }}>
                        <a
                          href={`https://data.worldbank.org/country/${selectedCountry.iso3}`}
                          target="_blank"
                          rel="noreferrer"
                          className="audit-verify-link"
                        >
                          World Bank ↗
                        </a>
                        <a
                          href={`https://www.imf.org/external/datamapper/profile/${selectedCountry.iso3}`}
                          target="_blank"
                          rel="noreferrer"
                          className="audit-verify-link"
                        >
                          IMF WEO ↗
                        </a>
                      </span>
                    </div>
                    <div className="mono" style={{ fontSize: 9.5, color: '#657c91', marginTop: 3 }}>
                      Observed yrs · GDP {audit.gdpYear ?? 'n/a'} · Growth {audit.growthYear ?? 'n/a'} · CPI {audit.inflationYear ?? 'n/a'} · Debt {audit.debtYear ?? 'n/a'}
                    </div>
                    {audit.wbVsImfDiscrepancies.length > 0 && (
                      <details className="clean-details" style={{ marginTop: 4 }}>
                        <summary style={{ fontSize: 10, color: '#e0a943' }}>
                          View WB vs. IMF reporting gap ({audit.wbVsImfDiscrepancies.length})
                        </summary>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4 }}>
                          {audit.wbVsImfDiscrepancies.map((d, idx) => (
                            <div key={idx} className="mono" style={{ fontSize: 9.5, color: '#cbd6e0', lineHeight: 1.4 }}>
                              {d.metric}: WB {d.wbValue}
                              {d.unit === '%' ? 'B' : '%'} ({d.wbYear}) vs IMF {d.imfValue}
                              {d.unit === '%' ? 'B' : '%'} ({d.imfYear}) · Δ {d.delta}
                              {d.unit}
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Simulation Impact Cascade Box (when active) */}
        {shockActive && imp && (() => {
          const isBoom = imp.gdpDeltaPct > 0.4;
          const cRisk = probabilistic.countryRisk[selectedCountry.iso3];
          const hasMc = probabilistic.iterations > 0 && Boolean(cRisk);
          return (
            <div
              className="dock-section"
              style={
                isBoom
                  ? {
                      background: 'rgba(45, 157, 120, 0.09)',
                      borderBottomColor: 'rgba(45, 157, 120, 0.32)',
                    }
                  : {
                      background: 'rgba(207, 63, 63, 0.08)',
                      borderBottomColor: 'rgba(207, 63, 63, 0.3)',
                    }
              }
            >
              <div className="section-header">
                <h3 className="section-title" style={{ color: isBoom ? '#9ee8cc' : '#f3b1a8' }}>
                  <AlertTriangle size={12} />{' '}
                  {isBoom ? 'Simulated Paradigm Boom' : 'Simulated Shock Impact'} ({simConfig.durationMonths}mo)
                </h3>
                <span
                  className="preset-tag"
                  style={
                    isBoom
                      ? { background: 'rgba(45, 157, 120, 0.25)', color: '#c4f7e4' }
                      : { background: 'rgba(207, 63, 63, 0.25)', color: '#ffd6d1' }
                  }
                >
                  {imp.stressLevel}
                </span>
              </div>

              <div className="metric-grid-2" style={{ marginBottom: 10 }}>
                <div className="metric-cell">
                  <div className="metric-cell-label">Annualized Δ GDP</div>
                  <div
                    className="metric-cell-val"
                    style={{ color: imp.gdpDeltaPct >= 0 ? '#38c48d' : '#e0524c' }}
                  >
                    {formatPct(imp.gdpDeltaPct, 2, true)}
                  </div>
                </div>
                <div className="metric-cell">
                  <div className="metric-cell-label">CPI Inflation Shift</div>
                  <div
                    className="metric-cell-val"
                    style={{ color: imp.inflationDeltaPct > 0 ? '#e0a943' : '#4cc9b0' }}
                  >
                    {imp.inflationDeltaPct > 0 ? '+' : ''}
                    {imp.inflationDeltaPct.toFixed(1)} pp
                  </div>
                </div>
                <div className="metric-cell">
                  <div className="metric-cell-label">Trade Disrupted</div>
                  <div className="metric-cell-val">{imp.tradeDisruptedPct.toFixed(0)}%</div>
                </div>
                <div className="metric-cell">
                  <div className="metric-cell-label">FX Import Cover</div>
                  <div className="metric-cell-val">
                    {imp.postShockImportCoverMonths !== null
                      ? `${imp.postShockImportCoverMonths} mo`
                      : 'N/A'}
                  </div>
                </div>
              </div>

              {hasMc && cRisk && (
                <div className="country-mc-strip" id="country-mc-strip">
                  <div className="slider-label-row" style={{ fontSize: 10, marginBottom: 4 }}>
                    <span style={{ color: '#e0a943', fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                      Monte Carlo ({probabilistic.iterations} runs)
                    </span>
                    <span className="mono" style={{ color: '#9bb0c2' }}>
                      Spread ±{(cRisk.gdpSpreadWidth / 2).toFixed(1)}pp
                    </span>
                  </div>
                  <div className="country-mc-grid">
                    <div>
                      <div className="metric-cell-label">80% GDP Range</div>
                      <div className="mono" style={{ fontSize: 11, color: '#eef0ea' }}>
                        {formatPct(cRisk.gdp.p10, 1, true)} to {formatPct(cRisk.gdp.p90, 1, true)}
                      </div>
                    </div>
                    <div>
                      <div className="metric-cell-label">Tail Risk (CVaR)</div>
                      <div
                        className="mono"
                        style={{
                          fontSize: 11,
                          color: cRisk.gdp.cvar10 <= -2 ? '#e0524c' : '#e0a943',
                        }}
                      >
                        {formatPct(cRisk.gdp.cvar10, 2, true)}
                      </div>
                    </div>
                    <div>
                      <div className="metric-cell-label">Severe Stress Odds</div>
                      <div
                        className="mono"
                        style={{
                          fontSize: 11,
                          color: cRisk.probSevereStress >= 35 ? '#e0524c' : '#cbd6e0',
                        }}
                      >
                        {cRisk.probSevereStress}%
                      </div>
                    </div>
                    <div>
                      <div className="metric-cell-label">FX &lt;3.5mo Breach</div>
                      <div
                        className="mono"
                        style={{
                          fontSize: 11,
                          color: cRisk.probImportCoverBreach >= 30 ? '#e0a943' : '#cbd6e0',
                        }}
                      >
                        {cRisk.probImportCoverBreach}%
                      </div>
                    </div>
                  </div>
                  {cRisk.topUncertaintyDrivers.length > 0 && (
                    <div style={{ marginTop: 6, fontSize: 10, color: '#9bb0c2' }}>
                      Uncertainty driven by:{' '}
                      {cRisk.topUncertaintyDrivers
                        .slice(0, 2)
                        .map((d) => `${d.label} (${d.sharePct}%)`)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              )}

              {imp.transmissionChannels.length > 0 && (
                <div>
                  <div className="metric-cell-label" style={{ marginBottom: 5 }}>
                    Cascade Transmission Chain
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {imp.transmissionChannels.slice(0, 5).map((ch, idx) => (
                      <div
                        key={`${ch.source}-${idx}`}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 8,
                          fontSize: 11.5,
                          padding: '5px 8px',
                          borderRadius: 4,
                          background: 'rgba(8, 16, 24, 0.65)',
                        }}
                      >
                        <span style={{ color: '#dbe4ec' }}>
                          <strong style={{ color: '#e0a943', marginRight: 5 }}>O{ch.order}</strong>
                          {ch.label}
                        </span>
                        <span
                          className="mono"
                          style={{
                            color: ch.contributionPct >= 0 ? '#38c48d' : '#e0524c',
                            flexShrink: 0,
                          }}
                        >
                          {formatPct(ch.contributionPct, 1, true)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Everyday Household Impact Translator (when a simulation is active) */}
        {shockActive && imp && (
          <HouseholdImpactCard
            country={selectedCountry}
            impact={imp}
            simConfig={simConfig}
          />
        )}

        {/* Core Macro Snapshot (4 Essentials) */}
        <div className="dock-section">
          <div className="metric-grid-2">
            <div className="metric-cell">
              <div className="metric-cell-label">GDP ({m.gdpYear ?? 'Latest'})</div>
              <div className="metric-cell-val">{formatUsdCompact(m.gdpUsd)}</div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Real Growth</div>
              <div className="metric-cell-val">{formatPct(m.gdpGrowthPct, 1, true)}</div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">CPI Inflation</div>
              <div className="metric-cell-val">{formatPct(m.inflationPct, 1)}</div>
            </div>
            <div className="metric-cell">
              <div className="metric-cell-label">Public Debt / GDP</div>
              <div className="metric-cell-val">{formatPct(m.debtToGdpPct, 0)}</div>
            </div>
          </div>

          <details className="clean-details" style={{ marginTop: 10 }}>
            <summary>All Macro &amp; Frontier Readiness Metrics (WB / IMF)</summary>
            <div className="metric-grid-2" style={{ marginTop: 8 }}>
              <div className="metric-cell">
                <div className="metric-cell-label">GDP / Capita</div>
                <div className="metric-cell-val">{formatUsdCompact(m.gdpPerCapitaUsd)}</div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Current Account</div>
                <div className="metric-cell-val">{formatPct(m.currentAccountPctGdp, 1, true)}</div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Exports / Imports</div>
                <div className="metric-cell-val" style={{ fontSize: 11.5 }}>
                  {formatUsdCompact(m.merchExportsUsd)} / {formatUsdCompact(m.merchImportsUsd)}
                </div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">FX Import Cover</div>
                <div className="metric-cell-val">
                  {selectedCountry.importCoverMonths !== null
                    ? `${selectedCountry.importCoverMonths} mo`
                    : 'N/A'}
                </div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">R&amp;D Spend / GDP</div>
                <div className="metric-cell-val">{formatPct(m.rdExpenditurePctGdp, 2)}</div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Internet / Digital</div>
                <div className="metric-cell-val">{formatPct(m.internetUsersPct, 0)}</div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Renewable Energy</div>
                <div className="metric-cell-val">{formatPct(m.renewableEnergyPct, 0)}</div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">CO₂ / Capita</div>
                <div className="metric-cell-val">
                  {m.co2PerCapitaTons !== null ? `${m.co2PerCapitaTons.toFixed(1)} t` : 'N/A'}
                </div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Age 65+ Share</div>
                <div className="metric-cell-val">{formatPct(m.pop65PlusPct, 1)}</div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Health Spend / GDP</div>
                <div className="metric-cell-val">{formatPct(m.healthSpendPctGdp, 1)}</div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">Arable Land</div>
                <div className="metric-cell-val">{formatPct(m.arableLandPct, 1)}</div>
              </div>
              <div className="metric-cell">
                <div className="metric-cell-label">FX Reserves</div>
                <div className="metric-cell-val">{formatUsdCompact(m.reservesUsd)}</div>
              </div>
            </div>
          </details>
        </div>

        {/* Quiet Plain-English, Household & Political-Science Explainer (Chrome On-Device AI + Smart Fallback) */}
        <CountryExplainer
          country={selectedCountry}
          impact={imp}
          simConfig={simConfig}
          simulation={simulation}
          probabilistic={probabilistic}
          supplyGraph={supplyGraph}
          graphAnalytics={graphAnalytics}
        />

        {/* Reliable Live News & World-Event Feed for Selected Country */}
        <div className="dock-section">
          <LiveNewsPanel
            iso3={selectedCountry.iso3}
            name={selectedCountry.name}
            title={`Live Headlines · ${selectedCountry.name}`}
            defaultOpen={true}
            onApplyShock={onApplyNewsShock}
          />
        </div>

        {/* Economic Backbone: Industries, Exports & Imports */}
        <div className="dock-section">
          <div className="section-header">
            <h3 className="section-title">
              <Factory size={12} /> What Props Up This Economy
            </h3>
          </div>

          <div className="stacked-bar" aria-label="Sector composition of GDP">
            <div
              style={{ width: `${(srv / totalSec) * 100}%`, background: '#3d8aa1' }}
              title={`Services: ${srv.toFixed(1)}%`}
            />
            <div
              style={{ width: `${(mfg / totalSec) * 100}%`, background: '#c9932e' }}
              title={`Manufacturing: ${mfg.toFixed(1)}%`}
            />
            <div
              style={{ width: `${(otherInd / totalSec) * 100}%`, background: '#c45b35' }}
              title={`Extractives/Construction: ${otherInd.toFixed(1)}%`}
            />
            <div
              style={{ width: `${(agr / totalSec) * 100}%`, background: '#508a4c' }}
              title={`Agriculture: ${agr.toFixed(1)}%`}
            />
          </div>
          <div className="legend-swatches" style={{ marginBottom: 10 }}>
            <span className="legend-swatch-item">
              <span className="swatch-dot" style={{ background: '#3d8aa1' }} /> Services {srv.toFixed(0)}%
            </span>
            <span className="legend-swatch-item">
              <span className="swatch-dot" style={{ background: '#c9932e' }} /> Mfg {mfg.toFixed(0)}%
            </span>
            <span className="legend-swatch-item">
              <span className="swatch-dot" style={{ background: '#c45b35' }} /> Ind {otherInd.toFixed(0)}%
            </span>
            <span className="legend-swatch-item">
              <span className="swatch-dot" style={{ background: '#508a4c' }} /> Agri {agr.toFixed(0)}%
            </span>
          </div>

          <div style={{ marginBottom: 8 }}>
            <div className="metric-cell-label" style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
              <ArrowUpRight size={11} color="#2d9d78" /> Top Exports
            </div>
            <div className="tag-list">
              {selectedCountry.keyExportsSummary.map((ex) => (
                <span key={ex} className="info-tag">
                  {ex}
                </span>
              ))}
            </div>
          </div>

          <div>
            <div className="metric-cell-label" style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
              <ArrowDownLeft size={11} color="#d49a2a" /> Key Imports
            </div>
            <div className="tag-list">
              {selectedCountry.keyImportsSummary.map((im) => (
                <span key={im} className="info-tag">
                  {im}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Clean Collapsible Deep-Dive Sections */}
        <div className="dock-section" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {selectedCountry.comtradeCommodities.length > 0 && (
            <details className="clean-details">
              <summary>UN Comtrade Strategic Chapters ({selectedCountry.comtradeCommodities[0].year})</summary>
              <table className="commodity-table" style={{ marginTop: 8 }}>
                <thead>
                  <tr>
                    <th>HS Chapter</th>
                    <th className="num">Exports</th>
                    <th className="num">Imports</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedCountry.comtradeCommodities.slice(0, 6).map((row) => (
                    <tr key={row.hsCode}>
                      <td>
                        <span className="mono" style={{ color: '#657c91', marginRight: 5 }}>
                          {row.hsCode}
                        </span>
                        {row.label}
                      </td>
                      <td className="num" style={{ color: '#8ad4b8' }}>
                        {row.exportsUsd > 0 ? formatUsdCompact(row.exportsUsd) : '—'}
                      </td>
                      <td className="num" style={{ color: '#e6be75' }}>
                        {row.importsUsd > 0 ? formatUsdCompact(row.importsUsd) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}

          <details className="clean-details">
            <summary>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Shield size={11} /> 5-Pillar Stability Breakdown
              </span>
            </summary>
            <div style={{ marginTop: 8 }}>
              {[
                ['Macro Output & Growth', selectedCountry.stabilityPillars.macroOutput],
                ['Price & Monetary Stability', selectedCountry.stabilityPillars.priceStability],
                ['Fiscal & External Buffer', selectedCountry.stabilityPillars.fiscalExternal],
                ['Structural Diversification', selectedCountry.stabilityPillars.diversification],
                ['External Supply Resilience', selectedCountry.stabilityPillars.supplyResilience],
              ].map(([label, val]) => {
                const num = val as number;
                const col = num >= 70 ? '#2d9d78' : num >= 50 ? '#4c9cb2' : num >= 36 ? '#d49a2a' : '#cf3f3f';
                return (
                  <div key={label as string} className="pillar-bar-row">
                    <div className="slider-label-row" style={{ fontSize: 11 }}>
                      <span>{label}</span>
                      <span className="mono">{num}/100</span>
                    </div>
                    <div className="pillar-bar-track">
                      <div className="pillar-bar-fill" style={{ width: `${num}%`, background: col }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </details>

          {(topChokepoints.length > 0 || countryCorridors.length > 0) && (
            <details className="clean-details">
              <summary>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Anchor size={11} /> Chokepoints &amp; Trade Corridors
                </span>
              </summary>
              <div style={{ marginTop: 8 }}>
                {topChokepoints.length > 0 && (
                  <div className="tag-list" style={{ marginBottom: 8 }}>
                    {topChokepoints.map(([cpId, ratio]) => {
                      const cp = WORLD_ECONOMY_DATA.chokepoints.find((x) => x.id === cpId);
                      if (!cp) return null;
                      return (
                        <button
                          key={cpId}
                          type="button"
                          className="info-tag"
                          style={{ cursor: 'pointer' }}
                          onClick={() => onSelectChokepoint(cpId)}
                        >
                          {cp.shortName}: <strong className="mono">{Math.round(ratio * 100)}%</strong>
                        </button>
                      );
                    })}
                  </div>
                )}
                {countryCorridors.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {countryCorridors.slice(0, 5).map((cor) => {
                      const partnerIso =
                        cor.fromIso3 === selectedCountry.iso3 ? cor.toIso3 : cor.fromIso3;
                      const dir = cor.fromIso3 === selectedCountry.iso3 ? 'Exports to' : 'Imports from';
                      const dis = simulation.corridorDisruptionMap[cor.id] ?? 0;
                      return (
                        <button
                          key={cor.id}
                          type="button"
                          className="impact-rank-row"
                          onClick={() => onSelectCountry(partnerIso)}
                        >
                          <div style={{ textAlign: 'left' }}>
                            <div style={{ fontSize: 11.5, color: '#eef0ea' }}>
                              {dir} {COUNTRY_BY_ISO3.get(partnerIso)?.name ?? partnerIso}
                            </div>
                            <div style={{ fontSize: 10, color: '#657c91' }}>
                              {commodityDisplayName(cor.category)}
                            </div>
                          </div>
                          <span className="mono" style={{ fontSize: 11, color: dis >= 0.2 ? '#e0524c' : '#9bb0c2' }}>
                            ${cor.annualValueBillionUsd}B
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </details>
          )}
          {(() => {
            const cScore = graphAnalytics.nodeScores[countryNodeId(selectedCountry.iso3)];
            const paths = findContagionPaths(supplyGraph, countryNodeId(selectedCountry.iso3), 3, 4);
            if (!cScore) return null;
            const lev = cScore.leverageDelta ?? 0;
            return (
              <details className="clean-details" id="country-graph-details">
                <summary>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Network size={11} /> Network Graph &amp; Multi-Hop Paths
                  </span>
                </summary>
                <div style={{ marginTop: 8 }}>
                  <div className="metric-grid-2" style={{ marginBottom: 8 }}>
                    <div className="metric-cell">
                      <div className="metric-cell-label">Systemic PageRank</div>
                      <div className="metric-cell-val">
                        #{cScore.pageRankRank ?? '—'}
                        <span style={{ fontSize: 10.5, color: '#657c91', marginLeft: 4 }}>
                          ({cScore.pageRankScore}/100)
                        </span>
                      </div>
                    </div>
                    <div className="metric-cell">
                      <div className="metric-cell-label">Network vs. GDP</div>
                      <div
                        className="metric-cell-val"
                        style={{ color: lev >= 6 ? '#38c48d' : lev <= -10 ? '#d49a2a' : '#9bb0c2' }}
                      >
                        {lev > 0 ? `+${lev} ranks` : lev < 0 ? `${lev} ranks` : 'In line'}
                      </div>
                    </div>
                  </div>
                  {paths.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div className="metric-cell-label">Top Multi-Hop Contagion Chains</div>
                      {paths.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="graph-path-row graph-path-btn"
                          onClick={() => p.targetIso3 && onSelectCountry(p.targetIso3)}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                            <span style={{ color: '#eef0ea' }}>
                              {selectedCountry.iso3} → {p.hops.map((h) => h.toLabel).join(' → ')}
                            </span>
                            <span className="mono" style={{ color: '#e0a943', flexShrink: 0, marginLeft: 6 }}>
                              {p.hops.length}h
                            </span>
                          </div>
                          <div style={{ fontSize: 10, color: '#657c91', marginTop: 2 }}>
                            {p.hops[0]?.edgeLabel}
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: '#657c91' }}>
                      Peripheral node ({cScore.inDegree} in · {cScore.outDegree} out edges).
                    </div>
                  )}
                </div>
              </details>
            );
          })()}

          <RedTeamBreakerPanel
            key={selectedCountry.iso3}
            country={selectedCountry}
            onApplyBreakingConfig={onApplyBreakingConfig}
          />
        </div>

        {/* Interactive Country Shock Trigger */}
        <div className="dock-section" style={{ borderBottom: 'none' }}>
          <div className="section-header" style={{ marginBottom: 8 }}>
            <h3 className="section-title">
              <Flame size={12} /> Shock {selectedCountry.name}
            </h3>
          </div>
          <div className="shock-action-row" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            {(
              [
                ['war_conflict', 'War / Strike'],
                ['export_ban', 'Export Ban'],
                ['industrial_halt', 'Industry Halt'],
                ['financial_crisis', 'Debt Crisis'],
              ] as const
            ).map(([type, label]) => (
              <button
                key={type}
                type="button"
                className={`shock-action-btn ${activeCountryShock?.type === type ? 'active' : ''}`}
                onClick={() => onToggleCountryShock(selectedCountry.iso3, type)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </aside>
    );
  }

  // ===========================
  // MODE C: GLOBAL OVERVIEW (DEFAULT)
  // ===========================
  const topByGdp = WORLD_ECONOMY_DATA.countries.slice(0, 8);
  const mostFragileMajor = [...WORLD_ECONOMY_DATA.countries]
    .filter((c) => (c.metrics.gdpUsd ?? 0) >= 25e9)
    .sort((a, b) => a.stabilityScore - b.stabilityScore)
    .slice(0, 7);

  return (
    <aside className="inspector-drawer" id="inspector-drawer">
      <div className="inspector-hero">
        <div className="inspector-eyebrow">
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Globe size={12} color="#4c9cb2" /> Global Baseline Intelligence
          </span>
        </div>
        <h2 className="inspector-title">World Economy Overview</h2>
        <div className="inspector-sub">
          Click any nation or maritime chokepoint on the map to inspect its industries, trade lifelines, and shock exposure.
        </div>

        <div className="metric-grid-2" style={{ marginTop: 12 }}>
          <div className="metric-cell">
            <div className="metric-cell-label">Mapped Global GDP</div>
            <div className="metric-cell-val">{formatUsdCompact(TOTAL_WORLD_GDP_USD)}</div>
          </div>
          <div className="metric-cell">
            <div className="metric-cell-label">Weighted Stability</div>
            <div className="metric-cell-val" style={{ color: '#2d9d78' }}>
              {WEIGHTED_WORLD_STABILITY}/100
            </div>
          </div>
        </div>
      </div>

      {/* Global Plain-English, Household & Geopolitics Explainer + Country Comparison Q&A */}
      <GlobalExplainer
        simulation={simulation}
        probabilistic={probabilistic}
        simConfig={simConfig}
        graphAnalytics={graphAnalytics}
      />

      <div className="dock-section" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <LiveNewsPanel
          topic="global"
          title="Live World Events"
          defaultOpen={true}
          onApplyShock={onApplyNewsShock}
        />
        <LivePulsePanel
          onApplyShock={onApplyNewsShock}
          onRunLivePriors={onRunLivePriors}
          isLivePriorActive={probabilistic.isLivePriorMode}
        />
      </div>

      <div className="dock-section">
        <div className="section-header">
          <h3 className="section-title">
            <Network size={12} /> Graph Bottlenecks (Betweenness)
          </h3>
        </div>
        <div className="impact-rank-list">
          {graphAnalytics.topChokepoints.slice(0, 4).map((cp) => (
            <button
              key={cp.chokepointId}
              type="button"
              className="impact-rank-row"
              onClick={() => onSelectChokepoint(cp.chokepointId)}
            >
              <div>
                <div style={{ fontSize: 12, color: '#eef0ea' }}>
                  #{cp.betweennessRank} {cp.shortName}
                </div>
                <div style={{ fontSize: 10, color: '#657c91' }}>
                  {cp.singlePointCorridorCount > 0
                    ? `$${cp.minCutBillionUsd}B/yr min-cut exposure`
                    : `${cp.totalTransitingCorridors} strategic corridors`}
                </div>
              </div>
              <span className="mono" style={{ fontSize: 11.5, color: '#e0a943', fontWeight: 600 }}>
                {cp.betweennessScore}/100
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="dock-section">
        <div className="section-header">
          <h3 className="section-title">
            <Layers size={12} /> Largest Economic Anchors (Live WB/IMF)
          </h3>
        </div>
        <div className="impact-rank-list">
          {topByGdp.map((c) => {
            const imp = simulation.countryImpacts[c.iso3];
            const score = shockActive && imp ? imp.postShockStability : c.stabilityScore;
            return (
              <button
                key={c.iso3}
                type="button"
                className="impact-rank-row"
                onClick={() => onSelectCountry(c.iso3)}
              >
                <div>
                  <div style={{ fontSize: 12, color: '#eef0ea' }}>{c.name}</div>
                  <div style={{ fontSize: 10, color: '#657c91' }}>
                    {sectorDisplayName(c.dominantSector)}
                  </div>
                </div>
                <span className="impact-rank-metrics">
                  <span style={{ color: '#eef0ea' }}>{formatUsdCompact(c.metrics.gdpUsd)}</span>
                  <span style={{ color: tierColor(stabilityLabel(score).tier) }}>{score}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="dock-section">
        <div className="section-header">
          <h3 className="section-title">
            <AlertTriangle size={12} /> Highest Baseline Macro Fragility (GDP ≥ $25B)
          </h3>
        </div>
        <div className="impact-rank-list">
          {mostFragileMajor.map((c) => (
            <button
              key={c.iso3}
              type="button"
              className="impact-rank-row"
              onClick={() => onSelectCountry(c.iso3)}
            >
              <div>
                <div style={{ fontSize: 12, color: '#eef0ea' }}>{c.name}</div>
                <div style={{ fontSize: 10, color: '#657c91' }}>
                  CPI {formatPct(c.metrics.inflationPct, 1)} · Debt {formatPct(c.metrics.debtToGdpPct, 0)}
                </div>
              </div>
              <span className="mono" style={{ fontSize: 11.5, color: '#d86b38', fontWeight: 600 }}>
                {c.stabilityScore}/100
              </span>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
};
