import { useCallback, useEffect, useState } from 'react';
import type { MarketQuote } from '../types/economy';

const CUSTOM_SYMBOLS_KEY = 'meridian_custom_market_tickers_v1';

interface LiveMarketsResponse {
  fetchedAt?: string;
  source?: string;
  liveCount?: number;
  totalCount?: number;
  quotes?: MarketQuote[];
}

interface LookupSymbolResponse {
  quote?: MarketQuote | null;
  error?: string;
}

function loadSavedCustomSymbols(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_SYMBOLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 12)
      : [];
  } catch {
    return [];
  }
}

function saveCustomSymbols(symbols: string[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_SYMBOLS_KEY, JSON.stringify(symbols.slice(0, 12)));
  } catch {
    // ignore storage quota errors
  }
}

export function useLiveMarkets() {
  const [benchmarks, setBenchmarks] = useState<MarketQuote[]>([]);
  const [customQuotes, setCustomQuotes] = useState<MarketQuote[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAddingSymbol, setIsAddingSymbol] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [liveCount, setLiveCount] = useState(0);

  const [refreshNonce, setRefreshNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      try {
        const res = await fetch('/api/markets');
        if (!cancelled && res.ok) {
          const data = (await res.json()) as LiveMarketsResponse;
          if (Array.isArray(data.quotes)) {
            setBenchmarks(data.quotes);
            setLiveCount(data.liveCount ?? data.quotes.filter((q) => q.isLive).length);
            setFetchedAt(data.fetchedAt ?? new Date().toISOString());
          }
        }
      } catch {
        // keep existing quotes on transient failure
      } finally {
        if (!cancelled) setIsLoading(false);
      }

      const saved = loadSavedCustomSymbols();
      if (!cancelled && saved.length > 0) {
        const loaded: MarketQuote[] = [];
        for (const sym of saved) {
          try {
            const r = await fetch(`/api/markets?symbol=${encodeURIComponent(sym)}`);
            if (r.ok) {
              const payload = (await r.json()) as LookupSymbolResponse;
              if (payload.quote) loaded.push(payload.quote);
            }
          } catch {
            // ignore individual lookup errors during startup hydration
          }
        }
        if (!cancelled && loaded.length > 0) {
          setCustomQuotes(loaded);
        }
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [refreshNonce]);

  const fetchAll = useCallback(() => {
    setIsLoading(true);
    setRefreshNonce((n) => n + 1);
  }, []);

  const addSymbol = useCallback(
    async (rawQuery: string): Promise<MarketQuote | null> => {
      const clean = rawQuery.trim();
      if (!clean) return null;
      setLookupError(null);
      setIsAddingSymbol(true);
      try {
        const res = await fetch(`/api/markets?symbol=${encodeURIComponent(clean)}`);
        const payload = (await res.json()) as LookupSymbolResponse;
        if (!res.ok || !payload.quote) {
          setLookupError(payload.error || `No Yahoo Finance quote found for "${clean}".`);
          return null;
        }
        const quote = payload.quote;
        const alreadyBenchmark = benchmarks.some(
          (b) => b.symbol.toUpperCase() === quote.symbol.toUpperCase()
        );
        if (!alreadyBenchmark) {
          setCustomQuotes((prev) => {
            const dedup = prev.filter((q) => q.symbol.toUpperCase() !== quote.symbol.toUpperCase());
            const next = [quote, ...dedup].slice(0, 12);
            saveCustomSymbols(next.map((q) => q.symbol));
            return next;
          });
        }
        return quote;
      } catch {
        setLookupError('Network error while looking up Yahoo Finance ticker.');
        return null;
      } finally {
        setIsAddingSymbol(false);
      }
    },
    [benchmarks]
  );

  const removeCustomSymbol = useCallback((symbol: string) => {
    setCustomQuotes((prev) => {
      const next = prev.filter((q) => q.symbol.toUpperCase() !== symbol.toUpperCase());
      saveCustomSymbols(next.map((q) => q.symbol));
      return next;
    });
  }, []);

  const allQuotes = [...customQuotes, ...benchmarks];

  return {
    quotes: allQuotes,
    benchmarks,
    customQuotes,
    isLoading,
    isAddingSymbol,
    lookupError,
    fetchedAt,
    liveCount,
    addSymbol,
    removeCustomSymbol,
    refresh: fetchAll,
    clearLookupError: () => setLookupError(null),
  };
}
