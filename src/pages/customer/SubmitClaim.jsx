import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { claims, policies } from '../../data/api';
import { today } from '../../data/dates';
import { Alert, Card, Empty, Field, PageHeader } from '../../components/ui';
import { CoverMeter, QuoteBreakdown } from '../../components/ClaimQuoteParts';
import { PolicyValidation } from '../../components/Validation';
import { date, humanize, money } from '../../utils/format';

/** Claim workflow steps 2-6: choose policy and claim type, describe the incident. */
export default function SubmitClaim() {
  const navigate = useNavigate();
  const eligible = policies.my().filter((p) => p.claimable || (p.categoryCode === 'LIFE' && p.status === 'EXPIRED'));
  const [policyId, setPolicyId] = useState('');
  const [form, setForm] = useState({ claimType: '', incidentDate: today(), incidentLocation: '', description: '', claimedAmount: '', hospitalName: '' });
  const [error, setError] = useState('');
  const policy = eligible.find((p) => String(p.id) === String(policyId));
  const types = policy ? claims.types(policy.categoryCode) : [];
  const type = types.find((t) => t.code === form.claimType) || types[0];
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  let quote = null;
  if (policy && type) {
    try {
      quote = claims.quote(policy.id, { claimType: type.code, claimedAmount: Number(form.claimedAmount) || 0, incidentDate: form.incidentDate });
    } catch { /* shown on submit */ }
  }
  let check = null;
  if (policy && type) {
    try { check = claims.precheck(policy.id, { ...form, claimType: type.code }); } catch { /* shown on submit */ }
  }

  const submit = (e) => {
    e.preventDefault();
    try {
      const c = claims.submit({ ...form, claimType: type.code, policyId: policy.id });
      navigate(`/dashboard/claims/${c.id}?new=1`);
    } catch (err) {
      setError(err.message);
    }
  };

  if (!eligible.length) {
    return (
      <>
        <PageHeader title="Submit a claim" />
        <Empty title="No active policies" message="You need an active policy to file a claim." action={<Link className="btn btn-primary" to="/dashboard/buy">Buy insurance</Link>} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Submit a claim" subtitle="Tell us what happened. You can upload the supporting documents right after submitting." />
      <Alert onClose={() => setError('')}>{error}</Alert>
      <form className="layout-main" onSubmit={submit}>
        <div className="stack">
          <Card title="1. Select policy">
            <select className="input" required value={policyId} onChange={(e) => { setPolicyId(e.target.value); setForm({ ...form, claimType: '' }); }}>
              <option value="">-- Choose an active policy --</option>
              {eligible.map((p) => <option key={p.id} value={p.id}>{p.policyNumber} - {p.productName} (cover {money(p.sumInsured)})</option>)}
            </select>
            {policy && <p className="tiny muted mt-1">Cover period {date(policy.startDate)} - {date(policy.endDate)}</p>}
          </Card>
          {policy && (
            <Card title="2. Claim details">
              <div className="form-grid">
                <Field label="Claim type" className="span-all">
                  <select className="input" value={type?.code} onChange={set('claimType')}>
                    {types.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
                  </select>
                </Field>
                <Field label="Date of incident"><input className="input" type="date" max={today()} value={form.incidentDate} onChange={set('incidentDate')} /></Field>
                <Field label="Location / place"><input className="input" value={form.incidentLocation} onChange={set('incidentLocation')} /></Field>
                <Field label="Amount claimed (₹)" hint={`Claimable now: ${money(quote ? quote.available : policy.sumInsured)}`}><input className="input" type="number" min="1" value={form.claimedAmount} onChange={set('claimedAmount')} /></Field>
                {policy.categoryCode === 'HEALTH' && <Field label="Hospital name"><input className="input" value={form.hospitalName} onChange={set('hospitalName')} /></Field>}
                <Field label="Describe what happened" className="span-all" hint="At least 20 characters">
                  <textarea className="input" value={form.description} onChange={set('description')} />
                </Field>
              </div>
            </Card>
          )}
        </div>
        <div className="stack">
          {check && (
            <Card title="Policy validation">
              <PolicyValidation v={check} intro="Checked as you type" />
            </Card>
          )}
          {quote && (
            <Card title="Your claim quotation">
              <CoverMeter q={quote} />
              <div className="mt-2"><QuoteBreakdown q={quote} /></div>
            </Card>
          )}
          {type && (
            <Card title="Documents you will need">
              <ul className="feature-list">{type.docs.map((d) => <li key={d}>{humanize(d)}</li>)}</ul>
              <p className="tiny muted mt-1">Keep scans or photos ready (PDF / JPG / PNG).</p>
            </Card>
          )}
          <button className="btn btn-primary btn-block" disabled={!policy || check?.result === 'FAIL'}>Submit claim</button>
        </div>
      </form>
    </>
  );
}
