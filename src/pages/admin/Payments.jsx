import { useState } from 'react';
import { payments, users } from '../../data/api';
import { PageHeader, StatusBadge } from '../../components/ui';
import { dateTime, humanize, money } from '../../utils/format';

export default function Payments() {
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const list = payments.search({ type, status, search });
  const total = (dir) => list.filter((t) => t.status === 'SUCCESS' && t.direction === dir).reduce((s, t) => s + t.amount, 0);

  return (
    <>
      <PageHeader title="Payment monitoring" subtitle={`Received ${money(total('INBOUND'))} · Paid out ${money(total('OUTBOUND'))} (current filter)`} />
      <div className="grid cols-3 mb-2">
        <input className="input" placeholder="Transaction, policy or claim number" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {['PREMIUM', 'RENEWAL', 'REFUND', 'CLAIM_SETTLEMENT'].map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
        </select>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option>SUCCESS</option><option>FAILED</option>
        </select>
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Date</th><th>Transaction</th><th>Type</th><th>Customer</th><th>Policy / claim</th><th>Method</th><th className="right">Amount</th><th>Status</th></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id}>
                <td className="tiny nowrap">{dateTime(t.createdAt)}</td>
                <td className="mono">{t.transactionRef}</td>
                <td>{humanize(t.paymentType)}</td>
                <td>{users.name(t.customerId)}</td>
                <td>{t.claimNumber || t.policyNumber || `policy #${t.policyId}`}</td>
                <td>{humanize(t.paymentMethod)}<span className="sub">{t.instrumentMasked}</span></td>
                <td className={`right bold nowrap ${t.direction === 'OUTBOUND' ? 'text-red' : 'text-green'}`}>{t.direction === 'OUTBOUND' ? '-' : '+'}{money(t.amount)}</td>
                <td><StatusBadge status={t.status} />{t.failureReason && <span className="sub text-red">{t.failureReason}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="center muted card-pad">No transactions found.</p>}
      </div>
    </>
  );
}
