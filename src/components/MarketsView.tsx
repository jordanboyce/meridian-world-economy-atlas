import React, { useMemo, useState } from 'react';
import {
  Activity,
  Briefcase,
  Download,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { WORLD_ECONOMY_DATA } from '../data/dataset';
import { SCENARIO_PRESETS } from '../data/reference/scenarios';
import {
  type MarketAssumptionOverrides,
  runPortfolioStressTest,
} from '../engine/marketSimulator';
import type {
  AssetProbabilisticForecast,
  GlobalSimulationResult,
  MarketAssetClass,
  MarketQuote,
  MarketSimulationResult,
  MonteCarloOptions,
  PortfolioAllocation,
  SavedCustomScenario,
  ScenarioPreset,
  SimulationConfig,
  UncertaintyRegime,
  WhatIfCatalogMatch,
  WhatIfResolution,
} from '../types/economy';
import {
  downloadMarketsAuditCsv,
  downloadMarketsAuditJson,
} from '../utils/exportAudit';
import { formatPct } from '../utils/format';
import { WhatIfOmnibar } from './WhatIfOmnibar';

interface MarketsViewProps {
  simConfig: SimulationConfig;
  simulation: GlobalSimulationResult;
  marketSim: MarketSimulationResult;
  mcOptions: MonteCarloOptions;
  marketOverrides: MarketAssumptionOverrides;
  onChangeMarketOverrides: (next: MarketAssumptionOverrides) => void;
  isLoadingQuotes: boolean;
  isAddingSymbol: boolean;
  lookupError: string | null;
  fetchedAt: string | null;
  liveCount: number;
  totalCount: number;
  lastWhatIf: WhatIfResolution | null;
  savedScenarios: SavedCustomScenario[];
  onAddSymbol: (query: string) => Promise<MarketQuote | null>;
  onRemoveCustomSymbol: (symbol: string) => void;
  onRefreshMarkets: () => void;
  onClearLookupError: () => void;
  onChangeMcRegime: (regime: UncertaintyRegime) => void;
  onToggleReflexive: () => void;
  onChangeDuration: (months: number) => void;
  onApplyPreset: (preset: ScenarioPreset) => void;
  onResetSimulation: () => void;
  onApplyWhatIf: (resolution: WhatIfResolution, stackMode: boolean) => void;
  onSelectWhatIfMatch: (match: WhatIfCatalogMatch, stackMode: boolean) => void;
  onDismissWhatIf: () => void;
  onOpenMap: () => void;
}

type AssetFilter = 'all' | MarketAssetClass | 'custom';

const QUICK_TICKER_SUGGESTIONS = ['NVDA', 'TSM', 'XOM', 'LMT', 'TLT', 'EWJ'];

const QUICK_PRESET_IDS = [
  'hormuz_closure',
  'taiwan_strait_crisis',
  'nuclear_renaissance_wave',
  'ai_productivity_supercycle',
  'ai_unexpected_black_swan',
  'cuba_caribbean_escalation',
];

const PORTFOLIO_PRESETS: { id: string; label: string; allocations: PortfolioAllocation[] }[] = [
  {
    id: 'classic',
    label: 'Global Equity + Gold',
    allocations: [
      { symbol: '^GSPC', weightPct: 45 },
      { symbol: 'EFA', weightPct: 20 },
      { symbol: 'EEM', weightPct: 15 },
      { symbol: 'GC=F', weightPct: 20 },
    ],
  },
  {
    id: 'ai_chips',
    label: 'AI & Chips Heavy',
    allocations: [
      { symbol: '^IXIC', weightPct: 40 },
      { symbol: 'SOXX', weightPct: 35 },
      { symbol: 'URA', weightPct: 15 },
      { symbol: 'HG=F', weightPct: 10 },
    ],
  },
  {
    id: 'hedge',
    label: 'Geopolitical Hedge',
    allocations: [
      { symbol: 'GC=F', weightPct: 30 },
      { symbol: 'ITA', weightPct: 25 },
      { symbol: 'XLE', weightPct: 25 },
      { symbol: 'DX-Y.NYB', weightPct: 20 },
    ],
  },
  {
    id: 'commodity',
    label: 'Real Assets Shield',
    allocations: [
      { symbol: 'CL=F', weightPct: 25 },
      { symbol: 'GC=F', weightPct: 30 },
      { symbol: 'HG=F', weightPct: 25 },
      { symbol: 'ZW=F', weightPct: 20 },
    ],
  },
];

const REGIME_BTNS: { id: UncertaintyRegime; label: string }[] = [
  { id: 'tight', label: 'Tight' },
  { id: 'standard', label: 'Standard' },
  { id: 'fat_tail', label: 'Fat-Tail' },
];

function formatAssetPrice(value: number, quote: MarketQuote): string {
  if (quote.isYield) return `${value.toFixed(2)}%`;
  if (quote.unit === '¢/bu') return `${value.toFixed(0)}¢`;
  if (quote.unit === 'pts' || quote.unit === 'idx') {
    return value >= 1000
      ? value.toLocaleString('en-US', { maximumFractionDigits: 0 })
      : value.toFixed(2);
  }
  const prefix = quote.currency === 'USD' ? '$' : '';
  if (value >= 1000) {
    return `${prefix}${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }
  if (value >= 10) return `${prefix}${value.toFixed(2)}`;
  return `${prefix}${value.toFixed(3)}`;
}

function formatShift(forecast: AssetProbabilisticForecast, val: number): string {
  if (forecast.quote.isYield) {
    const bps = Math.round(val * 100);
    return `${bps >= 0 ? '+' : ''}${bps} bps`;
  }
  return formatPct(val, 1, true);
}

const MiniSparkline: React.FC<{ values: number[]; positive: boolean }> = ({ values, positive }) => {
  if (values.length < 2) return null;
  const w = 52;
  const h = 18;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1e-6, max - min);
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - 2 - ((v - min) / span) * (h - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" style={{ display: 'block' }}>
      <polyline
        fill="none"
        stroke={positive ? '#38c48d' : '#e0524c'}
        strokeWidth={1.3}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
};

const AssetFanChart: React.FC<{
  forecast: AssetProbabilisticForecast;
  durationMonths: number;
}> = ({ forecast, durationMonths }) => {
  const { quote, horizonFan } = forecast;
  const w = 356;
  const h = 136;
  const padL = 44;
  const padR = 12;
  const padT = 14;
  const padB = 22;

  const hist = quote.sparkline.length >= 2 ? quote.sparkline : [quote.price, quote.price];
  const splitX = padL + (w - padL - padR) * 0.28;

  const allVals = [
    ...hist,
    ...horizonFan.flatMap((p) => [p.p10Price, p.p90Price]),
    quote.price,
  ];
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const padSpan = Math.max((rawMax - rawMin) * 0.14, quote.price * 0.04, 0.05);
  const yMin = Math.max(0, rawMin - padSpan);
  const yMax = rawMax + padSpan;
  const ySpan = Math.max(1e-6, yMax - yMin);

  const yOf = (val: number) => padT + ((yMax - val) / ySpan) * (h - padT - padB);
  const xHist = (idx: number) =>
    padL + (idx / Math.max(1, hist.length - 1)) * (splitX - padL);
  const xFuture = (month: number) =>
    splitX + (month / 24) * (w - padR - splitX);

  const histPath = hist
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xHist(i).toFixed(1)} ${yOf(v).toFixed(1)}`)
    .join(' ');

  const fanPts = [
    {
      month: 0,
      p10Price: quote.price,
      p25Price: quote.price,
      p50Price: quote.price,
      p75Price: quote.price,
      p90Price: quote.price,
    },
    ...horizonFan,
  ];

  const bandPath = (hiKey: 'p90Price' | 'p75Price', loKey: 'p10Price' | 'p25Price') => {
    const upper = fanPts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFuture(p.month).toFixed(1)} ${yOf(p[hiKey]).toFixed(1)}`)
      .join(' ');
    const lower = [...fanPts]
      .reverse()
      .map((p) => `L ${xFuture(p.month).toFixed(1)} ${yOf(p[loKey]).toFixed(1)}`)
      .join(' ');
    return `${upper} ${lower} Z`;
  };

  const medianPath = fanPts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFuture(p.month).toFixed(1)} ${yOf(p.p50Price).toFixed(1)}`)
    .join(' ');

  const isBull = forecast.returnDist.p50 >= 0;
  const stroke = isBull ? '#38c48d' : '#e0524c';
  const fillOuter = isBull ? 'rgba(56, 196, 141, 0.14)' : 'rgba(224, 82, 76, 0.15)';
  const fillInner = isBull ? 'rgba(56, 196, 141, 0.28)' : 'rgba(224, 82, 76, 0.28)';
  const horizonX = xFuture(durationMonths);

  const yTicks = [yMax - padSpan * 0.4, (yMax + yMin) / 2, yMin + padSpan * 0.4];

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      style={{ width: '100%', height: 136, display: 'block' }}
      aria-label={`${quote.symbol} 30-day history and 24-month Monte Carlo price fan`}
    >
      {/* Horizontal grid & y-axis labels */}
      {yTicks.map((val, idx) => {
        const y = yOf(val);
        return (
          <g key={idx}>
            <line
              x1={padL}
              y1={y}
              x2={w - padR}
              y2={y}
              stroke="#1d3042"
              strokeDasharray="2 3"
            />
            <text
              x={padL - 5}
              y={y + 3}
              textAnchor="end"
              fontSize={8.5}
              fill="#657c91"
              fontFamily="IBM Plex Mono, monospace"
            >
              {formatAssetPrice(val, quote)}
            </text>
          </g>
        );
      })}

      {/* Now divider */}
      <line
        x1={splitX}
        y1={padT}
        x2={splitX}
        y2={h - padB}
        stroke="#395268"
        strokeDasharray="3 3"
      />

      {/* Active scenario horizon marker */}
      <line
        x1={horizonX}
        y1={padT}
        x2={horizonX}
        y2={h - padB}
        stroke="#e0a943"
        strokeWidth={1.1}
        strokeOpacity={0.8}
      />

      {/* Monte Carlo probability cones */}
      <path d={bandPath('p90Price', 'p10Price')} fill={fillOuter} />
      <path d={bandPath('p75Price', 'p25Price')} fill={fillInner} />

      {/* Live 30D History */}
      <path
        d={histPath}
        fill="none"
        stroke="#7ca6c4"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Median Projected Path */}
      <path
        d={medianPath}
        fill="none"
        stroke={stroke}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Current spot dot */}
      <circle cx={splitX} cy={yOf(quote.price)} r={3} fill="#eef0ea" stroke="#0c151f" strokeWidth={1.2} />

      {/* X-axis labels */}
      <text x={padL} y={h - 6} fontSize={8.5} fill="#657c91" fontFamily="IBM Plex Mono, monospace">
        -30D
      </text>
      <text
        x={splitX}
        y={h - 6}
        textAnchor="middle"
        fontSize={8.5}
        fill="#cbd6e0"
        fontFamily="IBM Plex Mono, monospace"
      >
        Now
      </text>
      <text
        x={horizonX}
        y={padT - 3}
        textAnchor="middle"
        fontSize={8.5}
        fill="#e0a943"
        fontFamily="IBM Plex Mono, monospace"
      >
        {durationMonths}M
      </text>
      <text
        x={w - padR}
        y={h - 6}
        textAnchor="end"
        fontSize={8.5}
        fill="#657c91"
        fontFamily="IBM Plex Mono, monospace"
      >
        +24M
      </text>
    </svg>
  );
};

export const MarketsView: React.FC<MarketsViewProps> = ({
  simConfig,
  simulation,
  marketSim,
  mcOptions,
  marketOverrides,
  onChangeMarketOverrides,
  isLoadingQuotes,
  isAddingSymbol,
  lookupError,
  fetchedAt,
  liveCount,
  totalCount,
  lastWhatIf,
  savedScenarios,
  onAddSymbol,
  onRemoveCustomSymbol,
  onRefreshMarkets,
  onClearLookupError,
  onChangeMcRegime,
  onToggleReflexive,
  onChangeDuration,
  onApplyPreset,
  onResetSimulation,
  onApplyWhatIf,
  onSelectWhatIfMatch,
  onDismissWhatIf,
  onOpenMap,
}) => {
  const [filter, setFilter] = useState<AssetFilter>('all');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('^GSPC');
  const [tickerInput, setTickerInput] = useState('');
  const [portfolioAllocations, setPortfolioAllocations] = useState<PortfolioAllocation[]>(
    PORTFOLIO_PRESETS[0].allocations
  );

  const filteredForecasts = useMemo(() => {
    return marketSim.forecasts.filter((f) => {
      if (filter === 'all') return true;
      if (filter === 'custom') return f.quote.isCustom;
      return f.quote.assetClass === filter;
    });
  }, [marketSim.forecasts, filter]);

  const selectedForecast = useMemo(() => {
    return (
      marketSim.forecasts.find((f) => f.quote.symbol === selectedSymbol) ??
      filteredForecasts[0] ??
      marketSim.forecasts[0] ??
      null
    );
  }, [marketSim.forecasts, filteredForecasts, selectedSymbol]);

  const portfolioStress = useMemo(
    () => runPortfolioStressTest(portfolioAllocations, marketSim),
    [portfolioAllocations, marketSim]
  );

  const quickPresets = useMemo(
    () =>
      QUICK_PRESET_IDS.map((id) => SCENARIO_PRESETS.find((p) => p.id === id)).filter(
        (p): p is ScenarioPreset => Boolean(p)
      ),
    []
  );

  const handleAddTickerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tickerInput.trim() || isAddingSymbol) return;
    const added = await onAddSymbol(tickerInput);
    if (added) {
      setSelectedSymbol(added.symbol);
      setTickerInput('');
    }
  };

  const handleQuickAddTicker = async (sym: string) => {
    const added = await onAddSymbol(sym);
    if (added) setSelectedSymbol(added.symbol);
  };

  const togglePortfolioSymbol = (symbol: string) => {
    setPortfolioAllocations((prev) => {
      const exists = prev.some((a) => a.symbol === symbol);
      if (exists) {
        return prev.length > 1 ? prev.filter((a) => a.symbol !== symbol) : prev;
      }
      return [...prev, { symbol, weightPct: 20 }];
    });
  };

  const updateAllocationWeight = (symbol: string, weightPct: number) => {
    setPortfolioAllocations((prev) =>
      prev.map((a) => (a.symbol === symbol ? { ...a, weightPct: Math.max(0, Math.min(100, weightPct)) } : a))
    );
  };

  const customCount = marketSim.forecasts.filter((f) => f.quote.isCustom).length;
  const overridesModified =
    Math.abs((marketOverrides.empiricalBetaScale ?? 1) - 1) > 0.01 ||
    Math.abs((marketOverrides.structuralShockScale ?? 1) - 1) > 0.01;

  return (
    <main className="page-scroll-view" id="markets-pra-view">
      <div className="markets-container">
        {/* Top Hero & Regime Summary */}
        <div className="markets-hero-row">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 className="page-heading" style={{ margin: 0 }}>
                Markets &amp; Commodities PRA
              </h1>
              <span className={`market-regime-pill tone-${marketSim.marketRegimeTone}`}>
                {marketSim.marketRegimeLabel}
              </span>
              <span className="mono markets-live-badge">
                {isLoadingQuotes ? 'Loading Yahoo Finance…' : `Yahoo Finance · ${liveCount}/${totalCount} live`}
              </span>
            </div>
            <p className="page-lead" style={{ margin: '6px 0 0', fontSize: 12.5 }}>
              Live spot prices &amp; 1-year empirical Yahoo regressions coupled to MERIDIAN’s macro shocks and Monte Carlo PRA ({marketSim.iterations} correlated paths).
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => downloadMarketsAuditCsv(marketSim, simConfig)}
              disabled={marketSim.forecasts.length === 0}
              title="Download CSV with live/fallback status, 1Y empirical betas, P10/P50/P90/CVaR, and drivers"
            >
              <Download size={12} /> CSV Audit
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={() =>
                downloadMarketsAuditJson(marketSim, simConfig, simulation, WORLD_ECONOMY_DATA)
              }
              disabled={marketSim.forecasts.length === 0}
              title="Download full JSON audit bundle including dataset SHA-256 and active scenario parameters"
            >
              <Download size={12} /> JSON
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={onRefreshMarkets}
              disabled={isLoadingQuotes}
              title={fetchedAt ? `Last updated ${new Date(fetchedAt).toLocaleTimeString()}` : 'Refresh live Yahoo Finance quotes'}
            >
              <RefreshCw size={12} /> Refresh
            </button>
            <button type="button" className="secondary-btn" onClick={onOpenMap}>
              Back to Map
            </button>
          </div>
        </div>

        {/* Scenario, What-If & Monte Carlo Controls Strip */}
        <section className="markets-controls-panel">
          <div className="markets-controls-top">
            <div style={{ flex: '1 1 320px', minWidth: 260 }}>
              <WhatIfOmnibar
                savedScenarios={savedScenarios}
                lastResolution={lastWhatIf}
                hasActiveSimulation={marketSim.hasActiveScenario}
                compact={true}
                onApplyResolution={onApplyWhatIf}
                onSelectCatalogMatch={onSelectWhatIfMatch}
                onDismissResolution={onDismissWhatIf}
              />
            </div>

            <div className="markets-pra-bar">
              <div className="markets-pra-group">
                <span className="markets-mini-label">Tail Regime</span>
                <div className="mc-regime-group">
                  {REGIME_BTNS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className={`mc-regime-btn ${mcOptions.uncertaintyRegime === r.id ? 'active' : ''}`}
                      onClick={() => onChangeMcRegime(r.id)}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="markets-pra-group">
                <span className="markets-mini-label">Horizon ({simConfig.durationMonths}M)</span>
                <input
                  type="range"
                  min={1}
                  max={24}
                  step={1}
                  value={simConfig.durationMonths}
                  onChange={(e) => onChangeDuration(Number(e.target.value))}
                  style={{ width: 96, accentColor: '#e0a943' }}
                  aria-label="Simulation horizon in months"
                />
              </div>

              <div className="markets-pra-group">
                <span className="markets-mini-label">Policy Loop</span>
                <button
                  type="button"
                  className={`mc-reflex-toggle ${mcOptions.enableReflexiveFeedback ? 'active' : ''}`}
                  onClick={onToggleReflexive}
                >
                  <Sparkles size={10} /> Reflexive
                </button>
              </div>

              <div className="markets-pra-group">
                <span className="markets-mini-label">Vol Stress / Rates</span>
                <span className="mono" style={{ fontSize: 11.5, color: '#eef0ea' }}>
                  {marketSim.volatilityRegimeMultiplier.toFixed(2)}× ·{' '}
                  <span style={{ color: marketSim.impliedPolicyRateShiftBps >= 0 ? '#e0a943' : '#38c48d' }}>
                    {marketSim.impliedPolicyRateShiftBps >= 0 ? '+' : ''}
                    {marketSim.impliedPolicyRateShiftBps} bps
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="markets-preset-row">
            <span className="markets-mini-label" style={{ marginRight: 2 }}>
              Quick Shocks:
            </span>
            {quickPresets.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`markets-preset-chip ${simConfig.activePresetId === p.id ? 'active' : ''}`}
                onClick={() => onApplyPreset(p)}
              >
                {p.name}
              </button>
            ))}
            {marketSim.hasActiveScenario && (
              <button type="button" className="reset-btn" onClick={onResetSimulation}>
                <RotateCcw size={10} /> Clear Scenario
              </button>
            )}
          </div>
        </section>

        {/* Cross-Asset Highlights Strip when scenario active */}
        {marketSim.hasActiveScenario && (
          <div className="markets-summary-grid">
            <div className="markets-summary-card">
              <div className="markets-mini-label" style={{ color: '#38c48d', display: 'flex', alignItems: 'center', gap: 4 }}>
                <TrendingUp size={11} /> Top Modeled Beneficiaries (P50)
              </div>
              <div className="markets-chip-list">
                {marketSim.topBeneficiaries.map((f) => (
                  <button
                    key={f.quote.symbol}
                    type="button"
                    className="markets-mover-chip"
                    onClick={() => setSelectedSymbol(f.quote.symbol)}
                  >
                    <span className="mono" style={{ fontWeight: 600 }}>{f.quote.shortName}</span>
                    <span className="mono" style={{ color: f.returnDist.p50 >= 0 ? '#38c48d' : '#e0524c' }}>
                      {formatShift(f, f.returnDist.p50)}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="markets-summary-card">
              <div className="markets-mini-label" style={{ color: '#e0524c', display: 'flex', alignItems: 'center', gap: 4 }}>
                <TrendingDown size={11} /> Most Exposed Assets (P50 · CVaR)
              </div>
              <div className="markets-chip-list">
                {marketSim.mostExposed.map((f) => (
                  <button
                    key={f.quote.symbol}
                    type="button"
                    className="markets-mover-chip"
                    onClick={() => setSelectedSymbol(f.quote.symbol)}
                  >
                    <span className="mono" style={{ fontWeight: 600 }}>{f.quote.shortName}</span>
                    <span className="mono" style={{ color: '#e0524c' }}>
                      {formatShift(f, f.returnDist.p50)}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="markets-summary-card">
              <div className="markets-mini-label" style={{ color: '#e0a943', display: 'flex', alignItems: 'center', gap: 4 }}>
                <Activity size={11} /> Macro Anchor ({simConfig.durationMonths}M)
              </div>
              <div style={{ display: 'flex', gap: 14, alignItems: 'baseline', marginTop: 4, flexWrap: 'wrap' }}>
                <div>
                  <span style={{ fontSize: 10, color: '#657c91', display: 'block' }}>World GDP</span>
                  <span
                    className="mono"
                    style={{
                      fontSize: 13.5,
                      fontWeight: 600,
                      color: simulation.worldGdpDeltaPct >= 0 ? '#38c48d' : '#e0524c',
                    }}
                  >
                    {formatPct(simulation.worldGdpDeltaPct, 2, true)}
                  </span>
                </div>
                <div>
                  <span style={{ fontSize: 10, color: '#657c91', display: 'block' }}>Global CPI</span>
                  <span className="mono" style={{ fontSize: 13.5, fontWeight: 600, color: '#e0a943' }}>
                    {simulation.globalInflationSpikePct >= 0 ? '+' : ''}
                    {simulation.globalInflationSpikePct.toFixed(2)}pp
                  </span>
                </div>
                <div>
                  <span style={{ fontSize: 10, color: '#657c91', display: 'block' }}>Stress Nations</span>
                  <span className="mono" style={{ fontSize: 13.5, fontWeight: 600, color: '#eef0ea' }}>
                    {simulation.countriesInSevereStress}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Main 2-Column Layout: Left Asset Table + Right Detail Fan & Portfolio */}
        <div className="markets-main-grid">
          {/* LEFT: Add Ticker + Filter Tabs + Cross-Asset PRA Table */}
          <div className="markets-table-col">
            {/* Add Any Yahoo Finance Ticker */}
            <div className="markets-add-bar">
              <form onSubmit={handleAddTickerSubmit} className="markets-add-form">
                <input
                  id="markets-ticker-input"
                  type="text"
                  className="whatif-input"
                  value={tickerInput}
                  onChange={(e) => {
                    setTickerInput(e.target.value);
                    if (lookupError) onClearLookupError();
                  }}
                  placeholder="Add any Yahoo Finance ticker (e.g. NVDA, TSM, XOM, LMT, GLD, EWJ)..."
                  aria-label="Add Yahoo Finance ticker symbol"
                />
                <button
                  type="submit"
                  className="markets-add-btn"
                  disabled={isAddingSymbol || !tickerInput.trim()}
                >
                  <Plus size={12} /> {isAddingSymbol ? 'Fetching…' : 'Simulate Ticker'}
                </button>
              </form>
              <div className="markets-quick-tickers">
                <span style={{ fontSize: 10, color: '#657c91' }}>Try:</span>
                {QUICK_TICKER_SUGGESTIONS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    className="whatif-example-chip mono"
                    onClick={() => handleQuickAddTicker(sym)}
                    disabled={isAddingSymbol}
                  >
                    + {sym}
                  </button>
                ))}
              </div>
              {lookupError && (
                <div className="markets-error-msg" role="alert">
                  {lookupError}
                </div>
              )}
            </div>

            {/* Asset Class Tabs */}
            <div className="markets-filter-tabs" role="tablist" aria-label="Asset classes">
              {(
                [
                  { id: 'all', label: `All (${marketSim.forecasts.length})` },
                  { id: 'equity', label: 'Equities' },
                  { id: 'sector', label: 'Sectors' },
                  { id: 'commodity', label: 'Commodities' },
                  { id: 'rates_fx', label: 'Rates & FX' },
                  ...(customCount > 0 ? [{ id: 'custom' as const, label: `My Tickers (${customCount})` }] : []),
                ] as { id: AssetFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.id}
                  className={`markets-filter-btn ${filter === tab.id ? 'active' : ''}`}
                  onClick={() => setFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Asset Table */}
            <div className="markets-table-wrap">
              <table className="markets-table">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th className="num">Live Spot</th>
                    <th className="num">30D</th>
                    <th className="num">P50 Target</th>
                    <th className="num">80% Band (P10–P90)</th>
                    <th className="num">Tail CVaR</th>
                    <th className="num" title="Include in Portfolio Stress Test">Port.</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredForecasts.map((f) => {
                    const isSelected = selectedForecast?.quote.symbol === f.quote.symbol;
                    const inPortfolio = portfolioAllocations.some((a) => a.symbol === f.quote.symbol);
                    const p50Color =
                      f.returnDist.p50 > 0.3
                        ? '#38c48d'
                        : f.returnDist.p50 < -0.3
                          ? '#e0524c'
                          : '#cbd6e0';
                    return (
                      <tr
                        key={f.quote.symbol}
                        className={`markets-row ${isSelected ? 'selected' : ''}`}
                        onClick={() => setSelectedSymbol(f.quote.symbol)}
                      >
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <div>
                              <div className="markets-sym-line">
                                <span className="mono markets-sym">{f.quote.symbol}</span>
                                <span className="markets-short">{f.quote.shortName}</span>
                                {!f.quote.isLive && (
                                  <span
                                    className="markets-fallback-pill mono"
                                    title="Live Yahoo quote temporarily unavailable; displaying static reference price"
                                  >
                                    FALLBACK
                                  </span>
                                )}
                                {f.quote.isCustom && (
                                  <button
                                    type="button"
                                    className="markets-rm-btn"
                                    title="Remove custom ticker"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onRemoveCustomSymbol(f.quote.symbol);
                                    }}
                                  >
                                    <X size={10} />
                                  </button>
                                )}
                              </div>
                              <div className="markets-sub-meta">
                                {f.quote.sector} · Vol {f.quote.annualizedVolPct.toFixed(0)}%
                                {f.quote.empirical?.betaToSpx !== null &&
                                  f.quote.empirical?.betaToSpx !== undefined &&
                                  ` · β ${f.quote.empirical.betaToSpx.toFixed(2)}`}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="num mono">
                          <div style={{ color: '#eef0ea', fontWeight: 600 }}>
                            {formatAssetPrice(f.quote.price, f.quote)}
                          </div>
                          <div
                            style={{
                              fontSize: 10,
                              color: f.quote.change1dPct >= 0 ? '#38c48d' : '#e0524c',
                            }}
                          >
                            {f.quote.change1dPct >= 0 ? '+' : ''}
                            {f.quote.change1dPct.toFixed(2)}%
                          </div>
                        </td>
                        <td className="num">
                          <MiniSparkline
                            values={f.quote.sparkline}
                            positive={f.quote.change1mPct >= 0}
                          />
                        </td>
                        <td className="num mono">
                          <div style={{ color: p50Color, fontWeight: 600 }}>
                            {formatShift(f, f.returnDist.p50)}
                          </div>
                          <div style={{ fontSize: 10, color: '#9bb0c2' }}>
                            → {formatAssetPrice(f.priceDist.p50, f.quote)}
                          </div>
                        </td>
                        <td className="num mono" style={{ fontSize: 10.5, color: '#cbd6e0' }}>
                          {formatShift(f, f.returnDist.p10)} to {formatShift(f, f.returnDist.p90)}
                        </td>
                        <td className="num mono">
                          <span
                            style={{
                              color:
                                !f.quote.isYield && f.returnDist.cvar10 <= -15
                                  ? '#e0524c'
                                  : '#e0a943',
                              fontWeight: 600,
                            }}
                          >
                            {formatShift(f, f.returnDist.cvar10)}
                          </span>
                        </td>
                        <td className="num" onClick={(e) => e.stopPropagation()}>
                          {!f.quote.isYield ? (
                            <input
                              type="checkbox"
                              checked={inPortfolio}
                              onChange={() => togglePortfolioSymbol(f.quote.symbol)}
                              aria-label={`Include ${f.quote.symbol} in portfolio stress test`}
                              style={{ accentColor: '#e0a943', cursor: 'pointer' }}
                            />
                          ) : (
                            <span style={{ fontSize: 10, color: '#4d6377' }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* RIGHT: Sticky Selected Asset Fan + Portfolio Stress Tester */}
          <aside className="markets-detail-col">
            {selectedForecast && (
              <section className="markets-detail-card" id="selected-asset-pra-card">
                <div className="markets-detail-head">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: 14, fontWeight: 700, color: '#eef0ea' }}>
                        {selectedForecast.quote.symbol}
                      </span>
                      <span
                        className="mono"
                        style={{
                          fontSize: 9.5,
                          padding: '2px 5px',
                          borderRadius: 999,
                          background: selectedForecast.quote.isLive
                            ? 'rgba(56, 196, 141, 0.14)'
                            : 'rgba(224, 169, 67, 0.18)',
                          color: selectedForecast.quote.isLive ? '#38c48d' : '#e0a943',
                        }}
                      >
                        {selectedForecast.quote.isLive ? 'LIVE · YAHOO' : 'FALLBACK · STALE'}
                      </span>
                      <span className="info-tag" style={{ fontSize: 10 }}>
                        {selectedForecast.factorProfileLabel}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: '#9bb0c2', marginTop: 2 }}>
                      {selectedForecast.quote.name}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="mono" style={{ fontSize: 16, fontWeight: 700, color: '#eef0ea' }}>
                      {formatAssetPrice(selectedForecast.quote.price, selectedForecast.quote)}
                    </div>
                    <div
                      className="mono"
                      style={{
                        fontSize: 10.5,
                        color: selectedForecast.quote.change1dPct >= 0 ? '#38c48d' : '#e0524c',
                      }}
                    >
                      1D {selectedForecast.quote.change1dPct >= 0 ? '+' : ''}
                      {selectedForecast.quote.change1dPct.toFixed(2)}% · 1M{' '}
                      {selectedForecast.quote.change1mPct >= 0 ? '+' : ''}
                      {selectedForecast.quote.change1mPct.toFixed(1)}%
                    </div>
                  </div>
                </div>

                {/* Combined 30D Live History + 24M Monte Carlo Price Fan */}
                <div className="markets-fan-box">
                  <div className="slider-label-row" style={{ fontSize: 10, color: '#657c91', marginBottom: 4 }}>
                    <span>30D Yahoo Spot → 24M Monte Carlo Fan (P10–P90 · P25–P75 · P50)</span>
                    <span className="mono" style={{ color: '#9bb0c2' }}>
                      Vol {selectedForecast.quote.annualizedVolPct.toFixed(0)}% → {selectedForecast.stressedVolPct.toFixed(0)}%
                    </span>
                  </div>
                  <AssetFanChart
                    forecast={selectedForecast}
                    durationMonths={simConfig.durationMonths}
                  />
                </div>

                {/* Key PRA Distribution Numbers */}
                <div className="metric-grid-2" style={{ marginTop: 10 }}>
                  <div className="metric-cell">
                    <div className="metric-cell-label">{simConfig.durationMonths}M Median (P50)</div>
                    <div
                      className="metric-cell-val mono"
                      style={{
                        color: selectedForecast.returnDist.p50 >= 0 ? '#38c48d' : '#e0524c',
                      }}
                    >
                      {formatAssetPrice(selectedForecast.priceDist.p50, selectedForecast.quote)}
                    </div>
                    <div className="mono" style={{ fontSize: 10.5, color: '#9bb0c2' }}>
                      {formatShift(selectedForecast, selectedForecast.returnDist.p50)}
                    </div>
                  </div>

                  <div className="metric-cell">
                    <div className="metric-cell-label">Worst-10% Tail (CVaR)</div>
                    <div className="metric-cell-val mono" style={{ color: '#e0524c' }}>
                      {formatAssetPrice(selectedForecast.priceDist.cvar10, selectedForecast.quote)}
                    </div>
                    <div className="mono" style={{ fontSize: 10.5, color: '#e0a943' }}>
                      {formatShift(selectedForecast, selectedForecast.returnDist.cvar10)}
                    </div>
                  </div>

                  <div className="metric-cell">
                    <div className="metric-cell-label">80% Price Range</div>
                    <div className="mono" style={{ fontSize: 11.5, fontWeight: 600, color: '#eef0ea' }}>
                      {formatAssetPrice(selectedForecast.priceDist.p10, selectedForecast.quote)} –{' '}
                      {formatAssetPrice(selectedForecast.priceDist.p90, selectedForecast.quote)}
                    </div>
                    <div style={{ fontSize: 10, color: '#657c91' }}>P10 to P90 cone</div>
                  </div>

                  <div className="metric-cell">
                    <div className="metric-cell-label">
                      {selectedForecast.quote.isYield ? 'Yield Move Odds (±50bps)' : 'Tail Move Odds (±10%)'}
                    </div>
                    <div className="mono" style={{ fontSize: 11.5, fontWeight: 600 }}>
                      <span style={{ color: '#e0524c' }}>
                        {selectedForecast.quote.isYield ? 'Spike' : 'Drop'} {selectedForecast.probDrawdown10Pct}%
                      </span>
                      <span style={{ color: '#657c91' }}> · </span>
                      <span style={{ color: '#38c48d' }}>
                        {selectedForecast.quote.isYield ? 'Fall' : 'Rally'} {selectedForecast.probRally10Pct}%
                      </span>
                    </div>
                    <div style={{ fontSize: 10, color: '#657c91' }}>Across {marketSim.iterations} paths</div>
                  </div>
                </div>

                {/* Top Transmission Drivers with Basis Provenance */}
                <div style={{ marginTop: 12 }}>
                  <div className="metric-cell-label" style={{ marginBottom: 6 }}>
                    Primary Macro-to-Market Drivers
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {selectedForecast.topDrivers.map((d, idx) => (
                      <div key={idx} className="markets-driver-row">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                          {d.basis && (
                            <span className={`markets-basis-pill basis-${d.basis}`}>
                              {d.basis === 'empirical' ? 'EMP' : d.basis === 'reflexive' ? 'RFLX' : 'MOD'}
                            </span>
                          )}
                          <span style={{ fontSize: 11.5, color: '#cbd6e0' }}>{d.label}</span>
                        </div>
                        <span
                          className="mono"
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            flexShrink: 0,
                            color:
                              d.impactPct > 0
                                ? '#38c48d'
                                : d.impactPct < 0
                                  ? '#e0524c'
                                  : '#9bb0c2',
                          }}
                        >
                          {d.impactPct === 0 ? 'Baseline' : formatShift(selectedForecast, d.impactPct)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Inspect & Override Empirical / Structural Assumptions */}
                <details className="clean-details" style={{ marginTop: 10 }} open={overridesModified}>
                  <summary>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <SlidersHorizontal size={11} color="#4cc9b0" />
                      Inspect 1Y Empirical Regressions &amp; Override Assumptions
                      {overridesModified && (
                        <span className="mono" style={{ color: '#e0a943', fontSize: 9.5 }}>
                          (Custom)
                        </span>
                      )}
                    </span>
                  </summary>
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {selectedForecast.quote.empirical ? (
                      <div className="markets-empirical-grid mono">
                        <div>
                          <span className="emp-k">1Y Sample</span>
                          <span className="emp-v">{selectedForecast.quote.empirical.sampleDays}d</span>
                        </div>
                        <div>
                          <span className="emp-k">Vol 3M / 1Y</span>
                          <span className="emp-v">
                            {selectedForecast.quote.empirical.vol3mPct}% / {selectedForecast.quote.empirical.vol1yPct}%
                          </span>
                        </div>
                        <div>
                          <span className="emp-k">SPX β / ρ</span>
                          <span className="emp-v">
                            {selectedForecast.quote.empirical.betaToSpx ?? '—'} / {selectedForecast.quote.empirical.corrToSpx ?? '—'}
                          </span>
                        </div>
                        <div>
                          <span className="emp-k">Oil / Gold ρ</span>
                          <span className="emp-v">
                            {selectedForecast.quote.empirical.corrToOil ?? '—'} / {selectedForecast.quote.empirical.corrToGold ?? '—'}
                          </span>
                        </div>
                        <div>
                          <span className="emp-k">10Y / DXY ρ</span>
                          <span className="emp-v">
                            {selectedForecast.quote.empirical.corrToYield10y ?? '—'} / {selectedForecast.quote.empirical.corrToDxy ?? '—'}
                          </span>
                        </div>
                        <div>
                          <span className="emp-k">Emp / Struct</span>
                          <span className="emp-v">
                            {formatShift(selectedForecast, selectedForecast.empiricalBetaComponentPct)} /{' '}
                            {formatShift(selectedForecast, selectedForecast.structuralOverlayComponentPct)}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 10.5, color: '#9bb0c2' }}>
                        1Y empirical regression unavailable for fallback quote; using structural factor profile.
                      </div>
                    )}

                    <div className="markets-override-box">
                      <div className="slider-label-row" style={{ fontSize: 10.5, color: '#cbd6e0' }}>
                        <span>Empirical Market-Beta Scale</span>
                        <span className="mono" style={{ color: '#4cc9b0' }}>
                          {(marketOverrides.empiricalBetaScale ?? 1).toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={1.8}
                        step={0.05}
                        value={marketOverrides.empiricalBetaScale ?? 1}
                        onChange={(e) =>
                          onChangeMarketOverrides({
                            ...marketOverrides,
                            empiricalBetaScale: Number(e.target.value),
                          })
                        }
                        style={{ width: '100%', accentColor: '#4cc9b0' }}
                        aria-label="Empirical market beta scale override"
                      />

                      <div className="slider-label-row" style={{ fontSize: 10.5, color: '#cbd6e0', marginTop: 6 }}>
                        <span>Structural Shock Overlay Scale</span>
                        <span className="mono" style={{ color: '#e0a943' }}>
                          {(marketOverrides.structuralShockScale ?? 1).toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={1.8}
                        step={0.05}
                        value={marketOverrides.structuralShockScale ?? 1}
                        onChange={(e) =>
                          onChangeMarketOverrides({
                            ...marketOverrides,
                            structuralShockScale: Number(e.target.value),
                          })
                        }
                        style={{ width: '100%', accentColor: '#e0a943' }}
                        aria-label="Structural shock overlay scale override"
                      />

                      {overridesModified && (
                        <button
                          type="button"
                          className="reset-btn"
                          style={{ marginTop: 6 }}
                          onClick={() =>
                            onChangeMarketOverrides({
                              empiricalBetaScale: 1.0,
                              structuralShockScale: 1.0,
                            })
                          }
                        >
                          <RotateCcw size={10} /> Reset to Calibrated 1.00×
                        </button>
                      )}
                    </div>
                  </div>
                </details>
              </section>
            )}

            {/* Portfolio Stress-Test Card */}
            <section className="markets-detail-card" id="portfolio-stress-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#eef0ea' }}>
                  <Briefcase size={13} color="#e0a943" /> Portfolio PRA Stress Test
                </div>
                <span style={{ fontSize: 10, color: '#657c91' }}>Tick assets in table</span>
              </div>

              <div className="markets-portfolio-presets">
                {PORTFOLIO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="whatif-example-chip"
                    onClick={() => setPortfolioAllocations(preset.allocations)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {portfolioStress && (
                <>
                  <div className="metric-grid-2" style={{ marginTop: 10 }}>
                    <div className="metric-cell">
                      <div className="metric-cell-label">Median ({simConfig.durationMonths}M)</div>
                      <div
                        className="metric-cell-val mono"
                        style={{
                          color: portfolioStress.returnDist.p50 >= 0 ? '#38c48d' : '#e0524c',
                        }}
                      >
                        {formatPct(portfolioStress.returnDist.p50, 1, true)}
                      </div>
                      <div className="mono" style={{ fontSize: 10, color: '#9bb0c2' }}>
                        80%: {formatPct(portfolioStress.returnDist.p10, 1, true)} to{' '}
                        {formatPct(portfolioStress.returnDist.p90, 1, true)}
                      </div>
                    </div>

                    <div className="metric-cell">
                      <div className="metric-cell-label">Worst-10% Tail (CVaR)</div>
                      <div className="metric-cell-val mono" style={{ color: '#e0524c' }}>
                        {formatPct(portfolioStress.returnDist.cvar10, 1, true)}
                      </div>
                      <div className="mono" style={{ fontSize: 10, color: '#9bb0c2' }}>
                        ≥10% Drop: {portfolioStress.probDrawdown10Pct}% · ≥20%: {portfolioStress.probDrawdown20Pct}%
                      </div>
                    </div>
                  </div>

                  {/* Editable Weight Chips */}
                  <div className="markets-alloc-list">
                    {portfolioAllocations.map((alloc) => {
                      const norm = portfolioStress.allocations.find((a) => a.symbol === alloc.symbol);
                      return (
                        <div key={alloc.symbol} className="markets-alloc-row">
                          <span className="mono" style={{ fontSize: 11, color: '#eef0ea', minWidth: 68 }}>
                            {alloc.symbol}
                          </span>
                          <input
                            type="range"
                            min={5}
                            max={100}
                            step={5}
                            value={alloc.weightPct}
                            onChange={(e) => updateAllocationWeight(alloc.symbol, Number(e.target.value))}
                            style={{ flex: 1, accentColor: '#4c9cb2' }}
                            aria-label={`${alloc.symbol} portfolio weight`}
                          />
                          <span className="mono" style={{ fontSize: 10.5, color: '#9bb0c2', width: 38, textAlign: 'right' }}>
                            {norm ? `${norm.weightPct.toFixed(0)}%` : '0%'}
                          </span>
                          {portfolioAllocations.length > 1 && (
                            <button
                              type="button"
                              className="markets-rm-btn"
                              onClick={() => togglePortfolioSymbol(alloc.symbol)}
                              aria-label={`Remove ${alloc.symbol} from portfolio`}
                            >
                              <X size={10} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {(portfolioStress.bestContributor || portfolioStress.worstContributor) && (
                    <div style={{ fontSize: 10.5, color: '#9bb0c2', marginTop: 8, lineHeight: 1.45 }}>
                      {portfolioStress.bestContributor && (
                        <span>
                          Top cushion: <strong style={{ color: '#38c48d' }}>{portfolioStress.bestContributor.shortName}</strong> ({formatPct(portfolioStress.bestContributor.weightedImpactPct, 1, true)})
                        </span>
                      )}
                      {portfolioStress.worstContributor &&
                        portfolioStress.worstContributor.symbol !== portfolioStress.bestContributor?.symbol && (
                          <span>
                            {' · '}Main drag: <strong style={{ color: '#e0524c' }}>{portfolioStress.worstContributor.shortName}</strong> ({formatPct(portfolioStress.worstContributor.weightedImpactPct, 1, true)})
                          </span>
                        )}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Responsible Disclaimer */}
            <div className="markets-disclaimer">
              <ShieldAlert size={13} color="#657c91" style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                Educational macro stress-test model coupling live Yahoo Finance prices &amp; realized volatility with MERIDIAN’s probabilistic scenario engine. Simulated price cones are illustrative—not investment or financial advice.
              </span>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
};
