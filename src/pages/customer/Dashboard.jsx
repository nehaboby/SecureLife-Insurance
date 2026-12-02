import { Link } from 'react-router-dom';
import { claims, notifications, payments, policies } from '../../data/api';
import { useAuth } from '../../context/AuthContext';
import { Card, Empty, PageHeader, Stat, StatusBadge } from '../../components/ui';
import { date, dateTime, money } from '../../utils/format';
import { duePolicies } from './PremiumPayments';

export default function CustomerDashboard() {
  const { user } = useAuth();
  const myPolicies = policies.my();
  const myClaims = claims.my();
  const myPayments = payments.my();
  const notes = notifications.my();
  const active = myPolicies.filter((p) => p.claimable);
  const openClaims = myClaims.filter((c) => !['SETTLED', 'REJECTED', 'CLOSED'].includes(c.status));
  const paid = myPayments.filter((t) => t.status === 'SUCCESS' && t.direction === 'INBOUND').reduce((s, t) => s + t.amount, 0);
  const due = duePolicies(myPolicies);

  return (
    <>
      <PageHeader title={`Hello, ${user.fullName.split(' ')[0]} 👋`} subtitle="Here is a summary of your insurance portfolio."
        actions={<><Link to="/dashboard/buy" className="btn btn-primary">Buy insurance</Link><Link to="/dashboard/claims/new" className="btn btn-secondary">File a claim</Link></>} />
      <div className="grid cols-4">
        <Stat label="Active policies" value={active.length} icon="🛡️" hint={`Total cover ${money(active.reduce((s, p) => s + p.sumInsured, 0))}`} />
        <Stat label="Open claims" value={openClaims.length} icon="📋" tone="amber" />
        <Stat label="Premium paid" value={money(paid)} icon="💰" tone="green" />
        <Stat label="Payments due" value={due.length} icon="💳" tone="red" />
      </div>

      {due.length > 0 && (
        <div className="notice mt-3">
          <p className="bold">⚠️ Payments due</p>
          <ul className="list-plain">
            {due.map((p) => (
              <li key={p.id} className="row-between">
                <span className="small">{p.productName} ({p.policyNumber || p.applicationNumber}) - {p.dueLabel}: <b>{money(p.premiumAmount)}</b></span>
                <Link to={`/dashboard/payments?policyId=${p.id}`} className="btn btn-primary btn-sm">Pay now</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid cols-2 mt-3">
        <Card title="My policies" actions={<Link to="/dashboard/policies" className="small">View all</Link>}>
          {myPolicies.length === 0 ? <Empty title="No policies yet" action={<Link to="/dashboard/buy" className="btn btn-primary">Buy your first policy</Link>} /> : (
            <ul className="list-plain">
              {myPolicies.slice(0, 5).map((p) => (
                <li key={p.id} className="row-between">
                  <div>
                    <Link to={`/dashboard/policies/${p.id}`} className="bold">{p.productName}</Link>
                    <div className="tiny muted">{p.policyNumber || p.applicationNumber} · valid till {date(p.endDate)}</div>
                  </div>
                  <StatusBadge status={p.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Recent claims" actions={<Link to="/dashboard/claims" className="small">View all</Link>}>
          {myClaims.length === 0 ? <Empty title="No claims filed" message="Claims you submit will be tracked here." /> : (
            <ul className="list-plain">
              {myClaims.slice(0, 5).map((c) => (
                <li key={c.id} className="row-between">
                  <div>
                    <Link to={`/dashboard/claims/${c.id}`} className="bold">{c.claimNumber}</Link>
                    <div className="tiny muted">{c.claimTypeLabel} · {money(c.claimedAmount)}</div>
                  </div>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Latest notifications" className="mt-3" actions={<Link to="/dashboard/notifications" className="small">View all</Link>}>
        {notes.length === 0 ? <p className="muted small">You are all caught up.</p> : (
          <ul className="list-plain">
            {notes.slice(0, 5).map((n) => (
              <li key={n.id}>
                <div className={n.read ? '' : 'bold'}>{n.title}</div>
                <div className="small muted">{n.message}</div>
                <div className="tiny muted">{dateTime(n.createdAt)}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
