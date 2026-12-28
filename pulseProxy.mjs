// Zero-dependency cached live pulse aggregator for MERIDIAN (/api/pulse).
// Pulls public read-only crowd-probability markets (Polymarket Gamma API)
// and major seismic alerts (USGS GeoJSON) with 15-minute in-memory caching.

import { detectSuggestedShock } from './newsProxy.mjs';

const PULSE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4500;

let pulseCache = null;

const MACRO_GEO_KEYWORDS =
  /\b(recession|fed|rate cut|tariff|china|taiwan|iran|hormuz|israel|russia|ukraine|cuba|oil|crude|gold|inflation|war|strike|ceasefire|nato|sanctions|opec|suez|red sea|nuclear|ai |semiconductor|panama|brics|dollar)\b/i;

const SPORTS_ENTERTAINMENT_NOISE =
  /\b(nba|nfl|mlb|nhl|fifa|super bowl|oscar|grammy|bachelor|ufc|tennis|premier league|champions league|playoffs|mvp|world cup)\b/i;

async function fetchJsonWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'MERIDIAN-World-Economy-Atlas/1.0',
        Accept: 'application/json',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPolymarketSignals() {
  const url =
    'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=65&order=volume24hr&ascending=false';
  const rows = await fetchJsonWithTimeout(url);
  if (!Array.isArray(rows)) return [];

  const markets = [];
  for (const m of rows) {
    const question = String(m?.question || '').trim();
    if (!question || question.length < 10) continue;
    if (SPORTS_ENTERTAINMENT_NOISE.test(question)) continue;
    if (!MACRO_GEO_KEYWORDS.test(question)) continue;

    let yesProb = null;
    try {
      const prices =
        typeof m.outcomePrices === 'string'
          ? JSON.parse(m.outcomePrices)
          : m.outcomePrices;
      if (Array.isArray(prices) && prices.length > 0) {
        const p = Number(prices[0]);
        if (Number.isFinite(p) && p >= 0 && p <= 1) {
          yesProb = Math.round(p * 100);
        }
      }
    } catch {
      yesProb = null;
    }

    if (yesProb === null) continue;
    const slug = m?.events?.[0]?.slug || m?.slug || '';
    const marketUrl = slug
      ? `https://polymarket.com/event/${encodeURIComponent(slug)}`
      : 'https://polymarket.com/';

    const vol24 = Number(m?.volume24hr ?? 0);
    markets.push({
      id: String(m.id ?? slug ?? question.slice(0, 20)),
      question,
      probabilityPct: yesProb,
      volume24hUsd: Number.isFinite(vol24) ? Math.round(vol24) : 0,
      url: marketUrl,
      source: 'Polymarket',
      suggestedShock: detectSuggestedShock(question, null),
    });
  }

  return markets.slice(0, 6);
}

async function fetchUsgsMajorQuakes() {
  const url =
    'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson';
  const data = await fetchJsonWithTimeout(url);
  const feats = Array.isArray(data?.features) ? data.features : [];
  return feats
    .filter((f) => Number(f?.properties?.mag ?? 0) >= 5.3)
    .sort((a, b) => Number(b.properties.mag) - Number(a.properties.mag))
    .slice(0, 3)
    .map((f) => ({
      id: String(f.id),
      magnitude: Number(Number(f.properties.mag).toFixed(1)),
      place: String(f.properties.place || 'Unknown region'),
      timeIso: f.properties.time ? new Date(f.properties.time).toISOString() : null,
      url: String(f.properties.url || 'https://earthquake.usgs.gov/'),
    }));
}

export async function getLivePulse() {
  if (pulseCache && pulseCache.expiresAt > Date.now()) {
    return { ...pulseCache.value, cached: true };
  }

  const [polyRes, usgsRes] = await Promise.allSettled([
    fetchPolymarketSignals(),
    fetchUsgsMajorQuakes(),
  ]);

  const markets = polyRes.status === 'fulfilled' ? polyRes.value : [];
  const quakes = usgsRes.status === 'fulfilled' ? usgsRes.value : [];

  const payload = {
    fetchedAt: new Date().toISOString(),
    cached: false,
    markets,
    quakes,
  };

  pulseCache = { value: payload, expiresAt: Date.now() + PULSE_TTL_MS };
  return payload;
}
