import React, { useMemo } from 'react';
import { Activity, Layers, ShieldAlert, Sparkles } from 'lucide-react';
import type {
  MonteCarloOptions,
  ProbabilisticSimulationResult,
  UncertaintyRegime,
} from '../types/economy';
import { formatPct } from '../utils/format';

interface ProbabilisticRiskCardProps {
  probabilistic: ProbabilisticSimulationResult;
  mcOptions: MonteCarloOptions;
  isComputing: boolean;
  durationMonths: number;
  compact?: boolean;
  onChangeRegime: (regime: UncertaintyRegime) => void;
  onToggleReflexive: () => void;
  onClearLivePriors?: () => void;
}

const REGIME_LABELS: { id: UncertaintyRegime; label: string; hint: string }[] = [
  { id: 'tight', label: 'Tight', hint: 'Narrow Gaussian parameter bounds' },
  { id: 'standard', label: 'Standard', hint: 'Mild heavy tails (Student-t, df=9)' },
  { id: 'fat_tail', label: 'Fat-Tail', hint: 'Black-swan heavy tails (df=4, high correlation)' },
];

export const ProbabilisticRiskCard: React.FC<ProbabilisticRiskCardProps> = ({
  probabilistic,
  mcOptions,
  isComputing,
  durationMonths,
  compact = false,
  onChangeRegime,
  onToggleReflexive,
  onClearLivePriors,
}) => {
  const hasRuns = probabilistic.iterations > 0;
  const isPositiveMedian = probabilistic.worldGdp.p50 > 0.15;

  // Build SVG coordinates for the 24-month probabilistic uncertainty fan chart
  const fanChart = useMemo(() => {
    const pts = probabilistic.timelineFan;
    const w = compact ? 244 : 286;
    const h = compact ? 66 : 82;
    const padX = 8;
    const padY = 10;

    let minVal = -1.5;
    let maxVal = 1.5;
    for (const p of pts) {
      if (p.p10 < minVal) minVal = p.p10;
      if (p.p90 > maxVal) maxVal = p.p90;
    }
    const maxAbs = Math.max(1.8, Math.abs(minVal), Math.abs(maxVal)) * 1.1;
    const zeroY = h / 2;
    const xOf = (month: number) => padX + ((month - 1) / 23) * (w - padX * 2);
    const yOf = (val: number) => zeroY - (val / maxAbs) * (h / 2 - padY);

    const buildBandPath = (upperKey: 'p90' | 'p75', lowerKey: 'p10' | 'p25') => {
      if (pts.length === 0) return '';
      const upper = pts
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(p.month).toFixed(1)} ${yOf(p[upperKey]).toFixed(1)}`)
        .join(' ');
      const lower = [...pts]
        .reverse()
        .map((p) => `L ${xOf(p.month).toFixed(1)} ${yOf(p[lowerKey]).toFixed(1)}`)
        .join(' ');
      return `${upper} ${lower} Z`;
    };

    const medianD = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(p.month).toFixed(1)} ${yOf(p.p50).toFixed(1)}`)
      .join(' ');

    const outerBandD = buildBandPath('p90', 'p10');
    const innerBandD = buildBandPath('p75', 'p25');
    const markerX = xOf(durationMonths);

    return { w, h, zeroY, outerBandD, innerBandD, medianD, markerX, pts, xOf, yOf };
  }, [probabilistic.timelineFan, durationMonths, compact]);

  if (!hasRuns) return null;

  const toneStroke = isPositiveMedian ? '#38c48d' : '#e0524c';
  const toneOuter = isPositiveMedian ? 'rgba(56, 196, 141, 0.16)' : 'rgba(224, 82, 76, 0.16)';
  const toneInner = isPositiveMedian ? 'rgba(56, 196, 141, 0.28)' : 'rgba(224, 82, 76, 0.28)';

  return (
    <div className="mc-card" id={compact ? 'dock-mc-card' : 'lab-mc-card'}>
      {/* Header */}
      <div className="mc-card-head">
        <div className="mc-card-title">
          <Activity size={11} color="#e0a943" />
          <span>Monte Carlo PRA</span>
          <span className="mono mc-run-badge">
            {isComputing ? 'sampling…' : `N=${probabilistic.iterations}`}
          </span>
        </div>
        <span
          className={`mc-tier-pill tier-${probabilistic.epistemicTier}`}
          title={probabilistic.epistemicHorizonNote}
        >
          {probabilistic.epistemicTier}
        </span>
      </div>

      {/* Live Polymarket Prior Banner (when active) */}
      {probabilistic.isLivePriorMode && (
        <div className="mc-live-prior-banner">
          <div>
            <strong style={{ color: '#e0a943' }}>Live Market-Odds Ensemble</strong>
            <div style={{ fontSize: 10, color: '#9bb0c2', marginTop: 1 }}>
              Joint Bernoulli sampling across {probabilistic.livePriorSignals.length} live Polymarket contracts
            </div>
          </div>
          {onClearLivePriors && (
            <button
              type="button"
              className="reset-btn"
              style={{ fontSize: 10, padding: '2px 6px' }}
              onClick={onClearLivePriors}
            >
              Exit
            </button>
          )}
        </div>
      )}

      {/* Tail Regime & Reflexive Feedback Calibration Strip */}
      <div className="mc-controls-row">
        <div className="mc-regime-group" role="group" aria-label="Tail uncertainty regime">
          {REGIME_LABELS.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`mc-regime-btn ${mcOptions.uncertaintyRegime === r.id ? 'active' : ''}`}
              onClick={() => onChangeRegime(r.id)}
              title={r.hint}
            >
              {r.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`mc-reflex-toggle ${mcOptions.enableReflexiveFeedback ? 'active' : ''}`}
          onClick={onToggleReflexive}
          title="Observer Effect: model preemptive war-risk insurance, central bank rate hikes, strategic reserve releases & export bans"
        >
          <Sparkles size={10} />
          <span>Reflexive</span>
        </button>
      </div>

      {/* Headline P10 / P50 / P90 & CVaR Tail Telemetry */}
      <div className="mc-stat-strip">
        <div className="mc-stat-cell">
          <div className="mc-stat-label">80% Band (P10–P90)</div>
          <div className="mc-stat-val mono" style={{ color: '#eef0ea' }}>
            {formatPct(probabilistic.worldGdp.p10, 1, true)} to {formatPct(probabilistic.worldGdp.p90, 1, true)}
          </div>
        </div>
        <div className="mc-stat-cell">
          <div className="mc-stat-label">Worst-10% Tail (CVaR)</div>
          <div
            className="mc-stat-val mono"
            style={{ color: probabilistic.worldGdp.cvar10 <= -1.5 ? '#e0524c' : '#e0a943' }}
          >
            {formatPct(probabilistic.worldGdp.cvar10, 2, true)}
          </div>
        </div>
      </div>

      {/* Regime Probability Pills */}
      <div className="mc-odds-row">
        <span className="mc-odds-pill">
          Recession{' '}
          <strong
            className="mono"
            style={{ color: probabilistic.probGlobalRecession >= 40 ? '#e0524c' : '#cbd6e0' }}
          >
            {probabilistic.probGlobalRecession}%
          </strong>
        </span>
        <span className="mc-odds-pill">
          Stagflation{' '}
          <strong
            className="mono"
            style={{ color: probabilistic.probGlobalStagflation >= 30 ? '#e0a943' : '#cbd6e0' }}
          >
            {probabilistic.probGlobalStagflation}%
          </strong>
        </span>
        <span className="mc-odds-pill">
          CPI P90{' '}
          <strong className="mono" style={{ color: '#e0a943' }}>
            {probabilistic.worldInflation.p90 > 0 ? '+' : ''}
            {probabilistic.worldInflation.p90.toFixed(1)}pp
          </strong>
        </span>
      </div>

      {/* Probabilistic Uncertainty Fan Chart (24-Month Horizon Cone) */}
      <div className="mc-fan-wrap">
        <div className="slider-label-row" style={{ fontSize: 10, color: '#657c91', marginBottom: 3 }}>
          <span>24-Month Uncertainty Cone (P10–P90 · P25–P75 · Median)</span>
          <span className="mono" style={{ color: '#9bb0c2' }}>
            ±{(
              ((probabilistic.worldGdp.p90 - probabilistic.worldGdp.p10) / 2)
            ).toFixed(1)}
            pp
          </span>
        </div>
        <svg
          viewBox={`0 0 ${fanChart.w} ${fanChart.h}`}
          style={{ width: '100%', height: compact ? 62 : 76, display: 'block' }}
          aria-label="Monte Carlo 24-month world GDP uncertainty fan chart"
        >
          <line
            x1={6}
            y1={fanChart.zeroY}
            x2={fanChart.w - 6}
            y2={fanChart.zeroY}
            stroke="#24384a"
            strokeDasharray="2 3"
          />
          {fanChart.outerBandD && <path d={fanChart.outerBandD} fill={toneOuter} />}
          {fanChart.innerBandD && <path d={fanChart.innerBandD} fill={toneInner} />}
          <line
            x1={fanChart.markerX}
            y1={4}
            x2={fanChart.markerX}
            y2={fanChart.h - 4}
            stroke="#e0a943"
            strokeWidth={1.1}
            strokeOpacity={0.75}
          />
          {fanChart.medianD && (
            <path
              d={fanChart.medianD}
              fill="none"
              stroke={toneStroke}
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <text x={8} y={11} fontSize={8} fill="#657c91" fontFamily="IBM Plex Mono, monospace">
            M1
          </text>
          <text
            x={fanChart.w - 22}
            y={11}
            fontSize={8}
            fill="#657c91"
            fontFamily="IBM Plex Mono, monospace"
          >
            M24
          </text>
        </svg>
      </div>

      {/* Variance Attribution & Reflexive Policy Triggers */}
      {!compact && probabilistic.uncertaintyDrivers.length > 0 && (
        <div className="mc-subsection">
          <div className="metric-cell-label" style={{ marginBottom: 5, display: 'flex', alignItems: 'center', gap: 5 }}>
            <Layers size={10} /> What Drives Forecast Uncertainty
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {probabilistic.uncertaintyDrivers.slice(0, 4).map((d) => (
              <div key={d.id}>
                <div className="slider-label-row" style={{ fontSize: 10.5, marginBottom: 2 }}>
                  <span style={{ color: '#cbd6e0' }}>{d.label}</span>
                  <span className="mono" style={{ color: '#e0a943' }}>
                    {d.sharePct}%
                  </span>
                </div>
                <div className="pillar-bar-track" style={{ height: 4 }}>
                  <div
                    className="pillar-bar-fill"
                    style={{
                      width: `${Math.min(100, d.sharePct)}%`,
                      background:
                        d.category === 'severity'
                          ? '#d86b38'
                          : d.category === 'duration'
                            ? '#e0a943'
                            : d.category === 'reflexive'
                              ? '#4c9cb2'
                              : '#2d9d78',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!compact && probabilistic.reflexiveEvents.length > 0 && (
        <div className="mc-subsection">
          <div className="metric-cell-label" style={{ marginBottom: 5, display: 'flex', alignItems: 'center', gap: 5 }}>
            <ShieldAlert size={10} /> Reflexive Observer-Effect Triggers
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {probabilistic.reflexiveEvents.slice(0, 3).map((ev) => (
              <div key={ev.id} className="mc-reflex-row" title={ev.effectSummary}>
                <span style={{ color: '#dbe4ec', fontSize: 10.5 }}>{ev.label}</span>
                <span
                  className="mono"
                  style={{
                    fontSize: 10.5,
                    color:
                      ev.polarity === 'dampener'
                        ? '#38c48d'
                        : ev.polarity === 'amplifier'
                          ? '#e0524c'
                          : '#e0a943',
                    flexShrink: 0,
                  }}
                >
                  {ev.triggerRatePct}% runs
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mc-footnote">
        {probabilistic.epistemicHorizonNote}
      </div>
    </div>
  );
};
