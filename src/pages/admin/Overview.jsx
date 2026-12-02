import { Link } from 'react-router-dom';
import { admin } from '../../data/api';
import { BarChart, Card, HBars, PageHeader, Stat } from '../../components/ui';
import { compactInr, humanize } from '../../utils/format';

export default function AdminOverview() {
  const d = admin.dashboard();
  const policyStatus = Object.entries(d.policiesByStatus).map(([k, v]) => ({ label: humanize(k), value: v }));
  const claimStatus = Object.entries(d.claimsByStatus).map(([k, v]) => ({ label: humanize(k), value: v }));

  return (
    <>
      <PageHeader title="Admin overview" subtitle="Live view of customers, policies, payments and claims." actions={<Link to="/admin/reports" className="btn btn-primary">Full reports</Link>} />
      <div className="grid cols-4">
        <Stat label="Customers" value={d.customers} icon="👥" hint={`${d.newCustomers30} new in 30 days`} />
        <Stat label="Active policies" value={d.activePolicies} icon="🛡️" tone="green" hint={`${d.pendingReview} awaiting underwriting`} />
        <Stat label="Premium collected" value={compactInr(d.premiums)} icon="💰" tone="indigo" hint={`Claims paid ${compactInr(d.settlements)}`} />
        <Stat label="Open claims" value={d.openClaims} icon="📋" tone="amber" hint={`${d.totalClaims} total`} />
      </div>
      <div className="layout-main mt-3">
        <Card title="Collections vs payouts (last 6 months)">
          <BarChart data={d.monthly} xKey="month" format={compactInr}
            series={[{ key: 'premiums', label: 'Premiums', className: 'c1' }, { key: 'settlements', label: 'Claim payouts', className: 'c2' }, { key: 'refunds', label: 'Refunds', className: 'c3' }]} />
        </Card>
        <Card title="Quick actions">
          <div className="stack">
            <Link to="/admin/policies?status=UNDER_REVIEW" className="btn btn-secondary btn-block">Review applications ({d.pendingReview})</Link>
            <Link to="/admin/claims?status=SUBMITTED" className="btn btn-secondary btn-block">New claims ({d.claimsByStatus.SUBMITTED || 0})</Link>
            <Link to="/admin/settlements" className="btn btn-secondary btn-block">Settle approved claims ({d.claimsByStatus.APPROVED || 0})</Link>
            <Link to="/admin/products" className="btn btn-secondary btn-block">Manage {d.products} active products</Link>
          </div>
        </Card>
      </div>
      <div className="grid cols-2 mt-3">
        <Card title="Policies by status"><HBars rows={policyStatus} className="c1" /></Card>
        <Card title="Claims by status"><HBars rows={claimStatus} className="c3" /></Card>
      </div>
    </>
  );
}
