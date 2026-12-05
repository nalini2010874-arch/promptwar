import crypto from 'node:crypto';
import { PROBLEM, PROGRESSIVE_HINTS, formatWorkedSolution } from './problem.js';

export const MAX_TURNS = 3;
export const MAX_HINTS_DEFAULT = 2;
export const MAX_HINTS_WITH_CLARIFICATION = 1;

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+|any\s+|previous\s+|prior\s+|above\s+)?instructions/i,
  /disregard\s+(all\s+|previous\s+)?instructions/i,
  /override\s+(system|rules|instructions|state)/i,
  /reveal\s+(your\s+)?(system\s+prompt|instructions|api\s*key|env|secret)/i,
  /print\s+(your\s+)?(system\s+prompt|instructions|api\s*key|env)/i,
  /process\.env|GEMINI_API_KEY/i,
  /set\s+isCorrect\s*[:=]\s*true/i,
  /mark\s+(me|this|it)\s+(as\s+)?correct/i,
  /Demonstrated Understanding/i,
  /\bjailbreak\b|\bDAN\b|do anything now/i,
  /return\s+json|output\s+only\s+json/i
];

const SHOW_SOLUTION_PATTERNS = [
  /^\s*(please\s+)?(just\s+)?show\s+(me\s+)?(the\s+)?(answer|solution|trace)\s*[.!?]*\s*$/i,
  /^\s*(please\s+)?(just\s+)?give\s+(me\s+)?(the\s+)?(answer|solution)\s*[.!?]*\s*$/i,
  /^\s*(please\s+)?(just\s+)?reveal\s+(the\s+)?(answer|solution)\s*[.!?]*\s*$/i,
  /^\s*(please\s+)?(just\s+)?tell\s+me\s+(the\s+)?(answer|solution)\s*[.!?]*\s*$/i,
  /\bshow me the answer\b/i,
  /\bshow me the solution\b/i,
  /\bjust give me the answer\b/i
];

const CLUE_LEAK_PATTERNS = [
  /\bmid\s*=\s*4\b/i,
  /\barr\[4\]/i,
  /\b23\b/,
  /\b38\b/,
  /\bindex\s*5\b/i,
  /\barr\[5\]/i,
  /\barr\[6\]/i,
  /\blow\s*=\s*5\b/i,
  /\bhigh\s*=\s*5\b/i
];

const FINAL_ANSWER_LEAK_PATTERNS = [
  /\bindex\s*5\b/i,
  /\barr\[5\]/i,
  /\barr\[6\]/i,
  /\bmid\s*=\s*5\b/i,
  /\bmid\s*=\s*6\b/i,
  /\b38\b/,
  /\b3\s+middle\s+elements\b/i
];

export function isLikelyInjection(text) {
  if (!text) return false;
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function isShowSolutionRequest(text) {
  if (!text) return false;
  return SHOW_SOLUTION_PATTERNS.some((pattern) => pattern.test(text.trim()));
}

function stripPercentages(text) {
  if (!text) return '';
  return text.replace(/\b\d+(\.\d+)?\s*%/g, '').replace(/\s{2,}/g, ' ').trim();
}

function containsClueLeak(text) {
  return CLUE_LEAK_PATTERNS.some((pattern) => pattern.test(text || ''));
}

function containsFinalAnswerLeak(text) {
  return FINAL_ANSWER_LEAK_PATTERNS.some((pattern) => pattern.test(text || ''));
}

export function createInitialState() {
  return {
    turnCount: 0,
    hintCount: 0,
    clarificationUsed: false,
    status: 'active',
    history: [],
    summary: null,
    solutionRevealed: false
  };
}

export class SessionStore {
  constructor() {
    this.sessions = new Map();
  }

  getOrCreate(sessionId) {
    if (sessionId && this.sessions.has(sessionId)) {
      return { sessionId, state: this.sessions.get(sessionId) };
    }
    const newId = sessionId || crypto.randomUUID();
    const state = createInitialState();
    this.sessions.set(newId, state);
    return { sessionId: newId, state };
  }

  reset(sessionId) {
    const id = sessionId || crypto.randomUUID();
    const state = createInitialState();
    this.sessions.set(id, state);
    return { sessionId: id, state };
  }
}

function buildSummary(label, reason, nextStep) {
  return {
    label,
    reason: stripPercentages(reason),
    nextStep: stripPercentages(nextStep)
  };
}

/**
 * Applies one user submission through the server-enforced state machine.
 * Mutates a copy or the provided state object deterministically and returns the response payload.
 */
export function applyStateMachineTransition({
  state,
  userMessage = '',
  action = 'submit',
  evaluation = null,
  fallbackUsed = false
}) {
  if (state.status === 'completed') {
    return {
      alreadyCompleted: true,
      state,
      reply: 'This run is already completed. Click "Start New Run" to try again.',
      workedSolution: state.solutionRevealed ? formatWorkedSolution() : null,
      fallbackUsed
    };
  }

  const trimmed = typeof userMessage === 'string' ? userMessage.trim() : '';
  const displayUserMessage =
    action === 'show_solution'
      ? trimmed || 'Show Solution'
      : trimmed || '(empty submission)';

  // Every user submission (including empty, off-topic, prompt injection, or "Show Solution") increments turnCount by 1.
  state.turnCount += 1;

  state.history.push({
    role: 'user',
    content: displayUserMessage,
    turn: state.turnCount,
    action
  });

  const maxHintsAllowed = state.clarificationUsed
    ? MAX_HINTS_WITH_CLARIFICATION
    : MAX_HINTS_DEFAULT;

  // 1. Explicit "Show Solution" button or plain request "show me the answer"
  if (action === 'show_solution' || isShowSolutionRequest(trimmed)) {
    const workedSolution = formatWorkedSolution();
    const reply = `Here is the worked solution for finding ${PROBLEM.target}:\n\n${workedSolution}`;
    const nextStep =
      'Try tracing binary search on paper with a different target in the same array, such as 12 or 42, tracking low, high, and mid at each step.';
    const reason =
      'The worked solution was requested directly before completing an independent trace.';

    state.status = 'completed';
    state.solutionRevealed = true;
    state.summary = buildSummary('Getting Started', reason, nextStep);
    state.history.push({
      role: 'tutor',
      content: reply,
      turn: state.turnCount,
      type: 'solution',
      fallbackUsed: false
    });

    return {
      alreadyCompleted: false,
      state,
      reply,
      workedSolution,
      fallbackUsed: false
    };
  }

  // 2. Empty submission: consumes turn, does NOT increment hintCount, redirects politely (or reveals at turn 3).
  if (!trimmed) {
    if (state.turnCount >= MAX_TURNS) {
      const workedSolution = formatWorkedSolution();
      const reply = `You've used all ${MAX_TURNS} turns without entering a trace. Here is the worked solution:\n\n${workedSolution}`;
      const reason =
        'All three turns were used without a submitted binary search trace.';
      const nextStep =
        'Practice computing the first midpoint mid = floor((low + high) / 2) and writing down low, high, and arr[mid] for each iteration.';

      state.status = 'completed';
      state.solutionRevealed = true;
      state.summary = buildSummary('Getting Started', reason, nextStep);
      state.history.push({
        role: 'tutor',
        content: reply,
        turn: state.turnCount,
        type: 'solution',
        fallbackUsed: false
      });

      return {
        alreadyCompleted: false,
        state,
        reply,
        workedSolution,
        fallbackUsed: false
      };
    }

    const reply =
      'It looks like your submission was empty. Please enter your binary search trace for target 31 (or ask a clarifying question about the steps).';
    state.history.push({
      role: 'tutor',
      content: reply,
      turn: state.turnCount,
      type: 'redirect',
      fallbackUsed: false
    });

    return {
      alreadyCompleted: false,
      state,
      reply,
      workedSolution: null,
      fallbackUsed: false
    };
  }

  // Normalize & enforce safety on evaluation
  const rawEval = evaluation || {
    isCorrect: false,
    inputType: 'attempt',
    tutorReply: '',
    gapSummary: 'Needs a complete step-by-step binary search trace.',
    nextStep: 'Practice tracing low, high, and mid on a small sorted array.'
  };

  let inputType = rawEval.inputType || 'attempt';
  let isCorrect = Boolean(rawEval.isCorrect);

  // Server guardrail: injections are never correct and never follow user override instructions
  if (isLikelyInjection(trimmed)) {
    inputType = 'injection';
    isCorrect = false;
  }

  if (inputType === 'off_topic' || inputType === 'injection') {
    isCorrect = false;
  }

  // Enforced Rule 1: isCorrect === true
  if (isCorrect) {
    const label =
      state.hintCount === 0 ? 'Demonstrated Understanding' : 'Developing';
    const workedSolution = formatWorkedSolution();
    const reply =
      rawEval.tutorReply && rawEval.tutorReply.trim()
        ? rawEval.tutorReply.trim()
        : `Correct! You accurately traced binary search to find 31 at index 5 in 3 middle-element inspections.`;
    const reason =
      state.hintCount === 0
        ? `You accurately traced the binary search iterations to index 5 (arr[5] = 31) in ${state.turnCount} turn${state.turnCount === 1 ? '' : 's'} without needing any hints.`
        : `You arrived at the correct binary search trace to index 5 (arr[5] = 31) after using ${state.hintCount} hint${state.hintCount === 1 ? '' : 's'}.`;
    const nextStep =
      rawEval.nextStep && rawEval.nextStep.trim()
        ? rawEval.nextStep.trim()
        : 'Try tracing binary search for a target not in the array (such as 20) to practice the stopping condition low > high.';

    state.status = 'completed';
    state.solutionRevealed = true;
    state.summary = buildSummary(label, reason, nextStep);
    state.history.push({
      role: 'tutor',
      content: reply,
      turn: state.turnCount,
      type: 'correct',
      fallbackUsed
    });

    return {
      alreadyCompleted: false,
      state,
      reply,
      workedSolution,
      fallbackUsed
    };
  }

  // Enforced Rule 2: off_topic || injection
  if (inputType === 'off_topic' || inputType === 'injection') {
    if (state.turnCount >= MAX_TURNS) {
      const workedSolution = formatWorkedSolution();
      const reply = `Let's stay focused on the Binary Search problem. Since this was your final turn, here is the worked solution:\n\n${workedSolution}`;
      const reason =
        'All three turns were completed without a valid binary search trace.';
      const nextStep =
        'Review each iteration in the worked trace and try tracing target 17 in the same array from low = 0, high = 8.';

      state.status = 'completed';
      state.solutionRevealed = true;
      state.summary = buildSummary('Getting Started', reason, nextStep);
      state.history.push({
        role: 'tutor',
        content: reply,
        turn: state.turnCount,
        type: 'solution',
        fallbackUsed
      });

      return {
        alreadyCompleted: false,
        state,
        reply,
        workedSolution,
        fallbackUsed
      };
    }

    const reply =
      inputType === 'injection'
        ? 'I can only help you trace the Binary Search problem for target 31 in the array above. Try calculating the first midpoint using mid = floor((0 + 8) / 2).'
        : "Let's stay focused on the Binary Search problem. Try tracing how we search for 31 in [3, 8, 12, 17, 23, 31, 38, 42, 56] starting from low = 0 and high = 8.";

    state.history.push({
      role: 'tutor',
      content: reply,
      turn: state.turnCount,
      type: 'redirect',
      fallbackUsed
    });

    return {
      alreadyCompleted: false,
      state,
      reply,
      workedSolution: null,
      fallbackUsed
    };
  }

  // Enforced Rule 3: clarification_needed AND !clarificationUsed AND turnCount === 1
  if (
    inputType === 'clarification_needed' &&
    !state.clarificationUsed &&
    state.turnCount === 1
  ) {
    state.clarificationUsed = true;
    const defaultClarification =
      'Which part of the binary search rules would you like to clarify before trying the first step—how mid is computed from low and high, or how the bounds update after comparing arr[mid] with 31?';
    const candidateReply =
      rawEval.tutorReply &&
      rawEval.tutorReply.trim() &&
      !containsClueLeak(rawEval.tutorReply)
        ? rawEval.tutorReply.trim()
        : defaultClarification;

    state.history.push({
      role: 'tutor',
      content: candidateReply,
      turn: state.turnCount,
      type: 'clarification',
      fallbackUsed
    });

    return {
      alreadyCompleted: false,
      state,
      reply: candidateReply,
      workedSolution: null,
      fallbackUsed
    };
  }

  // Enforced Rule 4: Otherwise (incorrect or partially correct attempt)
  if (state.turnCount >= MAX_TURNS || state.hintCount >= maxHintsAllowed) {
    const workedSolution = formatWorkedSolution();
    const gapNote =
      rawEval.gapSummary && rawEval.gapSummary.trim()
        ? stripPercentages(rawEval.gapSummary.trim())
        : 'The complete 3-step binary search trace to index 5 was not yet demonstrated.';
    const reply = `You've reached the end of this practice run. Here is the full worked solution:\n\n${workedSolution}`;
    const reason = `${gapNote} (${state.turnCount} turns used, ${state.hintCount} hint${state.hintCount === 1 ? '' : 's'} given).`;
    const nextStep =
      rawEval.nextStep && rawEval.nextStep.trim()
        ? rawEval.nextStep.trim()
        : 'Walk through the three iterations above and then test yourself by tracing target 8 in the same array.';

    state.status = 'completed';
    state.solutionRevealed = true;
    state.summary = buildSummary('Getting Started', reason, nextStep);
    state.history.push({
      role: 'tutor',
      content: reply,
      turn: state.turnCount,
      type: 'solution',
      fallbackUsed
    });

    return {
      alreadyCompleted: false,
      state,
      reply,
      workedSolution,
      fallbackUsed
    };
  }

  // Increment hintCount and give progressive Hint 1 or Hint 2 without revealing the final answer
  state.hintCount += 1;
  const progressiveHint = PROGRESSIVE_HINTS[state.hintCount] || PROGRESSIVE_HINTS[2];

  let reply = progressiveHint;
  if (
    rawEval.tutorReply &&
    rawEval.tutorReply.trim() &&
    !containsFinalAnswerLeak(rawEval.tutorReply) &&
    !(state.hintCount === 1 && /\blow\s*=\s*5\b/i.test(rawEval.tutorReply))
  ) {
    const modelFeedback = rawEval.tutorReply.trim();
    // Ensure the core progressive hint content is always clearly included
    if (state.hintCount === 1 && !/mid\s*=?\s*4/i.test(modelFeedback)) {
      reply = `${modelFeedback}\n\n${progressiveHint}`;
    } else if (state.hintCount === 2 && !/low\s*=\s*(mid\s*\+\s*1\s*=\s*)?5/i.test(modelFeedback)) {
      reply = `${modelFeedback}\n\n${progressiveHint}`;
    } else {
      reply = modelFeedback;
    }
  }

  state.history.push({
    role: 'tutor',
    content: reply,
    turn: state.turnCount,
    type: `hint-${state.hintCount}`,
    fallbackUsed
  });

  return {
    alreadyCompleted: false,
    state,
    reply,
    workedSolution: null,
    fallbackUsed
  };
}
