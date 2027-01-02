// Zero-dependency cached live market & commodity proxy for MERIDIAN (/api/markets).
// Pulls public Yahoo Finance v8 1-year daily spark/chart series + v1 ticker metadata
// with 10-minute caching, 3M/1Y realized volatility, and empirical 1Y betas & correlations
// against S&P 500 (^GSPC), Crude Oil (CL=F), Gold (GC=F), 10Y Yield (^TNX), and DXY.

const BENCHMARK_TTL_MS = 10 * 60 * 1000;
const SYMBOL_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6500;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36';
const YAHOO_HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];

export const BENCHMARK_ASSETS = [
  // Global Equities
  {
    symbol: '^GSPC',
    name: 'S&P 500 Index',
    shortName: 'S&P 500',
    assetClass: 'equity',
    unit: 'pts',
    currency: 'USD',
    sector: 'Broad Equity',
    industry: 'US Large Cap',
    fallbackPrice: 6050,
    fallbackVolPct: 14.5,
  },
  {
    symbol: '^IXIC',
    name: 'Nasdaq Composite',
    shortName: 'Nasdaq',
    assetClass: 'equity',
    unit: 'pts',
    currency: 'USD',
    sector: 'Technology',
    industry: 'US Growth & Tech',
    fallbackPrice: 19800,
    fallbackVolPct: 19.5,
  },
  {
    symbol: 'EFA',
    name: 'MSCI EAFE (Developed Ex-US)',
    shortName: 'Dev. Ex-US',
    assetClass: 'equity',
    unit: 'USD',
    currency: 'USD',
    sector: 'International Equity',
    industry: 'Europe & Japan Large Cap',
    fallbackPrice: 82,
    fallbackVolPct: 15.0,
  },
  {
    symbol: 'EEM',
    name: 'MSCI Emerging Markets ETF',
    shortName: 'Emerging Mkts',
    assetClass: 'equity',
    unit: 'USD',
    currency: 'USD',
    sector: 'International Equity',
    industry: 'Emerging Markets',
    fallbackPrice: 44,
    fallbackVolPct: 18.0,
  },

  // Sector & Theme ETFs
  {
    symbol: 'SOXX',
    name: 'iShares Semiconductor ETF',
    shortName: 'Semiconductors',
    assetClass: 'sector',
    unit: 'USD',
    currency: 'USD',
    sector: 'Technology',
    industry: 'Semiconductors',
    fallbackPrice: 225,
    fallbackVolPct: 30.0,
  },
  {
    symbol: 'XLE',
    name: 'Energy Select Sector SPDR',
    shortName: 'Energy Equities',
    assetClass: 'sector',
    unit: 'USD',
    currency: 'USD',
    sector: 'Energy',
    industry: 'Oil & Gas Integrated',
    fallbackPrice: 92,
    fallbackVolPct: 22.0,
  },
  {
    symbol: 'ITA',
    name: 'iShares US Aerospace & Defense',
    shortName: 'Defense',
    assetClass: 'sector',
    unit: 'USD',
    currency: 'USD',
    sector: 'Industrials',
    industry: 'Aerospace & Defense',
    fallbackPrice: 155,
    fallbackVolPct: 17.5,
  },
  {
    symbol: 'XLI',
    name: 'Industrial Select Sector SPDR',
    shortName: 'Industrials',
    assetClass: 'sector',
    unit: 'USD',
    currency: 'USD',
    sector: 'Industrials',
    industry: 'Manufacturing & Logistics',
    fallbackPrice: 138,
    fallbackVolPct: 16.0,
  },
  {
    symbol: 'URA',
    name: 'Global X Uranium & Nuclear ETF',
    shortName: 'Uranium / SMR',
    assetClass: 'sector',
    unit: 'USD',
    currency: 'USD',
    sector: 'Energy',
    industry: 'Uranium & Nuclear',
    fallbackPrice: 30,
    fallbackVolPct: 36.0,
  },
  {
    symbol: 'XLV',
    name: 'Health Care Select Sector SPDR',
    shortName: 'Healthcare / Bio',
    assetClass: 'sector',
    unit: 'USD',
    currency: 'USD',
    sector: 'Healthcare',
    industry: 'Biotech & Pharma',
    fallbackPrice: 146,
    fallbackVolPct: 13.5,
  },

  // Commodities
  {
    symbol: 'CL=F',
    name: 'WTI Crude Oil Futures',
    shortName: 'WTI Crude',
    assetClass: 'commodity',
    unit: '$/bbl',
    currency: 'USD',
    sector: 'Commodities',
    industry: 'Crude Oil',
    fallbackPrice: 76,
    fallbackVolPct: 31.0,
  },
  {
    symbol: 'NG=F',
    name: 'Henry Hub Natural Gas',
    shortName: 'Natural Gas',
    assetClass: 'commodity',
    unit: '$/MMBtu',
    currency: 'USD',
    sector: 'Commodities',
    industry: 'Natural Gas / LNG',
    fallbackPrice: 3.4,
    fallbackVolPct: 52.0,
  },
  {
    symbol: 'GC=F',
    name: 'Gold Futures (COMEX)',
    shortName: 'Gold',
    assetClass: 'commodity',
    unit: '$/oz',
    currency: 'USD',
    sector: 'Commodities',
    industry: 'Precious Metals',
    fallbackPrice: 2850,
    fallbackVolPct: 15.5,
  },
  {
    symbol: 'HG=F',
    name: 'Copper Futures (COMEX)',
    shortName: 'Copper',
    assetClass: 'commodity',
    unit: '$/lb',
    currency: 'USD',
    sector: 'Commodities',
    industry: 'Industrial Metals',
    fallbackPrice: 4.5,
    fallbackVolPct: 24.0,
  },
  {
    symbol: 'ZW=F',
    name: 'Chicago Wheat Futures',
    shortName: 'Wheat',
    assetClass: 'commodity',
    unit: '¢/bu',
    currency: 'USD',
    sector: 'Commodities',
    industry: 'Grains & Agriculture',
    fallbackPrice: 560,
    fallbackVolPct: 28.0,
  },

  // Rates, FX & Digital Assets
  {
    symbol: '^TNX',
    name: 'US 10-Year Treasury Yield',
    shortName: 'US 10Y Yield',
    assetClass: 'rates_fx',
    unit: '%',
    currency: 'USD',
    sector: 'Rates',
    industry: 'Sovereign Yield',
    fallbackPrice: 4.5,
    fallbackVolPct: 16.0,
    isYield: true,
  },
  {
    symbol: 'DX-Y.NYB',
    name: 'US Dollar Index (DXY)',
    shortName: 'US Dollar (DXY)',
    assetClass: 'rates_fx',
    unit: 'idx',
    currency: 'USD',
    sector: 'FX',
    industry: 'Reserve Currency',
    fallbackPrice: 105,
    fallbackVolPct: 7.5,
  },
  {
    symbol: 'BTC-USD',
    name: 'Bitcoin (Spot USD)',
    shortName: 'Bitcoin',
    assetClass: 'rates_fx',
    unit: 'USD',
    currency: 'USD',
    sector: 'Digital Assets',
    industry: 'Cryptocurrency',
    fallbackPrice: 75000,
    fallbackVolPct: 54.0,
  },
];

let benchmarkCache = null;
let anchorReturnMaps = new Map(); // symbol -> Map('YYYY-MM-DD', dailyReturn)
const symbolCache = new Map();

async function fetchYahooJson(pathAndQuery) {
  let lastError = null;
  for (const host of YAHOO_HOSTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(`${host}${pathAndQuery}`, {
        signal: controller.signal,
        headers: {
          'User-Agent': UA,
          Accept: 'application/json',
        },
      });
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status} (${host})`);
        continue;
      }
      return await res.json();
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error('Yahoo Finance fetch failed');
}

function roundPrice(val) {
  if (val >= 100) return Number(val.toFixed(2));
  if (val >= 10) return Number(val.toFixed(2));
  return Number(val.toFixed(3));
}

function computeAnnualizedVolPct(closes, fallbackVolPct) {
  if (!Array.isArray(closes) || closes.length < 8) return fallbackVolPct;
  const returns = [];
  for (let i = 1; i < closes.length; i++) {
    const prev = closes[i - 1];
    const curr = closes[i];
    if (prev > 0 && curr > 0) {
      returns.push(Math.log(curr / prev));
    }
  }
  if (returns.length < 6) return fallbackVolPct;
  const mean = returns.reduce((s, v) => s + v, 0) / returns.length;
  const variance =
    returns.reduce((s, v) => s + (v - mean) * (v - mean), 0) / Math.max(1, returns.length - 1);
  const dailyStd = Math.sqrt(Math.max(0, variance));
  const annualized = dailyStd * Math.sqrt(252) * 100;
  return Number(Math.max(4, Math.min(140, annualized)).toFixed(1));
}

function buildDailyReturnMap(timestamps, rawCloses, isYield) {
  const map = new Map();
  if (!Array.isArray(timestamps) || !Array.isArray(rawCloses)) return map;
  let prevClose = null;
  for (let i = 0; i < Math.min(timestamps.length, rawCloses.length); i++) {
    const ts = timestamps[i];
    const c = rawCloses[i];
    if (typeof ts !== 'number' || typeof c !== 'number' || !Number.isFinite(c) || c <= 0) continue;
    const dayKey = new Date(ts * 1000).toISOString().slice(0, 10);
    if (prevClose !== null && prevClose > 0) {
      const ret = isYield ? c - prevClose : Math.log(c / prevClose);
      if (Number.isFinite(ret)) map.set(dayKey, ret);
    }
    prevClose = c;
  }
  return map;
}

function computePairStats(assetMap, benchMap) {
  if (!assetMap || !benchMap || assetMap.size < 25 || benchMap.size < 25) {
    return { corr: null, beta: null, overlap: 0 };
  }
  const xs = [];
  const ys = [];
  for (const [day, aRet] of assetMap.entries()) {
    const bRet = benchMap.get(day);
    if (typeof bRet === 'number') {
      xs.push(bRet);
      ys.push(aRet);
    }
  }
  const n = xs.length;
  if (n < 25) return { corr: null, beta: null, overlap: n };

  const meanX = xs.reduce((s, v) => s + v, 0) / n;
  const meanY = ys.reduce((s, v) => s + v, 0) / n;
  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  if (varX <= 1e-12 || varY <= 1e-12) return { corr: 0, beta: 0, overlap: n };
  const corr = Math.max(-1, Math.min(1, cov / Math.sqrt(varX * varY)));
  const beta = Math.max(-4, Math.min(4.5, cov / varX));
  return {
    corr: Number(corr.toFixed(2)),
    beta: Number(beta.toFixed(2)),
    overlap: n,
  };
}

function buildEmpiricalMetrics(assetReturnMap, closes, fallbackVolPct) {
  const vol1yPct = computeAnnualizedVolPct(closes, fallbackVolPct);
  const vol3mPct = computeAnnualizedVolPct(closes.slice(-65), vol1yPct);

  const spxStats = computePairStats(assetReturnMap, anchorReturnMaps.get('^GSPC'));
  const oilStats = computePairStats(assetReturnMap, anchorReturnMaps.get('CL=F'));
  const goldStats = computePairStats(assetReturnMap, anchorReturnMaps.get('GC=F'));
  const tnxStats = computePairStats(assetReturnMap, anchorReturnMaps.get('^TNX'));
  const dxyStats = computePairStats(assetReturnMap, anchorReturnMaps.get('DX-Y.NYB'));

  return {
    sampleDays: Math.max(assetReturnMap.size, spxStats.overlap),
    vol3mPct,
    vol1yPct,
    betaToSpx: spxStats.beta,
    corrToSpx: spxStats.corr,
    corrToOil: oilStats.corr,
    corrToGold: goldStats.corr,
    corrToYield10y: tnxStats.corr,
    corrToDxy: dxyStats.corr,
  };
}

function inferAssetClass(quoteType, symbol, sector, industry) {
  const sym = String(symbol || '').toUpperCase();
  const qt = String(quoteType || '').toUpperCase();
  const sec = `${sector || ''} ${industry || ''}`.toLowerCase();

  if (qt === 'FUTURE' || sym.endsWith('=F')) return 'commodity';
  if (qt === 'CRYPTOCURRENCY' || qt === 'CURRENCY' || sym.endsWith('-USD') || sym.endsWith('=X')) {
    return 'rates_fx';
  }
  if (sym.startsWith('^TNX') || sym.startsWith('^TYX') || sym.startsWith('^FVX') || sym === 'DX-Y.NYB') {
    return 'rates_fx';
  }
  if (qt === 'INDEX' || sym.startsWith('^')) return 'equity';
  if (qt === 'ETF') {
    if (/(gold|silver|oil|gas|copper|wheat|corn|commodity|uranium)/i.test(sec)) return 'commodity';
    if (/(treasury|bond|dollar|currency|fixed income)/i.test(sec)) return 'rates_fx';
    return 'sector';
  }
  return 'equity';
}

function parseSparkRow(row, fallbackVolPct, isYield) {
  const rawCloses = Array.isArray(row?.close) ? row.close : [];
  const timestamps = Array.isArray(row?.timestamp) ? row.timestamp : [];
  const closes = rawCloses.filter((v) => typeof v === 'number' && Number.isFinite(v) && v > 0);
  if (closes.length === 0) return null;

  const price = closes[closes.length - 1];
  const prevClose =
    closes.length >= 2
      ? closes[closes.length - 2]
      : typeof row?.chartPreviousClose === 'number' && row.chartPreviousClose > 0
        ? row.chartPreviousClose
        : price;

  const monthBaseIdx = Math.max(0, closes.length - 22);
  const monthBase = closes[monthBaseIdx] || prevClose || price;
  const lastTs = timestamps.length > 0 ? timestamps[timestamps.length - 1] : null;
  const returnMap = buildDailyReturnMap(timestamps, rawCloses, isYield);

  return {
    price: roundPrice(price),
    prevClose: roundPrice(prevClose),
    change1dPct: prevClose > 0 ? Number((((price - prevClose) / prevClose) * 100).toFixed(2)) : 0,
    change1mPct: monthBase > 0 ? Number((((price - monthBase) / monthBase) * 100).toFixed(2)) : 0,
    closes,
    returnMap,
    annualizedVolPct: computeAnnualizedVolPct(closes.slice(-65), fallbackVolPct),
    sparkline: closes.slice(-22).map((v) => Number(v.toFixed(4))),
    marketTime:
      typeof lastTs === 'number' && lastTs > 0
        ? new Date(lastTs * 1000).toISOString()
        : new Date().toISOString(),
  };
}

async function fetchYahooChartSingle(symbol, isYield) {
  const data = await fetchYahooJson(
    `/v8/finance/chart/${encodeURIComponent(symbol)}?range=1y&interval=1d`
  );
  const result = data?.chart?.result?.[0];
  if (!result || !result.meta) {
    throw new Error(`No Yahoo chart result for ${symbol}`);
  }
  const meta = result.meta;
  const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
  const rawCloses = result.indicators?.quote?.[0]?.close || [];
  const closes = rawCloses.filter((v) => typeof v === 'number' && Number.isFinite(v) && v > 0);
  const price =
    typeof meta.regularMarketPrice === 'number' && Number.isFinite(meta.regularMarketPrice)
      ? meta.regularMarketPrice
      : closes[closes.length - 1];

  if (typeof price !== 'number' || !Number.isFinite(price)) {
    throw new Error(`Missing price for ${symbol}`);
  }

  const prevClose =
    typeof meta.previousClose === 'number' && meta.previousClose > 0
      ? meta.previousClose
      : closes.length >= 2
        ? closes[closes.length - 2]
        : typeof meta.chartPreviousClose === 'number' && meta.chartPreviousClose > 0
          ? meta.chartPreviousClose
          : price;

  const monthBaseIdx = Math.max(0, closes.length - 22);
  const monthBase = closes[monthBaseIdx] || prevClose || price;
  const returnMap = buildDailyReturnMap(timestamps, rawCloses, isYield);

  return {
    symbol: meta.symbol || symbol,
    longName: meta.longName || meta.shortName || symbol,
    shortName: meta.shortName || meta.longName || symbol,
    currency: meta.currency || 'USD',
    exchange: meta.fullExchangeName || meta.exchangeName || '',
    instrumentType: meta.instrumentType || '',
    price: roundPrice(price),
    prevClose: roundPrice(prevClose),
    change1dPct: prevClose > 0 ? Number((((price - prevClose) / prevClose) * 100).toFixed(2)) : 0,
    change1mPct: monthBase > 0 ? Number((((price - monthBase) / monthBase) * 100).toFixed(2)) : 0,
    closes,
    returnMap,
    annualizedVolPct: computeAnnualizedVolPct(closes.slice(-65), 22),
    sparkline: closes.slice(-22).map((v) => Number(v.toFixed(4))),
    marketTime: meta.regularMarketTime
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : new Date().toISOString(),
  };
}

async function fetchYahooSearchMeta(query) {
  try {
    const data = await fetchYahooJson(
      `/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=5&newsCount=0`
    );
    const quotes = Array.isArray(data?.quotes) ? data.quotes : [];
    const upper = String(query || '').trim().toUpperCase();
    const exact = quotes.find((q) => String(q?.symbol || '').toUpperCase() === upper);
    const match = exact || quotes.find((q) => q?.symbol && q?.quoteType);
    if (!match) return null;
    return {
      symbol: String(match.symbol),
      name: String(match.longname || match.shortname || match.symbol),
      shortName: String(match.shortname || match.longname || match.symbol),
      quoteType: String(match.quoteType || ''),
      sector: match.sector ? String(match.sector) : '',
      industry: match.industry ? String(match.industry) : '',
      exchange: match.exchDisp ? String(match.exchDisp) : '',
    };
  } catch {
    return null;
  }
}

export async function getLiveMarkets() {
  const now = Date.now();
  if (benchmarkCache && now - benchmarkCache.ts < BENCHMARK_TTL_MS) {
    return { ...benchmarkCache.payload, cached: true };
  }

  let sparkData = null;
  try {
    const symbolsParam = BENCHMARK_ASSETS.map((a) => a.symbol).join(',');
    sparkData = await fetchYahooJson(
      `/v8/finance/spark?symbols=${encodeURIComponent(symbolsParam)}&range=1y&interval=1d`
    );
  } catch {
    sparkData = null;
  }

  // First pass: parse all rows & populate anchor return maps (^GSPC, CL=F, GC=F, ^TNX, DX-Y.NYB)
  const parsedBySymbol = new Map();
  const nextAnchors = new Map();
  for (const asset of BENCHMARK_ASSETS) {
    const parsed = sparkData
      ? parseSparkRow(sparkData[asset.symbol], asset.fallbackVolPct, Boolean(asset.isYield))
      : null;
    if (parsed) {
      parsedBySymbol.set(asset.symbol, parsed);
      if (['^GSPC', 'CL=F', 'GC=F', '^TNX', 'DX-Y.NYB'].includes(asset.symbol)) {
        nextAnchors.set(asset.symbol, parsed.returnMap);
      }
    }
  }
  if (nextAnchors.size > 0) {
    anchorReturnMaps = nextAnchors;
  }

  let liveCount = 0;
  const quotes = BENCHMARK_ASSETS.map((asset) => {
    const parsed = parsedBySymbol.get(asset.symbol);
    if (parsed) {
      liveCount++;
      const empirical = buildEmpiricalMetrics(parsed.returnMap, parsed.closes, asset.fallbackVolPct);
      return {
        symbol: asset.symbol,
        name: asset.name,
        shortName: asset.shortName,
        assetClass: asset.assetClass,
        unit: asset.unit,
        currency: asset.currency,
        exchange: '',
        sector: asset.sector,
        industry: asset.industry,
        isYield: Boolean(asset.isYield),
        isCustom: false,
        isLive: true,
        price: parsed.price,
        change1dPct: parsed.change1dPct,
        change1mPct: parsed.change1mPct,
        annualizedVolPct: empirical.vol3mPct,
        sparkline: parsed.sparkline,
        marketTime: parsed.marketTime,
        empirical,
      };
    }

    return {
      symbol: asset.symbol,
      name: asset.name,
      shortName: asset.shortName,
      assetClass: asset.assetClass,
      unit: asset.unit,
      currency: asset.currency,
      exchange: '',
      sector: asset.sector,
      industry: asset.industry,
      isYield: Boolean(asset.isYield),
      isCustom: false,
      isLive: false,
      price: asset.fallbackPrice,
      change1dPct: 0,
      change1mPct: 0,
      annualizedVolPct: asset.fallbackVolPct,
      sparkline: [asset.fallbackPrice],
      marketTime: new Date().toISOString(),
    };
  });

  const payload = {
    fetchedAt: new Date().toISOString(),
    source: 'Yahoo Finance (v8 1Y daily batch spark API)',
    liveCount,
    totalCount: quotes.length,
    quotes,
  };

  if (liveCount > 0) {
    benchmarkCache = { ts: now, payload };
  }
  return { ...payload, cached: false };
}

export async function lookupMarketSymbol(rawQuery) {
  const cleaned = String(rawQuery || '').trim().slice(0, 32);
  if (!cleaned) {
    return { error: 'Please enter a ticker symbol (e.g. NVDA, TSM, XOM, GLD, LMT).', quote: null };
  }

  // Ensure anchor return maps are populated so custom tickers get real empirical 1Y betas & correlations
  if (anchorReturnMaps.size === 0) {
    await getLiveMarkets().catch(() => undefined);
  }

  const cacheKey = cleaned.toUpperCase();
  const cached = symbolCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < SYMBOL_TTL_MS) {
    return { quote: cached.quote, cached: true };
  }

  const searchMeta = await fetchYahooSearchMeta(cleaned);
  const candidateSymbol = searchMeta?.symbol || cleaned.toUpperCase();

  const benchmarkMatch = BENCHMARK_ASSETS.find(
    (b) => b.symbol.toUpperCase() === candidateSymbol.toUpperCase()
  );
  const isYield = Boolean(benchmarkMatch?.isYield || /^\^(TNX|TYX|FVX|IRX)$/i.test(candidateSymbol));

  try {
    const chart = await fetchYahooChartSingle(candidateSymbol, isYield);
    const quoteType = searchMeta?.quoteType || chart.instrumentType || '';
    const sector = benchmarkMatch?.sector || searchMeta?.sector || quoteType || 'Equity';
    const industry = benchmarkMatch?.industry || searchMeta?.industry || '';
    const assetClass =
      benchmarkMatch?.assetClass || inferAssetClass(quoteType, chart.symbol, sector, industry);
    const empirical = buildEmpiricalMetrics(chart.returnMap, chart.closes, chart.annualizedVolPct);

    const quote = {
      symbol: chart.symbol,
      name: benchmarkMatch?.name || searchMeta?.name || chart.longName,
      shortName: benchmarkMatch?.shortName || searchMeta?.shortName || chart.shortName,
      assetClass,
      unit: benchmarkMatch?.unit || (chart.currency === 'USD' ? 'USD' : chart.currency || 'USD'),
      currency: chart.currency || 'USD',
      exchange: searchMeta?.exchange || chart.exchange || '',
      sector,
      industry,
      isYield,
      isCustom: !benchmarkMatch,
      isLive: true,
      price: chart.price,
      change1dPct: chart.change1dPct,
      change1mPct: chart.change1mPct,
      annualizedVolPct: empirical.vol3mPct,
      sparkline: chart.sparkline,
      marketTime: chart.marketTime,
      empirical,
    };

    symbolCache.set(cacheKey, { ts: Date.now(), quote });
    symbolCache.set(quote.symbol.toUpperCase(), { ts: Date.now(), quote });
    return { quote, cached: false };
  } catch (err) {
    return {
      error: `Could not find live Yahoo Finance data for "${cleaned}". Try a standard symbol like NVDA, TSM, XOM, GLD, or CL=F.`,
      detail: String(err),
      quote: null,
    };
  }
}
