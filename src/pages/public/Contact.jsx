import { useState } from 'react';
import { notifications } from '../../data/api';
import { Alert, Field, useAction } from '../../components/ui';

const empty = { name: '', email: '', phone: '', subject: '', message: '' };

export default function Contact() {
  const [form, setForm] = useState(empty);
  const { msg, clear, run } = useAction();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const ok = await run(() => notifications.contact(form), (m) => m);
    if (ok) setForm(empty);
  };

  return (
    <div className="container section grid cols-2">
      <div>
        <h1 className="page-title">Contact us</h1>
        <p className="muted mt-1">Questions about a plan, a payment or a claim? We usually reply within a day.</p>
        <div className="stack mt-3">
          <p>📞 1800-000-0000 (toll free, 24x7)</p>
          <p>✉️ support@securelife-insurance.local</p>
          <p>📍 4th Floor, Tech Park, Outer Ring Road, Bengaluru 560103</p>
        </div>
      </div>
      <form className="card card-pad stack" onSubmit={submit}>
        <Alert type={msg.type} onClose={clear}>{msg.text}</Alert>
        <div className="form-grid">
          <Field label="Full name"><input className="input" required value={form.name} onChange={set('name')} /></Field>
          <Field label="Email"><input className="input" type="email" required value={form.email} onChange={set('email')} /></Field>
          <Field label="Mobile (optional)"><input className="input" value={form.phone} onChange={set('phone')} /></Field>
          <Field label="Subject"><input className="input" required value={form.subject} onChange={set('subject')} /></Field>
        </div>
        <Field label="Message"><textarea className="input" required value={form.message} onChange={set('message')} /></Field>
        <button className="btn btn-primary">Send message</button>
      </form>
    </div>
  );
}
