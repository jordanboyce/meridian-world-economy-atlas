# MERIDIAN — Global Economy & Supply Chain Resilience Atlas

An interactive world economic stability atlas, Monte Carlo probabilistic risk engine, and bidirectional geoeconomic simulator powered by **live international economic datasets**—modeling supply chain disruptions, maritime chokepoints, resource exhaustion, warfare/sanctions, frontier technology breakthroughs, and custom "what-if" scenarios.

**Live App:** https://meridian-atlas-tn5ak3aira-ue.a.run.app

## Live Data Sources & Server Proxies

Run `npm run fetch-data` anytime to refresh `src/data/generated/world-economy.json` directly from official public APIs:

1. **World Bank Open Data API v2** (`https://api.worldbank.org/v2`)
   - **29 live indicators across 214 economies** (170 mapped directly to Natural Earth 110m geometry): GDP, real growth, GDP/capita, CPI inflation, unemployment, current account, FX reserves, trade openness, merchandise exports/imports, sector value-added shares (Services, Manufacturing, Industry, Agriculture), fuel/ores/food/high-tech trade shares, natural resource rents, R&D spend (% GDP), internet penetration, renewable energy share, electricity access, population age 65+ (%), health spend (% GDP), arable land (%), and CO₂ emissions per capita.
2. **IMF World Economic Outlook (WEO) DataMapper API** (`https://www.imf.org/external/datamapper/api/v1`)
   - General government gross debt (% GDP across 226 economies), real growth, CPI inflation, current account, unemployment, and Taiwan macroeconomic series.
3. **UN Comtrade Public API v1** (`https://comtradeapi.un.org/public/v1/preview/C/A/HS`)
   - **594 annual HS-2 commodity trade records across 26 major trading hubs** covering Mineral Fuels (`27`), Electrical/Semiconductors (`85`), Machinery (`84`), Vehicles (`87`), Metal Ores (`26`), Cereals (`10`), Fertilizers (`31`), Pharmaceuticals (`30`), Iron & Steel (`72`), Copper (`74`), and Inorganic/Rare Earth Chemicals (`28`).
4. **Cited Geospatial, Physical Reserve & Historical Reference Layer**
   - **8 Maritime Chokepoints**: Hormuz, Malacca, Suez / Red Sea, Taiwan Strait, Panama Canal, Bosporus, Danish Straits, and Straits of Florida & Caribbean Sea (EIA, UNCTAD, Lloyd's War-Risk).
   - **11 Critical Physical Reserves**: Crude Oil, Natural Gas/LNG, Advanced Semiconductors `<7nm`, Rare Earths, Copper, Lithium & Cobalt, Fertilizers, Staple Grains, Iron & Steel, Uranium & Nuclear Fuel (HALEU), and Active Pharmaceutical Ingredients (USGS 2025, WNA, Energy Institute, SIA, FAO, FDA/EMA).
   - **37 Strategic Trade Corridors** and **5 Historical Crisis Yardsticks** for benchmarking modeled shocks.
5. **Zero-Key Cached Live Server Proxies** (`server.mjs`, in-memory TTL):
   - **`/api/news`** (`newsProxy.mjs`, 15m TTL): Live country, chokepoint, and global headlines aggregated from the **GDELT 2.0 DOC API**, **UN ReliefWeb (OCHA)**, and authoritative wire/press RSS feeds, with automatic shock-scenario suggestions.
   - **`/api/pulse`** (`pulseProxy.mjs`, 15m TTL): Live **Polymarket Gamma API** macro/geopolitical crowd probabilities and **USGS** major seismic alerts.
   - **`/api/markets`** (`marketProxy.mjs`, 10m TTL): Live **Yahoo Finance** spot prices, 30-day sparklines, and 3-month realized annualized volatility across 18 cross-asset benchmarks (equities, sectors, commodities, rates, FX, crypto) plus on-demand custom ticker lookup (`?symbol=NVDA`).

## Core Capabilities

- **Bidirectional Multi-Order Simulation Engine** (`src/engine/simulator.ts`):
  - Models **29 stackable macro forces** across **War & Geopolitics**, **Power & Climate**, **AI, Robotics & Space**, **Biotech & Food**, **Money & Rails**, and a searchable **Conspiracies & What-If** category (8 speculative scenarios paired with grounded reality checks), plus **23 curated scenario presets**.
  - **Automatic Cross-System Synergies**: Nuclear/Fusion cushion active oil/Hormuz shocks & multiply Desalination output; AgTech neutralizes food/fertilizer crunches; AI Materials neutralize mineral embargoes; LEO Satellite Broadband offsets Subsea Cable sabotage.
  - **Any-Country Kinetic & Economic Shocks**: Click any country on the map to trigger `War / Strike` (with automatic ~1,850 km great-circle regional spillover contagion), `Export Ban`, `Industry Halt`, or `Debt Crisis`.
- **Monte Carlo Probabilistic Risk Assessment (PRA) & Uncertainty Engine** (`src/engine/probabilistic.ts`, `src/engine/probabilistic.worker.ts`):
  - Off-thread Web Worker running 220-path Latin Hypercube ensembles across selectable tail regimes (*Tight Gaussian*, *Standard Student-t df=9*, *Fat-Tail df=4*).
  - Computes 80% confidence bands (P10–P90), worst-10% Expected Shortfall (CVaR), threshold breach odds, per-country Data Confidence scores (hatched on the map when low), Red-Team breaking scenarios, optional reflexive policy feedback loops, and live Polymarket joint-risk sampling.
- **Financial Markets & Commodities PRA Simulator** (`src/engine/marketSimulator.ts`, `src/components/MarketsView.tsx`):
  - Couples live Yahoo Finance spot prices and realized volatility with MERIDIAN's macro shocks and Monte Carlo PRA across global equity indices, sector ETFs, commodities (Crude Oil, Natural Gas, Gold, Copper, Wheat), US 10Y yields, DXY, Bitcoin, and **any user-added Yahoo Finance ticker** (auto-mapped by sector, industry, and country exposure).
  - Visualizes combined **30-day live spot → 24-month Monte Carlo price cones (P10–P90, P25–P75, P50, CVaR)**, macro transmission drivers, drawdown/rally probabilities, and a **correlated Portfolio PRA Stress Tester**.
- **Cosine-Similarity What-If Omnibar** (`src/engine/whatIfRouter.ts`, `src/components/WhatIfOmnibar.tsx`):
  - Natural-language scenario launcher that resolves plain-English prompts (e.g., *"What if Hormuz closes and AI power demand spikes?"*) directly into matched presets, forces, chokepoints, or country shocks.
- **Build Your Own Custom Scenario Studio & Comparisons** (`src/components/CustomScenarioBuilder.tsx`, `src/utils/customScenarios.ts`):
  - Author custom shock physics by sector, region, or target country, save custom scenarios locally, compare scenarios side-by-side (**A vs. B**), and share configurations via encoded URLs.
- **Household Impact Translator & PNG Summary Cards** (`src/components/HouseholdImpactCard.tsx`, `src/utils/exportSummaryCard.ts`):
  - Translates macroeconomic deltas into everyday household impacts (fuel, groceries, electricity, rate/inflation pressure), compares against historical crisis yardsticks, and exports clean PNG briefing cards.
- **In-Memory Supply-Chain Graph Theory Engine** (`src/engine/graphAnalytics.ts`):
  - Runs **Weighted PageRank**, **Brandes Betweenness Centrality**, **Min-Cut / Dijkstra Alternate Rerouting**, and **Multi-Hop Blast-Radius Traversal** locally in memory at zero database cost.
- **Quiet Built-in Browser AI + Grounded Explainer & Global Q&A** (`src/ai/localExplainer.ts`, `src/components/CountryExplainer.tsx`):
  - Country and global **Understand Why** editorial briefs across 3 reading lenses (**Plain English**, **Households**, **Politics**), plus two-country comparisons and follow-up Q&A grounded in live metrics and Monte Carlo tail ranges.
  - Uses **Chrome/Edge Built-in AI (`window.LanguageModel`)** locally on-device when available—zero server cost or API keys—and falls back seamlessly to a deterministic grounded explainer on Firefox, Safari, and mobile.
- **Minimalist 4-View UI**: **Map** (Natural Earth vector choropleth with diverging contraction-to-boom scale, animated corridors/ripples, confidence hatching, and clickable chokepoints), **Lab** (searchable force/reserve/chokepoint studio with sticky Live World Impact panel), **Markets** (Yahoo Finance & Commodities Monte Carlo PRA + Portfolio Stress Test), and **Sources** (live provenance & methodology).

## Getting Started

```bash
# Install dependencies
npm ci

# Refresh live data from World Bank, IMF & UN Comtrade
npm run fetch-data

# Start development server (with live /api/news, /api/pulse, and /api/markets proxies)
npm run dev

# Lint with oxlint
npm run lint

# Run all 60 unit tests across 7 test suites
npm test

# Type-check & build production bundle
npm run build

# Serve production bundle + live proxies locally on PORT (default 8080)
npm start
```

## CI & Deployment

- **GitHub Actions CI** (`.github/workflows/ci.yml`): Runs `npm ci`, `npm run lint`, `npm test`, and `npm run build` on pushes and pull requests to `main`.
- **Cloud Run**: Uses `server.mjs` and `.gcloudignore` to serve `dist/`, `/healthz`, `/api/news`, and `/api/pulse` directly with zero database dependencies.
