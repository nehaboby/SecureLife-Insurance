import { useState } from 'react';
import { catalog } from '../../data/api';
import { useAuth } from '../../context/AuthContext';
import { Alert, Field, Modal, PageHeader, StatusBadge, useAction } from '../../components/ui';
import { compactInr } from '../../utils/format';

const CATS = ['LIFE', 'HEALTH', 'VEHICLE', 'HOME', 'TRAVEL'];
const BLANK = {
  categoryCode: 'HEALTH', code: '', name: '', tagline: '', description: '', baseRate: 1, minSumInsured: 100000, maxSumInsured: 1000000,
  minTermYears: 1, maxTermYears: 1, minEntryAge: 18, maxEntryAge: 65, waitingPeriodDays: 0, features: '', popular: false, active: true, coverages: [],
};

export default function Products() {
  const { isAdmin } = useAuth();
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState(null);
  const [, refresh] = useState(0);
  const page = useAction();
  const form = useAction();
  const list = catalog.products({ category, includeInactive: true });

  const open = (p) => {
    form.clear();
    setEditing(p ? {
      ...p,
      features: p.features.join('\n'),
      coverages: [...p.inclusions.map((c) => ({ ...c, type: 'INCLUSION' })), ...p.exclusions.map((c) => ({ ...c, type: 'EXCLUSION' }))],
    } : { ...BLANK });
  };
  const save = async () => {
    const ok = await form.run(() => catalog.saveProduct({
      ...editing,
      features: editing.features.split('\n'),
      inclusions: editing.coverages.filter((c) => c.type === 'INCLUSION').map(({ title, description }) => ({ title, description })),
      exclusions: editing.coverages.filter((c) => c.type === 'EXCLUSION').map(({ title, description }) => ({ title, description })),
    }));
    if (ok) {
      setEditing(null);
      page.setMsg({ type: 'success', text: 'Product saved' });
      refresh((x) => x + 1);
    }
  };
  const set = (k) => (e) => setEditing({ ...editing, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setCov = (i, k, v) => setEditing({ ...editing, coverages: editing.coverages.map((c, idx) => (idx === i ? { ...c, [k]: v } : c)) });

  return (
    <>
      <PageHeader title="Insurance products" subtitle="Plans, base rates, limits, coverage and exclusions."
        actions={isAdmin && <button className="btn btn-primary" onClick={() => open(null)}>+ New product</button>} />
      <Alert type={page.msg.type} onClose={page.clear}>{page.msg.text}</Alert>
      <div className="chips mb-2">
        <button className={`chip ${!category ? 'active' : ''}`} onClick={() => setCategory('')}>All</button>
        {CATS.map((c) => <button key={c} className={`chip ${category === c ? 'active' : ''}`} onClick={() => setCategory(c)}>{c}</button>)}
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Code</th><th>Name</th><th>Category</th><th>Base rate</th><th>Sum insured</th><th>Term</th><th>Entry age</th><th>Status</th>{isAdmin && <th />}</tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td className="mono">{p.code}</td>
                <td className="bold">{p.name}{p.popular && <span style={{ color: '#d97706' }}> ★</span>}</td>
                <td>{p.categoryCode}</td>
                <td>{p.baseRate.toFixed(2)}</td>
                <td className="nowrap">{compactInr(p.minSumInsured)} - {compactInr(p.maxSumInsured)}</td>
                <td>{p.minTermYears}-{p.maxTermYears}</td>
                <td>{p.minEntryAge}-{p.maxEntryAge}</td>
                <td><StatusBadge status={p.active ? 'ACTIVE' : 'INACTIVE'} /></td>
                {isAdmin && (
                  <td className="nowrap">
                    <button className="btn btn-secondary btn-sm" onClick={() => open(p)}>Edit</button>{' '}
                    <button className="btn btn-secondary btn-sm" onClick={async () => { await page.run(() => catalog.setProductActive(p.id, !p.active)); refresh((x) => x + 1); }}>
                      {p.active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={!!editing} wide title={editing?.id ? `Edit ${editing.name}` : 'New product'} onClose={() => setEditing(null)}
        footer={<button className="btn btn-primary" onClick={save}>Save product</button>}>
        {editing && (
          <div className="stack">
            <Alert type={form.msg.type}>{form.msg.text}</Alert>
            <div className="grid cols-3">
              <Field label="Category"><select className="input" value={editing.categoryCode} onChange={set('categoryCode')}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Code"><input className="input" value={editing.code} onChange={set('code')} placeholder="HEALTH_GOLD" /></Field>
              <Field label="Name"><input className="input" value={editing.name} onChange={set('name')} /></Field>
              <Field label="Tagline" className="span-all"><input className="input" value={editing.tagline} onChange={set('tagline')} /></Field>
              <Field label="Description" className="span-all"><textarea className="input" value={editing.description} onChange={set('description')} /></Field>
              <Field label="Base rate (per ₹1,000 / year)"><input className="input" type="number" step="0.01" value={editing.baseRate} onChange={set('baseRate')} /></Field>
              <Field label="Min sum insured"><input className="input" type="number" value={editing.minSumInsured} onChange={set('minSumInsured')} /></Field>
              <Field label="Max sum insured"><input className="input" type="number" value={editing.maxSumInsured} onChange={set('maxSumInsured')} /></Field>
              <Field label="Min term (years)"><input className="input" type="number" value={editing.minTermYears} onChange={set('minTermYears')} /></Field>
              <Field label="Max term (years)"><input className="input" type="number" value={editing.maxTermYears} onChange={set('maxTermYears')} /></Field>
              <Field label="Waiting period (days)"><input className="input" type="number" value={editing.waitingPeriodDays} onChange={set('waitingPeriodDays')} /></Field>
              <Field label="Min entry age"><input className="input" type="number" value={editing.minEntryAge} onChange={set('minEntryAge')} /></Field>
              <Field label="Max entry age"><input className="input" type="number" value={editing.maxEntryAge} onChange={set('maxEntryAge')} /></Field>
              <div className="row">
                <label className="check"><input type="checkbox" checked={editing.popular} onChange={set('popular')} /> Popular</label>
                <label className="check"><input type="checkbox" checked={editing.active} onChange={set('active')} /> Active</label>
              </div>
              <Field label="Features (one per line)" className="span-all"><textarea className="input" value={editing.features} onChange={set('features')} /></Field>
            </div>
            <div>
              <div className="row-between mb-1">
                <span className="bold">Coverage & exclusions</span>
                <button className="btn btn-secondary btn-sm" onClick={() => setEditing({ ...editing, coverages: [...editing.coverages, { type: 'INCLUSION', title: '', description: '' }] })}>+ Add row</button>
              </div>
              {editing.coverages.map((c, i) => (
                <div key={i} className="row mb-1">
                  <select className="input" style={{ width: 140 }} value={c.type} onChange={(e) => setCov(i, 'type', e.target.value)}>
                    <option value="INCLUSION">Inclusion</option><option value="EXCLUSION">Exclusion</option>
                  </select>
                  <input className="input" style={{ width: 200 }} placeholder="Title" value={c.title} onChange={(e) => setCov(i, 'title', e.target.value)} />
                  <input className="input grow" placeholder="Description" value={c.description} onChange={(e) => setCov(i, 'description', e.target.value)} />
                  <button className="btn btn-secondary btn-sm" onClick={() => setEditing({ ...editing, coverages: editing.coverages.filter((_, idx) => idx !== i) })}>✕</button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
