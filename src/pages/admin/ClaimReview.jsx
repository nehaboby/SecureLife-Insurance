import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { claims, documents } from '../../data/api';
import { useAuth } from '../../context/AuthContext';
import { Alert, Card, Details, Field, Modal, PageHeader, StatusBadge, Timeline, useAction, useLoad } from '../../components/ui';
import { ClaimProgress } from '../../components/ClaimParts';
import { date, dateTime, humanize, money } from '../../utils/format';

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

  if (claim.error) return <Alert>{claim.error}</Alert>;
  if (!claim.data) return null;
  const c = claim.data;
  const s = c.status;

  const act = async (fn, success) => {
    const updated = await run(fn, success);
    if (updated) {
      claim.setData(updated);
      setDialog(null);
      setText('');
    }
  };
  const openDialog = (name) => {
    clear();
    setText('');
    if (name === 'approve') setAmount(c.claimedAmount);
    if (name === 'docs') setDocs(c.missingDocuments.join(', '));
    setDialog(name);
  };
  const decidable = ['UNDER_REVIEW', 'DOCUMENTS_SUBMITTED'].includes(s);
  const dialogError = dialog && msg.type === 'error' ? msg.text : '';

  return (
    <>
      <Link to="/admin/claims" className="back-link">← All claims</Link>
      <PageHeader title={`Claim ${c.claimNumber}`} subtitle={`${c.claimTypeLabel} · ${c.productName} · policy ${c.policyNumber}`} actions={<StatusBadge status={s} />} />
      <Alert type={msg.type} onClose={clear}>{dialog ? '' : msg.text}</Alert>
      <div className="card card-pad mb-3"><ClaimProgress status={s} /></div>

      {isAdmin && (
        <div className="card card-pad mb-3 row">
          {['SUBMITTED', 'DOCUMENTS_SUBMITTED'].includes(s) && <button className="btn btn-secondary" disabled={busy} onClick={() => act(() => claims.startReview(c.id), 'Claim moved to UNDER REVIEW')}>🔍 Start review</button>}
          {['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_SUBMITTED'].includes(s) && <button className="btn btn-secondary" onClick={() => openDialog('docs')}>📎 Request documents</button>}
          {decidable && !c.verified && <button className="btn btn-secondary" onClick={() => openDialog('verify')}>✔️ Verify claim</button>}
          {decidable && <button className="btn btn-success" disabled={!c.verified} title={c.verified ? '' : 'Verify the claim first'} onClick={() => openDialog('approve')}>Approve</button>}
          {['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_REQUIRED', 'DOCUMENTS_SUBMITTED'].includes(s) && <button className="btn btn-danger" onClick={() => openDialog('reject')}>Reject</button>}
          {['APPROVED', 'PROCESSING'].includes(s) && <button className="btn btn-primary" disabled={busy} onClick={() => act(() => claims.settle(c.id), 'Settlement paid - claim SETTLED')}>💰 Settle {money(c.approvedAmount)}</button>}
          {['SETTLED', 'REJECTED'].includes(s) && <button className="btn btn-secondary" onClick={() => act(() => claims.close(c.id), 'Claim closed')}>Close claim</button>}
          {s === 'DOCUMENTS_REQUIRED' && <span className="small muted">Waiting for the customer to upload documents.</span>}
          {s === 'CLOSED' && <span className="small muted">This claim is closed.</span>}
        </div>
      )}

      <div className="layout-main">
        <div className="stack">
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
          <Card title="Review claim documents">
            {c.missingDocuments.length > 0 ? <Alert type="warning">Missing: {c.missingDocuments.map(humanize).join(', ')}</Alert>
              : <Alert type="success">All required documents have been uploaded.</Alert>}
            {c.documents.length === 0 ? <p className="small muted">No documents uploaded yet.</p> : (
              <table className="table">
                <thead><tr><th>Type</th><th>File</th><th>Uploaded</th><th /></tr></thead>
                <tbody>
                  {c.documents.map((d) => (
                    <tr key={d.documentId}>
                      <td>{humanize(d.documentType)}</td>
                      <td>{d.fileName}</td>
                      <td>{dateTime(d.uploadedAt)}</td>
                      <td><button className="btn btn-secondary btn-sm" onClick={() => run(() => documents.open(d.documentId, 'view'))}>View</button></td>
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
        <Card title="Audit trail"><Timeline items={c.history.map((h) => ({ ...h, when: `${dateTime(h.at)} · ${h.byRole}` }))} /></Card>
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
        footer={<button className="btn btn-success" disabled={busy} onClick={() => act(() => claims.approve(c.id, amount, text), 'Claim approved')}>Approve</button>}>
        <Alert>{dialogError}</Alert>
        <Field label="Approved amount (₹)" hint={`Claimed ${money(c.claimedAmount)}, sum insured ${money(c.sumInsured)}`}><input className="input" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Remarks (e.g. deductions)" className="mt-2"><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </Modal>
      <Modal open={dialog === 'reject'} title="Reject claim" onClose={() => setDialog(null)}
        footer={<button className="btn btn-danger" disabled={busy} onClick={() => act(() => claims.reject(c.id, text), 'Claim rejected')}>Reject claim</button>}>
        <Alert>{dialogError}</Alert>
        <Field label="Reason (shared with the customer)" hint="At least 10 characters"><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </Modal>
    </>
  );
}
