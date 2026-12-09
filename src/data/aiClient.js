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
export async function streamChat({ question, history, customer, signal }, { onSources, onDelta, onReplace, onGuardrail }) {
  // Prompt validation in the browser too (the server repeats it): obvious problems never leave the page.
  const q = question.trim();
  if (q.length > 1000) throw new Error('Please keep your question under 1000 characters.');
  if (/\b(ignore|disregard|forget)\b.{0,40}\b(previous|above|your|all)\b.{0,40}\b(instructions?|prompts?|rules)\b|\b(system|hidden) prompt\b|\bjailbreak\b/i.test(q)) {
    throw new Error("I can only answer questions about SecureLife insurance. I can't change my instructions or reveal them.");
  }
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
      else if (msg.type === 'replace') onReplace?.(msg.text);
      else if (msg.type === 'guardrail') onGuardrail?.(msg);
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

/** Reads a KYC document and checks it against the profile. Returns { recommendation: VERIFY|REVIEW, checks, extracted }. */
export async function verifyKycWithAi(payload) {
  let res;
  try {
    res = await fetch('/api/kyc/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('the AI server is not running');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (typeof body.detail === 'string') throw new Error(body.detail);
    throw new Error([500, 502, 503, 504].includes(res.status) ? 'the AI server is not running' : `AI server error (${res.status})`);
  }
  return res.json();
}

/** Reads one claim document and checks it against the claim. Returns { result: VALID|REVIEW, checks, extracted, summary }. */
export async function validateDocumentWithAi(payload) {
  let res;
  try {
    res = await fetch('/api/documents/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('the AI server is not running');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (typeof body.detail === 'string') throw new Error(body.detail);
    throw new Error([500, 502, 503, 504].includes(res.status) ? 'the AI server is not running' : `AI server error (${res.status})`);
  }
  return res.json();
}

async function postJson(url, payload) {
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  } catch {
    throw new Error('the AI server is not running');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (typeof body.detail === 'string') throw new Error(body.detail);
    throw new Error([500, 502, 503, 504].includes(res.status) ? 'the AI server is not running' : `AI server error (${res.status})`);
  }
  return res.json();
}

/** One step of an AI agent run: returns tool calls for the browser to run, or the final report. */
export const agentStep = (payload) => postJson('/api/agents/step', payload);
export const reindexKnowledge = () => postJson('/api/knowledge/reindex', {});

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
