import React from 'react';
import { ArrowRight, Cpu, RotateCcw, Sparkles, Zap } from 'lucide-react';
import { COUNTRY_BY_ISO3 } from '../data/dataset';
import { TECH_SHIFTS } from '../data/reference/techShifts';
import type { SimulationConfig, TechShiftDefinition } from '../types/economy';

interface TechPowerViewProps {
  simConfig: SimulationConfig;
  onSetTechShift: (shiftId: string, intensity: number) => void;
  onResetTechShifts: () => void;
  onInspectCountryOnMap: (iso3: string) => void;
  onViewDivergenceOnMap: () => void;
}

function polarityStyle(p: TechShiftDefinition['polarity']): { label: string; color: string } {
  switch (p) {
    case 'breakthrough':
      return { label: 'Breakthrough', color: '#2d9d78' };
    case 'disruptive':
      return { label: 'Bottleneck / Stress', color: '#d49a2a' };
    case 'wildcard':
      return { label: 'Unexpected Wildcard', color: '#cf3f3f' };
  }
}

export const TechPowerView: React.FC<TechPowerViewProps> = ({
  simConfig,
  onSetTechShift,
  onResetTechShifts,
  onInspectCountryOnMap,
  onViewDivergenceOnMap,
}) => {
  const anyActive = Object.values(simConfig.techShifts ?? {}).some((v) => v > 0);

  return (
    <main className="page-scroll-view" id="tech-power-futures-view">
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
            <h1 className="page-heading">Tech, Power &amp; AI Paradigm Shifts</h1>
            <p className="page-lead" style={{ marginBottom: 0 }}>
              Explore how nuclear energy takeoffs, commercial fusion, solid-state storage, AI productivity supercycles, and unexpected AI black swans reshape the world economy. Every shift interacts dynamically with real World Bank R&amp;D, internet penetration, energy mix, and any active supply-chain shocks.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {anyActive && (
              <button
                type="button"
                className="reset-btn"
                style={{ padding: '7px 12px' }}
                onClick={onResetTechShifts}
              >
                <RotateCcw size={13} /> Clear Shifts
              </button>
            )}
            <button
              type="button"
              className="view-tab-btn active"
              style={{ border: '1px solid var(--tone-accent)', padding: '8px 14px' }}
              onClick={onViewDivergenceOnMap}
            >
              View Divergence on Map <ArrowRight size={13} />
            </button>
          </div>
        </div>

        <div className="resource-grid">
          {TECH_SHIFTS.map((shift) => {
            const val = simConfig.techShifts?.[shift.id] ?? 0;
            const badge = polarityStyle(shift.polarity);
            const activeBorder =
              val > 0
                ? shift.polarity === 'breakthrough'
                  ? 'rgba(45, 157, 120, 0.7)'
                  : 'rgba(207, 63, 63, 0.65)'
                : undefined;

            return (
              <article
                key={shift.id}
                className="resource-card"
                style={activeBorder ? { borderColor: activeBorder } : undefined}
              >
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
                        color: badge.color,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      {shift.domain === 'power' ? (
                        <Zap size={11} />
                      ) : shift.domain === 'ai' ? (
                        <Cpu size={11} />
                      ) : (
                        <Sparkles size={11} />
                      )}
                      {badge.label}
                    </span>
                    <span className="preset-tag">{shift.domain}</span>
                  </div>
                  <h2
                    className="serif"
                    style={{ margin: 0, fontSize: 22, fontWeight: 400, color: '#eef0ea' }}
                  >
                    {shift.name}
                  </h2>
                </div>

                <p style={{ margin: 0, fontSize: 12, color: '#9bb0c2', lineHeight: 1.5 }}>
                  {shift.description}
                </p>

                <div className="metric-grid-2">
                  <div className="metric-cell">
                    <div className="metric-cell-label" style={{ color: '#45b88f' }}>
                      Primary Winners
                    </div>
                    <div style={{ fontSize: 11, color: '#dbe4ec', marginTop: 3, lineHeight: 1.4 }}>
                      {shift.winnersSummary}
                    </div>
                  </div>
                  <div className="metric-cell">
                    <div className="metric-cell-label" style={{ color: '#e07a52' }}>
                      Stranded / Exposed
                    </div>
                    <div style={{ fontSize: 11, color: '#dbe4ec', marginTop: 3, lineHeight: 1.4 }}>
                      {shift.losersSummary}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    background: 'rgba(76, 156, 178, 0.08)',
                    border: '1px solid rgba(76, 156, 178, 0.28)',
                    fontSize: 11.5,
                    color: '#bcd4e4',
                  }}
                >
                  <strong style={{ color: '#e0a943' }}>Cross-System Interaction: </strong>
                  {shift.interactionNote}
                </div>

                <div>
                  <div className="metric-cell-label" style={{ marginBottom: 5 }}>
                    Key Pivot Economies (Click to Inspect on Map)
                  </div>
                  <div className="tag-list">
                    {shift.keyHubsIso3.map((iso3) => (
                      <button
                        key={`${shift.id}-${iso3}`}
                        type="button"
                        className="info-tag"
                        style={{ cursor: 'pointer' }}
                        onClick={() => onInspectCountryOnMap(iso3)}
                      >
                        {COUNTRY_BY_ISO3.get(iso3)?.name ?? iso3}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    marginTop: 'auto',
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="slider-label-row" style={{ marginBottom: 6 }}>
                    <span style={{ fontWeight: 600 }}>Deployment / Shock Intensity</span>
                    <span
                      className="slider-val"
                      style={{
                        color:
                          val > 0
                            ? shift.polarity === 'breakthrough'
                              ? '#38c48d'
                              : '#e0524c'
                            : undefined,
                        fontWeight: val > 0 ? 600 : 400,
                      }}
                    >
                      {val > 0 ? `${val}% active` : '0% (Baseline)'}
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
                  <div style={{ marginTop: 6, fontSize: 10, color: '#657c91' }}>
                    Basis: {shift.sourceBasis}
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
