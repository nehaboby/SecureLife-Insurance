import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AI_ASSESSABLE, claims } from '../../data/api';
import { PageHeader, StatusBadge } from '../../components/ui';
import { dateTime, humanize, money } from '../../utils/format';

const AI_TONE = { APPROVE: 'green', REJECT: 'red', NEEDS_MORE_INFO: 'amber' };
const STATUSES = ['', 'SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_REQUIRED', 'DOCUMENTS_SUBMITTED', 'APPROVED', 'PROCESSING', 'SETTLED', 'REJECTED', 'CLOSED'];

export default function Claims() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const list = claims.search({ status, category, search });

  return (
    <>
      <PageHeader title="Manage claims" subtitle="Review documents, run the AI assessment, verify, approve or reject claims." />
      <div className="chips mb-2">
        {STATUSES.map((s) => <button key={s || 'all'} className={`chip ${status === s ? 'active' : ''}`} onClick={() => setParams(s ? { status: s } : {})}>{s ? humanize(s) : 'All'}</button>)}
      </div>
      <div className="grid cols-2 mb-2">
        <input className="input" placeholder="Claim no., policy no., insured or customer" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {['LIFE', 'HEALTH', 'VEHICLE', 'HOME', 'TRAVEL'].map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Claim no.</th><th>Type</th><th>Policy</th><th>Customer</th><th className="right">Claimed</th><th className="right">Approved</th><th>Filed</th><th>Status</th><th>AI</th></tr></thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id}>
                <td><Link className="bold" to={`/admin/claims/${c.id}`}>{c.claimNumber}</Link></td>
                <td>{c.claimTypeLabel}</td>
                <td>{c.policyNumber}<span className="sub">{c.productName}</span></td>
                <td>{c.customerName}</td>
                <td className="right">{money(c.claimedAmount)}</td>
                <td className="right">{c.approvedAmount ? money(c.approvedAmount) : '-'}</td>
                <td className="tiny nowrap">{dateTime(c.createdAt)}</td>
                <td><StatusBadge status={c.status} />{c.verified && <span className="sub text-green">✓ verified</span>}</td>
                <td className="tiny">{c.aiAssessment ? <><span className={`badge tone-${AI_TONE[c.aiAssessment.recommendation]}`}>{humanize(c.aiAssessment.recommendation)}</span><span className="sub">{c.aiAssessment.outcome === 'AUTO_APPROVED' ? 'auto-approved' : `${Math.round(c.aiAssessment.confidence * 100)}%${AI_ASSESSABLE.includes(c.status) ? ' · needs officer' : ''}`}</span></> : <span className="muted">-</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="center muted card-pad">No claims found.</p>}
      </div>
    </>
  );
}
