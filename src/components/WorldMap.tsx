import React, { useEffect, useMemo, useRef, useState } from 'react';
import { geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import { scaleLinear, scaleLog } from 'd3-scale';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlasRaw from 'world-atlas/countries-110m.json';
import {
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { COUNTRY_BY_ISO3, COUNTRY_BY_NUMERIC_ID, WORLD_ECONOMY_DATA } from '../data/dataset';
import type {
  CommodityCategory,
  CountryProfile,
  GlobalSimulationResult,
  MapLens,
  MaritimeChokepoint,
  ProbabilisticSimulationResult,
  RiskDisplayMode,
  SimulationConfig,
} from '../types/economy';
import { hasActiveShock } from '../engine/simulator';
import { formatPct, formatUsdCompact, sectorDisplayName, stabilityLabel } from '../utils/format';

interface WorldMapProps {
  lens: MapLens;
  showCorridors: boolean;
  showChokepoints: boolean;
  showResourceHubs: boolean;
  selectedCountryIso3: string | null;
  selectedChokepointId: string | null;
  simulation: GlobalSimulationResult;
  probabilistic: ProbabilisticSimulationResult;
  riskDisplayMode: RiskDisplayMode;
  onChangeRiskDisplayMode: (mode: RiskDisplayMode) => void;
  simConfig: SimulationConfig;
  isPlayingTimeline: boolean;
  onTogglePlayTimeline: () => void;
  onChangeDuration: (months: number) => void;
  onSelectCountry: (iso3: string) => void;
  onSelectChokepoint: (cpId: string) => void;
}

const COMMODITY_COLOR: Record<CommodityCategory, string> = {
  energy: '#e09f3e',
  semiconductors: '#4cc9d6',
  minerals: '#d97248',
  food: '#6bb365',
  fertilizers: '#a9b84a',
  manufacturing: '#7ca3c4',
  pharma: '#5db89c',
};

const SECTOR_COLOR: Record<string, string> = {
  services: '#3d8aa1',
  manufacturing: '#c9932e',
  extractive: '#c45b35',
  agriculture: '#508a4c',
  industrial: '#6e869c',
};

const stabilityColorScale = scaleLinear<string>()
  .domain([25, 45, 60, 74, 88])
  .range(['#b83535', '#d46a38', '#c99830', '#488fa3', '#2a9470'])
  .clamp(true);

const shockColorScale = scaleLinear<string>()
  .domain([-12, -5.5, -1.8, 0, 2.2, 6.5])
  .range(['#b82828', '#d45832', '#c98e2f', '#1c2d3d', '#2f9196', '#24b378'])
  .clamp(true);

const uncertaintySpreadScale = scaleLinear<string>()
  .domain([0.4, 2.0, 4.5, 8.5])
  .range(['#1b3447', '#35748a', '#d49a2a', '#c44b35'])
  .clamp(true);

const gdpColorScale = scaleLog<string>()
  .domain([1e9, 40e9, 300e9, 2.5e12, 30e12])
  .range(['#182736', '#23445e', '#326c8a', '#4fa0a8', '#d9a441'])
  .clamp(true);

const tradeBalanceScale = scaleLinear<string>()
  .domain([-15, -4, 0, 6, 18])
  .range(['#c24c3a', '#ba7e42', '#354b5e', '#3d8f85', '#2a9d73'])
  .clamp(true);

const vulnerabilityScale = scaleLinear<string>()
  .domain([10, 25, 42, 65])
  .range(['#255c58', '#467a7d', '#c98e2f', '#c23f38'])
  .clamp(true);

interface HoverState {
  x: number;
  y: number;
  country?: CountryProfile;
  chokepoint?: MaritimeChokepoint;
  corridorLabel?: string;
  corridorValueB?: number;
  corridorDisruption?: number;
}

const WIDTH = 1040;
const HEIGHT = 540;

export const WorldMap: React.FC<WorldMapProps> = ({
  lens,
  showCorridors,
  showChokepoints,
  showResourceHubs,
  selectedCountryIso3,
  selectedChokepointId,
  simulation,
  probabilistic,
  riskDisplayMode,
  onChangeRiskDisplayMode,
  simConfig,
  isPlayingTimeline,
  onTogglePlayTimeline,
  onChangeDuration,
  onSelectCountry,
  onSelectChokepoint,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gRef = useRef<SVGGElement | null>(null);
  const zoomBehaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const [hover, setHover] = useState<HoverState | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const shockActive = hasActiveShock(simConfig);

  const { features, pathGen, projection, graticulePath } = useMemo(() => {
    const topo = worldAtlasRaw as unknown as Topology<{ countries: GeometryCollection }>;
    const fc = feature(topo, topo.objects.countries);
    // Exclude Antarctica (010) for balanced economic cartography
    const filtered = fc.features.filter((f) => String(f.id).padStart(3, '0') !== '010');
    const proj = geoNaturalEarth1().fitExtent(
      [
        [18, 22],
        [WIDTH - 18, HEIGHT - 22],
      ],
      { type: 'FeatureCollection', features: filtered }
    );
    const pg = geoPath(proj);
    const grat = pg(geoGraticule10()) || '';
    return { features: filtered, pathGen: pg, projection: proj, graticulePath: grat };
  }, []);

  // Pre-compute geographic centroids for countries so corridors align cleanly
  const countryScreenCoords = useMemo(() => {
    const map = new Map<string, [number, number]>();
    for (const c of WORLD_ECONOMY_DATA.countries) {
      const pt = projection(c.coords);
      if (pt) map.set(c.iso3, [pt[0], pt[1]]);
    }
    return map;
  }, [projection]);

  // Attach d3-zoom once
  useEffect(() => {
    if (!svgRef.current || !gRef.current) return;
    const svgSel = select(svgRef.current);
    const gSel = select(gRef.current);

    const zb = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 7])
      .translateExtent([
        [-180, -120],
        [WIDTH + 180, HEIGHT + 120],
      ])
      .on('zoom', (event) => {
        gSel.attr('transform', event.transform.toString());
      });

    zoomBehaviorRef.current = zb;
    svgSel.call(zb);

    return () => {
      svgSel.on('.zoom', null);
    };
  }, []);

  const handleZoomStep = (factor: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    select(svgRef.current).call(zoomBehaviorRef.current.scaleBy, factor);
  };

  const handleZoomReset = () => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    select(svgRef.current).call(zoomBehaviorRef.current.transform, zoomIdentity);
  };

  const getCountryFill = (country: CountryProfile | undefined): string => {
    if (!country) return '#152230';
    const imp = simulation.countryImpacts[country.iso3];
    const cRisk = probabilistic.countryRisk[country.iso3];
    const hasMc = shockActive && probabilistic.iterations > 0 && Boolean(cRisk);

    switch (lens) {
      case 'stability': {
        const score = shockActive && imp ? imp.postShockStability : country.stabilityScore;
        return stabilityColorScale(score);
      }
      case 'shock': {
        if (!shockActive || !imp) return '#1a2b3b';
        if (hasMc && cRisk) {
          if (riskDisplayMode === 'tail_p10') return shockColorScale(cRisk.gdp.p10);
          if (riskDisplayMode === 'uncertainty') return uncertaintySpreadScale(cRisk.gdpSpreadWidth);
          return shockColorScale(cRisk.gdp.p50);
        }
        return shockColorScale(imp.gdpDeltaPct);
      }
      case 'gdp': {
        const gdp = country.metrics.gdpUsd;
        if (!gdp || gdp <= 0) return '#152230';
        return gdpColorScale(gdp);
      }
      case 'industry':
        return SECTOR_COLOR[country.dominantSector] || '#3d8aa1';
      case 'trade': {
        const ca = country.metrics.currentAccountPctGdp;
        if (ca === null) return '#1b2b3a';
        return tradeBalanceScale(ca);
      }
      case 'vulnerability': {
        const vuln =
          (country.metrics.fuelImportsPct ?? 10) * 1.15 +
          (country.metrics.foodImportsPct ?? 9) * 1.2 +
          (country.metrics.resourceRentsPctGdp ?? 2) * 0.65;
        return vulnerabilityScale(vuln);
      }
    }
  };

  // Build quadratic curved trade corridor paths
  const corridorPaths = useMemo(() => {
    return WORLD_ECONOMY_DATA.corridors
      .map((cor) => {
        const p1 = countryScreenCoords.get(cor.fromIso3);
        const p2 = countryScreenCoords.get(cor.toIso3);
        if (!p1 || !p2) return null;
        const dx = p2[0] - p1[0];
        const dy = p2[1] - p1[1];
        const dist = Math.hypot(dx, dy);
        // Curve gently northward / perpendicular to reduce overlap
        const mx = (p1[0] + p2[0]) / 2;
        const my = (p1[1] + p2[1]) / 2;
        const curvature = Math.min(72, dist * 0.22);
        const cx = mx - (dy / Math.max(1, dist)) * curvature * 0.35;
        const cy = my - Math.abs(curvature * 0.65);

        const d = `M ${p1[0].toFixed(1)} ${p1[1].toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
        const disruption = simulation.corridorDisruptionMap[cor.id] ?? 0;
        const involvesSelected =
          selectedCountryIso3 !== null &&
          (cor.fromIso3 === selectedCountryIso3 || cor.toIso3 === selectedCountryIso3);

        return { cor, d, disruption, involvesSelected };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [countryScreenCoords, simulation.corridorDisruptionMap, selectedCountryIso3]);

  // Top resource hub pins (deduplicated by top producer per resource)
  const resourceHubPins = useMemo(() => {
    const pins: {
      id: string;
      iso3: string;
      label: string;
      resourceId: string;
      sharePct: number;
      coords: [number, number];
      category: CommodityCategory;
    }[] = [];
    const seenIso = new Set<string>();
    for (const res of WORLD_ECONOMY_DATA.resources) {
      const top = res.topProducers[0];
      if (!top) continue;
      const pt = countryScreenCoords.get(top.iso3);
      if (!pt) continue;
      // Offset slightly if multiple hubs share an iso3
      const offset = seenIso.has(top.iso3) ? 9 : 0;
      seenIso.add(top.iso3);
      pins.push({
        id: `${res.id}-${top.iso3}`,
        iso3: top.iso3,
        label: `${res.shortName} (${top.sharePct}%)`,
        resourceId: res.id,
        sharePct: top.sharePct,
        coords: [pt[0] + offset, pt[1] - offset * 0.6],
        category: res.category,
      });
    }
    return pins;
  }, [countryScreenCoords]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return WORLD_ECONOMY_DATA.countries
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.iso3.toLowerCase().includes(q) ||
          c.region.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [searchQuery]);

  const currentTimelinePoint = useMemo(() => {
    const pts = simulation.timelineProjection;
    let picked = pts[0];
    for (const pt of pts) {
      if (pt.month <= simConfig.durationMonths) picked = pt;
    }
    return picked;
  }, [simulation.timelineProjection, simConfig.durationMonths]);

  return (
    <div className="map-stage" id="world-map-stage">
      {/* Floating Country Search */}
      <div className="map-search-wrap">
        <div className="map-search-box">
          <Search size={14} color="#657c91" />
          <input
            id="country-search-input"
            className="map-search-input"
            type="text"
            placeholder="Jump to economy (e.g. Taiwan, Germany)..."
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex' }}
              aria-label="Clear search"
            >
              <X size={13} color="#9bb0c2" />
            </button>
          )}
        </div>
        {searchFocused && searchMatches.length > 0 && (
          <div className="search-results-dropdown">
            {searchMatches.map((c) => (
              <button
                key={c.iso3}
                type="button"
                className="search-result-item"
                onMouseDown={() => {
                  onSelectCountry(c.iso3);
                  setSearchQuery('');
                }}
              >
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 500, color: '#eef0ea' }}>{c.name}</div>
                  <div style={{ fontSize: 10.5, color: '#657c91' }}>
                    {c.region} · {sectorDisplayName(c.dominantSector)}
                  </div>
                </div>
                <div className="mono" style={{ fontSize: 11, color: '#9bb0c2' }}>
                  {formatUsdCompact(c.metrics.gdpUsd)}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Floating Shockwave Timeline Bar when Shock or Tech Shift Active */}
      {shockActive && (
        <div
          className="shock-timeline-bar"
          id="shock-timeline-bar"
          style={
            simulation.worldGdpDeltaPct > 0.2
              ? {
                  background: 'rgba(12, 26, 24, 0.94)',
                  borderColor: 'rgba(45, 157, 120, 0.6)',
                }
              : undefined
          }
        >
          <button
            type="button"
            className="timeline-play-btn"
            style={
              simulation.worldGdpDeltaPct > 0.2
                ? {
                    borderColor: 'rgba(45, 157, 120, 0.7)',
                    background: 'rgba(45, 157, 120, 0.2)',
                  }
                : undefined
            }
            onClick={onTogglePlayTimeline}
            aria-label={isPlayingTimeline ? 'Pause timeline' : 'Play shockwave timeline'}
            title={isPlayingTimeline ? 'Pause timeline' : 'Animate 24-month transition'}
          >
            {isPlayingTimeline ? <Pause size={12} /> : <Play size={12} />}
          </button>
          <div className="timeline-phase-info">
            <span
              className="timeline-phase-title"
              style={simulation.worldGdpDeltaPct > 0.2 ? { color: '#9ee8cc' } : undefined}
            >
              Month {simConfig.durationMonths} · {currentTimelinePoint.phaseLabel}
            </span>
            <span className="timeline-phase-sub">
              World GDP {formatPct(simulation.worldGdpDeltaPct, 2, true)} · CPI{' '}
              {formatPct(simulation.globalInflationSpikePct, 2, true)}
              {simulation.countriesBooming > 0
                ? ` · ${simulation.countriesBooming} booming`
                : ` · ${simulation.severedCorridorIds.length} corridors disrupted`}
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={24}
            value={simConfig.durationMonths}
            onChange={(e) => onChangeDuration(Number(e.target.value))}
            style={{ width: 110 }}
            aria-label="Simulation horizon in months"
          />
        </div>
      )}

      {/* Main Vector World Map */}
      <svg
        ref={svgRef}
        className="world-svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Interactive global economy and supply chain map"
      >
        <defs>
          <radialGradient id="oceanGlow" cx="50%" cy="48%" r="58%">
            <stop offset="0%" stopColor="#102131" />
            <stop offset="100%" stopColor="#070f17" />
          </radialGradient>
          <pattern
            id="low-confidence-hatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(238, 240, 234, 0.22)" strokeWidth="1.2" />
          </pattern>
        </defs>

        <g ref={gRef}>
          {/* Ocean Sphere */}
          <path
            d={pathGen({ type: 'Sphere' }) || ''}
            fill="url(#oceanGlow)"
            stroke="#1e3246"
            strokeWidth={0.9}
          />

          {/* Subtle Bathymetric Graticule */}
          <path
            d={graticulePath}
            fill="none"
            stroke="#172838"
            strokeWidth={0.45}
            strokeDasharray="2 3"
          />

          {/* Countries Layer */}
          <g className="countries-layer">
            {features.map((feat) => {
              const numId = String(feat.id).padStart(3, '0');
              const country = COUNTRY_BY_NUMERIC_ID.get(numId);
              const isSelected = Boolean(country && country.iso3 === selectedCountryIso3);
              const d = pathGen(feat) || '';
              if (!d) return null;
              const cRisk = country ? probabilistic.countryRisk[country.iso3] : undefined;
              const showLowConfidenceHatch =
                lens === 'shock' && shockActive && Boolean(cRisk && cRisk.confidence.label === 'Low');

              return (
                <React.Fragment key={numId}>
                  <path
                    d={d}
                    className={`country-path ${isSelected ? 'selected' : ''}`}
                    fill={getCountryFill(country)}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (country) onSelectCountry(country.iso3);
                    }}
                    onMouseMove={(e) => {
                      if (!country) return;
                      setHover({ x: e.clientX, y: e.clientY, country });
                    }}
                    onMouseLeave={() => setHover(null)}
                  />
                  {showLowConfidenceHatch && (
                    <path
                      d={d}
                      fill="url(#low-confidence-hatch)"
                      style={{ pointerEvents: 'none' }}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </g>

          {/* Bilateral Trade & Supply Corridors Layer */}
          {showCorridors && (
            <g className="corridors-layer">
              {corridorPaths.map(({ cor, d, disruption, involvesSelected }) => {
                const isSevered = disruption >= 0.2;
                const baseColor = isSevered ? '#e04545' : COMMODITY_COLOR[cor.category];
                const strokeWidth =
                  (Math.log10(Math.max(5, cor.annualValueBillionUsd)) * 0.85 + 0.55) *
                  (involvesSelected ? 1.5 : 1);
                const opacity = selectedCountryIso3
                  ? involvesSelected
                    ? 0.92
                    : isSevered
                      ? 0.52
                      : 0.12
                  : isSevered
                    ? 0.88
                    : 0.36;

                return (
                  <path
                    key={cor.id}
                    d={d}
                    className={`corridor-arc ${isSevered ? 'severed' : ''}`}
                    stroke={baseColor}
                    strokeWidth={strokeWidth}
                    strokeOpacity={opacity}
                    onMouseMove={(e) =>
                      setHover({
                        x: e.clientX,
                        y: e.clientY,
                        corridorLabel: `${COUNTRY_BY_ISO3.get(cor.fromIso3)?.name ?? cor.fromIso3} → ${COUNTRY_BY_ISO3.get(cor.toIso3)?.name ?? cor.toIso3}: ${cor.label}`,
                        corridorValueB: cor.annualValueBillionUsd,
                        corridorDisruption: disruption,
                      })
                    }
                    onMouseLeave={() => setHover(null)}
                  />
                );
              })}
            </g>
          )}

          {/* Critical Resource Hub Pins Layer */}
          {showResourceHubs && (
            <g className="resource-hubs-layer">
              {resourceHubPins.map((pin) => {
                const defPct = simConfig.resourceShocks[pin.resourceId] ?? 0;
                const fill = defPct > 0 ? '#e04545' : COMMODITY_COLOR[pin.category];
                return (
                  <g
                    key={pin.id}
                    transform={`translate(${pin.coords[0]}, ${pin.coords[1]})`}
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCountry(pin.iso3);
                    }}
                  >
                    <circle r={4.2} fill={fill} fillOpacity={0.9} stroke="#081018" strokeWidth={1.1} />
                    <text
                      x={6.5}
                      y={3}
                      fill="#dbe4ec"
                      fontSize={7.8}
                      fontFamily="IBM Plex Mono, monospace"
                      style={{ textShadow: '0 1px 3px #050a10', pointerEvents: 'none' }}
                    >
                      {pin.label}
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          {/* Animated Contagion Ripple Waves (Wave 1 Epicenters -> Outward Spillover) */}
          {shockActive && (
            <g className="ripple-contagion-layer" style={{ pointerEvents: 'none' }}>
              {(() => {
                const epicenters: { id: string; pt: [number, number]; tone: 'shock' | 'boom' }[] = [];
                const seen = new Set<string>();

                // 1. Shocked chokepoints
                for (const cp of WORLD_ECONOMY_DATA.chokepoints) {
                  if ((simConfig.chokepointShocks[cp.id] ?? 0) >= 20) {
                    const pt = projection(cp.coords);
                    if (pt && !seen.has(`cp:${cp.id}`)) {
                      seen.add(`cp:${cp.id}`);
                      epicenters.push({ id: `cp:${cp.id}`, pt: [pt[0], pt[1]], tone: 'shock' });
                    }
                  }
                }

                // 2. Directly shocked countries
                for (const cs of simConfig.countryShocks) {
                  if (cs.severity >= 20) {
                    const pt = countryScreenCoords.get(cs.iso3);
                    if (pt && !seen.has(`cty:${cs.iso3}`)) {
                      seen.add(`cty:${cs.iso3}`);
                      epicenters.push({ id: `cty:${cs.iso3}`, pt, tone: 'shock' });
                    }
                  }
                }

                // 3. Targeted custom-event countries
                for (const ev of simConfig.customEvents ?? []) {
                  for (const iso of ev.targetIso3 ?? []) {
                    const pt = countryScreenCoords.get(iso);
                    if (pt && !seen.has(`cty:${iso}`) && epicenters.length < 6) {
                      seen.add(`cty:${iso}`);
                      epicenters.push({
                        id: `ce:${ev.id}:${iso}`,
                        pt,
                        tone: ev.polarity === 'boom' ? 'boom' : 'shock',
                      });
                    }
                  }
                }

                // 4. Fallback to top 2 booming or hardest-hit major economies for global macro shifts
                if (epicenters.length < 2) {
                  const pool =
                    simulation.worldGdpDeltaPct > 0.25
                      ? simulation.topGainingCountries.slice(0, 3)
                      : simulation.mostAffectedCountries.slice(0, 3);
                  for (const item of pool) {
                    const pt = countryScreenCoords.get(item.iso3);
                    if (pt && !seen.has(`cty:${item.iso3}`) && epicenters.length < 4) {
                      seen.add(`cty:${item.iso3}`);
                      epicenters.push({
                        id: `top:${item.iso3}`,
                        pt,
                        tone: item.gdpDeltaPct >= 0 ? 'boom' : 'shock',
                      });
                    }
                  }
                }

                return epicenters.slice(0, 6).map((ep) => {
                  const stroke = ep.tone === 'boom' ? '#38c48d' : '#e0524c';
                  return (
                    <g key={ep.id} transform={`translate(${ep.pt[0].toFixed(1)}, ${ep.pt[1].toFixed(1)})`}>
                      <circle className="ripple-wave ripple-wave-1" r={8} fill="none" stroke={stroke} strokeWidth={1.3} />
                      <circle className="ripple-wave ripple-wave-2" r={8} fill="none" stroke={stroke} strokeWidth={1.0} />
                      <circle className="ripple-wave ripple-wave-3" r={8} fill="none" stroke={stroke} strokeWidth={0.8} />
                    </g>
                  );
                });
              })()}
            </g>
          )}

          {/* Maritime Chokepoints Layer */}
          {showChokepoints && (
            <g className="chokepoints-layer">
              {WORLD_ECONOMY_DATA.chokepoints.map((cp) => {
                const pt = projection(cp.coords);
                if (!pt) return null;
                const sev = simConfig.chokepointShocks[cp.id] ?? 0;
                const isDisrupted = sev > 0;
                const isSelected = selectedChokepointId === cp.id;
                const markerColor = isDisrupted ? '#e34444' : '#e0a943';

                return (
                  <g
                    key={cp.id}
                    className="chokepoint-marker"
                    transform={`translate(${pt[0]}, ${pt[1]})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectChokepoint(cp.id);
                    }}
                    onMouseMove={(e) => setHover({ x: e.clientX, y: e.clientY, chokepoint: cp })}
                    onMouseLeave={() => setHover(null)}
                  >
                    {isDisrupted && (
                      <circle
                        className="chokepoint-pulse"
                        r={7}
                        fill="none"
                        stroke="#e34444"
                        strokeWidth={1.6}
                      />
                    )}
                    <rect
                      x={-4.8}
                      y={-4.8}
                      width={9.6}
                      height={9.6}
                      transform="rotate(45)"
                      fill={markerColor}
                      stroke={isSelected ? '#ffffff' : '#081018'}
                      strokeWidth={isSelected ? 1.8 : 1.2}
                    />
                    <text
                      x={
                        cp.id === 'hormuz' || cp.id === 'florida_caribbean'
                          ? 10
                          : cp.id === 'suez'
                            ? -10
                            : 0
                      }
                      y={cp.id === 'hormuz' || cp.id === 'panama' ? 14 : -9}
                      textAnchor={
                        cp.id === 'hormuz' || cp.id === 'florida_caribbean'
                          ? 'start'
                          : cp.id === 'suez'
                            ? 'end'
                            : 'middle'
                      }
                      fill={isDisrupted ? '#f7b2ab' : '#e8dcc2'}
                      fontSize={8.2}
                      fontWeight={600}
                      fontFamily="IBM Plex Sans, sans-serif"
                      style={{ textShadow: '0 1px 4px #04090f', pointerEvents: 'none' }}
                    >
                      {cp.shortName}
                      {isDisrupted ? ` (-${sev}%)` : ''}
                    </text>
                  </g>
                );
              })}
            </g>
          )}
        </g>
      </svg>

      {/* Dynamic Cartographic Legend */}
      <div className="map-legend" id="map-legend">
        {lens === 'stability' && (
          <>
            <div className="legend-title">
              {shockActive ? 'Post-Shock Economic Stability (0–100)' : 'Economic Stability Index (0–100)'}
            </div>
            <div
              className="legend-gradient-bar"
              style={{
                background: 'linear-gradient(90deg, #b83535 0%, #d46a38 28%, #c99830 52%, #488fa3 76%, #2a9470 100%)',
              }}
            />
            <div className="legend-ticks">
              <span>25 Critical</span>
              <span>55 Guarded</span>
              <span>85 Resilient</span>
            </div>
          </>
        )}

        {lens === 'shock' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <div className="legend-title" style={{ marginBottom: 0 }}>
                {riskDisplayMode === 'uncertainty'
                  ? 'Monte Carlo Uncertainty Spread (P90 − P10)'
                  : riskDisplayMode === 'tail_p10'
                    ? 'Worst-10% Tail Δ GDP (P10 Downside)'
                    : 'Median Annualized Δ GDP (P50)'}
              </div>
            </div>
            {shockActive && probabilistic.iterations > 0 && (
              <div className="map-risk-mode-bar" role="group" aria-label="Map probabilistic statistic">
                {(
                  [
                    ['median', 'Median P50'],
                    ['tail_p10', 'Tail Risk P10'],
                    ['uncertainty', 'Uncertainty'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    id={`map-risk-mode-${mode}`}
                    type="button"
                    className={`map-risk-mode-btn ${riskDisplayMode === mode ? 'active' : ''}`}
                    onClick={() => onChangeRiskDisplayMode(mode)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div
              className="legend-gradient-bar"
              style={{
                background:
                  riskDisplayMode === 'uncertainty'
                    ? 'linear-gradient(90deg, #1b3447 0%, #35748a 34%, #d49a2a 68%, #c44b35 100%)'
                    : 'linear-gradient(90deg, #b82828 0%, #d45832 25%, #1c2d3d 52%, #2f9196 76%, #24b378 100%)',
              }}
            />
            <div className="legend-ticks">
              {riskDisplayMode === 'uncertainty' ? (
                <>
                  <span>&lt;0.5pp Tight</span>
                  <span>3pp Moderate</span>
                  <span>8pp+ Wide</span>
                </>
              ) : (
                <>
                  <span>-12% Contraction</span>
                  <span>0% Base</span>
                  <span>+6%+ Boom</span>
                </>
              )}
            </div>
            {shockActive && (
              <div className="legend-hatch-note">
                <span className="legend-hatch-swatch" />
                <span>Hatched = Low WB/IMF data confidence</span>
              </div>
            )}
          </>
        )}

        {lens === 'gdp' && (
          <>
            <div className="legend-title">Nominal GDP Scale (World Bank / IMF USD)</div>
            <div
              className="legend-gradient-bar"
              style={{
                background: 'linear-gradient(90deg, #182736 0%, #23445e 30%, #326c8a 58%, #4fa0a8 82%, #d9a441 100%)',
              }}
            />
            <div className="legend-ticks">
              <span>$1B</span>
              <span>$300B</span>
              <span>$30T+</span>
            </div>
          </>
        )}

        {lens === 'industry' && (
          <>
            <div className="legend-title">Dominant Economic Backbone</div>
            <div className="legend-swatches">
              {[
                ['services', 'Services'],
                ['manufacturing', 'Manufacturing'],
                ['extractive', 'Oil / Minerals'],
                ['industrial', 'Heavy Industry'],
                ['agriculture', 'Agriculture'],
              ].map(([key, label]) => (
                <span key={key} className="legend-swatch-item">
                  <span className="swatch-dot" style={{ background: SECTOR_COLOR[key] }} />
                  {label}
                </span>
              ))}
            </div>
          </>
        )}

        {lens === 'trade' && (
          <>
            <div className="legend-title">Current Account Balance (% of GDP)</div>
            <div
              className="legend-gradient-bar"
              style={{
                background: 'linear-gradient(90deg, #c24c3a 0%, #ba7e42 28%, #354b5e 50%, #3d8f85 75%, #2a9d73 100%)',
              }}
            />
            <div className="legend-ticks">
              <span>-15% Deficit</span>
              <span>0%</span>
              <span>+18% Surplus</span>
            </div>
          </>
        )}

        {lens === 'vulnerability' && (
          <>
            <div className="legend-title">Essential Fuel, Food &amp; Resource Vulnerability</div>
            <div
              className="legend-gradient-bar"
              style={{
                background: 'linear-gradient(90deg, #255c58 0%, #467a7d 35%, #c98e2f 70%, #c23f38 100%)',
              }}
            />
            <div className="legend-ticks">
              <span>Low Exposure</span>
              <span>Moderate</span>
              <span>Acute Import Risk</span>
            </div>
          </>
        )}
      </div>

      {/* Zoom Controls */}
      <div className="map-zoom-controls">
        <button type="button" className="zoom-btn" onClick={() => handleZoomStep(1.45)} aria-label="Zoom in">
          <Plus size={15} />
        </button>
        <button type="button" className="zoom-btn" onClick={() => handleZoomStep(0.7)} aria-label="Zoom out">
          <Minus size={15} />
        </button>
        <button type="button" className="zoom-btn" onClick={handleZoomReset} aria-label="Reset map view">
          <RotateCcw size={14} />
        </button>
      </div>

      {/* Floating Tooltip */}
      {hover && (
        <div
          className="map-tooltip"
          style={{
            left: Math.min(window.innerWidth - 274, hover.x + 16),
            top: Math.min(window.innerHeight - 170, hover.y + 16),
          }}
        >
          {hover.country && (() => {
            const c = hover.country;
            const imp = simulation.countryImpacts[c.iso3];
            const cRisk = probabilistic.countryRisk[c.iso3];
            const hasMc = shockActive && probabilistic.iterations > 0 && Boolean(cRisk);
            const score = shockActive && imp ? imp.postShockStability : c.stabilityScore;
            const tier = stabilityLabel(score);
            return (
              <>
                <div className="tooltip-header">
                  <span className="tooltip-name">{c.name}</span>
                  <span
                    className="mono"
                    style={{
                      fontSize: 11,
                      color:
                        tier.tier === 'high'
                          ? '#2d9d78'
                          : tier.tier === 'moderate'
                            ? '#4c9cb2'
                            : tier.tier === 'guarded'
                              ? '#d49a2a'
                              : '#cf3f3f',
                    }}
                  >
                    {score}/100 {tier.label}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: '#9bb0c2', display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                  <span>
                    {sectorDisplayName(c.dominantSector)} · {c.region}
                  </span>
                  {cRisk && (
                    <span
                      className="mono"
                      style={{
                        fontSize: 9.5,
                        color:
                          cRisk.confidence.label === 'High'
                            ? '#4cc9b0'
                            : cRisk.confidence.label === 'Moderate'
                              ? '#e0a943'
                              : '#d86b38',
                      }}
                    >
                      {cRisk.confidence.score}% data
                    </span>
                  )}
                </div>
                <div className="tooltip-grid">
                  <div>
                    <div className="tooltip-kv-label">GDP ({c.metrics.gdpYear ?? 'Latest'})</div>
                    <div className="tooltip-kv-val">{formatUsdCompact(c.metrics.gdpUsd)}</div>
                  </div>
                  <div>
                    <div className="tooltip-kv-label">
                      {hasMc ? 'Δ GDP (P10..P90)' : shockActive ? 'Simulated Δ GDP' : 'Real Growth'}
                    </div>
                    <div
                      className="tooltip-kv-val"
                      style={{
                        fontSize: hasMc ? 10.8 : 12,
                        color:
                          shockActive && imp
                            ? imp.gdpDeltaPct <= -0.8
                              ? '#e0524c'
                              : imp.gdpDeltaPct >= 0.8
                                ? '#38c48d'
                                : undefined
                            : undefined,
                      }}
                    >
                      {hasMc && cRisk
                        ? `${formatPct(cRisk.gdp.p10, 1, true)} to ${formatPct(cRisk.gdp.p90, 1, true)}`
                        : shockActive && imp
                          ? formatPct(imp.gdpDeltaPct, 2, true)
                          : formatPct(c.metrics.gdpGrowthPct, 1, true)}
                    </div>
                  </div>
                  <div>
                    <div className="tooltip-kv-label">Inflation (CPI)</div>
                    <div className="tooltip-kv-val">
                      {formatPct(c.metrics.inflationPct, 1)}
                      {shockActive && imp && Math.abs(imp.inflationDeltaPct) > 0.2 ? (
                        <span
                          style={{
                            color: imp.inflationDeltaPct > 0 ? '#e0893e' : '#4cc9b0',
                            marginLeft: 4,
                          }}
                        >
                          ({imp.inflationDeltaPct > 0 ? '+' : ''}
                          {imp.inflationDeltaPct.toFixed(1)})
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div>
                    <div className="tooltip-kv-label">
                      {hasMc ? 'Severe Stress Odds' : 'Top Export'}
                    </div>
                    <div
                      className="tooltip-kv-val"
                      style={
                        hasMc && cRisk
                          ? { color: cRisk.probSevereStress >= 40 ? '#e0524c' : cRisk.probSevereStress >= 15 ? '#e0a943' : '#38c48d' }
                          : { fontSize: 10.5, fontFamily: 'IBM Plex Sans' }
                      }
                    >
                      {hasMc && cRisk
                        ? `${cRisk.probSevereStress}% (CVaR ${formatPct(cRisk.gdp.cvar10, 1, true)})`
                        : c.keyExportsSummary[0] ?? 'Diversified'}
                    </div>
                  </div>
                </div>
              </>
            );
          })()}

          {hover.chokepoint && (
            <>
              <div className="tooltip-header">
                <span className="tooltip-name">{hover.chokepoint.name}</span>
              </div>
              <div style={{ fontSize: 11, color: '#9bb0c2', marginBottom: 6 }}>
                Maritime Chokepoint · Click to inspect or disrupt
              </div>
              <div className="tooltip-grid">
                <div>
                  <div className="tooltip-kv-label">Global Trade</div>
                  <div className="tooltip-kv-val">{hover.chokepoint.globalTradeSharePct}%</div>
                </div>
                <div>
                  <div className="tooltip-kv-label">Global Oil / LNG</div>
                  <div className="tooltip-kv-val">
                    {hover.chokepoint.globalOilSharePct}% / {hover.chokepoint.globalLngSharePct}%
                  </div>
                </div>
              </div>
            </>
          )}

          {hover.corridorLabel && (
            <>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#eef0ea', marginBottom: 4 }}>
                {hover.corridorLabel}
              </div>
              <div className="mono" style={{ fontSize: 11.5, color: '#9bb0c2' }}>
                Est. Annual Flow: ${hover.corridorValueB}B
                {hover.corridorDisruption && hover.corridorDisruption > 0 ? (
                  <span style={{ color: '#e0524c', marginLeft: 8 }}>
                    · {Math.round(hover.corridorDisruption * 100)}% Disrupted
                  </span>
                ) : null}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
