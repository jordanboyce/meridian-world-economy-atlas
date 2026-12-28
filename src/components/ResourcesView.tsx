import React from 'react';
import { ArrowRight, Pickaxe, RotateCcw } from 'lucide-react';
import { WORLD_ECONOMY_DATA } from '../data/dataset';
import type { SimulationConfig } from '../types/economy';

interface ResourcesViewProps {
  simConfig: SimulationConfig;
  onSetResourceShock: (resId: string, deficit: number) => void;
  onResetResources: () => void;
  onInspectCountryOnMap: (iso3: string) => void;
  onViewCascadeOnMap: () => void;
}

function hhiBadge(hhi: number): { label: string; color: string } {
  if (hhi >= 4500) return { label: `Extreme Concentration (HHI ${hhi})`, color: '#cf3f3f' };
  if (hhi >= 2500) return { label: `High Concentration (HHI ${hhi})`, color: '#d86b38' };
  return { label: `Moderate Concentration (HHI ${hhi})`, color: '#d49a2a' };
}

export const ResourcesView: React.FC<ResourcesViewProps> = ({
  simConfig,
  onSetResourceShock,
  onResetResources,
  onInspectCountryOnMap,
  onViewCascadeOnMap,
}) => {
  const anyActive = Object.values(simConfig.resourceShocks).some((v) => v > 0);

  return (
    <main className="page-scroll-view" id="resources-matrix-view">
      <div className="page-container">
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 16,
            marginBottom: 22,
          }}
        >
          <div>
            <h1 className="page-heading">Critical Resource Reserves &amp; Depletion Matrix</h1>
            <p className="page-lead" style={{ marginBottom: 0 }}>
              Real global production concentration, known reserve-to-production (R/P) horizons, and strategic inventory buffers from USGS Mineral Commodity Summaries (2025), Energy Institute, SIA, and FAO. Drag any deficit slider to model supply exhaustion and switch to the map to observe worldwide cascading impacts.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {anyActive && (
              <button type="button" className="reset-btn" style={{ padding: '7px 12px' }} onClick={onResetResources}>
                <RotateCcw size={13} /> Clear Deficits
              </button>
            )}
            <button
              type="button"
              className="view-tab-btn active"
              style={{
                border: '1px solid var(--tone-accent)',
                padding: '8px 14px',
              }}
              onClick={onViewCascadeOnMap}
            >
              View Cascade on Map <ArrowRight size={13} />
            </button>
          </div>
        </div>

        <div className="resource-grid">
          {WORLD_ECONOMY_DATA.resources.map((res) => {
            const deficit = simConfig.resourceShocks[res.id] ?? 0;
            const hhi = hhiBadge(res.concentrationHhi);

            return (
              <article key={res.id} className={`resource-card ${deficit > 0 ? 'shocked' : ''}`}>
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 4,
                    }}
                  >
                    <span
                      className="mono"
                      style={{
                        fontSize: 10,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: hhi.color,
                      }}
                    >
                      {hhi.label}
                    </span>
                    <span className="mono" style={{ fontSize: 10.5, color: '#9bb0c2' }}>
                      Buffer: {res.inventoryBufferMonths} mo
                    </span>
                  </div>
                  <h2
                    className="serif"
                    style={{ margin: 0, fontSize: 22, fontWeight: 400, color: '#eef0ea' }}
                  >
                    {res.name}
                  </h2>
                </div>

                <div className="metric-grid-2">
                  <div className="metric-cell">
                    <div className="metric-cell-label">Annual Global Output</div>
                    <div className="metric-cell-val" style={{ fontSize: 12 }}>
                      {res.annualGlobalOutput}
                    </div>
                  </div>
                  <div className="metric-cell">
                    <div className="metric-cell-label">Reserve Horizon (R/P)</div>
                    <div className="metric-cell-val" style={{ fontSize: 12 }}>
                      {res.reserveToProductionYears !== null
                        ? `~${res.reserveToProductionYears} years`
                        : 'Capacity / Annual Crop'}
                    </div>
                  </div>
                </div>

                <p style={{ margin: 0, fontSize: 12, color: '#9bb0c2', lineHeight: 1.5 }}>
                  {res.depletionNarrative}
                </p>

                <div>
                  <div className="metric-cell-label" style={{ marginBottom: 5 }}>
                    Dominant Supply Nodes (Click to Inspect on Map)
                  </div>
                  <div className="tag-list">
                    {res.topProducers.map((p) => (
                      <button
                        key={`${res.id}-${p.iso3}-${p.stage}`}
                        type="button"
                        className="info-tag"
                        style={{ cursor: 'pointer' }}
                        onClick={() => onInspectCountryOnMap(p.iso3)}
                      >
                        {p.name} <strong className="mono">{p.sharePct}%</strong>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="metric-cell-label" style={{ marginBottom: 4 }}>
                    Dependent Industries
                  </div>
                  <div style={{ fontSize: 11.5, color: '#9bb0c2' }}>
                    {res.dependentIndustries.join(' · ')}
                  </div>
                </div>

                {/* Live Depletion Slider */}
                <div
                  style={{
                    marginTop: 'auto',
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="slider-label-row" style={{ marginBottom: 6 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
                      <Pickaxe size={12} color={deficit > 0 ? '#cf3f3f' : '#e0a943'} />
                      Simulate Depletion / Supply Shortfall
                    </span>
                    <span className={`slider-val ${deficit > 0 ? 'hot' : ''}`}>
                      {deficit > 0 ? `-${deficit}% global supply` : '0% (Baseline)'}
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
                  <div style={{ marginTop: 6, fontSize: 10, color: '#657c91' }}>
                    Source: {res.sourceCitation}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </main>
  );
};
