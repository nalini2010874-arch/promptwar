# AI Learning Companion: Binary Search Tutor

A minimal, reliable full-stack Node.js + Express web application for practicing Binary Search with a server-enforced state machine and Gemini 2.5 Flash (`@google/genai`) evaluation.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure your Gemini API key:
   ```bash
   cp .env.example .env
   # Set GEMINI_API_KEY in .env
   ```
3. Run the server:
   ```bash
   npm start
   ```
   Open http://localhost:3000 in your browser.

## Testing

```bash
npm test
```

## Architecture

- `src/problem.js`: Fixed Binary Search problem (`[3, 8, 12, 17, 23, 31, 38, 42, 56]`, target `31`), rules, reference trace, and progressive hints.
- `src/stateMachine.js`: Server-enforced state machine (`turnCount: 0..3`, `hintCount: 0..2`, `clarificationUsed`, `status: 'active' | 'completed'`), prompt-injection guardrails, and session store.
- `src/geminiClient.js`: Server-side `@google/genai` client (`gemini-2.5-flash`) with structured JSON output schema and timeout handling (`process.env.GEMINI_API_KEY` never leaves the server).
- `src/fallbackEvaluator.js`: Deterministic rule-based fallback evaluator used whenever the Gemini API fails, times out, or is unconfigured.
- `src/tutorService.js`: Orchestrates evaluation, fallback labeling, and state transitions.
- `src/server.js`: Express app serving `/api/tutor`, `/api/session`, `/api/reset`, `/api/problem`, `/api/health`, and `public/`.
- `public/`: Pinned Problem Card, scrollable chat history, highlighted Summary Card, and bottom input controls.
