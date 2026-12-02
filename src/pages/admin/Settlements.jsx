import { useState } from 'react';
import { Link } from 'react-router-dom';
import { claims } from '../../data/api';
import { useAuth } from '../../context/AuthContext';
import { Alert, Card, Empty, PageHeader, StatusBadge, useAction } from '../../components/ui';
import { dateTime, money } from '../../utils/format';

export default function Settlements() {
  const { isAdmin } = useAuth();
  const [, refresh] = useState(0);
  const { msg, clear, run } = useAction();
  const pending = [...claims.search({ status: 'PROCESSING' }), ...claims.search({ status: 'APPROVED' })];
  const settled = [...claims.search({ status: 'SETTLED' }), ...claims.search({ status: 'CLOSED' }).filter((c) => c.settlement)];

  const settle = async (c) => {
    await run(() => claims.settle(c.id), (r) => `${r.claimNumber} settled for ${money(r.settledAmount)}`);
    refresh((x) => x + 1);
  };

  return (
    <>
      <PageHeader title="Claim settlement" subtitle="Approved claims are paid out by the payments module and then marked SETTLED." />
      <Alert type={msg.type} onClose={clear}>{msg.text}</Alert>
      <Card title="Awaiting settlement" className="mb-3">
        {pending.length === 0 ? <Empty title="Nothing to settle" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Claim</th><th>Policy</th><th>Payee</th><th className="right">Approved</th><th>Status</th><th /></tr></thead>
              <tbody>
                {pending.map((c) => (
                  <tr key={c.id}>
                    <td><Link className="bold" to={`/admin/claims/${c.id}`}>{c.claimNumber}</Link><span className="sub">{c.claimTypeLabel}</span></td>
                    <td>{c.policyNumber}</td>
                    <td>{c.customerName}</td>
                    <td className="right bold">{money(c.approvedAmount)}</td>
                    <td><StatusBadge status={c.status} /></td>
                    <td>{isAdmin && <button className="btn btn-primary btn-sm" onClick={() => settle(c)}>Pay & settle</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title="Settled claims">
        {settled.length === 0 ? <p className="small muted">No settled claims yet.</p> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Claim</th><th>Policy</th><th className="right">Paid</th><th>Payment ref</th><th>Paid on</th></tr></thead>
              <tbody>
                {settled.map((c) => (
                  <tr key={c.id}>
                    <td><Link to={`/admin/claims/${c.id}`}>{c.claimNumber}</Link></td>
                    <td>{c.policyNumber}</td>
                    <td className="right">{money(c.settledAmount)}</td>
                    <td className="mono">{c.settlement?.paymentRef}</td>
                    <td>{dateTime(c.settlement?.settledAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
