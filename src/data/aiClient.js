// Talks to the Python AI server (ai-server/). In development Vite forwards /api to http://localhost:8000,
// so the Foundry API key stays on the server and never reaches the browser.

export async function aiHealth() {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { ok: false };
    return await res.json();
  } catch {
    return { ok: false };
  }
}

/**
 * Streams an answer. Calls onSources(list) once, onDelta(text) for every piece, and resolves with
 * { cached, ms } when done. Throws an Error with a readable message on failure.
 */
export async function streamChat({ question, history, customer, signal }, { onSources, onDelta }) {
  let res;
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, history, customer }),
      signal,
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error('Cannot reach the AI server. Start it with: cd ai-server, then python -m uvicorn app.main:app --port 8000');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (body.detail) throw new Error(body.detail);
    // The Vite proxy answers 500/502/504 itself when nothing is listening on port 8000.
    if ([500, 502, 503, 504].includes(res.status)) {
      throw new Error('Cannot reach the AI server. Start it with: cd ai-server, then python -m uvicorn app.main:app --port 8000');
    }
    throw new Error(`AI server error (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result = {};
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (msg.type === 'sources') onSources(msg.sources);
      else if (msg.type === 'delta') onDelta(msg.text);
      else if (msg.type === 'error') throw new Error(msg.message);
      else if (msg.type === 'done') result = msg;
    }
  }
  return result;
}

/** Sends one claim file to the AI server and returns its recommendation (it changes nothing by itself). */
export async function assessClaimWithAi(payload) {
  let res;
  try {
    res = await fetch('/api/claims/assess', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('Cannot reach the AI server. Start it with: cd ai-server, then python -m uvicorn app.main:app --port 8000');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (body.detail) throw new Error(typeof body.detail === 'string' ? body.detail : 'The claim data was rejected by the AI server');
    if ([500, 502, 503, 504].includes(res.status)) {
      throw new Error('Cannot reach the AI server. Start it with: cd ai-server, then python -m uvicorn app.main:app --port 8000');
    }
    throw new Error(`AI server error (${res.status})`);
  }
  return res.json();
}

/** The logged-in customer's policies and claims, trimmed to what the assistant needs. */
export function customerContext(user, policies, claims) {
  if (!user) return null;
  return {
    name: user.fullName,
    policies: policies.slice(0, 10).map((p) => ({
      policyNumber: p.policyNumber || p.applicationNumber,
      productName: p.productName,
      categoryCode: p.categoryCode,
      status: p.status,
      sumInsured: p.sumInsured,
      premiumAmount: p.premiumAmount,
      paymentFrequency: p.paymentFrequency,
      startDate: p.startDate,
      endDate: p.endDate,
      riders: p.insured?.riders || [],
    })),
    claims: claims.slice(0, 10).map((c) => ({
      claimNumber: c.claimNumber,
      claimTypeLabel: c.claimTypeLabel,
      policyNumber: c.policyNumber,
      status: c.status,
      claimedAmount: c.claimedAmount,
      approvedAmount: c.approvedAmount,
      missingDocuments: c.missingDocuments,
    })),
  };
}
