import { defineConfig, loadEnv, type Connect } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Local-only proxy for the Anthropic API so the key never reaches the browser.
 * Mounted on both the dev server and `vite preview`.
 *
 *   POST /api/claude/status  -> { enabled: boolean }
 *   POST /api/claude         -> forwards the body to /v1/messages verbatim
 */
function claudeProxy(env: Record<string, string>) {
  const key = () => process.env.ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY || '';

  const middleware: Connect.NextHandleFunction = async (req, res, next) => {
    const url = req.url || '';
    if (!url.startsWith('/api/claude')) return next();

    res.setHeader('content-type', 'application/json');

    if (url.startsWith('/api/claude/status')) {
      res.end(JSON.stringify({ enabled: Boolean(key()) }));
      return;
    }
    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.end(JSON.stringify({ error: 'method_not_allowed' }));
      return;
    }
    if (!key()) {
      res.statusCode = 503;
      res.end(JSON.stringify({ error: 'no_api_key' }));
      return;
    }

    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.from(c));

    try {
      const upstream = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': key(),
          'anthropic-version': '2023-06-01',
        },
        body: Buffer.concat(chunks),
      });
      res.statusCode = upstream.status;
      res.end(await upstream.text());
    } catch (err) {
      res.statusCode = 502;
      res.end(JSON.stringify({ error: 'upstream_failed', detail: String(err) }));
    }
  };

  return {
    name: 'claude-proxy',
    configureServer(server: { middlewares: Connect.Server }) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server: { middlewares: Connect.Server }) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), claudeProxy(loadEnv(mode, process.cwd(), ''))],
  server: { port: 5273, open: true },
}));
