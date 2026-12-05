const DEFAULT_ARRAY = [3, 8, 12, 17, 23, 31, 38, 42, 56];

const arrayStripEl = document.getElementById('array-strip');
const turnPillEl = document.getElementById('turn-pill');
const hintPillEl = document.getElementById('hint-pill');
const clarificationPillEl = document.getElementById('clarification-pill');
const statusPillEl = document.getElementById('status-pill');

const chatStageEl = document.getElementById('chat-stage');
const chatHistoryEl = document.getElementById('chat-history');
const summaryCardEl = document.getElementById('summary-card');
const summaryLabelHeadingEl = document.getElementById('summary-label-heading');
const understandingBadgeEl = document.getElementById('understanding-badge');
const summaryReasonEl = document.getElementById('summary-reason');
const summaryNextStepEl = document.getElementById('summary-next-step');
const newRunBtnEl = document.getElementById('new-run-btn');

const tutorFormEl = document.getElementById('tutor-form');
const learnerInputEl = document.getElementById('learner-input');
const submitBtnEl = document.getElementById('submit-btn');
const showSolutionBtnEl = document.getElementById('show-solution-btn');
const composerHintEl = document.getElementById('composer-hint');

let sessionId = sessionStorage.getItem('bs_tutor_session_id') || null;
let isBusy = false;
let currentState = {
  turnCount: 0,
  hintCount: 0,
  clarificationUsed: false,
  status: 'active',
  history: [],
  summary: null
};

function renderArray(arr = DEFAULT_ARRAY) {
  arrayStripEl.innerHTML = '';
  arr.forEach((value, idx) => {
    const cell = document.createElement('div');
    cell.className = 'array-cell';
    cell.setAttribute('role', 'listitem');

    const idxSpan = document.createElement('span');
    idxSpan.className = 'array-index';
    idxSpan.textContent = `idx ${idx}`;

    const valSpan = document.createElement('span');
    valSpan.className = 'array-value';
    valSpan.textContent = String(value);

    cell.append(idxSpan, valSpan);
    arrayStripEl.appendChild(cell);
  });
}

function getTypeLabel(type) {
  switch (type) {
    case 'hint-1':
      return 'Hint 1';
    case 'hint-2':
      return 'Hint 2';
    case 'clarification':
      return 'Clarifying Question';
    case 'solution':
      return 'Worked Solution';
    case 'correct':
      return 'Verified Correct';
    case 'redirect':
      return 'Redirect';
    default:
      return null;
  }
}

function createMessageElement({ role, content, type, fallbackUsed }) {
  const wrapper = document.createElement('div');
  wrapper.className = `message ${role}`;

  if (role === 'tutor') {
    const meta = document.createElement('div');
    meta.className = 'message-meta';

    const speaker = document.createElement('span');
    speaker.textContent = 'Binary Search Tutor';
    meta.appendChild(speaker);

    const typeLabel = getTypeLabel(type);
    if (typeLabel) {
      const badge = document.createElement('span');
      badge.className = 'type-badge';
      badge.textContent = typeLabel;
      meta.appendChild(badge);
    }

    if (fallbackUsed) {
      const fallbackBadge = document.createElement('span');
      fallbackBadge.className = 'fallback-badge';
      fallbackBadge.textContent = 'Rule-Based Fallback (Gemini API unavailable)';
      meta.appendChild(fallbackBadge);
    }

    wrapper.appendChild(meta);
  } else {
    const meta = document.createElement('div');
    meta.className = 'message-meta';
    meta.textContent = 'You';
    wrapper.appendChild(meta);
  }

  const body = document.createElement('div');
  body.textContent = content;
  wrapper.appendChild(body);

  return wrapper;
}

function renderSummary(summary) {
  if (!summary) {
    summaryCardEl.classList.add('hidden');
    return;
  }

  summaryCardEl.classList.remove('hidden');
  summaryLabelHeadingEl.textContent = summary.label;
  understandingBadgeEl.textContent = summary.label;
  understandingBadgeEl.className = 'understanding-badge';

  if (summary.label === 'Demonstrated Understanding') {
    understandingBadgeEl.classList.add('demonstrated');
  } else if (summary.label === 'Developing') {
    understandingBadgeEl.classList.add('developing');
  } else {
    understandingBadgeEl.classList.add('getting-started');
  }

  summaryReasonEl.textContent = summary.reason;
  summaryNextStepEl.textContent = summary.nextStep;
}

function renderState(state) {
  currentState = state;
  const maxHints = state.clarificationUsed ? 1 : 2;

  turnPillEl.textContent = `Turns: ${state.turnCount} / 3`;
  hintPillEl.textContent = `Hints: ${state.hintCount} / ${maxHints}`;

  if (state.clarificationUsed) {
    clarificationPillEl.classList.remove('hidden');
  } else {
    clarificationPillEl.classList.add('hidden');
  }

  const isCompleted = state.status === 'completed';
  statusPillEl.textContent = isCompleted ? 'Completed' : 'Active';
  statusPillEl.className = `pill pill-status ${isCompleted ? 'completed' : 'active'}`;

  chatHistoryEl.innerHTML = '';

  // Always show an initial tutor prompt at the top of the conversation
  chatHistoryEl.appendChild(
    createMessageElement({
      role: 'tutor',
      content:
        'Welcome! Trace binary search for target 31 in the 0-indexed array above. Share each step (low, high, mid, arr[mid]) and your final index, or ask a clarifying question if needed.'
    })
  );

  for (const entry of state.history || []) {
    chatHistoryEl.appendChild(createMessageElement(entry));
  }

  if (isCompleted) {
    renderSummary(state.summary);
  } else {
    summaryCardEl.classList.add('hidden');
  }

  updateControls();
  chatStageEl.scrollTop = chatStageEl.scrollHeight;
}

function updateControls() {
  const isCompleted = currentState.status === 'completed';
  const disableInputs = isCompleted || isBusy;

  learnerInputEl.disabled = disableInputs;
  submitBtnEl.disabled = disableInputs;
  showSolutionBtnEl.disabled = disableInputs;

  if (isCompleted) {
    composerHintEl.textContent =
      'Run completed. Review the Summary Card above or click "Start New Run" to practice again.';
  } else if (isBusy) {
    composerHintEl.textContent = 'Evaluating your response...';
  } else {
    composerHintEl.textContent =
      'Press Enter to submit, Shift+Enter for a new line. Up to 3 turns per run.';
  }
}

async function initSession() {
  renderArray(DEFAULT_ARRAY);
  try {
    const res = await fetch('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId })
    });
    const data = await res.json();
    if (data.sessionId) {
      sessionId = data.sessionId;
      sessionStorage.setItem('bs_tutor_session_id', sessionId);
    }
    if (data.problem?.array) {
      renderArray(data.problem.array);
    }
    if (data.state) {
      renderState(data.state);
    }
  } catch {
    renderState(currentState);
  }
}

async function sendTurn(action = 'submit') {
  if (isBusy || currentState.status === 'completed') return;

  const message = action === 'show_solution' ? '' : learnerInputEl.value;
  isBusy = true;
  updateControls();

  try {
    const res = await fetch('/api/tutor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        message,
        action
      })
    });
    const data = await res.json();

    if (data.sessionId) {
      sessionId = data.sessionId;
      sessionStorage.setItem('bs_tutor_session_id', sessionId);
    }

    if (data.state) {
      renderState(data.state);
    }

    if (action === 'submit') {
      learnerInputEl.value = '';
    }
  } catch {
    chatHistoryEl.appendChild(
      createMessageElement({
        role: 'tutor',
        content:
          'Unable to reach the tutor server right now. Please check that the server is running and try again.',
        fallbackUsed: true
      })
    );
    chatStageEl.scrollTop = chatStageEl.scrollHeight;
  } finally {
    isBusy = false;
    updateControls();
    if (currentState.status !== 'completed') {
      learnerInputEl.focus();
    }
  }
}

async function startNewRun() {
  if (isBusy) return;
  isBusy = true;
  updateControls();

  try {
    const res = await fetch('/api/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId })
    });
    const data = await res.json();
    if (data.sessionId) {
      sessionId = data.sessionId;
      sessionStorage.setItem('bs_tutor_session_id', sessionId);
    }
    if (data.state) {
      learnerInputEl.value = '';
      renderState(data.state);
    }
  } finally {
    isBusy = false;
    updateControls();
    learnerInputEl.focus();
  }
}

tutorFormEl.addEventListener('submit', (event) => {
  event.preventDefault();
  sendTurn('submit');
});

learnerInputEl.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendTurn('submit');
  }
});

showSolutionBtnEl.addEventListener('click', () => {
  sendTurn('show_solution');
});

newRunBtnEl.addEventListener('click', () => {
  startNewRun();
});

initSession();
