import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Alert, Field } from '../../components/ui';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', dateOfBirth: '', gender: 'MALE', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (form.password !== form.confirm) {
      setError('Passwords do not match');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await register(form);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container section" style={{ maxWidth: 620 }}>
      <form className="card card-pad stack" onSubmit={submit}>
        <div>
          <h1 style={{ fontSize: 24 }}>Create your account</h1>
          <p className="muted small">Buy policies, pay premiums and track claims online.</p>
        </div>
        <Alert>{error}</Alert>
        <div className="form-grid">
          <Field label="Full name" className="span-all"><input className="input" required value={form.fullName} onChange={set('fullName')} /></Field>
          <Field label="Email"><input className="input" type="email" required value={form.email} onChange={set('email')} /></Field>
          <Field label="Mobile number" hint="10 digit Indian mobile"><input className="input" required value={form.phone} onChange={set('phone')} /></Field>
          <Field label="Date of birth"><input className="input" type="date" required value={form.dateOfBirth} onChange={set('dateOfBirth')} /></Field>
          <Field label="Gender">
            <select className="input" value={form.gender} onChange={set('gender')}>
              <option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option>
            </select>
          </Field>
          <Field label="Password" hint="8+ chars with upper, lower, digit and symbol; not a common password or your name/email"><input className="input" type="password" required autoComplete="new-password" value={form.password} onChange={set('password')} /></Field>
          <Field label="Confirm password"><input className="input" type="password" required value={form.confirm} onChange={set('confirm')} /></Field>
        </div>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Creating account...' : 'Register'}</button>
        <p className="center small muted">Already registered? <Link to="/login" className="bold">Login</Link></p>
      </form>
    </div>
  );
}
