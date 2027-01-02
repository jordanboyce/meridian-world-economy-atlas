import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  History,
  Network,
  Newspaper,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { WORLD_ECONOMY_DATA } from '../data/dataset';
import { runHistoricalBacktests } from '../engine/backtest';
import { SPANNER_GRAPH_DDL, SPANNER_SAMPLE_GQL } from '../engine/graphAnalytics';
import type {
  GlobalSimulationResult,
  ProbabilisticSimulationResult,
  SimulationConfig,
} from '../types/economy';
import { downloadEconomyAuditCsv } from '../utils/exportAudit';

interface SourcesViewProps {
  simulation?: GlobalSimulationResult;
  probabilistic?: ProbabilisticSimulationResult;
  onApplyBacktestConfig?: (cfg: SimulationConfig) => void;
}

export const SourcesView: React.FC<SourcesViewProps> = ({
  simulation,
  probabilistic,
  onApplyBacktestConfig,
}) => {
  const { provenance } = WORLD_ECONOMY_DATA;
  const integrity = provenance.integrity;

  const backtestScorecard = useMemo(() => runHistoricalBacktests(WORLD_ECONOMY_DATA), []);

  return (
    <main className="page-scroll-view" id="sources-methodology-view">
      <div className="page-container">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
          <div>
            <h1 className="page-heading">Data Truthfulness, Provenance &amp; Backtest Audit</h1>
            <p className="page-lead">
              Every macroeconomic figure, industry GDP share, trade balance, and commodity chapter in MERIDIAN is ingested directly from official open international statistical APIs, cross-reconciled between World Bank and IMF WEO, and validated against automated integrity gates.
            </p>
          </div>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => downloadEconomyAuditCsv(WORLD_ECONOMY_DATA, simulation, probabilistic)}
            title="Download all 214 economies with World Bank/IMF metrics, observation years, reconciliation flags, and primary links as CSV"
          >
            <Download size={12} /> Export 214-Economy Audit CSV
          </button>
        </div>

        <div className="metric-grid-2" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 22 }}>
          <div className="metric-cell">
            <div className="metric-cell-label">Snapshot Generated</div>
            <div className="metric-cell-val" style={{ fontSize: 12 }}>
              {new Date(provenance.generatedAt).toLocaleString()}
            </div>
            {integrity && (
              <div className="mono" style={{ fontSize: 9.5, color: '#4cc9b0', marginTop: 2 }}>
                SHA-256: {integrity.sha256}
              </div>
            )}
          </div>
          <div className="metric-cell">
            <div className="metric-cell-label">Economies Indexed</div>
            <div className="metric-cell-val">{provenance.countryCount}</div>
            {integrity && (
              <div className="mono" style={{ fontSize: 9.5, color: '#38c48d', marginTop: 2 }}>
                {integrity.reconciledCountriesCount} WB/IMF reconciled
              </div>
            )}
          </div>
          <div className="metric-cell">
            <div className="metric-cell-label">Live UN Comtrade Records</div>
            <div className="metric-cell-val">{provenance.comtradeRecordsFetched}</div>
            {integrity && (
              <div className="mono" style={{ fontSize: 9.5, color: '#9bb0c2', marginTop: 2 }}>
                {integrity.comtradeLiveHubs} live hubs · {integrity.comtradePreservedHubs} preserved
              </div>
            )}
          </div>
          <div className="metric-cell">
            <div className="metric-cell-label">Backtest Calibration</div>
            <div className="metric-cell-val" style={{ color: '#38c48d' }}>
              {backtestScorecard.directionalPct}%
            </div>
            <div className="mono" style={{ fontSize: 9.5, color: '#9bb0c2', marginTop: 2 }}>
              {backtestScorecard.inBandCount}/{backtestScorecard.totalMetrics} inside 80% cone
            </div>
          </div>
        </div>

        {/* =====================================================
            SECTION 1: AUTOMATED INTEGRITY & WB-VS-IMF AUDIT
           ===================================================== */}
        {integrity && (
          <section className="source-card" id="dataset-integrity-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7, color: '#eef0ea' }}>
                <CheckCircle2 size={15} color="#38c48d" /> Automated Data Integrity &amp; Cross-Source Reconciliation
              </h2>
              <span className="mono" style={{ fontSize: 11, color: '#38c48d' }}>
                {integrity.checks.filter((c) => c.passed).length}/{integrity.checks.length} Gates Passed
              </span>
            </div>

            <div className="integrity-check-grid">
              {integrity.checks.map((chk) => (
                <div key={chk.id} className="integrity-check-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {chk.passed ? (
                      <CheckCircle2 size={13} color="#38c48d" style={{ flexShrink: 0 }} />
                    ) : (
                      <AlertTriangle size={13} color="#e0524c" style={{ flexShrink: 0 }} />
                    )}
                    <strong style={{ fontSize: 12, color: '#eef0ea' }}>{chk.label}</strong>
                  </div>
                  <div style={{ fontSize: 11, color: '#9bb0c2', marginTop: 2, paddingLeft: 19 }}>
                    {chk.detail}
                  </div>
                </div>
              ))}
            </div>

            {integrity.topDivergences.length > 0 && (
              <details className="clean-details" style={{ marginTop: 12 }}>
                <summary>
                  Inspect World Bank vs. IMF WEO Reporting Divergences ({integrity.divergentCountriesCount} flagged economies)
                </summary>
                <p style={{ fontSize: 11.5, color: '#9bb0c2', margin: '8px 0' }}>
                  Instead of hiding statistical disagreements across official sources (often caused by different release years, currency conversions, or conflict/hyperinflation revisions), MERIDIAN explicitly flags major World Bank vs. IMF divergences here and in each country’s inspector.
                </p>
                <div className="markets-table-wrap" style={{ marginTop: 8 }}>
                  <table className="markets-table">
                    <thead>
                      <tr>
                        <th>Economy</th>
                        <th>Indicator</th>
                        <th className="num">World Bank</th>
                        <th className="num">IMF WEO</th>
                        <th className="num">Spread</th>
                        <th className="num">Verify</th>
                      </tr>
                    </thead>
                    <tbody>
                      {integrity.topDivergences.map((d, i) => (
                        <tr key={`${d.iso3}-${d.metric}-${i}`} className="markets-row">
                          <td style={{ color: '#eef0ea', fontWeight: 600 }}>
                            {d.countryName} <span className="mono" style={{ color: '#657c91', fontSize: 10 }}>({d.iso3})</span>
                          </td>
                          <td style={{ color: '#cbd6e0' }}>{d.metric}</td>
                          <td className="num mono" style={{ color: '#9bb0c2' }}>
                            {d.wbValue}{d.unit === '%' ? 'B' : '%'} ({d.wbYear})
                          </td>
                          <td className="num mono" style={{ color: '#9bb0c2' }}>
                            {d.imfValue}{d.unit === '%' ? 'B' : '%'} ({d.imfYear})
                          </td>
                          <td className="num mono" style={{ color: '#e0a943', fontWeight: 600 }}>
                            Δ {d.delta}{d.unit}
                          </td>
                          <td className="num">
                            <a
                              href={`https://data.worldbank.org/country/${d.iso3}`}
                              target="_blank"
                              rel="noreferrer"
                              className="audit-verify-link"
                            >
                              WB ↗
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </section>
        )}

        {/* =====================================================
            SECTION 2: HISTORICAL CRISIS BACKTEST SCORECARD
           ===================================================== */}
        <section className="source-card" id="historical-backtest-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7, color: '#eef0ea' }}>
                <History size={15} color="#e0a943" /> Historical Crisis Backtest Scorecard (Observed vs. Modeled)
              </h2>
              <p style={{ margin: '5px 0 0', fontSize: 12, color: '#9bb0c2', lineHeight: 1.5 }}>
                To prove model honesty—including where uncertainty cones capture history and where residuals exist—MERIDIAN runs its live macro + Markets PRA engines against four documented crises without post-hoc curve fitting.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <span className="mc-odds-pill">
                Directional{' '}
                <strong className="mono" style={{ color: '#38c48d' }}>
                  {backtestScorecard.directionalCount}/{backtestScorecard.totalMetrics} ({backtestScorecard.directionalPct}%)
                </strong>
              </span>
              <span className="mc-odds-pill">
                In 80% Cone{' '}
                <strong className="mono" style={{ color: '#4cc9b0' }}>
                  {backtestScorecard.inBandCount}/{backtestScorecard.totalMetrics} ({backtestScorecard.inBandPct}%)
                </strong>
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {backtestScorecard.cases.map((bt) => (
              <div key={bt.id} className="backtest-case-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 13, color: '#eef0ea' }}>{bt.title}</strong>
                      <span className="info-tag mono" style={{ fontSize: 10 }}>{bt.period}</span>
                    </div>
                    <p style={{ margin: '3px 0 0', fontSize: 11.5, color: '#9bb0c2' }}>{bt.summary}</p>
                  </div>
                  {onApplyBacktestConfig && (
                    <button
                      type="button"
                      className="news-sim-btn"
                      onClick={() => onApplyBacktestConfig(bt.config)}
                    >
                      Run in Markets PRA →
                    </button>
                  )}
                </div>

                <div className="markets-table-wrap" style={{ marginTop: 8 }}>
                  <table className="markets-table">
                    <thead>
                      <tr>
                        <th>Metric</th>
                        <th className="num">Actual Observed</th>
                        <th className="num">MERIDIAN P50</th>
                        <th className="num">80% Cone (P10–P90)</th>
                        <th className="num">Check</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bt.metrics.map((m) => (
                        <tr key={m.metric} className="markets-row">
                          <td>
                            <div style={{ color: '#eef0ea', fontWeight: 500 }}>{m.metric}</div>
                            <div style={{ fontSize: 10, color: '#657c91' }}>{m.actualCitation}</div>
                          </td>
                          <td className="num mono" style={{ color: '#eef0ea', fontWeight: 600 }}>
                            {m.actualObserved > 0 ? '+' : ''}{m.actualObserved}{m.unit}
                          </td>
                          <td className="num mono" style={{ color: m.modeledP50 >= 0 ? '#38c48d' : '#e0524c' }}>
                            {m.modeledP50 > 0 ? '+' : ''}{m.modeledP50}{m.unit}
                          </td>
                          <td className="num mono" style={{ color: '#9bb0c2', fontSize: 11 }}>
                            {m.modeledP10 > 0 ? '+' : ''}{m.modeledP10} to {m.modeledP90 > 0 ? '+' : ''}{m.modeledP90}{m.unit}
                          </td>
                          <td className="num">
                            <span
                              className="mono"
                              style={{
                                fontSize: 10,
                                fontWeight: 600,
                                padding: '2px 6px',
                                borderRadius: 999,
                                background: m.in80PctBand
                                  ? 'rgba(56, 196, 141, 0.16)'
                                  : m.directionalMatch
                                    ? 'rgba(224, 169, 67, 0.16)'
                                    : 'rgba(224, 82, 76, 0.16)',
                                color: m.in80PctBand
                                  ? '#38c48d'
                                  : m.directionalMatch
                                    ? '#e0a943'
                                    : '#e0524c',
                              }}
                            >
                              {m.in80PctBand ? 'In 80% Band' : m.directionalMatch ? 'Direction OK' : 'Outside'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div style={{ fontSize: 10.5, color: '#657c91', marginTop: 6 }}>
                  Primary Citations: {bt.sourceBasis}
                </div>
              </div>
            ))}
          </div>
        </section>

        <h2 className="section-title" style={{ marginBottom: 12, marginTop: 22 }}>
          <Database size={13} /> Authoritative Data Sources (Tier 1 Observed vs. Tier 2 Reference)
        </h2>

        {provenance.sources.map((src, idx) => (
          <section key={src.name} className="source-card">
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: '#eef0ea' }}>
                  {src.name}
                </h3>
                <span
                  className="mono"
                  style={{
                    fontSize: 9.5,
                    padding: '2px 6px',
                    borderRadius: 999,
                    background: idx < 3 ? 'rgba(56, 196, 141, 0.14)' : 'rgba(76, 156, 178, 0.14)',
                    color: idx < 3 ? '#38c48d' : '#7ccbe0',
                  }}
                >
                  {idx < 3 ? 'TIER 1 · LIVE API OBSERVED' : 'TIER 2 · CITED REFERENCE'}
                </span>
              </div>
              <span className="mono" style={{ fontSize: 11, color: '#2d9d78' }}>
                Updated: {src.lastUpdated}
              </span>
            </div>
            <p style={{ margin: '6px 0 8px', fontSize: 12.5, color: '#9bb0c2' }}>{src.coverage}</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
              <ExternalLink size={12} color="#4c9cb2" />
              <a
                href={src.endpoint}
                target="_blank"
                rel="noreferrer"
                className="mono"
                style={{ color: '#4c9cb2', textDecoration: 'none' }}
              >
                {src.endpoint}
              </a>
            </div>
            {src.indicators && src.indicators.length > 0 && (
              <div className="tag-list" style={{ marginTop: 10 }}>
                {src.indicators.map((ind) => (
                  <span key={ind} className="info-tag mono" style={{ fontSize: 10.5 }}>
                    {ind}
                  </span>
                ))}
              </div>
            )}
          </section>
        ))}

        <section className="source-card" style={{ marginTop: 20 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
            <Newspaper size={15} color="#4c9cb2" /> Live Country, Pulse &amp; Financial Market Proxies
          </h3>
          <p style={{ margin: '0 0 8px', fontSize: 12.5, color: '#9bb0c2', lineHeight: 1.55 }}>
            Live headlines, prediction odds, seismic alerts, and market prices are fetched server-side through MERIDIAN’s cached zero-key proxies:
          </p>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 12.5, color: '#9bb0c2', lineHeight: 1.6 }}>
            <li>
              <strong style={{ color: '#eef0ea' }}>Yahoo Finance v8 (`/api/markets`, 10m TTL)</strong> — Live spot quotes, 1-year daily closing history (~250 trading days), 3M/1Y realized volatility, and empirical 1Y OLS betas &amp; Pearson correlations against S&amp;P 500, Crude Oil, Gold, 10Y Yield, and DXY.
            </li>
            <li>
              <strong style={{ color: '#eef0ea' }}>Polymarket Gamma API &amp; USGS GeoJSON (`/api/pulse`, 15m TTL)</strong> — Live macro/geopolitical crowd probabilities and major global seismic alerts.
            </li>
            <li>
              <strong style={{ color: '#eef0ea' }}>GDELT 2.0 DOC, UN ReliefWeb (OCHA) &amp; Wire RSS (`/api/news`, 15m TTL)</strong> — Country, chokepoint, and global event streams with zero tracking.
            </li>
          </ul>
        </section>

        <section className="source-card">
          <h3 style={{ margin: '0 0 8px', fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
            <Network size={15} color="#2d9d78" /> Supply-Chain Graph Theory &amp; Spanner Graph Schema
          </h3>
          <p style={{ margin: '0 0 10px', fontSize: 12.5, color: '#9bb0c2', lineHeight: 1.6 }}>
            MERIDIAN models the global economy as a directed, weighted property graph (<code>Country</code>, <code>Chokepoint</code>, and <code>Resource</code> nodes connected by bilateral trade, transit, and supply-reliance edges). It executes <strong style={{ color: '#eef0ea' }}>Weighted PageRank</strong>, <strong style={{ color: '#eef0ea' }}>Brandes Betweenness Centrality</strong>, <strong style={{ color: '#eef0ea' }}>Min-Cut / Dijkstra Alternate Rerouting</strong>, and <strong style={{ color: '#eef0ea' }}>Multi-Hop Blast-Radius Traversal</strong> locally at zero database cost using a schema aligned 1:1 with Google Cloud Spanner Graph (ISO GQL).
          </p>
          <details className="clean-details">
            <summary>View Spanner Graph DDL &amp; ISO GQL Reference Schema</summary>
            <pre className="code-block" style={{ marginTop: 8, overflowX: 'auto', fontSize: 11 }}>
              {SPANNER_GRAPH_DDL}
            </pre>
            <pre className="code-block" style={{ marginTop: 8, overflowX: 'auto', fontSize: 11 }}>
              {SPANNER_SAMPLE_GQL}
            </pre>
          </details>
        </section>

        <section className="source-card">
          <h3 style={{ margin: '0 0 8px', fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
            <ShieldCheck size={15} color="#e0a943" /> Composite Economic Stability, Cascade &amp; Monte Carlo PRA Methodology
          </h3>
          <div style={{ color: '#9bb0c2', fontSize: 12.5, lineHeight: 1.6 }}>
            <p style={{ margin: '0 0 10px' }}>
              <strong style={{ color: '#eef0ea' }}>1. Composite Stability Index (0–100):</strong> Weighted across five transparent macro pillars calculated directly from each country’s World Bank &amp; IMF indicators: <em>Macro Output &amp; Growth (24%)</em>, <em>Price &amp; Monetary Stability (20%)</em>, <em>Fiscal &amp; External Buffer including Debt/GDP and FX Reserve Import Cover (24%)</em>, <em>Structural Diversification (16%)</em>, and <em>External Supply Resilience (16%)</em>.
            </p>
            <p style={{ margin: '0 0 10px' }}>
              <strong style={{ color: '#eef0ea' }}>2. Multi-Order Supply Chain Propagation:</strong> Order 1 models direct transit &amp; corridor severance, Order 2 models sector deficits against physical inventory buffers and substitutability, and Order 3 models global trade &amp; fiscal contagion amplified where IMF public debt exceeds 90% of GDP or FX reserves fall below 3.5 months of import cover.
            </p>
            <p style={{ margin: '0 0 10px' }}>
              <strong style={{ color: '#eef0ea' }}>3. Off-Thread Latin Hypercube Monte Carlo &amp; Uncertainty Principle:</strong> Every active scenario runs 220 correlated paths across selectable tail regimes (<em>Tight Gaussian</em>, <em>Standard Student-t df=9</em>, <em>Fat-Tail df=4</em>) with explicit epistemic perturbation for missing or divergent official indicators and optional reflexive policy feedback loops.
            </p>
            <p style={{ margin: 0 }}>
              <strong style={{ color: '#eef0ea' }}>4. Financial Markets &amp; Commodities PRA:</strong> Blends live 1-year empirical Yahoo Finance SPX betas, cross-asset correlations, and 3M/1Y realized volatility with inspectable, analyst-overridable structural shock overlays.
            </p>
          </div>
        </section>

        <section className="source-card">
          <h3 style={{ margin: '0 0 8px', fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
            <Terminal size={15} color="#4c9cb2" /> Reproducible Data Refresh &amp; Scheduled CI Verification
          </h3>
          <p style={{ margin: '0 0 8px', fontSize: 12.5, color: '#9bb0c2' }}>
            Re-run the hardened ingestion &amp; integrity pipeline anytime locally (also scheduled weekly via <code>.github/workflows/refresh-data.yml</code>):
          </p>
          <pre className="code-block">npm run fetch-data</pre>
        </section>
      </div>
    </main>
  );
};
