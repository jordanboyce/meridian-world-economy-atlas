import React, { useEffect, useState } from 'react';
import { ExternalLink, Newspaper, Zap } from 'lucide-react';

export interface SuggestedNewsShock {
  kind: 'chokepoint' | 'resource' | 'tech' | 'country_war';
  targetId: string;
  label: string;
}

export interface LiveNewsArticle {
  title: string;
  url: string;
  source: string;
  provider: string;
  publishedAt: string | null;
  suggestedShock: SuggestedNewsShock | null;
}

interface LiveNewsResponse {
  query: string;
  iso3: string | null;
  fetchedAt: string;
  providers: string[];
  cached: boolean;
  articles: LiveNewsArticle[];
}

interface LiveNewsPanelProps {
  iso3?: string;
  name?: string;
  chokepoint?: string;
  topic?: 'global';
  title?: string;
  defaultOpen?: boolean;
  onApplyShock?: (shock: SuggestedNewsShock) => void;
}

function formatRelativeAge(isoDate: string | null): string {
  if (!isoDate) return 'Recent';
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return 'Recent';
  const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  return `${diffDays}d ago`;
}

export const LiveNewsPanel: React.FC<LiveNewsPanelProps> = ({
  iso3,
  name,
  chokepoint,
  topic,
  title = 'Live Headlines',
  defaultOpen = false,
  onApplyShock,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [state, setState] = useState<{
    key: string;
    loading: boolean;
    error: boolean;
    data: LiveNewsResponse | null;
  }>({
    key: '',
    loading: false,
    error: false,
    data: null,
  });

  const queryKey = `${topic ?? ''}|${iso3 ?? ''}|${chokepoint ?? ''}|${name ?? ''}`;

  useEffect(() => {
    if (!isOpen) return;

    const controller = new AbortController();
    const params = new URLSearchParams();
    if (topic) params.set('topic', topic);
    if (iso3) params.set('iso3', iso3);
    if (name) params.set('name', name);
    if (chokepoint) params.set('chokepoint', chokepoint);

    let active = true;
    const load = async () => {
      setState((prev) =>
        prev.key === queryKey && prev.data
          ? prev
          : { key: queryKey, loading: true, error: false, data: null }
      );
      try {
        const res = await fetch(`/api/news?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as LiveNewsResponse;
        if (active) {
          setState({ key: queryKey, loading: false, error: false, data: json });
        }
      } catch {
        if (active && !controller.signal.aborted) {
          setState({ key: queryKey, loading: false, error: true, data: null });
        }
      }
    };

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [isOpen, queryKey, topic, iso3, name, chokepoint]);

  const currentData = state.key === queryKey ? state.data : null;
  const isLoading = isOpen && (state.loading || state.key !== queryKey) && !state.error;
  const hasError = state.key === queryKey && state.error;

  return (
    <details
      className="clean-details"
      open={isOpen}
      onToggle={(e) => setIsOpen((e.currentTarget as HTMLDetailsElement).open)}
      id="live-news-panel"
    >
      <summary>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Newspaper size={11} color="#4c9cb2" /> {title}
          {currentData && currentData.articles.length > 0 && (
            <span className="mono" style={{ fontSize: 10, color: '#657c91' }}>
              ({currentData.articles.length})
            </span>
          )}
        </span>
      </summary>

      <div style={{ marginTop: 8 }}>
        {isLoading && (
          <div style={{ fontSize: 11.5, color: '#657c91', padding: '4px 2px' }}>
            Fetching verified headlines…
          </div>
        )}

        {hasError && (
          <div style={{ fontSize: 11.5, color: '#9bb0c2', padding: '4px 2px' }}>
            Live news feeds temporarily unreachable.
          </div>
        )}

        {!isLoading && !hasError && currentData && currentData.articles.length === 0 && (
          <div style={{ fontSize: 11.5, color: '#657c91', padding: '4px 2px' }}>
            No recent economic or geopolitical headlines matched.
          </div>
        )}

        {currentData && currentData.articles.length > 0 && (
          <>
            <div className="news-list">
              {currentData.articles.map((art, idx) => (
                <div key={`${art.url}-${idx}`} className="news-item">
                  <a
                    href={art.url}
                    target="_blank"
                    rel="noreferrer"
                    className="news-headline-link"
                  >
                    <span>{art.title}</span>
                    <ExternalLink size={10} style={{ flexShrink: 0, marginTop: 2, opacity: 0.65 }} />
                  </a>
                  <div className="news-meta-row">
                    <span className="news-source-tag">
                      {art.source} · {formatRelativeAge(art.publishedAt)}
                    </span>
                    {art.suggestedShock && onApplyShock && (
                      <button
                        type="button"
                        className="news-sim-btn"
                        onClick={() => onApplyShock(art.suggestedShock!)}
                        title={art.suggestedShock.label}
                      >
                        <Zap size={10} /> Simulate
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="news-footer">
              Sources: {currentData.providers.length > 0 ? currentData.providers.join(' · ') : 'Open Wires'}
            </div>
          </>
        )}
      </div>
    </details>
  );
};
