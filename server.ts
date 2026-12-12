import express from 'express';
import http from 'http';
import { fileURLToPath } from 'url';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import {
  GeminiServerError,
  analyzeFoodImageServer,
  estimateQuickMealServer,
  fetchNutritionInsightsServer,
  lookupIngredientNutritionServer,
  refineFoodAnalysisServer,
  verifyGeminiApiKeyServer,
} from './server/gemini';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function handleApiError(res: express.Response, err: unknown, fallbackMessage: string) {
  if (err instanceof GeminiServerError) {
    res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
    return;
  }
  const message = err instanceof Error ? err.message : fallbackMessage;
  res.status(500).json({ error: message || fallbackMessage });
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '10mb' }));

  app.post('/api/gemini/quick-estimate', async (req, res) => {
    try {
      const foodDescription = req.body?.foodDescription;
      if (typeof foodDescription !== 'string' || !foodDescription.trim()) {
        res.status(400).json({ error: 'Please enter a food name or meal description.' });
        return;
      }
      if (foodDescription.length > 1000) {
        res.status(400).json({ error: 'Food description is too long (max 1000 characters).' });
        return;
      }
      const result = await estimateQuickMealServer(foodDescription);
      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Failed to estimate macros with AI.');
    }
  });

  app.post('/api/gemini/analyze-food', async (req, res) => {
    try {
      const imageBase64 = req.body?.imageBase64;
      const promptText = req.body?.promptText;

      if (imageBase64 !== undefined && typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Invalid image payload.' });
        return;
      }
      if (promptText !== undefined && typeof promptText !== 'string') {
        res.status(400).json({ error: 'Invalid prompt text payload.' });
        return;
      }
      if (typeof promptText === 'string' && promptText.length > 2000) {
        res.status(400).json({ error: 'Food description is too long (max 2000 characters).' });
        return;
      }
      if (!imageBase64 && (!promptText || !promptText.trim())) {
        res.status(400).json({ error: 'Please provide either an image or a food description.' });
        return;
      }

      const result = await analyzeFoodImageServer(imageBase64, promptText);
      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Failed to analyze food with Gemini AI.');
    }
  });

  app.post('/api/gemini/refine-food', async (req, res) => {
    try {
      const currentAnalysis = req.body?.currentAnalysis;
      const refinementNote = req.body?.refinementNote;
      const imageBase64 = req.body?.imageBase64;

      if (!currentAnalysis || typeof currentAnalysis !== 'object') {
        res.status(400).json({ error: 'Invalid currentAnalysis payload.' });
        return;
      }
      if (typeof refinementNote !== 'string' || !refinementNote.trim()) {
        res.status(400).json({ error: 'Please enter a refinement note or ingredient to add.' });
        return;
      }
      if (refinementNote.length > 1000) {
        res.status(400).json({ error: 'Refinement note is too long (max 1000 characters).' });
        return;
      }
      if (imageBase64 !== undefined && typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Invalid image payload.' });
        return;
      }

      const result = await refineFoodAnalysisServer(currentAnalysis, refinementNote, imageBase64);
      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Failed to refine meal breakdown.');
    }
  });

  app.post('/api/gemini/insights', async (req, res) => {
    try {
      const userProfile = req.body?.userProfile;
      const loggedMeals = req.body?.loggedMeals;

      if (!userProfile || typeof userProfile !== 'object') {
        res.status(400).json({ error: 'Invalid userProfile payload.' });
        return;
      }
      if (!Array.isArray(loggedMeals)) {
        res.status(400).json({ error: 'Invalid loggedMeals payload.' });
        return;
      }

      const result = await fetchNutritionInsightsServer(userProfile, loggedMeals);
      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Failed to generate nutrition insights.');
    }
  });

  app.post('/api/gemini/lookup-ingredient', async (req, res) => {
    try {
      const itemQuery = req.body?.itemQuery;
      if (typeof itemQuery !== 'string' || !itemQuery.trim()) {
        res.status(400).json({ error: 'Please enter an ingredient or food item to add.' });
        return;
      }
      if (itemQuery.length > 500) {
        res.status(400).json({ error: 'Item description is too long (max 500 characters).' });
        return;
      }
      const items = await lookupIngredientNutritionServer(itemQuery);
      res.json({ items });
    } catch (err) {
      handleApiError(res, err, 'Failed to look up ingredient nutrition.');
    }
  });

  app.post('/api/gemini/verify-key', async (req, res) => {
    try {
      const apiKey = req.body?.apiKey;
      if (apiKey !== undefined && typeof apiKey !== 'string') {
        res.status(400).json({ error: 'Invalid API key payload.' });
        return;
      }
      if (typeof apiKey === 'string' && apiKey.length > 500) {
        res.status(400).json({ error: 'API key payload is too long.' });
        return;
      }
      const result = await verifyGeminiApiKeyServer(apiKey);
      res.json(result);
    } catch (err) {
      handleApiError(res, err, 'Unable to verify that Gemini API key.');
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
