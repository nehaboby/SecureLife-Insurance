import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { payments, policies } from '../../data/api';
import { Alert, Card, Empty, Field, PageHeader, StatusBadge } from '../../components/ui';
import { date, humanize, money } from '../../utils/format';

/** Policies on which a payment can be made right now. */
export function duePolicies(list) {
  const soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  return list
    .map((p) => {
      if (p.status === 'PAYMENT_PENDING') return { ...p, dueLabel: 'First premium' };
      if (p.status === 'RENEWAL_PENDING') return { ...p, dueLabel: 'Renewal premium' };
      if (p.status === 'ACTIVE' && p.nextDueDate && p.nextDueDate <= soon) return { ...p, dueLabel: `Instalment due ${date(p.nextDueDate)}` };
      return null;
    })
    .filter(Boolean);
}

const BANKS = [['SBI', 'State Bank of India'], ['HDFC', 'HDFC Bank'], ['ICICI', 'ICICI Bank'], ['AXIS', 'Axis Bank'], ['FAIL', 'Test bank (always fails)']];

/** Simulated checkout. Test card 4111 1111 1111 1111 succeeds; a card ending in 0002 is declined. */
function PaymentForm({ policy, onDone }) {
  const [method, setMethod] = useState('CARD');
  const [form, setForm] = useState({ cardNumber: '4111 1111 1111 1111', cardHolderName: '', cardExpiry: '12/30', cvv: '123', upiId: 'customer@okbank', bankCode: 'SBI' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const pay = (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    // short delay so it feels like a real gateway
    setTimeout(() => {
      try {
        onDone(payments.pay(policy.id, method, form));
      } catch (err) {
        setError(err.message);
      } finally {
        setBusy(false);
      }
    }, 700);
  };

  return (
    <form onSubmit={pay} className="stack">
      <div className="chips">
        {[['CARD', '💳 Card'], ['UPI', '📱 UPI'], ['NET_BANKING', '🏦 Net banking']].map(([v, l]) => (
          <button type="button" key={v} className={`chip ${method === v ? 'active' : ''}`} onClick={() => setMethod(v)}>{l}</button>
        ))}
      </div>
      <Alert>{error}</Alert>
      {method === 'CARD' && (
        <div className="form-grid">
          <Field label="Card number" className="span-all" hint="Test: 4111 1111 1111 1111 (success) · 4000 0000 0000 0002 (declined)">
            <input className="input" value={form.cardNumber} onChange={set('cardNumber')} />
          </Field>
          <Field label="Name on card" className="span-all"><input className="input" value={form.cardHolderName} onChange={set('cardHolderName')} /></Field>
          <Field label="Expiry (MM/YY)"><input className="input" value={form.cardExpiry} onChange={set('cardExpiry')} /></Field>
          <Field label="CVV"><input className="input" type="password" maxLength={4} value={form.cvv} onChange={set('cvv')} /></Field>
        </div>
      )}
      {method === 'UPI' && <Field label="UPI ID" hint="Use fail@upi to simulate a failed payment"><input className="input" value={form.upiId} onChange={set('upiId')} /></Field>}
      {method === 'NET_BANKING' && (
        <Field label="Bank">
          <select className="input" value={form.bankCode} onChange={set('bankCode')}>{BANKS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </Field>
      )}
      <button className="btn btn-success btn-block" disabled={busy}>🔒 {busy ? 'Processing payment...' : `Pay ${money(policy.premiumAmount)}`}</button>
      <p className="tiny muted center">Payments are simulated - no real money is charged. Card numbers and CVV are never stored.</p>
    </form>
  );
}

export default function PremiumPayments() {
  const [params, setParams] = useSearchParams();
  const [result, setResult] = useState(null);
  const [, refresh] = useState(0);
  const due = duePolicies(policies.my());
  const selectedId = Number(params.get('policyId'));
  const selected = due.find((p) => p.id === selectedId);

  return (
    <>
      <PageHeader title="Premium payments" subtitle="Pay first premiums, renewals and instalments." />
      {result && (
        <div className={`alert ${result.status === 'SUCCESS' ? 'alert-success' : 'alert-error'}`}>
          <div className="grow">
            <b>{result.status === 'SUCCESS' ? '✅ Payment successful' : '❌ Payment failed'}</b>
            <div className="small">{money(result.amount)} · Transaction {result.transactionRef} · {humanize(result.paymentMethod)} {result.instrumentMasked}</div>
            {result.failureReason && <div className="small">{result.failureReason}</div>}
            {result.status === 'SUCCESS' && (
              <div className="small mt-1">
                {result.policyAction === 'ACTIVATE' ? 'Your policy is now active. ' : result.policyAction === 'RENEW' ? 'Your policy has been renewed. ' : 'Instalment recorded. '}
                <Link to={`/dashboard/policies/${result.policyId}`} className="bold">View policy →</Link>
              </div>
            )}
          </div>
          <button className="alert-close" onClick={() => setResult(null)}>×</button>
        </div>
      )}
      <div className="layout-main">
        <Card title="Payments due">
          {due.length === 0 ? (
            <Empty title="Nothing to pay right now" message="Payments for new applications, renewals and instalments appear here."
              action={<Link to="/dashboard/payment-history" className="btn btn-secondary">View payment history</Link>} />
          ) : (
            <ul className="list-plain">
              {due.map((p) => (
                <li key={p.id} className="row-between" style={p.id === selectedId ? { background: '#eff6ff', padding: 12, borderRadius: 8 } : undefined}>
                  <div>
                    <div className="bold">{p.productName}</div>
                    <div className="tiny muted">{p.policyNumber || p.applicationNumber} · {p.dueLabel}</div>
                  </div>
                  <div className="row">
                    <StatusBadge status={p.status} />
                    <b>{money(p.premiumAmount)}</b>
                    <button className="btn btn-primary btn-sm" onClick={() => { setResult(null); setParams({ policyId: p.id }); }}>Pay</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Checkout">
          {selected ? (
            <>
              <div className="info-box mb-2">
                <div className="bold">{selected.productName}</div>
                <div className="small muted">{selected.dueLabel}</div>
                <div className="quote-amount">{money(selected.premiumAmount)}</div>
              </div>
              <PaymentForm key={selected.id} policy={selected} onDone={(r) => { setResult(r); if (r.status === 'SUCCESS') setParams({}); refresh((x) => x + 1); }} />
            </>
          ) : <p className="small muted">Select a payment on the left to continue.</p>}
        </Card>
      </div>
    </>
  );
}
