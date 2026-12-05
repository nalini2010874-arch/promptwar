import { evaluateWithGemini } from './geminiClient.js';
import { evaluateWithFallback } from './fallbackEvaluator.js';
import {
  applyStateMachineTransition,
  isLikelyInjection,
  isShowSolutionRequest
} from './stateMachine.js';

/**
 * Coordinates Gemini evaluation, deterministic fallback on failure/timeout,
 * and strict server-side state machine enforcement.
 */
export async function processTutorTurn({
  state,
  userMessage = '',
  action = 'submit',
  evaluator = evaluateWithGemini
}) {
  if (state.status === 'completed') {
    return applyStateMachineTransition({
      state,
      userMessage,
      action,
      evaluation: null,
      fallbackUsed: false
    });
  }

  const trimmed = typeof userMessage === 'string' ? userMessage.trim() : '';

  // Direct fast-path for explicit Show Solution, empty input, or obvious prompt injection
  if (
    action === 'show_solution' ||
    isShowSolutionRequest(trimmed) ||
    !trimmed ||
    isLikelyInjection(trimmed)
  ) {
    const evaluation = trimmed ? evaluateWithFallback(trimmed) : null;
    return applyStateMachineTransition({
      state,
      userMessage: trimmed,
      action,
      evaluation,
      fallbackUsed: false
    });
  }

  let evaluation;
  let fallbackUsed = false;
  let fallbackReason = null;

  try {
    evaluation = await evaluator({
      userMessage: trimmed,
      history: state.history,
      state
    });
  } catch (err) {
    fallbackUsed = true;
    fallbackReason = err?.message || 'Gemini API unavailable';
    evaluation = evaluateWithFallback(trimmed);
  }

  const result = applyStateMachineTransition({
    state,
    userMessage: trimmed,
    action,
    evaluation,
    fallbackUsed
  });

  return {
    ...result,
    fallbackReason
  };
}
