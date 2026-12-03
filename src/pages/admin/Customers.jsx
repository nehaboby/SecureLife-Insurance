import { useState } from 'react';
import { Link } from 'react-router-dom';
import { documents, kyc, users } from '../../data/api';
import { KYC_DOCUMENTS } from '../../data/kycRules';
import { KycChecks } from '../customer/Kyc';

const DECISION_TEXT = {
  VERIFY_AFTER_CHECK: 'Verify after you confirm the detail yourself',
  ASK_FOR_CORRECTION: 'Ask the customer to correct their profile or number',
  ASK_FOR_NEW_DOCUMENT: 'Ask for a new or valid document',
  ESCALATE: 'Escalate: in-person verification or fraud team',
};

/** KYC RAG output: what the KYC policy says about each check, with the passages it came from. */
function KycPolicyGuidance({ p }) {
  if (!p.available) return <p className="tiny muted">KYC policy guidance: {p.note}</p>;
  if (!p.officerGuidance?.length) return null;
  return (
    <div className="info-box stack">
      <p className="bold small">📘 KYC policy guidance <span className="badge tone-indigo">{DECISION_TEXT[p.suggestedDecision] || p.suggestedDecision}</span></p>
      <ul className="list-plain small">
        {p.officerGuidance.map((g) => (
          <li key={g.check}><b>{g.check.replace(/_/g, ' ').toLowerCase()}:</b> {g.guidance}
            {g.citations.length > 0 && <span className="tiny muted"> {g.citations.map((n) => `[${n}]`).join('')}</span>}
            {!g.grounded && <span className="tiny check-warn"> (not backed by a policy passage)</span>}</li>
        ))}
      </ul>
      <p className="tiny muted">Sources: {p.sources.map((s) => `[${s.n}] ${s.section}`).join(' · ')}</p>
      <p className="tiny"><b>Message the customer sees:</b> {p.customerMessage}</p>
      {p.validation?.issues?.length > 0 && (
        <details className="tiny muted"><summary>Response validation ({p.validation.issues.length})</summary>
          <ul>{p.validation.issues.map((i) => <li key={i.message}>{i.level}: {i.message}</li>)}</ul></details>
      )}
      <p className="tiny muted">Guidance only: you decide. Open the document before verifying or rejecting.</p>
    </div>
  );
}
import { useAuth } from '../../context/AuthContext';
import { Alert, Field, Modal, PageHeader, StatusBadge, useAction } from '../../components/ui';
import { date, dateTime } from '../../utils/format';

const emptyStaff = { fullName: '', email: '', phone: '', password: '', role: 'AGENT' };

export default function Customers() {
  const { isAdmin } = useAuth();
  const [role, setRole] = useState('CUSTOMER');
  const [search, setSearch] = useState('');
  const [staffOpen, setStaffOpen] = useState(false);
  const [staff, setStaff] = useState(emptyStaff);
  const [kycUser, setKycUser] = useState(null);
  const [kycRemarks, setKycRemarks] = useState('');
  const [, refresh] = useState(0);
  const { msg, clear, run } = useAction();
  let list = [];
  try {
    list = users.list({ role, search });
  } catch (e) {
    return <Alert>{e.message}</Alert>;
  }

  const act = async (fn, text) => {
    await run(fn, text);
    refresh((x) => x + 1);
  };
  const create = async () => {
    const u = await run(() => users.createStaff(staff), `${staff.role} account created`);
    if (u) {
      setStaffOpen(false);
      setStaff(emptyStaff);
      setRole(u.role);
    }
  };

  return (
    <>
      <PageHeader title="Manage customers" subtitle="Customers, agents and administrators."
        actions={isAdmin && <button className="btn btn-primary" onClick={() => setStaffOpen(true)}>+ Add agent / admin</button>} />
      <Alert type={msg.type} onClose={clear}>{msg.text}</Alert>
      <div className="row mb-2">
        <input className="input grow" style={{ maxWidth: 360 }} placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="chips">
          {['CUSTOMER', 'AGENT', 'ADMIN'].map((r) => <button key={r} className={`chip ${role === r ? 'active' : ''}`} onClick={() => setRole(r)}>{r}</button>)}
        </div>
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th>Contact</th><th>Customer ID</th><th>City</th><th>KYC</th><th>Joined</th><th>Status</th>{isAdmin && <th>Actions</th>}</tr></thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id}>
                <td className="bold">{u.fullName}</td>
                <td>{u.email}<span className="sub">{u.phone}{u.masked && ' · masked for agents'}</span></td>
                <td>{u.customerCode || '-'}</td>
                <td>{u.city || '-'}</td>
                <td>{u.kycStatus ? <StatusBadge status={u.kycStatus} /> : '-'}</td>
                <td>{date(u.createdAt)}</td>
                <td><StatusBadge status={u.active ? 'ACTIVE' : 'INACTIVE'} />{u.locked && <> <StatusBadge status="LOCKED" /></>}</td>
                {isAdmin && (
                  <td className="nowrap">
                    {u.locked && <><button className="btn btn-primary btn-sm" onClick={() => act(() => users.unlock(u.id), 'Account unlocked')}>Unlock</button>{' '}</>}
                    <button className="btn btn-secondary btn-sm" onClick={() => act(() => users.setActive(u.id, !u.active), u.active ? 'User deactivated' : 'User activated')}>
                      {u.active ? 'Deactivate' : 'Activate'}
                    </button>{' '}
                    {u.role === 'CUSTOMER' && <button className={`btn btn-sm ${u.kycStatus === 'UNDER_REVIEW' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { const k = kyc.get(u.id); setKycUser(k); setKycRemarks(''); }}>KYC</button>}{' '}
                    {u.role === 'CUSTOMER' && <Link className="btn btn-secondary btn-sm" to={`/admin/policies?customerId=${u.id}`}>Policies</Link>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="center muted card-pad">No users found.</p>}
      </div>

      {kycUser && (() => {
        const k = kycUser.kyc;
        const decide = async (decision) => {
          const out = await run(() => kyc.review(kycUser.id, decision, kycRemarks), decision === 'VERIFY' ? 'KYC verified' : 'KYC rejected - customer asked to upload again');
          if (out) { setKycUser(null); refresh((x) => x + 1); }
        };
        return (
          <Modal open wide title={`KYC - ${kycUser.fullName}`} onClose={() => setKycUser(null)}
            footer={kycUser.kycStatus !== 'VERIFIED' && (
              <>
                <button className="btn btn-danger" onClick={() => decide('REJECT')}>Reject</button>
                <button className="btn btn-success" onClick={() => decide('VERIFY')}>Verify</button>
              </>
            )}>
            <div className="stack">
              <Alert>{msg.type === 'error' ? msg.text : ''}</Alert>
              <div className="row-between"><span>Profile: <b>{kycUser.fullName}</b> · DOB {kycUser.dateOfBirth || '-'}</span><StatusBadge status={kycUser.kycStatus || 'PENDING'} /></div>
              {!k ? <p className="muted">The customer has not uploaded a KYC document yet.</p> : (
                <>
                  <div className="row-between small">
                    <span><b>{KYC_DOCUMENTS[k.documentType]?.label}</b> {k.numberMasked}{k.expiryDate ? ` · valid until ${k.expiryDate}` : ''} · submitted {dateTime(k.submittedAt)}</span>
                    {k.documentId && <button className="btn btn-secondary btn-sm" onClick={() => run(() => documents.open(k.documentId, 'view'))}>Open document</button>}
                  </div>
                  {k.ai && (
                    <div className="info-box">
                      <p className="bold small">AI check: {k.ai.recommendation === 'VERIFY' ? 'all checks passed' : 'needs a KYC officer'}{k.ai.model ? ` (${k.ai.model})` : ''}</p>
                      <p className="small">{k.ai.summary}</p>
                      {k.ai.extracted && <p className="tiny muted">Read from document: {k.ai.extracted.nameOnDocument || '-'} · DOB {k.ai.extracted.dateOfBirth || '-'} · No. {k.ai.extracted.documentNumberMasked || '-'}</p>}
                    </div>
                  )}
                  <KycChecks checks={k.ai?.checks} />
                  {k.ai?.policy && <KycPolicyGuidance p={k.ai.policy} />}
                  {k.history?.length > 0 && <p className="tiny muted">History: {k.history.map((h) => `${h.status.replace(/_/g, ' ').toLowerCase()} by ${h.byRole.replace(/_/g, ' ')} (${dateTime(h.at)})`).join(' → ')}</p>}
                </>
              )}
              {kycUser.kycStatus !== 'VERIFIED' && (
                <Field label="Remarks for the customer" hint="Required to reject (at least 10 characters). Look at the document yourself before deciding.">
                  <textarea className="input" value={kycRemarks} onChange={(e) => setKycRemarks(e.target.value)} />
                </Field>
              )}
            </div>
          </Modal>
        );
      })()}

      <Modal open={staffOpen} title="Create staff account" onClose={() => setStaffOpen(false)} footer={<button className="btn btn-primary" onClick={create}>Create</button>}>
        <div className="stack">
          <Alert>{msg.type === 'error' ? msg.text : ''}</Alert>
          <Field label="Full name"><input className="input" value={staff.fullName} onChange={(e) => setStaff({ ...staff, fullName: e.target.value })} /></Field>
          <Field label="Email"><input className="input" value={staff.email} onChange={(e) => setStaff({ ...staff, email: e.target.value })} /></Field>
          <Field label="Mobile"><input className="input" value={staff.phone} onChange={(e) => setStaff({ ...staff, phone: e.target.value })} /></Field>
          <Field label="Temporary password" hint="8+ chars, upper, lower, digit, symbol"><input className="input" value={staff.password} onChange={(e) => setStaff({ ...staff, password: e.target.value })} /></Field>
          <Field label="Role">
            <select className="input" value={staff.role} onChange={(e) => setStaff({ ...staff, role: e.target.value })}><option value="AGENT">Agent</option><option value="ADMIN">Admin</option></select>
          </Field>
        </div>
      </Modal>
    </>
  );
}
