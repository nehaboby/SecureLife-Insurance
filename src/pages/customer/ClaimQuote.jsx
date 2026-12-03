import { useState } from 'react';
import { Link } from 'react-router-dom';
import { claims } from '../../data/api';
import { today } from '../../data/dates';
import { Alert, Card, Empty, Field, PageHeader, StatusBadge } from '../../components/ui';
import { CoverMeter, QuoteBreakdown } from '../../components/ClaimQuoteParts';
import { date, icon, money } from '../../utils/format';

/** How much of each policy is still claimable, and an estimate for a claim before filing it. */
export default function ClaimQuote() {
  const list = claims.entitlements();
  const [policyId, setPolicyId] = useState(list.find((p) => p.claimable)?.policyId || '');
  const [form, setForm] = useState({ claimType: '', claimedAmount: '', incidentDate: today() });
  const selected = list.find((p) => String(p.policyId) === String(policyId));
  const types = selected ? claims.types(selected.categoryCode) : [];
  const type = types.find((t) => t.code === form.claimType) || types[0];

  let quote = null;
  let error = '';
  if (selected && type) {
    try {
      quote = claims.quote(selected.policyId, { claimType: type.code, claimedAmount: Number(form.claimedAmount) || 0, incidentDate: form.incidentDate });
    } catch (e) {
      error = e.message;
    }
  }
  const totalCover = list.reduce((s, p) => s + p.sumInsured, 0);
  const totalClaimable = list.reduce((s, p) => s + p.available, 0);

  if (!list.length) {
    return (
      <>
        <PageHeader title="Claim quotation" />
        <Empty title="No issued policies" message="Once you have an active policy you can see how much you can claim." action={<Link className="btn btn-primary" to="/dashboard/buy">Buy insurance</Link>} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Claim quotation" subtitle="How much of your cover you can still claim, and an estimate of what a claim would pay before you file it." />
      <div className="grid cols-3 mb-3">
        <div className="card card-pad"><div className="tiny muted">Total cover</div><div className="quote-big">{money(totalCover)}</div></div>
        <div className="card card-pad"><div className="tiny muted">Claimable now</div><div className="quote-big">{money(totalClaimable)}</div></div>
        <div className="card card-pad"><div className="tiny muted">Policies</div><div className="quote-big">{list.length}</div></div>
      </div>

      <div className="layout-main">
        <div className="stack">
          {list.map((p) => (
            <Card key={p.policyId} title={`${icon(p.categoryCode)} ${p.productName}`} actions={<StatusBadge status={p.status} />}>
              <div className="row-between small mb-2">
                <span>{p.policyNumber}</span>
                <span className="muted">{p.periodFrom ? `Policy year ${date(p.periodFrom)} - ${date(p.periodTo)}` : `Cover ${date(p.startDate)} - ${date(p.endDate)}`}</span>
              </div>
              <div className="grid cols-3 mb-2">
                <div className="info-box"><div className="k">Sum insured</div><div className="v">{money(p.sumInsured)}</div></div>
                <div className="info-box"><div className="k">Claimable (redeemable) now</div><div className="v text-green">{money(p.available)}</div></div>
                <div className="info-box"><div className="k">Largest single claim</div><div className="v">{money(p.perClaimLimit)}</div></div>
              </div>
              <CoverMeter q={p} />
              {p.restoration && <p className="tiny muted mt-1">Includes the 100% restoration benefit (sum insured refilled once a year).</p>}
              {p.claimable && <button className="btn btn-secondary btn-sm mt-2" onClick={() => setPolicyId(p.policyId)}>Estimate a claim on this policy</button>}
            </Card>
          ))}
        </div>

        <div className="stack">
          <Card title="Estimate a claim">
            <div className="stack">
              <Field label="Policy">
                <select className="input" value={policyId} onChange={(e) => { setPolicyId(e.target.value); setForm({ ...form, claimType: '' }); }}>
                  <option value="">-- Choose a policy --</option>
                  {list.filter((p) => p.claimable).map((p) => <option key={p.policyId} value={p.policyId}>{p.policyNumber} - {p.productName}</option>)}
                </select>
              </Field>
              {selected && (
                <>
                  <Field label="Claim type">
                    <select className="input" value={type?.code} onChange={(e) => setForm({ ...form, claimType: e.target.value })}>
                      {types.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
                    </select>
                  </Field>
                  <Field label="Date of incident"><input className="input" type="date" max={today()} value={form.incidentDate} onChange={(e) => setForm({ ...form, incidentDate: e.target.value })} /></Field>
                  <Field label="Amount you expect to claim (₹)"><input className="input" type="number" min="0" value={form.claimedAmount} onChange={(e) => setForm({ ...form, claimedAmount: e.target.value })} /></Field>
                </>
              )}
              <Alert>{error}</Alert>
              {quote && <QuoteBreakdown q={quote} />}
              {quote && quote.eligible && Number(form.claimedAmount) > 0 && (
                <Link className="btn btn-primary btn-block" to="/dashboard/claims/new">File this claim</Link>
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
