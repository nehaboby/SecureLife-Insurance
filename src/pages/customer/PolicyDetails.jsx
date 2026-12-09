import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { documents, policies } from '../../data/api';
import { Alert, Card, Details, Field, Modal, PageHeader, StatusBadge, Timeline, useAction, useLoad } from '../../components/ui';
import { date, dateTime, humanize, money } from '../../utils/format';
import { PolicyValidation } from '../../components/Validation';

/** Policy view used by customers (/dashboard/policies/:id) and admins (/admin/policies/:id). */
export default function PolicyDetails({ admin = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const policy = useLoad(() => policies.get(id), [id]);
  const { msg, clear, busy, run } = useAction();
  const [dialog, setDialog] = useState(null);
  const [text, setText] = useState('');

  if (policy.error) return <Alert>{policy.error}</Alert>;
  if (!policy.data) return null;
  const p = policy.data;

  const act = async (fn, success) => {
    const updated = await run(fn, success);
    if (updated) {
      policy.setData(updated);
      setDialog(null);
      setText('');
    }
    return updated;
  };
  const canPay = !admin && (['PAYMENT_PENDING', 'RENEWAL_PENDING'].includes(p.status)
    || (p.status === 'ACTIVE' && p.nextDueDate && new Date(p.nextDueDate) <= new Date(Date.now() + 30 * 864e5)));
  const issued = !!p.policyNumber;

  return (
    <>
      <button className="link-btn back-link" onClick={() => navigate(-1)}>← Back</button>
      <PageHeader title={p.productName} subtitle={p.policyNumber ? `Policy ${p.policyNumber}` : `Application ${p.applicationNumber}`}
        actions={<>
          <StatusBadge status={p.status} />
          {canPay && <Link to={`/dashboard/payments?policyId=${p.id}`} className="btn btn-primary">Pay {money(p.premiumAmount)}</Link>}
          {!admin && p.status === 'DRAFT' && <button className="btn btn-primary" disabled={busy} onClick={() => act(() => policies.submit(p.id), 'Application submitted')}>Submit application</button>}
          {issued && <button className="btn btn-secondary" onClick={() => run(() => documents.printPolicy(p.id, 'schedule'))}>📄 Policy document</button>}
          {issued && <button className="btn btn-secondary" onClick={() => run(() => documents.printPolicy(p.id, 'certificate'))}>🏅 Certificate</button>}
          {!admin && p.renewable && <button className="btn btn-secondary" disabled={busy} onClick={() => act(() => policies.requestRenewal(p.id), 'Renewal premium calculated - please pay to renew')}>🔄 Renew</button>}
          {admin && p.status === 'UNDER_REVIEW' && <button className="btn btn-primary" onClick={() => setDialog('review')}>Underwriting decision</button>}
          {admin && p.status === 'ACTIVE' && <button className="btn btn-secondary" onClick={() => setDialog('suspend')}>Suspend</button>}
          {admin && p.status === 'SUSPENDED' && <button className="btn btn-success" onClick={() => setDialog('reinstate')}>Reinstate</button>}
          {!['CANCELLED', 'EXPIRED'].includes(p.status) && <button className="btn btn-danger" onClick={() => setDialog('cancel')}>Cancel</button>}
        </>} />
      <Alert type={msg.type} onClose={clear}>{msg.text}</Alert>

      <div className="layout-main">
        <div className="stack">
          <Card title="Policy summary">
            <Details items={[
              { label: 'Category', value: humanize(p.categoryCode) },
              { label: 'Sum insured', value: money(p.sumInsured) },
              { label: 'Premium', value: `${money(p.premiumAmount)} (${humanize(p.paymentFrequency)})` },
              { label: 'Annual premium', value: money(p.annualPremium) },
              { label: 'Policy term', value: p.categoryCode === 'TRAVEL' ? `${p.tripDays} day trip` : `${p.termYears} year(s)` },
              { label: 'Cover period', value: p.startDate ? `${date(p.startDate)} - ${date(p.endDate)}` : 'Starts after payment' },
              { label: 'Next premium due', value: date(p.nextDueDate) },
              { label: 'Renewals', value: p.renewalCount },
              admin && { label: 'Customer', value: `${p.customerName} (#${p.customerId})` },
              p.cancellationReason && { label: 'Cancellation reason', value: p.cancellationReason },
              p.refundAmount != null && { label: 'Refund', value: money(p.refundAmount) },
            ]} />
          </Card>
          <Card title="Insured & risk details">
            <Details items={[
              { label: 'Insured name', value: p.insured.name },
              { label: 'Date of birth', value: date(p.insured.dob) },
              { label: 'Gender', value: humanize(p.insured.gender) },
              { label: 'Relationship', value: humanize(p.insured.relation) },
              { label: 'Members covered', value: p.insured.members },
              { label: 'Tobacco user', value: p.insured.smoker ? 'Yes' : 'No' },
              { label: 'Riders', value: p.insured.riders.length ? p.insured.riders.map(humanize).join(', ') : 'None' },
              ...Object.entries(p.riskDetails || {}).map(([k, v]) => ({ label: humanize(k.replace(/([A-Z])/g, '_$1')), value: String(v) })),
              p.review?.notes && { label: 'Underwriter notes', value: p.review.notes },
            ]} />
          </Card>
          {p.beneficiaries.length > 0 && (
            <Card title="Nominees">
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Name</th><th>Relationship</th><th>Share</th></tr></thead>
                  <tbody>{p.beneficiaries.map((b) => <tr key={b.id}><td>{b.fullName}</td><td>{humanize(b.relationship)}</td><td>{b.sharePercent}%</td></tr>)}</tbody>
                </table>
              </div>
            </Card>
          )}
          <Card title="Premium breakdown">
            <table className="table">
              <tbody>{p.quote.breakdown.map((b) => <tr key={b.label}><td>{b.label}</td><td className="right">{money(b.amount)}</td></tr>)}</tbody>
            </table>
            {p.quoteNumber && <p className="tiny muted mt-1">Priced from saved quote {p.quoteNumber}.</p>}
          </Card>
          {admin && p.uwSuggestion && (
            <Card title="AI underwriting suggestion" actions={<span className="tiny muted">{p.uwSuggestion.by} · {dateTime(p.uwSuggestion.at)}</span>}>
              <Details items={[
                { label: 'Suggestion', value: humanize(p.uwSuggestion.suggestion) },
                p.uwSuggestion.loadingPercent > 0 && { label: 'Premium loading', value: `${p.uwSuggestion.loadingPercent}%` },
                p.uwSuggestion.exclusions?.length > 0 && { label: 'Exclusions', value: p.uwSuggestion.exclusions.join(', ') },
              ]} />
              <p className="info-box small mt-1 pre">{p.uwSuggestion.reasons}</p>
              <p className="tiny muted mt-1">A suggestion only. The underwriter makes the decision.</p>
            </Card>
          )}
          {p.validation && (
            <Card title="Policy validation" actions={<span className="tiny muted">{dateTime(p.validation.checkedAt)}</span>}>
              <PolicyValidation v={p.validation} />
            </Card>
          )}
        </div>
        <Card title="Status history">
          <Timeline items={p.history.map((h) => ({ ...h, when: dateTime(h.at) }))} />
        </Card>
      </div>

      <Modal open={dialog === 'cancel'} title="Cancel policy" onClose={() => setDialog(null)}
        footer={<button className="btn btn-danger" disabled={busy} onClick={() => act(() => policies.cancel(p.id, text), 'Policy cancelled')}>Confirm cancellation</button>}>
        <p className="small muted mb-2">
          {['ACTIVE', 'RENEWAL_PENDING', 'SUSPENDED'].includes(p.status)
            ? 'A pro-rata refund of the unused premium will be issued (full refund minus ₹100 within the 15-day free-look period).'
            : 'No premium has been collected, so no refund applies.'}
        </p>
        <Alert type={msg.type}>{msg.type === 'error' ? msg.text : ''}</Alert>
        <Field label="Reason"><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </Modal>
      <Modal open={dialog === 'review'} title="Underwriting decision" onClose={() => setDialog(null)}
        footer={<>
          <button className="btn btn-danger" disabled={busy} onClick={() => act(() => policies.review(p.id, 'REJECT', text), 'Application declined')}>Decline</button>
          <button className="btn btn-success" disabled={busy} onClick={() => act(() => policies.review(p.id, 'APPROVE', text), 'Approved - the customer can now pay')}>Approve</button>
        </>}>
        <Field label="Notes"><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </Modal>
      <Modal open={dialog === 'suspend' || dialog === 'reinstate'} title={dialog === 'suspend' ? 'Suspend policy' : 'Reinstate policy'} onClose={() => setDialog(null)}
        footer={<button className="btn btn-primary" disabled={busy}
          onClick={() => act(() => (dialog === 'suspend' ? policies.suspend(p.id, text) : policies.reinstate(p.id, text)), dialog === 'suspend' ? 'Policy suspended' : 'Policy reinstated')}>Confirm</button>}>
        <Field label="Remarks"><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </Modal>
    </>
  );
}
