import { useState } from 'react';
import { Link } from 'react-router-dom';
import { claims } from '../../data/api';
import { CoverMeter } from '../../components/ClaimQuoteParts';
import { PageHeader, StatusBadge } from '../../components/ui';
import { icon, money } from '../../utils/format';

const BANDS = [
  ['', 'All'],
  ['0-500000', 'Up to 5 lakh'],
  ['500000-1000000', '5 - 10 lakh'],
  ['1000000-', 'Above 10 lakh'],
];

/** Every customer's claimable cover per policy. */
export default function Entitlements() {
  const [search, setSearch] = useState('');
  const [band, setBand] = useState('');
  const [lo, hi] = band ? band.split('-').map((v) => (v === '' ? Infinity : Number(v))) : [0, Infinity];
  const s = search.trim().toLowerCase();
  const rows = claims.entitlements().filter((r) => r.sumInsured > lo - (lo ? 0 : 1) && r.sumInsured <= hi
    && (!s || [r.customerName, r.policyNumber, r.productName].some((v) => v?.toLowerCase().includes(s))));
  const total = (k) => rows.reduce((t, r) => t + r[k], 0);

  return (
    <>
      <PageHeader title="Claim entitlements" subtitle="How much each customer can still claim on each policy in the current policy year." />
      <div className="grid cols-4 mb-3">
        {[['Policies', rows.length], ['Total cover', money(total('sumInsured'))], ['Paid / held', money(total('paidOut') + total('reserved'))], ['Still claimable', money(total('available'))]]
          .map(([k, v]) => <div key={k} className="card card-pad"><div className="tiny muted">{k}</div><div className="quote-big">{v}</div></div>)}
      </div>
      <div className="row mb-2">
        <input className="input grow" style={{ maxWidth: 360 }} placeholder="Search customer, policy or plan" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="chips">{BANDS.map(([v, l]) => <button key={l} className={`chip ${band === v ? 'active' : ''}`} onClick={() => setBand(v)}>{l}</button>)}</div>
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Customer</th><th>Policy</th><th className="right">Sum insured</th><th className="right">Paid</th><th className="right">Open claims</th><th className="right">Claimable</th><th style={{ minWidth: 220 }}>Usage</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.policyId}>
                <td className="bold">{r.customerName}</td>
                <td><Link to={`/admin/policies/${r.policyId}`}>{r.policyNumber}</Link><span className="sub">{icon(r.categoryCode)} {r.productName} · <StatusBadge status={r.status} /></span></td>
                <td className="right">{money(r.sumInsured)}</td>
                <td className="right">{money(r.paidOut)}</td>
                <td className="right">{money(r.reserved)}{r.openClaims > 0 && <span className="sub">{r.openClaims} open</span>}</td>
                <td className="right bold text-green">{money(r.available)}</td>
                <td><CoverMeter q={r} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="center muted card-pad">No policies match.</p>}
      </div>
    </>
  );
}
