// Shared step-sequence wizard: renders a configurable sequence of steps, each
// performing an HTTP call and displaying its raw request/response (plus any
// decoded JWT found in an obvious token field). A non-2xx response is a valid,
// distinctly-styled step outcome, not a wizard failure.
//
// Config shape:
//   renderWizard(container, {
//     steps: [
//       {
//         label: 'Step title',
//         description: 'optional prose shown above the Run button',
//         autoRun: false,                               // optional: click "Run" for the user once the step renders
//         run: async () => ({
//           request: { method, url, headers, body },   // body/headers optional
//           response: { status, headers, body },       // body may be any JSON-serializable value or a string
//         }),
//       },
//       ...
//     ],
//   })
//
// `run` may throw; the wizard displays the thrown error as a denied/error outcome
// rather than propagating it.

function decodeJwtPayload(jwt) {
  try {
    const payload = jwt.split('.')[1];
    const padded = payload.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(padded);
    return JSON.parse(bin);
  } catch {
    return null;
  }
}

function findJwts(body) {
  if (!body || typeof body !== 'object') return [];
  const candidates = ['access_token', 'id_token', 'refresh_token', 'rpt', 'token'];
  return candidates
    .filter((key) => typeof body[key] === 'string' && body[key].split('.').length === 3)
    .map((key) => ({ key, claims: decodeJwtPayload(body[key]) }))
    .filter((entry) => entry.claims !== null);
}

function pretty(value) {
  if (value === undefined) return '(none)';
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value;
    }
  }
  return JSON.stringify(value, null, 2);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderExchange(card, title, exchange) {
  const block = el('div', 'wizard-exchange');
  block.appendChild(el('h4', null, title));
  const pre = el('pre', 'wizard-pre', pretty(exchange));
  block.appendChild(pre);
  card.appendChild(block);
}

function renderOutcome(card, step, result, error) {
  const outcomeBox = el('div', 'wizard-outcome');

  if (error) {
    outcomeBox.classList.add('wizard-outcome-error');
    outcomeBox.appendChild(el('strong', null, 'Step failed to run'));
    outcomeBox.appendChild(el('pre', 'wizard-pre', String(error && error.message ? error.message : error)));
    card.appendChild(outcomeBox);
    return;
  }

  const status = result.response && result.response.status;
  const ok = typeof status === 'number' && status >= 200 && status < 300;
  outcomeBox.classList.add(ok ? 'wizard-outcome-success' : 'wizard-outcome-denied');
  outcomeBox.appendChild(el('strong', null, ok ? `Success (${status})` : `Denied / error (${status ?? 'n/a'})`));
  card.appendChild(outcomeBox);

  renderExchange(card, 'Request', result.request);
  renderExchange(card, 'Response', result.response);

  const jwts = findJwts(result.response && result.response.body);
  jwts.forEach(({ key, claims }) => {
    renderExchange(card, `Decoded ${key}`, claims);
  });
}

export function renderWizard(container, config) {
  container.innerHTML = '';
  const list = el('div', 'wizard-steps');
  container.appendChild(list);

  config.steps.forEach((step, index) => {
    const card = el('div', 'wizard-card');
    card.appendChild(el('h3', null, `Step ${index + 1}: ${step.label}`));
    if (step.description) {
      card.appendChild(el('p', 'wizard-description', step.description));
    }

    const runButton = el('button', 'wizard-run', 'Run this step');
    card.appendChild(runButton);

    const resultHolder = el('div', 'wizard-result');
    card.appendChild(resultHolder);

    runButton.addEventListener('click', async () => {
      runButton.disabled = true;
      runButton.textContent = 'Running…';
      resultHolder.innerHTML = '';
      try {
        const result = await step.run();
        renderOutcome(resultHolder, step, result, null);
      } catch (err) {
        renderOutcome(resultHolder, step, null, err);
      } finally {
        runButton.disabled = false;
        runButton.textContent = 'Run again';
      }
    });

    list.appendChild(card);

    if (step.autoRun) {
      // Deferred so the card is attached to the DOM before we simulate the click.
      setTimeout(() => runButton.click(), 0);
    }
  });
}
