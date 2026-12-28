# MERIDIAN — Global Economy & Supply Chain Resilience Atlas

An interactive world economic stability atlas and bidirectional geoeconomic simulator powered by **live international economic datasets**—modeling supply chain disruptions, resource exhaustion, warfare/sanctions, and frontier breakthroughs in power, AI, biotech, food, climate, and finance.

## Live Real Data Sources

Run `npm run fetch-data` anytime to refresh `src/data/generated/world-economy.json` directly from official public APIs:

1. **World Bank Open Data API v2** (`https://api.worldbank.org/v2`)
   - **29 live indicators across 214 economies** (170 mapped directly to Natural Earth 110m geometry): GDP, real growth, GDP/capita, CPI inflation, unemployment, current account, FX reserves, trade openness, merchandise exports/imports, sector value-added shares (Services, Manufacturing, Industry, Agriculture), fuel/ores/food/high-tech trade shares, natural resource rents, R&D spend (% GDP), internet penetration, renewable energy share, electricity access, population age 65+ (%), health spend (% GDP), arable land (%), and CO₂ emissions per capita.
2. **IMF World Economic Outlook (WEO) DataMapper API** (`https://www.imf.org/external/datamapper/api/v1`)
   - General government gross debt (% GDP across 226 economies), real growth, CPI inflation, current account, unemployment, and Taiwan macroeconomic series.
3. **UN Comtrade Public API v1** (`https://comtradeapi.un.org/public/v1/preview/C/A/HS`)
   - Annual HS-2 commodity trade chapters (Mineral Fuels `27`, Electrical/Semiconductors `85`, Machinery `84`, Vehicles `87`, Metal Ores `26`, Cereals `10`, Fertilizers `31`, Pharmaceuticals `30`, Iron & Steel `72`, Copper `74`, Inorganic/Rare Earth Chemicals `28`) across major trading hubs.
4. **Cited Geospatial & Physical Reserve Reference Layer**
   - **8 Maritime Chokepoints**: Hormuz, Malacca, Suez / Red Sea, Taiwan Strait, Panama Canal, Bosporus, Danish Straits, and Straits of Florida & Caribbean Sea (EIA, UNCTAD, Lloyd's War-Risk).
   - **11 Critical Physical Reserves**: Crude Oil, Natural Gas/LNG, Advanced Semiconductors `<7nm`, Rare Earths, Copper, Lithium & Cobalt, Fertilizers, Staple Grains, Iron & Steel, Uranium & Nuclear Fuel (HALEU), and Active Pharmaceutical Ingredients (USGS 2025, WNA, Energy Institute, SIA, FAO, FDA/EMA).

## Core Capabilities

- **Bidirectional Multi-Order Simulation Engine** (`src/engine/simulator.ts`):
  - Models **21 stackable macro forces** across **War & Geopolitics** (*Cuba Strike & Caribbean Escalation*, *Multi-Front Regional War*, *Trade War / Secondary Sanctions*, *Subsea Cable Sabotage*), **Power & Climate** (*Nuclear SMR Takeoff*, *Commercial Fusion*, *Solar + Solid-State Storage*, *AI Grid Power Crunch*, *Climate & CBAM Carbon Tariffs*), **AI, Robotics & Space** (*AI Productivity Boom*, *AI Labor Displacement Cliff*, *AI Cyber Black Swan*, *AI Materials Discovery*, *Humanoid Robotics Reshoring*, *Quantum / Q-Day*, *Orbital LEO Space Broadband*), **Biotech & Food** (*Longevity/GLP-1 Healthspan Boom*, *Biosecurity Pandemic*, *Precision Fermentation & CRISPR Crops*, *Low-Energy Desalination*), and **Money & Rails** (*Dollar / SWIFT Multi-CBDC Fragmentation*).
  - **Automatic Cross-System Synergies**: Nuclear/Fusion cushion active oil/Hormuz shocks & multiply Desalination output; AgTech neutralizes food/fertilizer crunches; AI Materials neutralize mineral embargoes; LEO Satellite Broadband offsets Subsea Cable sabotage.
  - **Any-Country Kinetic & Economic Shocks**: Click any country on the map to trigger `War / Strike` (with automatic ~1,850 km great-circle regional spillover contagion), `Export Ban`, `Industry Halt`, or `Debt Crisis`.
- **Quiet Built-in Browser AI + Universal Plain-English Explainer** (`src/ai/localExplainer.ts`):
  - Understated **Understand Why** editorial brief inside every Country Inspector with 3 reading lenses: **Plain English**, **Households (Socioeconomic)**, and **Politics (Political Science)**.
  - Uses **Chrome/Edge Built-in AI (`window.LanguageModel`)** locally on-device when available—strictly grounded in the selected country's live numbers with zero server cost or API keys—and falls back seamlessly to a deterministic grounded explainer on Firefox, Safari, and mobile.
- **Minimalist 3-View UI**: **Map** (Natural Earth vector choropleth with diverging contraction-to-boom color scale, animated corridors, and clickable chokepoints), **Lab** (unified searchable builder for all 21 forces, 11 reserves, and 8 chokepoints), and **Sources** (live provenance & methodology).

## Getting Started

```bash
# Install dependencies
npm install

# Refresh live data from World Bank, IMF & UN Comtrade
npm run fetch-data

# Start development server
npm run dev

# Run all 25 unit tests (dataset integrity, simulator & local explainer)
npm test

# Type-check & build production bundle
npm run build
```
