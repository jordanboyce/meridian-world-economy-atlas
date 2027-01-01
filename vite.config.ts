import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

function liveNewsDevPlugin(): Plugin {
  return {
    name: 'meridian-live-news-dev',
    configureServer(server) {
      server.middlewares.use('/api/news', async (req, res) => {
        try {
          const { getLiveNews } = await import('./newsProxy.mjs');
          const parsed = new URL(req.url || '/', 'http://localhost');
          const payload = await getLiveNews({
            iso3: parsed.searchParams.get('iso3') || '',
            name: parsed.searchParams.get('name') || '',
            chokepoint: parsed.searchParams.get('chokepoint') || '',
            topic: parsed.searchParams.get('topic') || '',
          });
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(payload));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: String(err), articles: [] }));
        }
      });
      server.middlewares.use('/api/pulse', async (_req, res) => {
        try {
          const { getLivePulse } = await import('./pulseProxy.mjs');
          const payload = await getLivePulse();
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(payload));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: String(err), markets: [], quakes: [] }));
        }
      });
      server.middlewares.use('/api/markets', async (req, res) => {
        try {
          const { getLiveMarkets, lookupMarketSymbol } = await import('./marketProxy.mjs');
          const parsed = new URL(req.url || '/', 'http://localhost');
          const symbol = parsed.searchParams.get('symbol') || '';
          const payload = symbol ? await lookupMarketSymbol(symbol) : await getLiveMarkets();
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(payload));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: String(err), quotes: [] }));
        }
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), liveNewsDevPlugin()],
});
