# MERIDIAN — Global Economy & Supply Chain Resilience Atlas

An interactive world economic stability map and multi-order supply chain disruption & resource depletion simulator powered by **real international economic datasets**.

## Live Real Data Sources

Run `npm run fetch-data` at any time to refresh `src/data/generated/world-economy.json` directly from official public APIs:

1. **World Bank Open Data API v2** (`https://api.worldbank.org/v2`)
   - 21 live macroeconomic, industrial sector, and trade structure indicators across 214 economies (GDP, real growth, GDP/capita, CPI inflation, unemployment, current account, FX reserves, trade openness, merchandise exports/imports, agriculture/industry/manufacturing/services % of GDP, fuel/ores/food/high-tech export shares, fuel/food import shares, natural resource rents).
2. **IMF World Economic Outlook (WEO) DataMapper API** (`https://www.imf.org/external/datamapper/api/v1`)
   - General government gross debt (% of GDP across 226 economies), real GDP growth, CPI inflation, current account, unemployment, and Taiwan macroeconomic series.
3. **UN Comtrade Public API v1** (`https://comtradeapi.un.org/public/v1/preview/C/A/HS`)
   - Annual HS-2 commodity trade chapters (Mineral Fuels `27`, Electrical/Semiconductors `85`, Machinery `84`, Vehicles `87`, Ores/Minerals `26`, Cereals `10`, Fertilizers `31`, Pharmaceuticals `30`, Iron & Steel `72`, Copper `74`, Rare Earths/Inorganic Chemicals `28`) across major global trading hubs.
4. **Curated Geospatial & Physical Reserve Reference Layer**
   - **7 Maritime Chokepoints** (Hormuz, Malacca, Suez/Bab el-Mandeb, Taiwan Strait, Panama Canal, Bosporus, Danish Straits) cited to U.S. EIA World Oil Transit Chokepoints & UNCTAD Review of Maritime Transport.
   - **9 Critical Resource Reserves & Concentration Profiles** (Crude Oil, Natural Gas/LNG, Advanced Semiconductors <7nm, Rare Earths, Copper, Lithium & Cobalt, Fertilizers, Staple Grains, Iron & Steel) cited to USGS Mineral Commodity Summaries (2025), Energy Institute Statistical Review, SIA, and FAO AMIS.

## Key Capabilities

- **6 Interactive Choropleth Map Lenses**: Economic Stability Score (0–100), Shock Cascade (`Δ GDP`), GDP Scale, Dominant Economic Sector, Current Account / Trade Balance, and Import Vulnerability.
- **Interactive Overlays**: Animated great-circle bilateral trade corridors (which turn dashed crimson when disrupted), clickable maritime chokepoint beacons, and critical resource hub markers.
- **Country Deep-Dive Intelligence Brief**: Click any country to inspect live World Bank & IMF metrics, 5-pillar Stability Score breakdown, GDP sector composition bar, top export/import pillars, UN Comtrade HS-chapter breakdown, chokepoint exposure, and one-click domestic shock triggers (*Export Ban*, *Industrial Halt*, *Debt Crisis*).
- **Multi-Order Supply Chain & Resource Depletion Simulator**:
  - 6 real-world stress-test presets (*Strait of Hormuz Blockade*, *Taiwan Strait Semiconductor Freeze*, *Dual Canal Chokepoint Crisis*, *Rare Earths & Battery Metals Embargo*, *Global Breadbasket & Fertilizer Crunch*, *Long-Term Resource Depletion Crunch*).
  - Stackable custom sliders for all 7 maritime chokepoints, all 9 critical resources, and shock duration (1–24 months) with an animated timeline scrubber.
  - Quantifies Order-1 transit/corridor severance, Order-2 industrial sector contraction, and Order-3 global demand & fiscal contagion per country.

## Getting Started

```bash
# Install dependencies
npm install

# Refresh live data from World Bank, IMF & UN Comtrade
npm run fetch-data

# Start development server
npm run dev

# Run dataset integrity & simulation engine tests
npm test

# Type-check & build production bundle
npm run build
```

## Project Structure

```text
scripts/
  fetch-real-data.mjs         # Live World Bank, IMF & UN Comtrade ingestion pipeline
src/
  types/economy.ts            # Core TypeScript domain & simulation models
  data/
    dataset.ts                # Indexed typed accessors over generated dataset
    generated/
      world-economy.json      # Live fetched provenance-stamped snapshot
    reference/
      chokepoints.ts          # Maritime chokepoints & bilateral exposure weights
      resources.ts            # Critical resource reserves, R/P horizons & HHI
      scenarios.ts            # Curated real-world stress-test presets
  engine/
    simulator.ts              # 3-order cascading disruption & depletion engine
    simulator.test.ts         # Vitest integrity & invariant test suite
  components/
    WorldMap.tsx              # D3 Natural Earth interactive SVG map + overlays
    ControlDock.tsx           # Map lenses, scenario presets & custom shock controls
    InspectorDrawer.tsx       # Country, chokepoint & global overview briefs
    ResourcesView.tsx         # Critical resource reserves & depletion matrix
    SourcesView.tsx           # Data provenance & mathematical methodology
  styles/index.css            # Precision Maritime Cartography design system
```
