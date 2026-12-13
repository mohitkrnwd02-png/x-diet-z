import 'dotenv/config';
import express from 'express';
import http from 'http';
import { fileURLToPath } from 'url';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  analyzeFoodImageServer,
  estimateQuickMealServer,
  fetchNutritionInsightsServer,
  GeminiRouteError,
  lookupIngredientNutritionServer,
  refineFoodAnalysisServer,
} from './server/gemini';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function handleGeminiRouteError(res: express.Response, err: unknown) {
  if (err instanceof GeminiRouteError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  const message = err instanceof Error && err.message ? err.message : 'Internal server error';
  res.status(500).json({ error: message, code: 'UPSTREAM' });
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.use(express.json({ limit: '10mb' }));

  app.post('/api/gemini/quick-estimate', async (req, res) => {
    try {
      const result = await estimateQuickMealServer(req.body?.foodDescription);
      res.json(result);
    } catch (err) {
      handleGeminiRouteError(res, err);
    }
  });

  app.post('/api/gemini/lookup-ingredient', async (req, res) => {
    try {
      const result = await lookupIngredientNutritionServer(req.body?.itemQuery);
      res.json(result);
    } catch (err) {
      handleGeminiRouteError(res, err);
    }
  });

  app.post('/api/gemini/analyze-food', async (req, res) => {
    try {
      const result = await analyzeFoodImageServer({
        imageBase64: req.body?.imageBase64,
        promptText: req.body?.promptText,
      });
      res.json(result);
    } catch (err) {
      handleGeminiRouteError(res, err);
    }
  });

  app.post('/api/gemini/refine-food', async (req, res) => {
    try {
      const result = await refineFoodAnalysisServer({
        currentAnalysis: req.body?.currentAnalysis,
        refinementNote: req.body?.refinementNote,
        imageBase64: req.body?.imageBase64,
      });
      res.json(result);
    } catch (err) {
      handleGeminiRouteError(res, err);
    }
  });

  app.post('/api/gemini/insights', async (req, res) => {
    try {
      const result = await fetchNutritionInsightsServer({
        userProfile: req.body?.userProfile,
        loggedMeals: req.body?.loggedMeals,
      });
      res.json(result);
    } catch (err) {
      handleGeminiRouteError(res, err);
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    // HMR is disabled in AI Studio previews; serve a WebSocket-free /@vite/client shim
    // so Vite CSS/module helpers work without failing on Cloud Run WebSocket connections.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${port}`);
  });
}

startServer();
