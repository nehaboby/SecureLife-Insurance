import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AI_ASSESSABLE, AI_AUTO_APPROVE, claims, documents } from '../../data/api';
import { useAuth } from '../../context/AuthContext';
import { Alert, Card, Details, Field, Modal, PageHeader, StatusBadge, Timeline, useAction, useLoad } from '../../components/ui';
import { ClaimProgress } from '../../components/ClaimParts';
import { CoverMeter, QuoteBreakdown } from '../../components/ClaimQuoteParts';
import { DocumentCheck, PolicyValidation } from '../../components/Validation';
import { date, dateTime, humanize, money } from '../../utils/format';

const REC_TONE = { APPROVE: 'green', REJECT: 'red', NEEDS_MORE_INFO: 'amber' };
const CHECK_TONE = { PASS: 'green', CONCERN: 'amber', FAIL: 'red', NOT_APPLICABLE: 'gray' };
const AREA_LABEL = {
  CUSTOMER: 'Customer & KYC', POLICY: 'Policy & coverage', MEDICAL: 'Medical documentation',
  INCIDENT_REPORTS: 'Accident / incident reports', CLAIM_HISTORY: 'Previous claim history', AMOUNT: 'Claimed amount',
};
const Badge = ({ tone, children }) => <span className={`badge tone-${tone || 'gray'}`}>{children}</span>;

/** Claim workflow steps 8-14 for administrators. */
export default function ClaimReview() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const claim = useLoad(() => claims.get(id), [id]);
  const { msg, clear, busy, run } = useAction();
  const [dialog, setDialog] = useState(null);
  const [text, setText] = useState('');
  const [amount, setAmount] = useState('');
  const [docs, setDocs] = useState('');
  const [reviewedAi, setReviewedAi] = useState(false);
  const [assessing, setAssessing] = useState(false);
  const [checking, setChecking] = useState(null);

  if (claim.error) return <Alert>{claim.error}</Alert>;
  if (!claim.data) return null;
  const c = claim.data;
  const s = c.status;
  const ai = c.aiAssessment;
  let quote = null;
  try {
    quote = claims.quote(c.policyId, { claimType: c.claimType, claimedAmount: c.claimedAmount, incidentDate: c.incidentDate, excludeClaimId: c.id });
  } catch { /* policy removed */ }

  const act = async (fn, success) => {
    const updated = await run(fn, success);
    if (updated) {
      claim.setData(updated);
      setDialog(null);
      setText('');
    }
  };
  /** preset lets the AI panel pre-fill a dialog; the officer can still edit everything. */
  const openDialog = (name, preset = {}) => {
    clear();
    setText(preset.text ?? '');
    setReviewedAi(false);
    if (name === 'approve') setAmount(preset.amount ?? c.claimedAmount);
    if (name === 'docs') setDocs(preset.docs ?? c.missingDocuments.join(', '));
    setDialog(name);
  };
  const assess = async () => {
    setAssessing(true);
    await act(() => claims.aiAssess(c.id), (u) => (u.aiAssessment.outcome === 'AUTO_APPROVED'
      ? `AI approved the claim for ${money(u.approvedAmount)}: every automatic approval check passed`
      : 'AI assessment ready. This claim needs your decision.'));
    setAssessing(false);
  };
  /** Runs document validation on one document, or on every document not yet checked. */
  const checkDocs = async (ids) => {
    clear();
    for (const docId of ids) {
      setChecking(docId);
      // eslint-disable-next-line no-await-in-loop -- one at a time keeps within the AI server's rate limit
      const updated = await run(() => claims.validateDocument(c.id, docId));
      if (updated) claim.setData(updated);
    }
    setChecking(null);
  };
  const unchecked = c.documents.filter((d) => !d.validation || d.validation.unavailable).map((d) => d.documentId);
  const policyCheck = (() => { try { return claims.policyValidation(c.id); } catch { return null; } })();
  const decidable = ['UNDER_REVIEW', 'DOCUMENTS_SUBMITTED'].includes(s);
  const rejectable = ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_REQUIRED', 'DOCUMENTS_SUBMITTED'].includes(s);
  const aiWantsReject = ai?.recommendation === 'REJECT';
  const dialogError = dialog && msg.type === 'error' ? msg.text : '';

  return (
    <>
      <Link to="/admin/claims" className="back-link">← All claims</Link>
      <PageHeader title={`Claim ${c.claimNumber}`} subtitle={`${c.claimTypeLabel} · ${c.productName} · policy ${c.policyNumber}`} actions={<StatusBadge status={s} />} />
      <Alert type={msg.type} onClose={clear}>{dialog ? '' : msg.text}</Alert>
      <div className="card card-pad mb-3"><ClaimProgress status={s} /></div>

      {isAdmin && (
        <div className="card card-pad mb-3 row">
          {AI_ASSESSABLE.includes(s) && <button className="btn btn-primary" disabled={busy} onClick={assess}>{assessing ? '🤖 Assessing... (up to a minute)' : ai ? '🤖 Re-run AI assessment' : '🤖 Run AI assessment'}</button>}
          {['SUBMITTED', 'DOCUMENTS_SUBMITTED'].includes(s) && <button className="btn btn-secondary" disabled={busy} onClick={() => act(() => claims.startReview(c.id), 'Claim moved to UNDER REVIEW')}>🔍 Start review</button>}
          {['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_SUBMITTED'].includes(s) && <button className="btn btn-secondary" onClick={() => openDialog('docs')}>📎 Request documents</button>}
          {decidable && !c.verified && <button className="btn btn-secondary" onClick={() => openDialog('verify')}>✔️ Verify claim</button>}
          {decidable && <button className="btn btn-success" disabled={!c.verified} title={c.verified ? '' : 'Verify the claim first'} onClick={() => openDialog('approve')}>Approve</button>}
          {rejectable && <button className="btn btn-danger" onClick={() => openDialog('reject', aiWantsReject ? { text: ai.customerReason } : {})}>Reject</button>}
          {['APPROVED', 'PROCESSING'].includes(s) && <button className="btn btn-primary" disabled={busy} onClick={() => act(() => claims.settle(c.id), 'Settlement paid - claim SETTLED')}>💰 Settle {money(c.approvedAmount)}</button>}
          {['SETTLED', 'REJECTED'].includes(s) && <button className="btn btn-secondary" onClick={() => act(() => claims.close(c.id), 'Claim closed')}>Close claim</button>}
          {s === 'DOCUMENTS_REQUIRED' && <span className="small muted">Waiting for the customer to upload documents.</span>}
          {s === 'CLOSED' && <span className="small muted">This claim is closed.</span>}
        </div>
      )}

      <div className="layout-main">
        <div className="stack">
          <AiAssessmentCard
            claim={c}
            canAct={isAdmin && !busy}
            onApprove={() => openDialog('approve', { amount: ai.recommendedAmount, text: ai.customerReason })}
            onReject={() => openDialog('reject', { text: ai.customerReason })}
            onRequestDocs={() => openDialog('docs', { text: [ai.customerReason, ...ai.missingInformation].filter(Boolean).join('\n') })}
          />
          <Card title="Claim details">
            <Details items={[
              { label: 'Customer', value: `${c.customerName} (#${c.customerId})` },
              { label: 'Insured', value: c.insuredName },
              { label: 'Incident date', value: date(c.incidentDate) },
              { label: 'Location', value: c.incidentLocation },
              { label: 'Sum insured', value: money(c.sumInsured) },
              { label: 'Claimed', value: money(c.claimedAmount) },
              { label: 'Approved', value: c.approvedAmount ? money(c.approvedAmount) : '-' },
              { label: 'Settled', value: c.settledAmount ? money(c.settledAmount) : '-' },
              c.hospitalName && { label: 'Hospital', value: c.hospitalName },
              { label: 'Verified', value: c.verified ? `Yes${c.verificationNotes ? ` - ${c.verificationNotes}` : ''}` : 'No' },
              c.rejectionReason && { label: 'Rejection reason', value: c.rejectionReason },
              c.adminRemarks && { label: 'Remarks', value: c.adminRemarks },
            ]} />
            <p className="info-box small mt-2 pre">{c.description}</p>
          </Card>
          {quote && (
            <Card title="Claim quotation" actions={<span className="tiny muted">remaining cover, co-pay, sub-limits, waiting period</span>}>
              <CoverMeter q={quote} />
              <div className="mt-2"><QuoteBreakdown q={quote} /></div>
            </Card>
          )}
          {(c.triage || c.fraudReview || c.settlementCheck) && (
            <Card title="AI agent notes" actions={<Link to="/admin/agents" className="tiny">AI Agents</Link>}>
              <div className="stack small">
                {c.triage && (
                  <div><b>Triage:</b> <StatusBadge status={c.triage.priority === 'HIGH' || c.triage.priority === 'URGENT' ? 'PENDING' : 'SUBMITTED'} /> {humanize(c.triage.priority)} priority, queue {c.triage.queue}. {c.triage.notes}
                    <div className="tiny muted">{c.triage.by} · {dateTime(c.triage.at)}</div></div>
                )}
                {c.fraudReview && (
                  <div><b>Fraud referral:</b> {c.fraudReview.summary}
                    {c.fraudReview.evidence?.length > 0 && <ul className="tiny">{c.fraudReview.evidence.map((e) => <li key={e}>{e}</li>)}</ul>}
                    <div className="tiny muted">Proposed by {c.fraudReview.proposedBy}, approved by {c.fraudReview.approvedBy} · {dateTime(c.fraudReview.at)}</div></div>
                )}
                {c.settlementCheck && (
                  <div><b>Settlement check:</b> <StatusBadge status={c.settlementCheck.result === 'OK' ? 'APPROVED' : 'PENDING'} /> {c.settlementCheck.result === 'OK' ? 'OK to pay' : 'Hold'}
                    {c.settlementCheck.reasons?.length > 0 && <ul className="tiny">{c.settlementCheck.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
                    <div className="tiny muted">{c.settlementCheck.by} · {dateTime(c.settlementCheck.at)}</div></div>
                )}
                <p className="tiny muted">Notes from AI agents help with the review. The decision stays with you.</p>
              </div>
            </Card>
          )}
          <Card title="Policy validation" actions={<span className="tiny muted">policy in force, premium, cover, duplicates, KYC</span>}>
            <PolicyValidation v={policyCheck} />
            {c.policyValidation && c.policyValidation.result !== policyCheck?.result && (
              <p className="tiny muted mt-1">At filing the result was: {c.policyValidation.result}.</p>
            )}
          </Card>
          <Card title="Review claim documents" actions={isAdmin && unchecked.length > 0 && (
            <button className="btn btn-secondary btn-sm" disabled={!!checking} onClick={() => checkDocs(unchecked)}>
              {checking ? 'Checking...' : `🔎 Check ${unchecked.length} document(s)`}
            </button>
          )}>
            {c.missingDocuments.length > 0 ? <Alert type="warning">Missing: {c.missingDocuments.map(humanize).join(', ')}</Alert>
              : <Alert type="success">All required documents have been uploaded.</Alert>}
            {c.documents.length === 0 ? <p className="small muted">No documents uploaded yet.</p> : (
              <table className="table">
                <thead><tr><th>Type</th><th>File</th><th>Document check</th><th>Uploaded</th><th /></tr></thead>
                <tbody>
                  {c.documents.map((d) => (
                    <tr key={d.documentId}>
                      <td>{humanize(d.documentType)}</td>
                      <td>{d.fileName}</td>
                      <td>{checking === d.documentId ? <span className="tiny muted">Reading the document...</span> : <DocumentCheck d={d} />}</td>
                      <td>{dateTime(d.uploadedAt)}</td>
                      <td className="nowrap">
                        <button className="btn btn-secondary btn-sm" onClick={() => run(() => documents.open(d.documentId, 'view'))}>View</button>{' '}
                        {isAdmin && <button className="btn btn-secondary btn-sm" disabled={!!checking} onClick={() => checkDocs([d.documentId])}>{d.validation ? 'Re-check' : 'Check'}</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          {c.settlement && (
            <Card title="Settlement">
              <Details items={[{ label: 'Paid', value: money(c.settlement.amount) }, { label: 'Payment ref', value: c.settlement.paymentRef }, { label: 'Date', value: dateTime(c.settlement.settledAt) }]} />
            </Card>
          )}
        </div>
        <Card title="Audit trail"><Timeline items={c.history.map((h) => ({ ...h, when: `${dateTime(h.at)} · ${humanize(h.byRole)}` }))} /></Card>
      </div>

      <Modal open={dialog === 'docs'} title="Request additional documents" onClose={() => setDialog(null)}
        footer={<button className="btn btn-primary" disabled={busy} onClick={() => act(() => claims.requestDocuments(c.id, docs.split(',').map((d) => d.trim().toUpperCase().replace(/\s+/g, '_')).filter(Boolean), text), 'Documents requested from the customer')}>Send request</button>}>
        <Alert>{dialogError}</Alert>
        <Field label="Documents (comma separated)" hint="e.g. HOSPITAL_BILLS, PRESCRIPTIONS"><input className="input" value={docs} onChange={(e) => setDocs(e.target.value)} /></Field>
        <Field label="Message to customer" className="mt-2"><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </Modal>
      <Modal open={dialog === 'verify'} title="Verify claim" onClose={() => setDialog(null)}
        footer={<button className="btn btn-primary" disabled={busy} onClick={() => act(() => claims.verify(c.id, text), 'Claim verified')}>Mark verified</button>}>
        <Alert>{dialogError}</Alert>
        <p className="small muted mb-2">Confirm the documents are genuine, the incident is covered and no exclusion applies.</p>
        <Field label="Verification notes"><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </Modal>
      <Modal open={dialog === 'approve'} title="Approve claim" onClose={() => setDialog(null)}
        footer={<button className="btn btn-success" disabled={busy || !c.verified} onClick={() => act(() => claims.approve(c.id, amount, text), 'Claim approved')}>Approve</button>}>
        <Alert>{dialogError}</Alert>
        {!c.verified && <Alert type="warning">Verify the claim before approving it.</Alert>}
        <Field label="Approved amount (₹)" hint={`Claimed ${money(c.claimedAmount)}, sum insured ${money(c.sumInsured)}${quote ? `, quotation ${money(quote.estimatedPayable)} (cover left ${money(quote.available)})` : ''}${ai ? `, AI recommended ${money(ai.recommendedAmount)}` : ''}`}><input className="input" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Remarks (e.g. deductions)" className="mt-2"><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </Modal>
      <Modal open={dialog === 'reject'} title="Reject claim" onClose={() => setDialog(null)}
        footer={<button className="btn btn-danger" disabled={busy || (aiWantsReject && !reviewedAi)} onClick={() => act(() => claims.reject(c.id, text, { reviewedAi }), 'Claim rejected')}>Reject claim</button>}>
        <Alert>{dialogError}</Alert>
        {aiWantsReject && (
          <Alert type="warning">
            The AI recommended rejection and pre-filled its reason. The AI can misread documents, so open each document
            yourself and make sure the reason is correct and fair before you reject.
          </Alert>
        )}
        <Field label="Reason (shared with the customer)" hint="At least 10 characters"><textarea className="input" rows={4} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        {aiWantsReject && (
          <label className="row small mt-2">
            <input type="checkbox" checked={reviewedAi} onChange={(e) => setReviewedAi(e.target.checked)} />
            I checked the documents and the policy terms myself, and I agree this claim should be rejected.
          </label>
        )}
      </Modal>
    </>
  );
}

function AiAssessmentCard({ claim: c, canAct, onApprove, onReject, onRequestDocs }) {
  const a = c.aiAssessment;
  if (!a) {
    return (
      <Card title="AI claim assessment">
        <p className="small muted">
          The AI reads the customer profile, policy details and terms, medical documentation, accident and incident
          reports and the customer&apos;s previous claims, then recommends a decision. It can approve a clean,
          fully documented claim of up to {money(AI_AUTO_APPROVE.maxAmount)} on its own. It never
          rejects a claim: rejections, partial payments and unclear cases always come to you.
        </p>
      </Card>
    );
  }
  const open = ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_SUBMITTED'].includes(c.status);
  const docNotes = Object.fromEntries(a.documents.map((d) => [d.documentId, d]));

  return (
    <Card title="AI claim assessment" actions={<span className="tiny muted">{dateTime(a.assessedAt)} · {a.model}</span>}>
      <div className="row mb-2">
        <Badge tone={REC_TONE[a.recommendation]}>AI recommends: {humanize(a.recommendation)}</Badge>
        <span className="small">Confidence <b>{Math.round(a.confidence * 100)}%</b></span>
        <span className="small">Payable <b>{money(a.recommendedAmount)}</b> of {money(c.claimedAmount)}</span>
      </div>

      {a.outcome === 'AUTO_APPROVED' ? (
        <Alert type="success">Approved automatically: every automatic approval check passed.</Alert>
      ) : (
        <Alert type={a.recommendation === 'REJECT' ? 'error' : 'warning'}>
          <b>{a.recommendation === 'REJECT' ? 'The AI recommends rejecting this claim, but it will not reject it on its own. Check the documents yourself, then decide.' : 'Your decision is needed.'}</b>
          <ul className="mt-1">{a.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
        </Alert>
      )}

      {canAct && open && a.outcome !== 'AUTO_APPROVED' && (
        <div className="row mb-2">
          {a.recommendation === 'APPROVE' && <button className="btn btn-success btn-sm" onClick={onApprove}>Approve as recommended...</button>}
          {a.recommendation === 'REJECT' && <button className="btn btn-danger btn-sm" onClick={onReject}>Review rejection...</button>}
          <button className="btn btn-secondary btn-sm" onClick={onRequestDocs}>Request documents...</button>
        </div>
      )}

      {a.summary && <p className="info-box small pre">{a.summary}</p>}

      <table className="table mt-2">
        <thead><tr><th>Check</th><th>Result</th><th>Finding</th></tr></thead>
        <tbody>
          {a.checks.map((k) => (
            <tr key={k.area}>
              <td className="nowrap">{AREA_LABEL[k.area] || humanize(k.area)}</td>
              <td><Badge tone={CHECK_TONE[k.result]}>{humanize(k.result)}</Badge></td>
              <td className="small">{k.finding}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {a.redFlags.length > 0 && (
        <div className="mt-2"><p className="bold small text-red">Red flags</p><ul className="small">{a.redFlags.map((f) => <li key={f}>{f}</li>)}</ul></div>
      )}
      {a.missingInformation.length > 0 && (
        <div className="mt-2"><p className="bold small">Missing or unclear</p><ul className="small">{a.missingInformation.map((f) => <li key={f}>{f}</li>)}</ul></div>
      )}
      {a.customerReason && <p className="small mt-2"><b>Suggested wording for the customer:</b> {a.customerReason}</p>}

      {a.validation && (
        <details className="mt-2 small" open={!a.validation.passed}>
          <summary className={a.validation.passed ? 'text-green' : 'text-red'}>
            Response validation: {a.validation.passed ? 'passed' : 'issues found'} ({a.validation.issues.length} note{a.validation.issues.length === 1 ? '' : 's'})
            {a.modelConfidence !== undefined && ` · model said ${Math.round(a.modelConfidence * 100)}%, calibrated to ${Math.round(a.confidence * 100)}%`}
          </summary>
          <ul className="mt-1">{a.validation.issues.map((i) => <li key={i.message} className={i.level === 'block' ? 'text-red' : 'muted'}>{i.level === 'block' ? '⛔' : 'ℹ️'} {i.message}</li>)}</ul>
        </details>
      )}

      <p className="bold small mt-2">Documents the AI read</p>
      <ul className="list-plain small">
        {a.documentsRead.map((d) => (
          <li key={d.documentId}>
            <span className={d.read ? 'text-green' : 'text-red'}>{d.read ? '✓' : '✗'}</span>{' '}
            <b>{humanize(d.documentType)}</b> - {d.fileName} <span className="muted tiny">({d.how})</span>
            {docNotes[d.documentId]?.keyFacts && <div className="muted">{docNotes[d.documentId].keyFacts}</div>}
            {docNotes[d.documentId]?.issues && <div className="text-red">{docNotes[d.documentId].issues}</div>}
            {docNotes[d.documentId] && !docNotes[d.documentId].matchesType && <div className="text-red">Does not look like a {humanize(d.documentType).toLowerCase()}.</div>}
          </li>
        ))}
        {a.documentsRead.length === 0 && <li className="muted">No documents were uploaded.</li>}
      </ul>

      {a.sources.length > 0 && (
        <details className="mt-2 small">
          <summary>Policy passages used ({a.sources.length})</summary>
          <ol className="mt-1">{a.sources.map((src) => <li key={src.n}>{a.citations.includes(src.n) ? <b>{src.title}</b> : src.title} - {src.section}</li>)}</ol>
        </details>
      )}
      {(c.aiAssessments || []).length > 1 && (
        <details className="mt-1 small">
          <summary>Earlier AI runs ({c.aiAssessments.length - 1})</summary>
          <ul className="mt-1">{c.aiAssessments.slice(0, -1).reverse().map((r) => <li key={r.at}>{dateTime(r.at)}: {humanize(r.recommendation)}, {Math.round(r.confidence * 100)}%, {money(r.recommendedAmount)} ({humanize(r.outcome)})</li>)}</ul>
        </details>
      )}
      <p className="tiny muted mt-2">AI output can be wrong. Open the documents before relying on it.</p>
    </Card>
  );
}
