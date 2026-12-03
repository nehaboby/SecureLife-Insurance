import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Alert, Field } from '../../components/ui';
import { session } from '../../data/api';

const DEMO = [
  ['Customer', 'customer@insurance.com', 'Customer@123'],
  ['Admin', 'admin@insurance.com', 'Admin@123'],
  ['Agent', 'agent@insurance.com', 'Agent@123'],
];

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [notice] = useState(() => session.takeSignedOutReason());
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user = await login(form.email, form.password);
      const home = user.role === 'CUSTOMER' ? '/dashboard' : '/admin';
      const from = location.state?.from;
      navigate(from && from.startsWith(home) ? from : home, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container section" style={{ maxWidth: 460 }}>
      <form className="card card-pad stack" onSubmit={submit}>
        <div>
          <h1 style={{ fontSize: 24 }}>Welcome back</h1>
          <p className="muted small">Log in to manage your policies and claims.</p>
        </div>
        {!error && <Alert type="info">{notice}</Alert>}
        <Alert>{error}</Alert>
        <Field label="Email"><input className="input" type="email" required autoComplete="username" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Password"><input className="input" type="password" required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Signing in...' : 'Login'}</button>
        <p className="center small muted">New here? <Link to="/register" className="bold">Create an account</Link></p>
      </form>
      <div className="card card-pad mt-2">
        <p className="bold small">Demo accounts - click to fill</p>
        <div className="row mt-1">
          {DEMO.map(([label, email, password]) => (
            <button key={label} type="button" className="btn btn-secondary btn-sm" onClick={() => setForm({ email, password })}>{label}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
