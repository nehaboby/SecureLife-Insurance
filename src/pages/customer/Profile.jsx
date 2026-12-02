import { useState } from 'react';
import { auth } from '../../data/api';
import { useAuth } from '../../context/AuthContext';
import { Alert, Card, Details, Field, PageHeader, StatusBadge, useAction } from '../../components/ui';
import { date } from '../../utils/format';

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
              { label: 'KYC status', value: <StatusBadge status={user.kycStatus} /> },
              { label: 'Member since', value: date(user.createdAt) },
            ]} />
          </Card>
          <Card title="Change password">
            <form onSubmit={change} className="stack">
              <Alert type={password.msg.type} onClose={password.clear}>{password.msg.text}</Alert>
              <Field label="Current password"><input className="input" type="password" required value={pwd.current} onChange={(e) => setPwd({ ...pwd, current: e.target.value })} /></Field>
              <Field label="New password"><input className="input" type="password" required value={pwd.next} onChange={(e) => setPwd({ ...pwd, next: e.target.value })} /></Field>
              <div><button className="btn btn-secondary">Update password</button></div>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
