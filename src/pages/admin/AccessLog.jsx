import { useState } from 'react';
import { audit } from '../../data/api';
import { Alert, PageHeader } from '../../components/ui';
import { dateTime, humanize } from '../../utils/format';

/** Who opened which customer record, and every refused attempt. */
export default function AccessLog() {
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState('');
  let rows = [];
  try {
    rows = audit.log({ search, outcome });
  } catch (e) {
    return <Alert>{e.message}</Alert>;
  }
  return (
    <>
      <PageHeader title="Record access log" subtitle="Every staff view of a customer's policy, claim, KYC or document, and every refused access attempt. Customers can see who opened their records." />
      <div className="row mb-2">
        <input className="input grow" style={{ maxWidth: 360 }} placeholder="Search person, record or customer" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="chips">
          {[['', 'All'], ['ALLOWED', 'Allowed'], ['DENIED', 'Denied']].map(([v, l]) => <button key={l} className={`chip ${outcome === v ? 'active' : ''}`} onClick={() => setOutcome(v)}>{l}</button>)}
        </div>
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>Customer</th><th>Result</th></tr></thead>
          <tbody>
            {rows.slice(0, 500).map((r) => (
              <tr key={r.id}>
                <td className="nowrap">{dateTime(r.at)}</td>
                <td>{r.actorName}<span className="sub">{humanize(r.actorRole)}</span></td>
                <td>{humanize(r.action)}</td>
                <td>{humanize(r.recordType)}<span className="sub">{r.recordId}</span></td>
                <td>{r.ownerName}</td>
                <td><span className={`badge tone-${r.outcome === 'DENIED' ? 'red' : 'green'}`}>{humanize(r.outcome)}</span>{r.detail && <span className="sub">{r.detail}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="center muted card-pad">No access recorded yet.</p>}
      </div>
    </>
  );
}
