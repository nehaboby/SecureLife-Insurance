// AI agents, browser side. The agents run as LangGraph graphs on the AI server (ai-server/app/agent_graph.py), which holds each agent's instructions and its fixed
// list of tools and calls the model; this file runs the tools the model asks for, as the logged-in user, so every
// tool goes through the same permission checks as the app's own pages.
//
// Tool effects:
//   read     runs straight away
//   write    low-risk (reminders, triage notes, document checks, saved quotes): runs straight away and is logged
//   propose  never runs: it becomes a proposal that a person approves or dismisses in the run's panel

import { agentStep, reindexKnowledge } from './aiClient';
import {
  agentOps, agentRuns, catalog, claims, currentUser, kyc, notifications, policies, quotes,
} from './api';
import { claimType, claimTypesFor } from './claimTypes';
import { ageOn } from './dates';
import { newId } from './storage';

export const AGENTS = [
  { id: 'claims_triage', name: 'Claims intake & triage', icon: '📥', roles: ['ADMIN', 'AGENT'], summary: 'Checks new claims, runs document checks, sets priority and queue, proposes document requests.' },
  { id: 'fraud_investigation', name: 'Fraud investigation', icon: '🕵️', roles: ['ADMIN'], summary: 'Looks for duplicate files, mismatches and patterns; writes case files and proposes referrals.' },
  { id: 'underwriting_assistant', name: 'Underwriting assistant', icon: '📐', roles: ['ADMIN'], summary: 'Prepares referred applications with plan rules and history; saves a suggestion for the underwriter.' },
  { id: 'renewal_retention', name: 'Renewal & retention', icon: '🔄', roles: ['ADMIN', 'AGENT'], summary: 'Finds policies due for renewal or in grace and sends each customer a personal reminder.' },
  { id: 'document_followup', name: 'Document follow-up', icon: '📨', roles: ['ADMIN', 'AGENT'], summary: 'Validates unchecked documents, reminds customers about missing documents and KYC, marks complete claims.' },
  { id: 'settlement_check', name: 'Settlement & reconciliation', icon: '💰', roles: ['ADMIN'], summary: 'Checks approved claims before payment and records OK or HOLD with reasons.' },
  { id: 'compliance_audit', name: 'Compliance & audit', icon: '🧾', roles: ['ADMIN'], summary: 'Writes a compliance report: staff access, security events, rejections, AI overrides, backlogs.' },
  { id: 'knowledge_maintenance', name: 'Knowledge maintenance', icon: '📚', roles: ['ADMIN'], summary: 'Checks the RAG index is current, tests retrieval and proposes a rebuild when documents changed.' },
  { id: 'customer_service', name: 'Customer service', icon: '💬', roles: ['CUSTOMER'], summary: 'Answers questions about your policies, claims and KYC, and can start a renewal with your OK.' },
  { id: 'product_advisor', name: 'Product advisor', icon: '🧭', roles: ['CUSTOMER'], summary: 'Finds the right cover for you, compares real prices and saves a quote.' },
];

export const DEFAULT_GOALS = {
  claims_triage: 'Triage every claim that is SUBMITTED or DOCUMENTS_SUBMITTED.',
  fraud_investigation: 'Investigate claims with duplicate files, documents needing review, red flags or policy validation warnings.',
  underwriting_assistant: 'Prepare every application waiting for an underwriter and save a suggestion on each.',
  renewal_retention: 'Remind every customer whose policy is due for renewal or in the grace period (skip those reminded in the last 7 days).',
  document_followup: 'Chase every missing or unchecked claim document and every pending KYC.',
  settlement_check: 'Check every approved claim before payment and record OK or HOLD.',
  compliance_audit: 'Write the compliance report for the last 7 days.',
  knowledge_maintenance: 'Check the knowledge index is current and test retrieval.',
  customer_service: '',
  product_advisor: '',
};

const MAX_ROUNDS = 14;

// ----------------------------------------------------------------------------- tool implementations

const trimClaim = (c) => ({
  claimNumber: c.claimNumber, customerId: c.customerId, customerName: c.customerName, policyNumber: c.policyNumber, product: c.productName,
  category: c.categoryCode, type: c.claimTypeLabel || claimType(c.claimType)?.label, status: c.status, incidentDate: c.incidentDate,
  incidentLocation: c.incidentLocation, hospital: c.hospitalName, claimed: c.claimedAmount, approved: c.approvedAmount,
  filed: c.createdAt?.slice(0, 10), description: c.description, missingDocuments: c.missingDocuments,
  documents: (c.documents || []).map((d) => ({
    type: d.documentType, file: d.fileName, duplicateOf: d.duplicateOf || null,
    check: d.validation ? { result: d.validation.result, summary: d.validation.summary, read: d.validation.extracted || null } : 'not checked',
  })),
  quotation: c.quotation ? { estimatedPayable: c.quotation.estimatedPayable, warnings: c.quotation.warnings } : null,
  policyValidationAtFiling: c.policyValidation ? { result: c.policyValidation.result, warnings: c.policyValidation.warnings, failures: c.policyValidation.failures } : null,
  aiAssessment: c.aiAssessment ? { recommendation: c.aiAssessment.recommendation, confidence: c.aiAssessment.confidence, redFlags: c.aiAssessment.redFlags,
    recommendedAmount: c.aiAssessment.recommendedAmount, outcome: c.aiAssessment.outcome } : null,
  triage: c.triage || null, fraudReview: c.fraudReview || null, settlementCheck: c.settlementCheck || null,
  rejectionReason: c.rejectionReason || null,
  history: (c.history || []).slice(-6).map((h) => `${h.at.slice(0, 10)} ${h.to}: ${h.remarks || ''}`),
});

const trimPolicy = (p) => ({
  number: p.policyNumber || p.applicationNumber, applicationNumber: p.applicationNumber, product: p.productName, productCode: p.productCode,
  category: p.categoryCode, status: p.status, sumInsured: p.sumInsured, premium: p.premiumAmount, frequency: p.paymentFrequency,
  startDate: p.startDate, endDate: p.endDate, nextDueDate: p.nextDueDate, renewable: p.renewable, claimable: p.claimable,
  insured: p.insured ? { name: p.insured.name, age: p.insured.dob ? ageOn(p.insured.dob) : null, relation: p.insured.relation, smoker: p.insured.smoker, members: p.insured.members, riders: p.insured.riders } : null,
  riskDetails: p.riskDetails, validation: p.validation ? { result: p.validation.result, warnings: p.validation.warnings } : null,
  underwritingNote: p.uwSuggestion || null,
});

function quoteRequest(product, a) {
  return {
    sumInsured: Number(a.sumInsured), termYears: Math.min(Math.max(Number(a.termYears) || product.minTermYears, product.minTermYears), product.maxTermYears),
    age: Number(a.age), smoker: !!a.smoker, members: Number(a.members || 1), vehicleAge: 1, tripDays: 7,
    paymentFrequency: product.categoryCode === 'TRAVEL' ? 'SINGLE' : a.paymentFrequency || 'ANNUAL', riders: [],
  };
}

/** One of the logged-in customer's issued policies (an application has no policy number yet). */
function myPolicy(number) {
  const p = number && policies.my().find((x) => x.policyNumber && x.policyNumber === String(number).trim());
  if (!p) throw new Error(`Policy ${number || '(none given)'} is not one of your issued policies`);
  return p;
}

/** name -> (args, ctx) => result. ctx: { agentName } */
const TOOLS = {
  // staff: read
  list_claims: (a) => claims.search({ status: a.status || '', category: a.category || '', search: a.search || '' })
    .slice(0, Math.min(Number(a.limit) || 25, 50))
    .map((c) => ({ claimNumber: c.claimNumber, customerId: c.customerId, customer: c.customerName, type: c.claimTypeLabel, status: c.status,
      claimed: c.claimedAmount, filed: c.createdAt.slice(0, 10), missingDocuments: c.missingDocuments.length, documents: c.documents.length,
      triage: c.triage?.priority || null, aiRecommendation: c.aiAssessment?.recommendation || null })),
  get_claim: (a) => trimClaim(claims.get(agentOps.claimByNumber(a.claimNumber).id)),
  claim_policy_validation: (a) => {
    const v = claims.policyValidation(agentOps.claimByNumber(a.claimNumber).id);
    return { result: v.result, checks: v.checks.map((c) => `${c.result} ${c.code}: ${c.detail}`) };
  },
  claim_quote: (a) => {
    const c = agentOps.claimByNumber(a.claimNumber);
    const q = claims.quote(c.policyId, { claimType: c.claimType, claimedAmount: c.claimedAmount, incidentDate: c.incidentDate, excludeClaimId: c.id });
    return { sumInsured: q.sumInsured, available: q.available, paidOut: q.paidOut, reserved: q.reserved, maxPayable: q.maxPayable,
      deductions: q.deductions, estimatedPayable: q.estimatedPayable, warnings: q.warnings, notes: q.notes };
  },
  customer_history: (a) => agentOps.customerSummary(Number(a.customerId)),
  list_document_gaps: () => agentOps.documentGaps(),
  list_kyc_pending: () => agentOps.kycPending(),
  find_duplicate_files: () => agentOps.duplicateFiles(),
  list_applications_for_review: () => agentOps.applicationsForReview(),
  get_policy: (a) => trimPolicy(policies.get(agentOps.policyByNumber(a.number).id)),
  price_plans: (a) => agentOps.pricePlans(a.category, a),
  list_renewals_due: () => agentOps.renewalsDue(),
  list_settlement_queue: () => agentOps.settlementQueue(),
  compliance_snapshot: (a) => agentOps.complianceSnapshot(a.days || 7),

  // staff: low-risk writes
  send_customer_reminder: (a, ctx) => agentOps.notifyCustomer(ctx.agentName, Number(a.customerId), a.title, a.message),
  validate_claim_documents: async (a) => {
    const c = agentOps.claimByNumber(a.claimNumber);
    const todo = c.documents.filter((d) => !d.validation || d.validation.unavailable);
    const results = [];
    for (const d of todo) {
      // eslint-disable-next-line no-await-in-loop -- one at a time keeps within the AI server's rate limit
      const updated = await claims.validateDocument(c.id, d.documentId);
      const v = updated.documents.find((x) => x.documentId === d.documentId)?.validation;
      results.push({ file: d.fileName, result: v?.result, summary: v?.summary });
    }
    return { claimNumber: c.claimNumber, checked: results.length, results, alreadyChecked: c.documents.length - todo.length };
  },
  set_claim_triage: (a, ctx) => agentOps.setClaimTriage(ctx.agentName, a.claimNumber, a),
  save_underwriting_note: (a, ctx) => agentOps.setUnderwritingNote(ctx.agentName, a.number, a),
  record_settlement_check: (a, ctx) => agentOps.setSettlementCheck(ctx.agentName, a.claimNumber, a),

  // customer: read
  my_policies: () => policies.my().map(trimPolicy),
  my_claims: () => claims.my().map((c) => ({ claimNumber: c.claimNumber, policyNumber: c.policyNumber, type: c.claimTypeLabel, status: c.status,
    claimed: c.claimedAmount, approved: c.approvedAmount, settled: c.settledAmount, filed: c.createdAt.slice(0, 10), missingDocuments: c.missingDocuments,
    adminRemarks: c.status === 'DOCUMENTS_REQUIRED' ? c.adminRemarks : undefined, rejectionReason: c.rejectionReason || undefined })),
  my_claim: (a) => {
    const c = claims.my().find((x) => x.claimNumber === a.claimNumber);
    if (!c) throw new Error(`Claim ${a.claimNumber} is not one of your claims`);
    const t = trimClaim(c);
    delete t.aiAssessment;
    return t;
  },
  my_claim_estimate: (a) => {
    const p = myPolicy(a.policyNumber);
    const type = a.claimType && claimTypesFor(p.categoryCode).find((t) => t.code === a.claimType || t.label.toLowerCase() === String(a.claimType).toLowerCase());
    const q = claims.quote(p.id, { claimType: type?.code || null, claimedAmount: Number(a.amount) || 0 });
    return { policyNumber: p.policyNumber, claimableNow: q.available, sumInsured: q.sumInsured, paidOut: q.paidOut, heldForOpenClaims: q.reserved,
      estimate: a.amount ? { claimType: type?.label || 'any', amount: Number(a.amount), estimatedPayable: q.estimatedPayable, deductions: q.deductions, warnings: q.warnings } : null,
      claimTypes: claimTypesFor(p.categoryCode).map((t) => t.label) };
  },
  my_kyc_status: () => {
    const u = currentUser();
    const k = kyc.mine();
    return { status: u.kycStatus || 'PENDING', document: k?.documentType || null, submitted: k?.submittedAt?.slice(0, 10) || null,
      remarks: k?.remarks || null, nextStep: k?.ai?.policy?.customerMessage || (u.kycStatus === 'VERIFIED' ? 'Nothing to do' : 'Upload an ID on the KYC Verification page') };
  },
  my_notifications: () => notifications.my().slice(0, 10).map((n) => ({ title: n.title, message: n.message, date: n.createdAt.slice(0, 10), read: n.read })),
  list_plans: (a) => catalog.products({ category: a.category }).map((p) => ({ productCode: p.code, name: p.name, tagline: p.tagline,
    features: p.features, sumInsured: `${p.minSumInsured}-${p.maxSumInsured}`, entryAge: `${p.minEntryAge}-${p.maxEntryAge}`, termYears: `${p.minTermYears}-${p.maxTermYears}` })),
  compare_plans: (a) => agentOps.pricePlans(a.category, a),

  // customer: writes
  save_quote: (a) => {
    const product = catalog.products({}).find((p) => p.code === a.productCode);
    if (!product) throw new Error(`Plan ${a.productCode} not found`);
    const q = quotes.create(product.id, quoteRequest(product, a));
    return { quoteNumber: q.quoteNumber, plan: q.productName, premium: q.premium.installmentPremium, frequency: q.premium.paymentFrequency, validUntil: q.validUntil,
      note: 'Saved under Get a Quote. Nothing has been bought.' };
  },
};

/** What a proposal does when a person approves it. */
const PROPOSALS = {
  propose_request_documents: {
    label: (a) => `Ask the customer of ${a.claimNumber} for: ${(a.documents || []).join(', ')}`,
    run: async (a) => {
      const c = agentOps.claimByNumber(a.claimNumber);
      const codes = (a.documents || []).map((d) => String(d).toUpperCase().replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, ''));
      claims.requestDocuments(c.id, codes, a.message);
      return `Documents requested on ${c.claimNumber}`;
    },
  },
  propose_fraud_referral: {
    label: (a) => `Refer ${a.claimNumber} to the fraud team: ${a.summary}`,
    run: async (a, run) => { agentOps.referToFraud(a.claimNumber, a, run.agentName); return `${a.claimNumber} referred to the fraud team`; },
  },
  propose_reindex: {
    label: (a) => `Rebuild the knowledge index: ${a.reason}`,
    run: async () => { const s = await reindexKnowledge(); return `Index rebuilt: ${s.chunks} chunks (${s.embedded} embedded now)`; },
  },
  propose_renewal: {
    label: (a) => `Start the renewal of policy ${a.policyNumber}`,
    run: async (a) => {
      const p = myPolicy(a.policyNumber);
      const r = policies.requestRenewal(p.id);
      return `Renewal started for ${a.policyNumber}. Pay the renewal premium on Premium Payments.${r?.status ? ` Status: ${r.status}` : ''}`;
    },
  },
};

const short = (v) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > 160 ? `${s.slice(0, 157)}...` : s;
};

// ----------------------------------------------------------------------------- the run loop

/**
 * Runs an agent to completion. onUpdate(run) is called after every step so the page can show progress.
 * Returns the finished run (also saved in the agent run history).
 */
export async function runAgent(agentId, goal, { onUpdate = () => {}, signal } = {}) {
  const meta = AGENTS.find((a) => a.id === agentId);
  const u = currentUser();
  if (!meta || !u || !meta.roles.includes(u.role)) throw new Error('This agent is not available for your role');
  const text = (goal || DEFAULT_GOALS[agentId] || '').trim();
  if (!text) throw new Error('Tell the agent what you need');

  const run = {
    id: newId(), agent: agentId, agentName: meta.name, goal: text, status: 'RUNNING', startedAt: new Date().toISOString(),
    steps: [], proposals: [], report: '', validation: null, tokensUsed: 0, rounds: 0,
  };
  const save = () => { agentRuns.save(run); onUpdate({ ...run, steps: [...run.steps], proposals: [...run.proposals] }); };
  save();
  const trace = []; // model turns and server tool results, only to show the steps; the run state lives on the server
  const ctx = { agentName: `AI agent: ${meta.name}` };
  let threadId = null;
  let results = [];

  try {
    while (run.rounds < MAX_ROUNDS) {
      if (signal?.aborted) throw new Error('Stopped by the user');
      run.rounds += 1;
      // The first call starts the LangGraph run; later calls resume it with the results of the tools run here.
      // eslint-disable-next-line no-await-in-loop -- each step depends on the previous one
      const res = await agentStep(threadId
        ? { agent: agentId, role: u.role, threadId, results }
        : { agent: agentId, role: u.role, goal: text });
      threadId = res.threadId;
      run.threadId = threadId;
      results = [];
      run.tokensUsed = res.tokensUsed || run.tokensUsed;
      trace.push(...(res.append || []));
      (res.append || []).filter((m) => m.role === 'tool').forEach((m) => {
        const call = trace.flatMap((x) => x.tool_calls || []).find((c) => c.id === m.tool_call_id);
        run.steps.push({ tool: call?.function?.name || 'server tool', effect: 'read', server: true, args: short(call?.function?.arguments || ''), ok: !/"error"/.test(m.content), summary: short(m.content) });
      });
      if (res.status === 'final') {
        run.report = res.text;
        run.validation = res.validation;
        run.status = 'DONE';
        break;
      }
      for (const call of res.calls || []) {
        let content;
        if (call.effect === 'propose') {
          const def = PROPOSALS[call.name];
          const proposal = { id: newId(), tool: call.name, args: call.args, label: def ? def.label(call.args) : call.name, status: 'PENDING' };
          run.proposals.push(proposal);
          content = { recorded: true, note: 'Proposal recorded. A person must approve it; nothing has happened yet.' };
          run.steps.push({ tool: call.name, effect: 'propose', args: short(call.args), ok: true, summary: proposal.label });
        } else {
          const impl = TOOLS[call.name];
          try {
            if (!impl) throw new Error(`Tool ${call.name} is not available in this app`);
            // eslint-disable-next-line no-await-in-loop
            const result = await impl(call.args || {}, ctx);
            content = result;
            run.steps.push({ tool: call.name, effect: call.effect, args: short(call.args), ok: true, summary: short(result) });
          } catch (e) {
            content = { error: e.message };
            run.steps.push({ tool: call.name, effect: call.effect, args: short(call.args), ok: false, summary: e.message });
          }
        }
        results.push({ tool_call_id: call.id, content: JSON.stringify(content ?? null).slice(0, 12000) });
      }
      save();
    }
    if (run.status === 'RUNNING') { run.status = 'STOPPED'; run.report = 'Stopped: too many steps.'; }
  } catch (e) {
    run.status = 'FAILED';
    run.report = `The agent stopped: ${e.message}`;
  }
  run.finishedAt = new Date().toISOString();
  save();
  return run;
}

/** A person approves or dismisses a proposal. Approving runs it with that person's permissions. */
export async function decideProposal(runId, proposalId, approve) {
  const run = agentRuns.get(runId);
  const p = run.proposals.find((x) => x.id === proposalId);
  if (!p || p.status !== 'PENDING') throw new Error('This proposal has already been decided');
  const u = currentUser();
  if (!approve) return agentRuns.setProposal(runId, proposalId, { status: 'DISMISSED', decidedBy: u.fullName, decidedAt: new Date().toISOString() });
  const def = PROPOSALS[p.tool];
  if (!def) throw new Error('Unknown proposal');
  const result = await def.run(p.args, run);
  return agentRuns.setProposal(runId, proposalId, { status: 'APPROVED', decidedBy: u.fullName, decidedAt: new Date().toISOString(), result });
}
