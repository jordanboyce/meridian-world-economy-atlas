import React, { useState } from 'react';
import { CornerDownLeft, Layers, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { WORLD_ECONOMY_DATA } from '../data/dataset';
import { refineWhatIfWithBrowserAi, resolveWhatIfQuery } from '../engine/whatIfRouter';
import type {
  SavedCustomScenario,
  WhatIfCatalogMatch,
  WhatIfResolution,
} from '../types/economy';

interface WhatIfOmnibarProps {
  savedScenarios: SavedCustomScenario[];
  hasActiveSimulation: boolean;
  lastResolution: WhatIfResolution | null;
  compact?: boolean;
  onApplyResolution: (resolution: WhatIfResolution, stackMode: boolean) => void;
  onSelectCatalogMatch: (match: WhatIfCatalogMatch, stackMode: boolean) => void;
  onDismissResolution: () => void;
  onOpenLab?: () => void;
}

const EXAMPLE_PROMPTS = [
  'Hormuz blockade + nuclear boom',
  'Solar flare knocks out European grids for 4 months',
  'Brazil halts grain exports for 1 year',
];

function modeBadge(res: WhatIfResolution): { label: string; className: string } {
  const pct = Math.round(res.bestCosineScore * 100);
  switch (res.mode) {
    case 'matched_preset':
      return { label: `Matched · ${pct}% cos`, className: 'tier-grounded' };
    case 'composed_forces':
      return { label: `Composed · ${pct}% cos`, className: 'tier-grounded' };
    case 'hybrid':
      return { label: `Hybrid · ${pct}% cos`, className: 'tier-frontier' };
    case 'created_custom':
      return { label: `New Force · ${pct}% cos`, className: 'tier-speculative' };
  }
}

export const WhatIfOmnibar: React.FC<WhatIfOmnibarProps> = ({
  savedScenarios,
  hasActiveSimulation,
  lastResolution,
  compact = false,
  onApplyResolution,
  onSelectCatalogMatch,
  onDismissResolution,
  onOpenLab,
}) => {
  const [query, setQuery] = useState('');
  const [stackMode, setStackMode] = useState(false);
  const [isRefining, setIsRefining] = useState(false);

  const runQuery = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;

    const useStack = stackMode && hasActiveSimulation;
    // 1. Instant <2ms deterministic cosine similarity resolution
    const baseResolution = resolveWhatIfQuery(trimmed, WORLD_ECONOMY_DATA, savedScenarios);
    onApplyResolution(baseResolution, useStack);
    setQuery('');

    // 2. Optional progressive refinement via Chrome/Edge built-in on-device AI when novel custom event
    if (baseResolution.createdCustomEvent) {
      setIsRefining(true);
      const refined = await refineWhatIfWithBrowserAi(baseResolution);
      setIsRefining(false);
      if (refined.usedOnDeviceAi) {
        onApplyResolution(refined, useStack);
      }
    }
  };

  const badge = lastResolution ? modeBadge(lastResolution) : null;

  return (
    <div className={`whatif-box ${compact ? 'compact' : 'wide'}`} id={compact ? 'dock-whatif-omnibar' : 'lab-whatif-omnibar'}>
      <div className="whatif-header">
        <span className="whatif-label">
          <Sparkles size={11} color="#e0a943" /> Ask Any “What If…?”
        </span>
        {hasActiveSimulation && (
          <div className="whatif-mode-toggle" role="group" aria-label="Apply mode">
            <button
              type="button"
              className={`whatif-mode-btn ${!stackMode ? 'active' : ''}`}
              onClick={() => setStackMode(false)}
              title="Replace current simulation with this What-If"
            >
              Replace
            </button>
            <button
              type="button"
              className={`whatif-mode-btn ${stackMode ? 'active' : ''}`}
              onClick={() => setStackMode(true)}
              title="Stack this What-If on top of your active forces"
            >
              <Layers size={9} /> Stack
            </button>
          </div>
        )}
      </div>

      <form
        className="whatif-form"
        onSubmit={(e) => {
          e.preventDefault();
          void runQuery(query);
        }}
      >
        <input
          id={compact ? 'whatif-input-dock' : 'whatif-input-lab'}
          type="text"
          className="whatif-input"
          placeholder={
            compact
              ? 'e.g. "Solar flare hits Europe" or "Hormuz + AI boom"...'
              : 'Enter any event, policy, disaster, or compound question — cosine similarity maps existing forces or invents a new one...'
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Enter any what-if economic scenario question"
        />
        <button
          id={compact ? 'whatif-submit-dock' : 'whatif-submit-lab'}
          type="submit"
          className="whatif-submit-btn"
          disabled={!query.trim()}
          title="Simulate What-If"
          aria-label="Simulate What-If"
        >
          <CornerDownLeft size={12} />
        </button>
      </form>

      {/* Subtle Example Chips when no resolution card is showing */}
      {!lastResolution && (
        <div className="whatif-examples">
          {EXAMPLE_PROMPTS.slice(0, compact ? 2 : 3).map((ex) => (
            <button
              key={ex}
              type="button"
              className="whatif-example-chip"
              onClick={() => void runQuery(ex)}
            >
              “{ex}”
            </button>
          ))}
        </div>
      )}

      {/* Transparent Cosine Resolution Strip */}
      {lastResolution && badge && (
        <div className="whatif-result-card" id="whatif-resolution-card">
          <div className="whatif-result-head">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              <span className={`mc-tier-pill ${badge.className}`}>{badge.label}</span>
              {lastResolution.usedOnDeviceAi && (
                <span className="explainer-engine-tag ai">Chrome AI</span>
              )}
              {isRefining && (
                <span className="mono" style={{ fontSize: 9.5, color: '#657c91' }}>
                  refining…
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onDismissResolution}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                color: '#657c91',
              }}
              aria-label="Dismiss what-if summary"
            >
              <X size={11} />
            </button>
          </div>

          <div className="whatif-result-query">“{lastResolution.query}”</div>
          <div className="whatif-result-explain">{lastResolution.explanation}</div>

          {lastResolution.topMatches.length > 0 && (
            <details className="clean-details" style={{ marginTop: 6 }}>
              <summary style={{ fontSize: 10 }}>
                Cosine Catalog Matches ({lastResolution.topMatches.length})
              </summary>
              <div style={{ marginTop: 5, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {lastResolution.topMatches.slice(0, 3).map((m) => (
                  <div key={`${m.kind}:${m.id}`} className="whatif-match-row">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 10.5, color: '#eef0ea', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {m.label}
                      </div>
                      <div style={{ fontSize: 9.5, color: '#657c91' }}>
                        <span className="mono" style={{ color: '#e0a943' }}>
                          {Math.round(m.cosineSimilarity * 100)}%
                        </span>{' '}
                        · {m.kind}
                        {m.polarityBlocked ? ' · polarity guarded' : ''}
                        {m.geographyMismatch ? ' · geography guarded' : ''}
                      </div>
                    </div>
                    {!m.polarityBlocked && (
                      <button
                        type="button"
                        className="news-sim-btn"
                        style={{ padding: '2px 6px', fontSize: 9.5 }}
                        onClick={() => onSelectCatalogMatch(m, stackMode && hasActiveSimulation)}
                      >
                        Use
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}

          {compact && onOpenLab && lastResolution.createdCustomEvent && (
            <button
              type="button"
              className="whatif-lab-link"
              onClick={onOpenLab}
            >
              <SlidersHorizontal size={10} /> Fine-tune custom force in Lab
            </button>
          )}
        </div>
      )}
    </div>
  );
};
