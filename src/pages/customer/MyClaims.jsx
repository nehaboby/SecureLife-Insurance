import { Link } from 'react-router-dom';
import { claims } from '../../data/api';
import { Empty, PageHeader, StatusBadge } from '../../components/ui';
import { date, money } from '../../utils/format';

export default function MyClaims() {
  const list = claims.my();
  return (
    <>
      <PageHeader title="My claims" subtitle="Track the status of every claim you have filed." actions={<Link to="/dashboard/claims/new" className="btn btn-primary">Submit a claim</Link>} />
      {list.length === 0 ? <Empty title="No claims yet" message="When you file a claim it will appear here with live status." /> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Claim no.</th><th>Type</th><th>Policy</th><th>Incident</th><th className="right">Claimed</th><th className="right">Approved</th><th>Status</th></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td><Link className="bold" to={`/dashboard/claims/${c.id}`}>{c.claimNumber}</Link></td>
                  <td>{c.claimTypeLabel}</td>
                  <td>{c.policyNumber}<span className="sub">{c.productName}</span></td>
                  <td>{date(c.incidentDate)}</td>
                  <td className="right">{money(c.claimedAmount)}</td>
                  <td className="right">{c.approvedAmount ? money(c.approvedAmount) : '-'}</td>
                  <td><StatusBadge status={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
