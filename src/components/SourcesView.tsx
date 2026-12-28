import React from 'react';
import { Database, ExternalLink, ShieldCheck, Terminal } from 'lucide-react';
import { WORLD_ECONOMY_DATA } from '../data/dataset';

export const SourcesView: React.FC = () => {
  const { provenance } = WORLD_ECONOMY_DATA;

  return (
    <main className="page-scroll-view" id="sources-methodology-view">
      <div className="page-container">
        <h1 className="page-heading">Real Data Provenance &amp; Simulation Methodology</h1>
        <p className="page-lead">
          Every macroeconomic figure, industry GDP share, trade balance, and commodity chapter in MERIDIAN is ingested directly from official open international statistical APIs via a reproducible local build pipeline.
        </p>

        <div className="metric-grid-2" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 22 }}>
          <div className="metric-cell">
            <div className="metric-cell-label">Snapshot Generated</div>
            <div className="metric-cell-val" style={{ fontSize: 12 }}>
              {new Date(provenance.generatedAt).toLocaleString()}
            </div>
          </div>
          <div className="metric-cell">
            <div className="metric-cell-label">Economies Indexed</div>
            <div className="metric-cell-val">{provenance.countryCount}</div>
          </div>
          <div className="metric-cell">
            <div className="metric-cell-label">Live UN Comtrade Records</div>
            <div className="metric-cell-val">{provenance.comtradeRecordsFetched}</div>
          </div>
          <div className="metric-cell">
            <div className="metric-cell-label">Strategic Corridors</div>
            <div className="metric-cell-val">{provenance.corridorCount}</div>
          </div>
        </div>

        <h2 className="section-title" style={{ marginBottom: 12 }}>
          <Database size={13} /> Authoritative Data Sources
        </h2>

        {provenance.sources.map((src) => (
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
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: '#eef0ea' }}>
                {src.name}
              </h3>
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
            <ShieldCheck size={15} color="#e0a943" /> Composite Economic Stability &amp; Multi-Order Cascade Model
          </h3>
          <div style={{ color: '#9bb0c2', fontSize: 12.5, lineHeight: 1.6 }}>
            <p style={{ margin: '0 0 10px' }}>
              <strong style={{ color: '#eef0ea' }}>1. Composite Stability Index (0–100):</strong> Weighted across five transparent macro pillars calculated directly from each country’s World Bank &amp; IMF indicators: <em>Macro Output &amp; Growth (24%)</em>, <em>Price &amp; Monetary Stability (20%)</em>, <em>Fiscal &amp; External Buffer including Debt/GDP and FX Reserve Import Cover (24%)</em>, <em>Structural Diversification (16%)</em>, and <em>External Supply Resilience (16%)</em>.
            </p>
            <p style={{ margin: '0 0 10px' }}>
              <strong style={{ color: '#eef0ea' }}>2. Multi-Order Supply Chain Propagation:</strong> When chokepoints close, critical resources deplete, or major economies halt, the simulation engine computes three distinct waves:
            </p>
            <ul style={{ margin: '0 0 10px', paddingLeft: 20 }}>
              <li>
                <strong>Order 1 (Direct Transit &amp; Corridor Severance):</strong> Disrupted bilateral corridors and maritime rerouting delays/cost multipliers directly reduce export revenues and spike landed import prices.
              </li>
              <li>
                <strong>Order 2 (Industrial Sector Cascade):</strong> Energy, semiconductor, critical mineral, and fertilizer deficits scale against each resource’s real substitutability and strategic inventory buffer (in months), contracting each country’s manufacturing, agriculture, mining, and services proportionally to its World Bank value-added GDP share.
              </li>
              <li>
                <strong>Order 3 (Global Demand &amp; Fiscal Contagion):</strong> Aggregate global GDP contraction spills back across trade-open economies, amplified where IMF public debt exceeds 90% of GDP or FX reserves fall below 3.5 months of import cover.
              </li>
            </ul>
          </div>
        </section>

        <section className="source-card">
          <h3 style={{ margin: '0 0 8px', fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
            <Terminal size={15} color="#4c9cb2" /> Refreshing Live Data Locally
          </h3>
          <p style={{ margin: '0 0 8px', fontSize: 12.5, color: '#9bb0c2' }}>
            Re-run the live ingestion script anytime to pull the latest World Bank, IMF WEO, and UN Comtrade releases into <code>src/data/generated/world-economy.json</code>:
          </p>
          <pre className="code-block">npm run fetch-data</pre>
        </section>
      </div>
    </main>
  );
};
