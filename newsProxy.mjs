// Zero-dependency live news & world-event aggregator for MERIDIAN.
// Pulls from open, authoritative sources with 15-minute in-memory caching:
//   1. GDELT 2.0 DOC API (global geopolitical & economic coverage)
//   2. UN ReliefWeb API v1 (official UN OCHA conflict/disaster/food reports by ISO-3)
//   3. Authoritative RSS feeds (Google News country/economy, BBC World, UN News)

const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const FETCH_TIMEOUT_MS = 4800;

const newsCache = new Map();

const TRUSTED_SOURCE_SCORES = [
  ['reuters', 100],
  ['associated press', 98],
  ['ap news', 98],
  ['bbc', 96],
  ['financial times', 96],
  ['bloomberg', 95],
  ['economist', 95],
  ['reliefweb', 94],
  ['un news', 94],
  ['united nations', 94],
  ['imf', 94],
  ['world bank', 94],
  ['wall street journal', 92],
  ['wsj', 92],
  ['new york times', 90],
  ['the guardian', 89],
  ['al jazeera', 88],
  ['dw', 87],
  ['deutsche welle', 87],
  ['france 24', 87],
  ['cnbc', 86],
  ['nikkei', 86],
  ['politico', 85],
  ['foreign policy', 85],
  ['npr', 85],
  ['abc news', 82],
  ['cbs news', 82],
  ['cnn', 80],
  ['euronews', 80],
];

const SHOCK_DETECTOR_RULES = [
  {
    id: 'chokepoint:hormuz',
    kind: 'chokepoint',
    targetId: 'hormuz',
    label: 'Simulate Hormuz shock',
    patterns: [/\bhormuz\b/i, /\bpersian gulf\b.*(tanker|shipping|blockade|strike)/i],
  },
  {
    id: 'chokepoint:suez',
    kind: 'chokepoint',
    targetId: 'suez',
    label: 'Simulate Red Sea / Suez shock',
    patterns: [/\bsuez\b/i, /\bred sea\b.*(ship|houthi|attack|cargo|tanker)/i, /\bbab el-mandeb\b/i],
  },
  {
    id: 'chokepoint:taiwan_strait',
    kind: 'chokepoint',
    targetId: 'taiwan_strait',
    label: 'Simulate Taiwan Strait shock',
    patterns: [/\btaiwan strait\b/i, /\btaiwan\b.*(blockade|invasion|military|drill|missile)/i],
  },
  {
    id: 'chokepoint:malacca',
    kind: 'chokepoint',
    targetId: 'malacca',
    label: 'Simulate Malacca shock',
    patterns: [/\bmalacca\b/i, /\bsouth china sea\b.*(shipping|blockade|clash|navy)/i],
  },
  {
    id: 'chokepoint:panama',
    kind: 'chokepoint',
    targetId: 'panama',
    label: 'Simulate Panama Canal shock',
    patterns: [/\bpanama canal\b/i],
  },
  {
    id: 'chokepoint:florida_caribbean',
    kind: 'chokepoint',
    targetId: 'florida_caribbean',
    label: 'Simulate Caribbean / Cuba shock',
    patterns: [
      /\bcuba\b.*(strike|airstrike|attack|havana|blockade|sanction|oil|power|grid|invad)/i,
      /(strike|airstrike|attack|blockade|sanction|embargo|invad\w*).*\bcuba\b/i,
      /\bstrait[s]? of florida\b/i,
      /\bcaribbean\b.*(naval|blockade|strike|shipping)/i,
    ],
  },
  {
    id: 'tech:regional_war_escalation',
    kind: 'tech',
    targetId: 'regional_war_escalation',
    label: 'Simulate regional war shock',
    patterns: [
      /\b(israel|iran|lebanon|hezbollah|ukraine|russia|nato)\b.*(military action|strike|attack|escalat|offensive|invasion)/i,
    ],
  },
  {
    id: 'chokepoint:bosporus',
    kind: 'chokepoint',
    targetId: 'bosporus',
    label: 'Simulate Black Sea / Bosporus shock',
    patterns: [/\bbosporus\b/i, /\bblack sea\b.*(grain|ship|tanker|port|strike)/i],
  },
  {
    id: 'resource:crude_oil',
    kind: 'resource',
    targetId: 'crude_oil',
    label: 'Simulate oil squeeze',
    patterns: [/\b(crude oil|opec|brent|oil supply|oil embargo|refinery strike)\b/i],
  },
  {
    id: 'resource:natural_gas',
    kind: 'resource',
    targetId: 'natural_gas',
    label: 'Simulate LNG / gas shock',
    patterns: [/\b(lng|natural gas|gas pipeline|nord stream|qatar gas)\b/i],
  },
  {
    id: 'resource:semiconductors',
    kind: 'resource',
    targetId: 'semiconductors',
    label: 'Simulate chip shortage',
    patterns: [/\b(semiconductors?|tsmc|chip exports?|ai chips?|lithography|asml|wafer fab)\b/i],
  },
  {
    id: 'resource:grains',
    kind: 'resource',
    targetId: 'grains',
    label: 'Simulate grain shortage',
    patterns: [/\b(wheat|grain export|famine|food crisis|crop failure|drought)\b/i],
  },
  {
    id: 'resource:fertilizers',
    kind: 'resource',
    targetId: 'fertilizers',
    label: 'Simulate fertilizer shock',
    patterns: [/\b(fertilizer|potash|ammonia|urea)\b/i],
  },
  {
    id: 'resource:rare_earths',
    kind: 'resource',
    targetId: 'rare_earths',
    label: 'Simulate rare-earth curb',
    patterns: [/\b(rare earth|gallium|germanium|antimony|critical mineral)\b/i],
  },
  {
    id: 'tech:trade_war_sanctions',
    kind: 'tech',
    targetId: 'trade_war_sanctions',
    label: 'Simulate trade/sanctions shock',
    patterns: [/\b(tariff|sanctions|export ban|trade war|embargo)\b/i],
  },
  {
    id: 'country:war_conflict',
    kind: 'country_war',
    targetId: 'selected',
    label: 'Simulate conflict shock',
    patterns: [
      /\b(airstrike|missile|invasion|war|ceasefire|artillery|bombing|military strike|conflict|shelling)\b/i,
    ],
  },
];

function decodeXmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssItems(xml, fallbackSource) {
  const items = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const block of itemMatches) {
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const dateMatch = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i);
    const sourceMatch = block.match(/<source\b[^>]*>([\s\S]*?)<\/source>/i);

    let title = decodeXmlEntities(titleMatch?.[1] || '');
    const url = decodeXmlEntities(linkMatch?.[1] || '');
    let source = decodeXmlEntities(sourceMatch?.[1] || '') || fallbackSource;

    // Google News appends " - Source Name" to titles; strip duplicate suffix cleanly.
    if (source && title.endsWith(` - ${source}`)) {
      title = title.slice(0, -(source.length + 3)).trim();
    } else if (!sourceMatch && title.includes(' - ')) {
      const idx = title.lastIndexOf(' - ');
      const tail = title.slice(idx + 3).trim();
      if (tail.length >= 2 && tail.length <= 42) {
        source = tail;
        title = title.slice(0, idx).trim();
      }
    }

    if (!title || !url || !/^https?:\/\//i.test(url)) continue;

    const parsedTime = dateMatch?.[1] ? Date.parse(decodeXmlEntities(dateMatch[1])) : NaN;
    const publishedAt = Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : null;

    items.push({
      title,
      url,
      source: source || fallbackSource,
      provider: fallbackSource,
      publishedAt,
    });
  }
  return items;
}

function parseGdeltDate(seendate) {
  // Format: YYYYMMDDTHHMMSSZ (e.g. 20261228T153000Z)
  if (!seendate || typeof seendate !== 'string') return null;
  const m = seendate.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

function cleanDomainLabel(domain) {
  if (!domain) return 'GDELT Wire';
  const d = domain.replace(/^www\./i, '').toLowerCase();
  const known = {
    'reuters.com': 'Reuters',
    'apnews.com': 'AP News',
    'bbc.com': 'BBC News',
    'bbc.co.uk': 'BBC News',
    'ft.com': 'Financial Times',
    'bloomberg.com': 'Bloomberg',
    'economist.com': 'The Economist',
    'wsj.com': 'Wall Street Journal',
    'nytimes.com': 'New York Times',
    'theguardian.com': 'The Guardian',
    'aljazeera.com': 'Al Jazeera',
    'dw.com': 'Deutsche Welle',
    'france24.com': 'France 24',
    'cnbc.com': 'CNBC',
    'nikkei.com': 'Nikkei Asia',
    'asia.nikkei.com': 'Nikkei Asia',
    'npr.org': 'NPR',
    'politico.com': 'Politico',
    'cnn.com': 'CNN',
    'euronews.com': 'Euronews',
  };
  return known[d] || d;
}

function credibilityScore(sourceName) {
  const lower = (sourceName || '').toLowerCase();
  for (const [needle, score] of TRUSTED_SOURCE_SCORES) {
    if (lower.includes(needle)) return score;
  }
  return 62;
}

export function detectSuggestedShock(title, iso3) {
  for (const rule of SHOCK_DETECTOR_RULES) {
    if (rule.patterns.some((re) => re.test(title))) {
      if (rule.kind === 'country_war') {
        if (!iso3) continue;
        return {
          kind: 'country_war',
          targetId: iso3,
          label: rule.label,
        };
      }
      return {
        kind: rule.kind,
        targetId: rule.targetId,
        label: rule.label,
      };
    }
  }
  return null;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'MERIDIAN-World-Economy-Atlas/1.0 (+https://github.com/jordanboyce/meridian-world-economy-atlas)',
        Accept: 'application/json, application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGdeltArticles(queryTerm) {
  const safeTerm = queryTerm.replace(/["'()]/g, '').trim();
  if (!safeTerm) return [];
  const q = `"${safeTerm}" (economy OR trade OR oil OR energy OR sanctions OR shipping OR conflict OR inflation OR strike) sourcelang:eng`;
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=artlist&maxrecords=10&format=json&sort=datedesc&timespan=14d`;
  const res = await fetchWithTimeout(url);
  const text = await res.text();
  if (!text.trim().startsWith('{')) return [];
  const json = JSON.parse(text);
  const arts = Array.isArray(json?.articles) ? json.articles : [];
  return arts
    .filter((a) => a?.title && a?.url && /^https?:\/\//i.test(a.url))
    .map((a) => ({
      title: String(a.title).replace(/\s+/g, ' ').trim(),
      url: String(a.url),
      source: cleanDomainLabel(a.domain),
      provider: 'GDELT 2.0',
      publishedAt: parseGdeltDate(a.seendate),
    }));
}

async function fetchReliefWebReports(iso3) {
  if (!iso3 || !/^[A-Z]{3}$/.test(iso3)) return [];
  const url =
    `https://api.reliefweb.int/v1/reports?appname=meridian-atlas&limit=5` +
    `&filter[field]=primary_country.iso3&filter[value]=${encodeURIComponent(iso3)}` +
    `&fields[include][]=title&fields[include][]=url&fields[include][]=date.created&fields[include][]=source.shortname` +
    `&sort[]=date.created:desc`;
  const res = await fetchWithTimeout(url);
  const json = await res.json();
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows
    .filter((r) => r?.fields?.title && r?.fields?.url)
    .map((r) => {
      const org = r.fields?.source?.[0]?.shortname;
      return {
        title: String(r.fields.title).trim(),
        url: String(r.fields.url),
        source: org ? `UN ReliefWeb (${org})` : 'UN ReliefWeb',
        provider: 'UN ReliefWeb',
        publishedAt: r.fields?.date?.created || null,
      };
    });
}

async function fetchGoogleNewsRss(queryTerm, isGlobal) {
  const safe = queryTerm.replace(/["'()]/g, '').trim();
  const q = isGlobal
    ? '(global economy OR supply chain OR maritime trade OR oil prices OR geopolitical conflict) when:7d'
    : `"${safe}" (economy OR trade OR energy OR sanctions OR conflict OR politics) when:14d`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`;
  const res = await fetchWithTimeout(url);
  const xml = await res.text();
  return parseRssItems(xml, 'Google News');
}

async function fetchBbcWorldRss(filterKeyword) {
  const url = 'https://feeds.bbci.co.uk/news/world/rss.xml';
  const res = await fetchWithTimeout(url);
  const xml = await res.text();
  const items = parseRssItems(xml, 'BBC World');
  if (!filterKeyword) return items.slice(0, 6);
  const needle = filterKeyword.toLowerCase();
  return items.filter((item) => item.title.toLowerCase().includes(needle)).slice(0, 4);
}

async function fetchUnNewsRss(filterKeyword) {
  const url = 'https://news.un.org/feed/subscribe/en/news/all/rss.xml';
  const res = await fetchWithTimeout(url);
  const xml = await res.text();
  const items = parseRssItems(xml, 'UN News');
  if (!filterKeyword) return items.slice(0, 5);
  const needle = filterKeyword.toLowerCase();
  return items.filter((item) => item.title.toLowerCase().includes(needle)).slice(0, 3);
}

function normalizeTitleKey(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 7)
    .join(' ');
}

function dedupeAndRank(items, iso3, limit = 6) {
  const seenUrls = new Set();
  const seenTitles = new Set();
  const unique = [];

  for (const item of items) {
    if (!item.title || item.title.length < 12) continue;
    const urlKey = item.url.split('#')[0];
    const titleKey = normalizeTitleKey(item.title);
    if (seenUrls.has(urlKey) || (titleKey && seenTitles.has(titleKey))) continue;
    seenUrls.add(urlKey);
    if (titleKey) seenTitles.add(titleKey);

    const ts = item.publishedAt ? Date.parse(item.publishedAt) : 0;
    const ageHours = ts > 0 ? Math.max(0, (Date.now() - ts) / 3600000) : 168;
    const recencyScore = Math.max(0, 40 - Math.min(40, ageHours * 0.25));
    const trust = credibilityScore(item.source);

    unique.push({
      title: item.title,
      url: item.url,
      source: item.source,
      provider: item.provider,
      publishedAt: item.publishedAt,
      suggestedShock: detectSuggestedShock(item.title, iso3),
      _rank: trust + recencyScore,
    });
  }

  unique.sort((a, b) => b._rank - a._rank);
  return unique.slice(0, limit).map(({ _rank, ...rest }) => rest);
}

function setCache(key, value) {
  if (newsCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = newsCache.keys().next().value;
    if (oldestKey !== undefined) newsCache.delete(oldestKey);
  }
  newsCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

export async function getLiveNews({ iso3 = '', name = '', chokepoint = '', topic = '' }) {
  const cleanIso3 = String(iso3 || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
  const cleanName = String(name || '').trim().slice(0, 80);
  const cleanCp = String(chokepoint || '').trim().slice(0, 60);
  const isGlobal = topic === 'global' || (!cleanIso3 && !cleanName && !cleanCp);

  const cacheKey = isGlobal
    ? 'global'
    : cleanCp
      ? `cp:${cleanCp.toLowerCase()}:${cleanName.toLowerCase()}`
      : `country:${cleanIso3}:${cleanName.toLowerCase()}`;

  const cached = newsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, cached: true };
  }

  const queryTerm = isGlobal ? 'global economy' : cleanName || cleanCp || cleanIso3;
  const tasks = [];

  if (isGlobal) {
    tasks.push(
      fetchGoogleNewsRss('global economy', true),
      fetchBbcWorldRss(''),
      fetchUnNewsRss(''),
      fetchGdeltArticles('supply chain')
    );
  } else if (cleanCp) {
    tasks.push(
      fetchGoogleNewsRss(queryTerm, false),
      fetchGdeltArticles(queryTerm),
      fetchBbcWorldRss(queryTerm)
    );
  } else {
    tasks.push(
      fetchGoogleNewsRss(queryTerm, false),
      fetchGdeltArticles(queryTerm),
      fetchReliefWebReports(cleanIso3),
      fetchBbcWorldRss(queryTerm),
      fetchUnNewsRss(queryTerm)
    );
  }

  const settled = await Promise.allSettled(tasks);
  const combined = [];
  const activeProviders = new Set();

  for (const res of settled) {
    if (res.status === 'fulfilled' && Array.isArray(res.value)) {
      for (const item of res.value) {
        combined.push(item);
        if (item.provider) activeProviders.add(item.provider);
      }
    }
  }

  const articles = dedupeAndRank(combined, cleanIso3 || null, isGlobal ? 6 : 5);

  const payload = {
    query: isGlobal ? 'Global Economy & Geopolitics' : queryTerm,
    iso3: cleanIso3 || null,
    fetchedAt: new Date().toISOString(),
    providers: Array.from(activeProviders),
    cached: false,
    articles,
  };

  setCache(cacheKey, payload);
  return payload;
}
