import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { scaleLinear } from 'd3-scale';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldAtlasRaw from 'world-atlas/countries-110m.json';
import { COUNTRY_BY_ISO3, COUNTRY_BY_NUMERIC_ID } from '../data/dataset';
import { compareToHistoricalBenchmark } from '../data/reference/historicalBenchmarks';
import type { GlobalSimulationResult } from '../types/economy';
import { formatBillionsUsd, formatPct } from './format';

const CARD_W = 1200;
const CARD_H = 630;

const cardShockScale = scaleLinear<string>()
  .domain([-12, -5.5, -1.8, 0, 2.2, 6.5])
  .range(['#b82828', '#d45832', '#c98e2f', '#1c2d3d', '#2f9196', '#24b378'])
  .clamp(true);

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Generates and downloads a crisp 1200x630 Economist-style editorial PNG summary card
 * of the active simulation for sharing on social media, Reddit, X, or newsletters.
 */
export function downloadSimulationSummaryCard(params: {
  title: string;
  driverLabels: string[];
  simulation: GlobalSimulationResult;
  durationMonths: number;
}): void {
  const { title, driverLabels, simulation, durationMonths } = params;
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isPositive = simulation.worldGdpDeltaPct > 0.1;
  const bench = compareToHistoricalBenchmark(
    simulation.worldGdpDeltaPct,
    simulation.globalInflationSpikePct
  );

  // Background gradient (Precision Maritime Cartography navy)
  const bg = ctx.createRadialGradient(540, 280, 40, 600, 315, 760);
  bg.addColorStop(0, '#122436');
  bg.addColorStop(1, '#081018');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Top accent hairline
  ctx.fillStyle = isPositive ? '#2d9d78' : '#e0a943';
  ctx.fillRect(0, 0, CARD_W, 4);

  // Header brand & scenario title
  ctx.fillStyle = '#9bb0c2';
  ctx.font = '600 13px "IBM Plex Mono", monospace';
  ctx.fillText('MERIDIAN  ·  WORLD ECONOMY SIMULATOR', 42, 42);

  ctx.fillStyle = '#657c91';
  ctx.font = '500 13px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`HORIZON: ${durationMonths} MONTHS  ·  214 ECONOMIES`, CARD_W - 42, 42);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#eef0ea';
  ctx.font = '600 32px Georgia, serif';
  const safeTitle = title.length > 52 ? `${title.slice(0, 49)}…` : title;
  ctx.fillText(safeTitle, 42, 84);

  // Active drivers subtitle
  const driversStr =
    driverLabels.length > 0
      ? driverLabels.slice(0, 4).join('  ·  ')
      : 'Custom Global Supply-Chain & Macro Stress Test';
  ctx.fillStyle = '#9bb0c2';
  ctx.font = '400 14px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(driversStr.slice(0, 96), 42, 110);

  // Left panel: Real Natural Earth choropleth world map
  const mapX = 42;
  const mapY = 132;
  const mapW = 700;
  const mapH = 356;

  roundRect(ctx, mapX, mapY, mapW, mapH, 12);
  ctx.fillStyle = '#0a1520';
  ctx.fill();
  ctx.strokeStyle = '#1f3142';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const topo = worldAtlasRaw as unknown as Topology<{ countries: GeometryCollection }>;
  const fc = feature(topo, topo.objects.countries);
  const countries = fc.features.filter((f) => String(f.id).padStart(3, '0') !== '010');

  const proj = geoNaturalEarth1().fitExtent(
    [
      [mapX + 14, mapY + 14],
      [mapX + mapW - 14, mapY + mapH - 28],
    ],
    { type: 'FeatureCollection', features: countries }
  );
  const pathGen = geoPath(proj, ctx);

  for (const f of countries) {
    const numId = String(f.id).padStart(3, '0');
    const c = COUNTRY_BY_NUMERIC_ID.get(numId);
    const imp = c ? simulation.countryImpacts[c.iso3] : undefined;
    ctx.beginPath();
    pathGen(f);
    ctx.fillStyle = imp ? cardShockScale(imp.gdpDeltaPct) : '#182838';
    ctx.fill();
    ctx.strokeStyle = '#0b1621';
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }

  // Mini map legend bar
  const legY = mapY + mapH - 18;
  const grad = ctx.createLinearGradient(mapX + 180, 0, mapX + 520, 0);
  grad.addColorStop(0, '#b82828');
  grad.addColorStop(0.32, '#c98e2f');
  grad.addColorStop(0.5, '#1c2d3d');
  grad.addColorStop(0.75, '#2f9196');
  grad.addColorStop(1, '#24b378');
  ctx.fillStyle = '#657c91';
  ctx.font = '500 11px "IBM Plex Mono", monospace';
  ctx.fillText('CONTRACTION', mapX + 86, legY + 4);
  ctx.fillStyle = grad;
  roundRect(ctx, mapX + 180, legY - 4, 340, 8, 4);
  ctx.fill();
  ctx.fillStyle = '#657c91';
  ctx.fillText('BOOM', mapX + 530, legY + 4);

  // Bottom-left: Historical Yardstick strip
  roundRect(ctx, mapX, 504, mapW, 66, 10);
  ctx.fillStyle = '#101d2a';
  ctx.fill();
  ctx.strokeStyle = '#1f3142';
  ctx.stroke();

  ctx.fillStyle = '#e0a943';
  ctx.font = '600 11px "IBM Plex Mono", monospace';
  ctx.fillText(`HISTORICAL YARDSTICK  ·  ${bench.gdpRatioText.toUpperCase()}`, mapX + 16, 526);
  ctx.fillStyle = '#cbd6e0';
  ctx.font = '400 13px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(bench.summary.slice(0, 96), mapX + 16, 550);

  // Right column: 2x2 KPI Grid + Winners / Hardest Hit
  const rx = 764;
  const rw = 394;

  const kpis = [
    {
      label: isPositive ? 'NET WORLD GAIN' : 'WORLD GDP SHIFT',
      val: formatPct(simulation.worldGdpDeltaPct, 2, true),
      sub: `${isPositive ? '+' : '-'}${formatBillionsUsd(Math.abs(simulation.worldGdpLossBillionUsd))}/yr`,
      color: isPositive ? '#38c48d' : '#e0524c',
    },
    {
      label: 'GLOBAL INFLATION',
      val: `${simulation.globalInflationSpikePct > 0 ? '+' : ''}${simulation.globalInflationSpikePct.toFixed(2)} pp`,
      sub: 'CPI shift vs. baseline',
      color:
        simulation.globalInflationSpikePct > 0.2
          ? '#e0a943'
          : simulation.globalInflationSpikePct < -0.2
            ? '#4cc9b0'
            : '#eef0ea',
    },
    {
      label: 'ECONOMIES SHIFTING',
      val: `${simulation.countriesBooming} boom · ${simulation.countriesInSevereStress} hit`,
      sub: 'Severe stress vs. booming',
      color: '#eef0ea',
    },
    {
      label: 'TRADE AT RISK',
      val: `$${simulation.globalTradeAtRiskBillionUsd}B/yr`,
      sub: `${simulation.severedCorridorIds.length} corridors disrupted`,
      color: simulation.globalTradeAtRiskBillionUsd > 0 ? '#e0a943' : '#9bb0c2',
    },
  ];

  const cardW = (rw - 12) / 2;
  const cardH = 82;
  kpis.forEach((k, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = rx + col * (cardW + 12);
    const y = mapY + row * (cardH + 12);
    roundRect(ctx, x, y, cardW, cardH, 8);
    ctx.fillStyle = '#0e1a26';
    ctx.fill();
    ctx.strokeStyle = '#1f3142';
    ctx.stroke();

    ctx.fillStyle = '#657c91';
    ctx.font = '600 10.5px "IBM Plex Mono", monospace';
    ctx.fillText(k.label, x + 13, y + 22);

    ctx.fillStyle = k.color;
    ctx.font = '600 20px "IBM Plex Mono", monospace';
    ctx.fillText(k.val, x + 13, y + 50);

    ctx.fillStyle = '#7c93a8';
    ctx.font = '400 11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(k.sub, x + 13, y + 69);
  });

  // Top Winners & Hardest Hit boxes
  const listY = mapY + 190;
  const listH = 248;
  roundRect(ctx, rx, listY, rw, listH, 10);
  ctx.fillStyle = '#0e1a26';
  ctx.fill();
  ctx.strokeStyle = '#1f3142';
  ctx.stroke();

  let cursorY = listY + 24;
  ctx.fillStyle = '#45b88f';
  ctx.font = '600 11px "IBM Plex Mono", monospace';
  ctx.fillText('BIGGEST WINNERS', rx + 16, cursorY);
  cursorY += 22;

  const winners = simulation.topGainingCountries.slice(0, 3);
  if (winners.length === 0) {
    ctx.fillStyle = '#657c91';
    ctx.font = '400 12.5px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('No major net gainers under this shock', rx + 16, cursorY);
    cursorY += 24;
  } else {
    for (const w of winners) {
      const name = COUNTRY_BY_ISO3.get(w.iso3)?.name ?? w.iso3;
      ctx.fillStyle = '#eef0ea';
      ctx.font = '500 13.5px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(name.slice(0, 26), rx + 16, cursorY);
      ctx.fillStyle = '#38c48d';
      ctx.font = '600 13px "IBM Plex Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(formatPct(w.gdpDeltaPct, 1, true), rx + rw - 16, cursorY);
      ctx.textAlign = 'left';
      cursorY += 24;
    }
  }

  cursorY += 12;
  ctx.fillStyle = '#e07a52';
  ctx.font = '600 11px "IBM Plex Mono", monospace';
  ctx.fillText('HARDEST HIT / STRANDED', rx + 16, cursorY);
  cursorY += 22;

  const losers = simulation.mostAffectedCountries.slice(0, 3);
  if (losers.length === 0) {
    ctx.fillStyle = '#657c91';
    ctx.font = '400 12.5px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('No major contractions under this scenario', rx + 16, cursorY);
  } else {
    for (const l of losers) {
      const name = COUNTRY_BY_ISO3.get(l.iso3)?.name ?? l.iso3;
      ctx.fillStyle = '#eef0ea';
      ctx.font = '500 13.5px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(name.slice(0, 26), rx + 16, cursorY);
      ctx.fillStyle = '#e0524c';
      ctx.font = '600 13px "IBM Plex Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(formatPct(l.gdpDeltaPct, 1, true), rx + rw - 16, cursorY);
      ctx.textAlign = 'left';
      cursorY += 24;
    }
  }

  // Footer
  ctx.fillStyle = '#566d82';
  ctx.font = '400 11.5px "IBM Plex Mono", monospace';
  ctx.fillText(
    'Data: World Bank Open Data · IMF WEO · UN Comtrade · Generated by MERIDIAN Atlas',
    42,
    CARD_H - 22
  );

  // Trigger download
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 42) || 'meridian-simulation';
  const a = document.createElement('a');
  a.download = `${slug}-card.png`;
  a.href = canvas.toDataURL('image/png');
  a.click();
}
