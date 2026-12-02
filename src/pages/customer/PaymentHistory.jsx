import { payments } from '../../data/api';
import { Empty, PageHeader, StatusBadge } from '../../components/ui';
import { dateTime, humanize, money } from '../../utils/format';

export default function PaymentHistory() {
  const list = payments.my();
  return (
    <>
      <PageHeader title="Payment history" subtitle="Premiums you paid, refunds and claim settlements you received." />
      {list.length === 0 ? <Empty title="No transactions yet" /> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Transaction</th><th>Type</th><th>Policy / claim</th><th>Method</th><th className="right">Amount</th><th>Status</th></tr></thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.id}>
                  <td className="nowrap">{dateTime(t.createdAt)}</td>
                  <td className="mono">{t.transactionRef}</td>
                  <td>{humanize(t.paymentType)}</td>
                  <td>{t.claimNumber || t.policyNumber || '-'}<span className="sub">{t.description}</span></td>
                  <td>{humanize(t.paymentMethod)} <span className="sub">{t.instrumentMasked}</span></td>
                  <td className={`right bold nowrap ${t.direction === 'OUTBOUND' ? 'text-green' : ''}`}>{t.direction === 'OUTBOUND' ? '+ ' : ''}{money(t.amount)}</td>
                  <td><StatusBadge status={t.status} />{t.failureReason && <span className="sub text-red">{t.failureReason}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
