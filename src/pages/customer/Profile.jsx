import { useState } from 'react';
import { Link } from 'react-router-dom';
import { audit, auth } from '../../data/api';
import { useAuth } from '../../context/AuthContext';
import { Alert, Card, Details, Field, PageHeader, StatusBadge, useAction } from '../../components/ui';
import { date, dateTime, humanize } from '../../utils/format';

export default function Profile() {
  const { user, refresh } = useAuth();
  const [form, setForm] = useState({
    fullName: user.fullName || '', phone: user.phone || '', dateOfBirth: user.dateOfBirth || '', gender: user.gender || 'MALE',
    occupation: user.occupation || '', addressLine: user.addressLine || '', city: user.city || '', state: user.state || '', pincode: user.pincode || '',
  });
  const [pwd, setPwd] = useState({ current: '', next: '' });
  const profile = useAction();
  const password = useAction();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    await profile.run(() => auth.updateProfile(form), 'Profile updated');
    refresh();
  };
  const change = async (e) => {
    e.preventDefault();
    const ok = await password.run(async () => { await auth.changePassword(pwd.current, pwd.next); return true; }, 'Password changed');
    if (ok) setPwd({ current: '', next: '' });
  };

  return (
    <>
      <PageHeader title="My profile" subtitle="Keep your details up to date so we can reach you about your policies and claims." />
      <div className="layout-main">
        <Card title="Personal details">
          <form onSubmit={save} className="stack">
            <Alert type={profile.msg.type} onClose={profile.clear}>{profile.msg.text}</Alert>
            <div className="form-grid">
              <Field label="Full name"><input className="input" value={form.fullName} onChange={set('fullName')} /></Field>
              <Field label="Mobile"><input className="input" value={form.phone} onChange={set('phone')} /></Field>
              <Field label="Date of birth"><input className="input" type="date" value={form.dateOfBirth} onChange={set('dateOfBirth')} /></Field>
              <Field label="Gender">
                <select className="input" value={form.gender} onChange={set('gender')}>
                  <option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option>
                </select>
              </Field>
              <Field label="Occupation"><input className="input" value={form.occupation} onChange={set('occupation')} /></Field>
              <Field label="Address"><input className="input" value={form.addressLine} onChange={set('addressLine')} /></Field>
              <Field label="City"><input className="input" value={form.city} onChange={set('city')} /></Field>
              <Field label="State"><input className="input" value={form.state} onChange={set('state')} /></Field>
              <Field label="Pincode"><input className="input" value={form.pincode} onChange={set('pincode')} /></Field>
            </div>
            <div><button className="btn btn-primary">Save changes</button></div>
          </form>
        </Card>
        <div className="stack">
          <Card title="Account">
            <Details items={[
              { label: 'Customer ID', value: user.customerCode },
              { label: 'Email', value: user.email },
              { label: 'KYC status', value: <><StatusBadge status={user.kycStatus || 'PENDING'} /> {user.kycStatus !== 'VERIFIED' && <Link to="/dashboard/kyc" className="small">Verify now</Link>}</> },
              { label: 'Member since', value: date(user.createdAt) },
            ]} />
          </Card>
          <Card title="Sign-in & security activity">
            {(() => {
              const rows = audit.mySecurityActivity();
              if (!rows.length) return <p className="small muted">No activity yet.</p>;
              return (
                <ul className="list-plain small">
                  {rows.slice(0, 8).map((r) => (
                    <li key={r.id}>{r.outcome === 'DENIED' ? '⚠️' : '✅'} {humanize(r.action)} <span className="muted">- {r.detail}</span>
                      <div className="tiny muted">{dateTime(r.at)}</div></li>
                  ))}
                </ul>
              );
            })()}
            <p className="tiny muted mt-1">After 5 wrong passwords the account is locked for 15 minutes. You are signed out after 15 minutes without activity. If you see attempts you don't recognise, change your password.</p>
          </Card>
          <Card title="Who opened my records">
            {(() => {
              const rows = audit.myRecordAccess();
              if (!rows.length) return <p className="small muted">No SecureLife staff have opened your records yet.</p>;
              return (
                <ul className="list-plain small">
                  {rows.slice(0, 10).map((r) => (
                    <li key={r.id}>{r.actorName} <span className="muted">({humanize(r.actorRole)})</span> {humanize(r.action).toLowerCase()} {humanize(r.recordType).toLowerCase()} {r.recordId}
                      <div className="tiny muted">{dateTime(r.at)}</div></li>
                  ))}
                </ul>
              );
            })()}
          </Card>
          <Card title="Change password">
            <form onSubmit={change} className="stack">
              <Alert type={password.msg.type} onClose={password.clear}>{password.msg.text}</Alert>
              <Field label="Current password"><input className="input" type="password" required value={pwd.current} onChange={(e) => setPwd({ ...pwd, current: e.target.value })} /></Field>
              <Field label="New password" hint="8+ chars, upper, lower, digit, symbol; not a common password, your name or email, or one of your last 3"><input className="input" type="password" required value={pwd.next} onChange={(e) => setPwd({ ...pwd, next: e.target.value })} /></Field>
              <div><button className="btn btn-secondary">Update password</button></div>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
