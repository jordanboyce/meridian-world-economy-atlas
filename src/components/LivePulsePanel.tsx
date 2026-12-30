import React, { useEffect, useState } from 'react';
import { Activity, ExternalLink, Zap } from 'lucide-react';
import type { SuggestedNewsShock } from './LiveNewsPanel';

interface PulseMarket {
  id: string;
  question: string;
  probabilityPct: number;
  volume24hUsd: number;
  url: string;
  source: string;
  suggestedShock: SuggestedNewsShock | null;
}

interface PulseQuake {
  id: string;
  magnitude: number;
  place: string;
  timeIso: string | null;
  url: string;
}

interface LivePulseResponse {
  fetchedAt: string;
  cached: boolean;
  markets: PulseMarket[];
  quakes: PulseQuake[];
}

interface LivePulsePanelProps {
  onApplyShock?: (shock: SuggestedNewsShock) => void;
  onRunLivePriors?: (signals: import('../types/economy').LivePriorSignal[]) => void;
  isLivePriorActive?: boolean;
}

function formatVolCompact(usd: number): string {
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(1)}M`;
  if (usd >= 1e3) return `$${Math.round(usd / 1e3)}K`;
  return usd > 0 ? `$${usd}` : '';
}

export const LivePulsePanel: React.FC<LivePulsePanelProps> = ({
  onApplyShock,
  onRunLivePriors,
  isLivePriorActive = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [state, setState] = useState<{
    loaded: boolean;
    loading: boolean;
    error: boolean;
    data: LivePulseResponse | null;
  }>({
    loaded: false,
    loading: false,
    error: false,
    data: null,
  });

  useEffect(() => {
    if (!isOpen || state.loaded) return;
    const controller = new AbortController();
    let active = true;

    const load = async () => {
      setState((prev) => ({ ...prev, loading: true, error: false }));
      try {
        const res = await fetch('/api/pulse', { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as LivePulseResponse;
        if (active) {
          setState({ loaded: true, loading: false, error: false, data: json });
        }
      } catch {
        if (active && !controller.signal.aborted) {
          setState({ loaded: true, loading: false, error: true, data: null });
        }
      }
    };

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [isOpen, state.loaded]);

  const count = (state.data?.markets.length ?? 0) + (state.data?.quakes.length ?? 0);
  const mappableSignals: import('../types/economy').LivePriorSignal[] = (state.data?.markets ?? [])
    .filter((m) => m.suggestedShock !== null && m.probabilityPct > 0)
    .map((m) => ({
      id: m.id,
      question: m.question,
      probabilityPct: m.probabilityPct,
      kind: m.suggestedShock!.kind,
      targetId: m.suggestedShock!.targetId,
      label: m.suggestedShock!.label,
    }));

  return (
    <details
      className="clean-details"
      open={isOpen}
      onToggle={(e) => setIsOpen((e.currentTarget as HTMLDetailsElement).open)}
      id="live-pulse-panel"
    >
      <summary>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Activity size={11} color="#e0a943" /> Live Market Odds &amp; Hazards
          {count > 0 && (
            <span className="mono" style={{ fontSize: 10, color: '#657c91' }}>
              ({count})
            </span>
          )}
        </span>
      </summary>

      <div style={{ marginTop: 8 }}>
        {state.loading && (
          <div style={{ fontSize: 11.5, color: '#657c91' }}>Loading Polymarket &amp; USGS signals…</div>
        )}
        {state.error && (
          <div style={{ fontSize: 11.5, color: '#9bb0c2' }}>Live market pulse temporarily unreachable.</div>
        )}

        {state.data && (
          <div className="news-list">
            {onRunLivePriors && mappableSignals.length > 0 && (
              <button
                type="button"
                id="run-live-priors-mc-btn"
                className={`mc-live-prior-cta ${isLivePriorActive ? 'active' : ''}`}
                onClick={() => onRunLivePriors(mappableSignals)}
              >
                <Activity size={12} color="#e0a943" />
                <span>
                  {isLivePriorActive
                    ? `Live Odds Monte Carlo Active (${mappableSignals.length} contracts)`
                    : `Run Live Odds Monte Carlo (${mappableSignals.length} contracts)`}
                </span>
              </button>
            )}

            {state.data.markets.map((m) => (
              <div key={m.id} className="news-item">
                <a
                  href={m.url}
                  target="_blank"
                  rel="noreferrer"
                  className="news-headline-link"
                >
                  <span>{m.question}</span>
                  <ExternalLink size={10} style={{ flexShrink: 0, marginTop: 2, opacity: 0.65 }} />
                </a>
                <div className="news-meta-row">
                  <span className="news-source-tag">
                    <strong className="mono" style={{ color: '#e0a943' }}>
                      {m.probabilityPct}% odds
                    </strong>
                    {m.volume24hUsd > 0 ? ` · ${formatVolCompact(m.volume24hUsd)} 24h` : ''} · {m.source}
                  </span>
                  {m.suggestedShock && onApplyShock && (
                    <button
                      type="button"
                      className="news-sim-btn"
                      onClick={() => onApplyShock(m.suggestedShock!)}
                      title={m.suggestedShock.label}
                    >
                      <Zap size={10} /> Simulate
                    </button>
                  )}
                </div>
              </div>
            ))}

            {state.data.quakes.length > 0 && (
              <div style={{ paddingTop: 4 }}>
                <div className="metric-cell-label" style={{ marginBottom: 4 }}>
                  USGS Significant Seismic (M5.3+ · 24h)
                </div>
                {state.data.quakes.map((q) => (
                  <a
                    key={q.id}
                    href={q.url}
                    target="_blank"
                    rel="noreferrer"
                    className="news-headline-link"
                    style={{ fontSize: 11, marginBottom: 4 }}
                  >
                    <span>
                      <strong className="mono" style={{ color: '#d86b38', marginRight: 5 }}>
                        M{q.magnitude.toFixed(1)}
                      </strong>
                      {q.place}
                    </span>
                    <ExternalLink size={10} style={{ flexShrink: 0, opacity: 0.6 }} />
                  </a>
                ))}
              </div>
            )}

            {state.data.markets.length === 0 && state.data.quakes.length === 0 && (
              <div style={{ fontSize: 11.5, color: '#657c91' }}>
                No high-volume macro prediction markets or major quakes active right now.
              </div>
            )}
          </div>
        )}
      </div>
    </details>
  );
};
