import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { PROBLEM } from './problem.js';
import { SessionStore } from './stateMachine.js';
import { processTutorTurn } from './tutorService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '..', 'public');

export function getPublicProblem() {
  return {
    title: PROBLEM.title,
    array: PROBLEM.array,
    target: PROBLEM.target,
    initialLow: PROBLEM.initialLow,
    initialHigh: PROBLEM.initialHigh,
    rulesText: PROBLEM.rulesText,
    promptQuestion: PROBLEM.promptQuestion
  };
}

export function createApp({ evaluator } = {}) {
  const app = express();
  const store = new SessionStore();

  app.use(express.json({ limit: '32kb' }));
  app.use(express.static(publicDir));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/problem', (_req, res) => {
    res.json({ problem: getPublicProblem() });
  });

  app.post('/api/session', (req, res) => {
    const requestedId =
      typeof req.body?.sessionId === 'string' && req.body.sessionId.trim()
        ? req.body.sessionId.trim()
        : undefined;
    const { sessionId, state } = store.getOrCreate(requestedId);
    res.json({
      sessionId,
      state,
      problem: getPublicProblem()
    });
  });

  app.post('/api/reset', (req, res) => {
    const requestedId =
      typeof req.body?.sessionId === 'string' && req.body.sessionId.trim()
        ? req.body.sessionId.trim()
        : undefined;
    const { sessionId, state } = store.reset(requestedId);
    res.json({
      sessionId,
      state
    });
  });

  app.post('/api/tutor', async (req, res) => {
    try {
      const requestedId =
        typeof req.body?.sessionId === 'string' && req.body.sessionId.trim()
          ? req.body.sessionId.trim()
          : undefined;
      const action = req.body?.action === 'show_solution' ? 'show_solution' : 'submit';
      const message =
        typeof req.body?.message === 'string' ? req.body.message.slice(0, 2000) : '';

      const { sessionId, state } = store.getOrCreate(requestedId);

      const result = await processTutorTurn({
        state,
        userMessage: message,
        action,
        ...(evaluator ? { evaluator } : {})
      });

      if (result.alreadyCompleted) {
        return res.status(409).json({
          error: result.reply,
          sessionId,
          ...result
        });
      }

      return res.json({
        sessionId,
        ...result
      });
    } catch (err) {
      return res.status(500).json({
        error: 'Unexpected server error while processing your submission.'
      });
    }
  });

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  const port = Number(process.env.PORT || 3000);
  const app = createApp();
  app.listen(port, () => {
    console.log(`Binary Search Tutor running at http://localhost:${port}`);
  });
}
