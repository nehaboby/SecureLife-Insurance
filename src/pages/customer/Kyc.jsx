import { useState } from 'react';
import { Link } from 'react-router-dom';
import { kyc } from '../../data/api';
import { KYC_DOCUMENTS, validateKycNumber } from '../../data/kycRules';
import { uploadHint, useStorageStatus } from '../../data/fileStore';
import { today } from '../../data/dates';
import { useAuth } from '../../context/AuthContext';
import { Alert, Card, Details, Field, PageHeader, StatusBadge, useAction } from '../../components/ui';
import { dateTime, humanize } from '../../utils/format';

export function KycChecks({ checks }) {
  if (!checks?.length) return null;
  const mark = { PASS: ['✔', 'check-pass'], WARN: ['!', 'check-warn'], FAIL: ['✖', 'check-fail'], NOT_APPLICABLE: ['–', 'muted'] };
  return (
    <table className="table small">
      <tbody>
        {checks.map((c) => (
          <tr key={c.check}>
            <td className={`bold ${mark[c.result]?.[1]}`}>{mark[c.result]?.[0]} {humanize(c.check)}</td>
            <td>{c.detail}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Kyc() {
  const { user, refresh } = useAuth();
  const store = useStorageStatus();
  const [form, setForm] = useState({ documentType: 'PAN', documentNumber: '', expiryDate: '' });
  const [file, setFile] = useState(null);
  const { msg, clear, busy, run } = useAction();
  const record = kyc.mine();
  const rule = KYC_DOCUMENTS[form.documentType];
  const numberCheck = form.documentNumber ? validateKycNumber(form.documentType, form.documentNumber) : null;
  const canSubmit = ['PENDING', 'REJECTED', undefined, null].includes(user.kycStatus);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const out = await run(() => kyc.submit({ ...form, file }), (u) => (u.kycStatus === 'VERIFIED'
      ? 'Your KYC is verified. Thank you!' : 'Thank you. Your document is with a KYC officer for a final check.'));
    if (out) {
      setFile(null);
      e.target.reset?.();
      refresh();
    }
  };

  return (
    <>
      <PageHeader title="KYC verification" subtitle="Verify your identity once to file claims and receive payouts without delay." actions={<StatusBadge status={user.kycStatus || 'PENDING'} />} />
      <Alert type={msg.type} onClose={clear}>{msg.text}</Alert>
      <div className="layout-main">
        <div className="stack">
          {canSubmit ? (
            <Card title="Upload an identity document">
              {user.kycStatus === 'REJECTED' && record?.remarks && <Alert>Your last document was not accepted: {record.remarks}</Alert>}
              {(!user.dateOfBirth || !user.fullName) && <Alert type="warning">Add your date of birth in <Link to="/dashboard/profile">My Profile</Link> first: we compare it with the document.</Alert>}
              <form onSubmit={submit} className="form-grid">
                <Field label="Document type">
                  <select className="input" value={form.documentType} onChange={set('documentType')}>
                    {Object.entries(KYC_DOCUMENTS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
                  </select>
                </Field>
                <Field label="Document number" hint={numberCheck?.error ? <span className="text-red">{numberCheck.error}</span> : rule.hint}>
                  <input className="input" value={form.documentNumber} onChange={set('documentNumber')} autoComplete="off" />
                </Field>
                {rule.expires && <Field label="Valid until"><input className="input" type="date" min={today()} value={form.expiryDate} onChange={set('expiryDate')} /></Field>}
                <Field label="Scan or photo of the document" hint={`${uploadHint(store)} · the whole card, readable, not cropped`}>
                  <input className="input" type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                </Field>
                <div className="span-all">
                  <button className="btn btn-primary" disabled={busy || !file || !!numberCheck?.error || !form.documentNumber}>
                    {busy ? 'Checking your document...' : 'Submit for verification'}
                  </button>
                </div>
              </form>
            </Card>
          ) : (
            <Card title="Your KYC">
              <Details items={[
                { label: 'Status', value: <StatusBadge status={user.kycStatus} /> },
                record && { label: 'Document', value: `${KYC_DOCUMENTS[record.documentType]?.label} ${record.numberMasked}` },
                record && { label: 'Submitted', value: dateTime(record.submittedAt) },
                record?.reviewedAt && { label: 'Reviewed', value: dateTime(record.reviewedAt) },
              ]} />
              {user.kycStatus === 'UNDER_REVIEW' && <p className="small muted mt-2">A KYC officer is checking your document. We will notify you, usually within 1 working day.</p>}
              {user.kycStatus === 'UNDER_REVIEW' && record?.ai?.policy?.customerMessage && (
                <Alert type="info">{record.ai.policy.customerMessage}</Alert>
              )}
            </Card>
          )}
        </div>
        <Card title="How we check it">
          <ol className="small">
            <li>The number is checked for the right format (and the Aadhaar check digit) before upload.</li>
            <li>AI reads the document and our system compares the name, date of birth, number and expiry with your profile.</li>
            <li>If every check passes you are verified straight away. Otherwise a KYC officer reviews it: the AI never rejects anyone.</li>
            <li>We store only the last 4 characters of your ID number.</li>
          </ol>
        </Card>
      </div>
    </>
  );
}
