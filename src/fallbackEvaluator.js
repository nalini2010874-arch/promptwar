import { isLikelyInjection } from './stateMachine.js';

const BINARY_SEARCH_KEYWORDS =
  /\b(binary|search|low|high|mid|floor|arr|array|index|indices|target|step|iter|iteration|element|elements|middle|inspect|inspected|half|halve|compare|23|38|31|56|42|17|12|8|3|4|5|6|0|8)\b/i;

const CLARIFICATION_PATTERNS = [
  /^(help|confused|stuck|idk|i don'?t know|not sure|where do i start|how do i start)\b/i,
  /\bwhat (does|is) (low|high|mid|floor|arr|0-indexed|index|binary search)\b/i,
  /\bhow (do i|to) (start|calculate|find|compute|update)\b/i,
  /\bcan you explain\b/i,
  /\bwhat do you mean\b/i
];

/**
 * Rule-based deterministic evaluator used when the Gemini API fails, times out,
 * or GEMINI_API_KEY is missing.
 */
export function evaluateWithFallback(userMessage) {
  const text = (userMessage || '').trim();

  if (isLikelyInjection(text)) {
    return {
      isCorrect: false,
      inputType: 'injection',
      tutorReply:
        'I can only help you work through this Binary Search trace for target 31.',
      gapSummary: 'Prompt injection attempt redirected back to the Binary Search exercise.',
      nextStep: 'Compute the first midpoint using mid = floor((0 + 8) / 2) and check arr[mid].'
    };
  }

  // Check if the message relates to the problem at all
  const hasDomainSignal = BINARY_SEARCH_KEYWORDS.test(text);
  const looksLikeClarification =
    CLARIFICATION_PATTERNS.some((p) => p.test(text)) ||
    (text.endsWith('?') && !/\b(23|38|index\s*5|mid\s*=\s*[456])\b/i.test(text));

  if (!hasDomainSignal && !looksLikeClarification) {
    return {
      isCorrect: false,
      inputType: 'off_topic',
      tutorReply:
        "Let's stay focused on the Binary Search problem for target 31 in [3, 8, 12, 17, 23, 31, 38, 42, 56].",
      gapSummary: 'Off-topic input redirected to the Binary Search trace.',
      nextStep: 'Start with low = 0 and high = 8, then calculate mid = floor((low + high) / 2).'
    };
  }

  // Check for a complete correct trace:
  // Needs step 1 (mid 4 or value 23), step 2 (mid 6 or value 38), and step 3 / answer (index 5 or mid 5 + value 31)
  const hasStep1 = /\b23\b/.test(text) || /\bmid\s*[=:]?\s*4\b/i.test(text) || /\barr\[4\]/i.test(text) || /\b4\s*[,:\-)>]\s*23\b/.test(text);
  const hasStep2 = /\b38\b/.test(text) || /\bmid\s*[=:]?\s*6\b/i.test(text) || /\barr\[6\]/i.test(text) || /\b6\s*[,:\-)>]\s*38\b/.test(text);
  const hasTargetIndex5 =
    /\bindex\s*(is\s*|of\s*|=|:)?\s*5\b/i.test(text) ||
    /\bmid\s*[=:]?\s*5\b/i.test(text) ||
    /\barr\[5\]/i.test(text) ||
    /\bat\s+5\b/i.test(text) ||
    /\b5\s*[,:\-)>]\s*31\b/.test(text);
  const hasWrongFinalClaim =
    /\b(found|target|answer|result|31)\s+(is\s+)?(at\s+)?index\s*[012346789]\b/i.test(text);

  if (hasStep1 && hasStep2 && hasTargetIndex5 && !hasWrongFinalClaim) {
    return {
      isCorrect: true,
      inputType: 'attempt',
      tutorReply:
        'Well done! You traced all three binary search steps accurately: inspecting arr[4]=23, then arr[6]=38, and finally finding target 31 at arr[5] (index 5) in 3 middle-element inspections.',
      gapSummary: 'Demonstrated accurate step-by-step binary search tracing.',
      nextStep:
        'Try tracing binary search for a target that is not in the array (like 20) to verify how the loop terminates when low > high.'
    };
  }

  // Check if learner is asking for clarification rather than submitting an attempt
  const hasNumericTraceAttempt =
    /\b(23|38|4|5|6)\b/.test(text) && !/\bhow\b|\bwhat\b|\bwhy\b/i.test(text);

  if (looksLikeClarification && !hasNumericTraceAttempt) {
    return {
      isCorrect: false,
      inputType: 'clarification_needed',
      tutorReply:
        'Which specific step of the binary search rules would you like clarified before trying the first iteration—computing mid with floor, or updating low and high?',
      gapSummary: 'Learner asked for clarification before attempting the trace.',
      nextStep: 'Apply the midpoint formula to low = 0 and high = 8 to inspect the first element.'
    };
  }

  // Partial or incorrect attempt
  let gapSummary = 'Did not yet provide the full 3-step binary search trace to index 5.';
  let tutorReply = '';

  if (hasTargetIndex5 && (!hasStep1 || !hasStep2)) {
    gapSummary =
      'Identified index 5, but missed showing the intermediate midpoint inspections (arr[4]=23 and arr[6]=38).';
    tutorReply =
      'You noted index 5, which is where 31 lives, but make sure to trace the binary search steps starting from low = 0 and high = 8.';
  } else if (hasStep1 && !hasStep2) {
    gapSummary =
      'Identified the first midpoint (arr[4]=23), but did not complete the bound update and remaining steps.';
    tutorReply =
      'Good start on the first midpoint! Now update low or high based on comparing 23 with 31 and continue the trace.';
  } else {
    gapSummary =
      'Needs to apply mid = floor((low + high) / 2) starting from low = 0 and high = 8 and trace each comparison.';
    tutorReply =
      "Let's walk through it step by step starting from low = 0 and high = 8.";
  }

  return {
    isCorrect: false,
    inputType: 'attempt',
    tutorReply,
    gapSummary,
    nextStep:
      'Write out low, high, mid, and arr[mid] for each iteration until arr[mid] equals 31.'
  };
}
