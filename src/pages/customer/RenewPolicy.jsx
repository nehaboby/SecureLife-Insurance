import { useNavigate } from 'react-router-dom';
import { policies } from '../../data/api';
import { Alert, Card, Empty, PageHeader, StatusBadge, useAction } from '../../components/ui';
import { date, money } from '../../utils/format';

export default function RenewPolicy() {
  const navigate = useNavigate();
  const { msg, clear, run } = useAction();
  const all = policies.my();
  const renewable = all.filter((p) => p.renewable);
  const pending = all.filter((p) => p.status === 'RENEWAL_PENDING');
  const others = all.filter((p) => p.status === 'ACTIVE' && !p.renewable && p.categoryCode !== 'TRAVEL');

  const renew = async (p) => {
    const updated = await run(() => policies.requestRenewal(p.id));
    if (updated) navigate(`/dashboard/payments?policyId=${updated.id}`);
  };

  return (
    <>
      <PageHeader title="Renew policy" subtitle="Renewal opens 60 days before expiry and stays open for 30 days after expiry (grace period)." />
      <Alert type={msg.type} onClose={clear}>{msg.text}</Alert>
      {pending.length > 0 && (
        <Card title="Awaiting renewal payment" className="mb-3">
          <ul className="list-plain">
            {pending.map((p) => (
              <li key={p.id} className="row-between">
                <span>{p.productName} ({p.policyNumber}) - renewal premium <b>{money(p.premiumAmount)}</b></span>
                <button className="btn btn-primary btn-sm" onClick={() => navigate(`/dashboard/payments?policyId=${p.id}`)}>Pay renewal</button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="Eligible for renewal">
        {renewable.length === 0 ? <Empty title="No policies are due for renewal" message="You will be reminded 30 days before any policy expires." /> : (
          <ul className="list-plain">
            {renewable.map((p) => (
              <li key={p.id} className="row-between">
                <div>
                  <div className="bold">{p.productName}</div>
                  <div className="tiny muted">{p.policyNumber} · expires {date(p.endDate)} · current premium {money(p.premiumAmount)}</div>
                </div>
                <div className="row"><StatusBadge status={p.status} /><button className="btn btn-primary btn-sm" onClick={() => renew(p)}>🔄 Renew now</button></div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {others.length > 0 && (
        <Card title="Other active policies" className="mt-3">
          <ul>{others.map((p) => <li key={p.id} className="small muted">{p.productName} ({p.policyNumber}) - renewal opens 60 days before {date(p.endDate)}</li>)}</ul>
        </Card>
      )}
    </>
  );
}
