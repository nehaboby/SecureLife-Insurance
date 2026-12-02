import { useState } from 'react';
import { Link } from 'react-router-dom';
import { policies } from '../../data/api';
import { Empty, PageHeader, StatusBadge } from '../../components/ui';
import { date, humanize, icon, money } from '../../utils/format';

const FILTERS = ['', 'ACTIVE', 'PAYMENT_PENDING', 'UNDER_REVIEW', 'RENEWAL_PENDING', 'EXPIRED', 'CANCELLED', 'DRAFT'];

export default function MyPolicies() {
  const [status, setStatus] = useState('');
  const list = policies.my(status);
  return (
    <>
      <PageHeader title="My policies" subtitle="All your applications and issued policies." actions={<Link to="/dashboard/buy" className="btn btn-primary">Buy new policy</Link>} />
      <div className="chips mb-2">
        {FILTERS.map((f) => <button key={f || 'all'} className={`chip ${status === f ? 'active' : ''}`} onClick={() => setStatus(f)}>{f ? humanize(f) : 'All'}</button>)}
      </div>
      {list.length === 0 && <Empty title="No policies found" action={<Link to="/dashboard/buy" className="btn btn-primary">Explore plans</Link>} />}
      <div className="grid cols-2">
        {list.map((p) => (
          <Link key={p.id} to={`/dashboard/policies/${p.id}`} className="card card-link card-pad">
            <div className="row-between">
              <div className="row">
                <div className={`icon-box cat-${p.categoryCode}`}>{icon(p.categoryCode)}</div>
                <div>
                  <div className="bold">{p.productName}</div>
                  <div className="tiny muted">{p.policyNumber || `Application ${p.applicationNumber}`}</div>
                </div>
              </div>
              <StatusBadge status={p.status} />
            </div>
            <div className="grid cols-3 mt-2">
              <div><div className="tiny muted">Sum insured</div><div className="bold small">{money(p.sumInsured)}</div></div>
              <div><div className="tiny muted">Premium</div><div className="bold small">{money(p.premiumAmount)}</div></div>
              <div><div className="tiny muted">Valid till</div><div className="bold small">{date(p.endDate)}</div></div>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
