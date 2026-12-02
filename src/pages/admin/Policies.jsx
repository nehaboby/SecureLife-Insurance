import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { policies } from '../../data/api';
import { useAuth } from '../../context/AuthContext';
import { Alert, PageHeader, StatusBadge, useAction } from '../../components/ui';
import { date, humanize, money } from '../../utils/format';

const STATUSES = ['', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'ACTIVE', 'RENEWAL_PENDING', 'EXPIRED', 'SUSPENDED', 'CANCELLED', 'DRAFT'];

export default function Policies() {
  const { isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const customerId = params.get('customerId') || '';
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [, refresh] = useState(0);
  const { msg, clear, run } = useAction();
  const list = policies.search({ status, category, search, customerId });

  return (
    <>
      <PageHeader title="Manage policies" subtitle={customerId ? `Policies of customer #${customerId}` : 'All applications and policies. Open one to approve, suspend or cancel it.'}
        actions={isAdmin && <button className="btn btn-secondary" onClick={async () => { await run(() => policies.runLifecycle(), (r) => `Expiry job: ${r.expired} expired, ${r.reminders} renewal reminders sent`); refresh((x) => x + 1); }}>Run expiry / renewal job</button>} />
      <Alert type={msg.type} onClose={clear}>{msg.text}</Alert>
      <div className="grid cols-3 mb-2">
        <input className="input" placeholder="Policy no., application, insured, customer" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input" value={status} onChange={(e) => setParams(e.target.value ? { status: e.target.value } : {})}>
          {STATUSES.map((s) => <option key={s} value={s}>{s ? humanize(s) : 'All statuses'}</option>)}
        </select>
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {['LIFE', 'HEALTH', 'VEHICLE', 'HOME', 'TRAVEL'].map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Policy / application</th><th>Product</th><th>Customer</th><th className="right">Sum insured</th><th className="right">Premium</th><th>Period</th><th>Status</th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td><Link className="bold" to={`/admin/policies/${p.id}`}>{p.policyNumber || p.applicationNumber}</Link></td>
                <td>{p.productName}<span className="sub">{p.categoryCode}</span></td>
                <td>{p.customerName}<span className="sub">Insured: {p.insured.name}</span></td>
                <td className="right">{money(p.sumInsured)}</td>
                <td className="right">{money(p.premiumAmount)}</td>
                <td className="tiny nowrap">{p.startDate ? `${date(p.startDate)} - ${date(p.endDate)}` : '-'}</td>
                <td><StatusBadge status={p.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="center muted card-pad">No policies found.</p>}
      </div>
    </>
  );
}
