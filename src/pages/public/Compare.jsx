import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { catalog } from '../../data/api';
import { Alert } from '../../components/ui';
import { compactInr } from '../../utils/format';

export default function Compare() {
  const [params, setParams] = useSearchParams();
  const ids = (params.get('ids') || '').split(',').filter(Boolean).map(Number);
  const first = ids.length ? catalog.products({ includeInactive: true }).find((p) => p.id === ids[0]) : null;
  const [category, setCategory] = useState(first?.categoryCode || 'HEALTH');
  const products = catalog.products({ category });

  let result = null;
  let error = '';
  if (ids.length >= 2) {
    try {
      result = catalog.compare(ids);
    } catch (e) {
      error = e.message;
    }
  }

  const toggle = (id) => {
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-4);
    setParams(next.length ? { ids: next.join(',') } : {});
  };

  const rows = [
    ['Tagline', (p) => p.tagline],
    ['Sum insured', (p) => `${compactInr(p.minSumInsured)} - ${compactInr(p.maxSumInsured)}`],
    ['Policy term', (p) => (p.categoryCode === 'TRAVEL' ? 'Per trip' : `${p.minTermYears} - ${p.maxTermYears} yrs`)],
    ['Entry age', (p) => `${p.minEntryAge} - ${p.maxEntryAge} yrs`],
    ['Waiting period', (p) => (p.waitingPeriodDays ? `${p.waitingPeriodDays} days` : 'None')],
    ['Base rate (per ₹1,000)', (p) => `₹${p.baseRate.toFixed(2)}`],
    ['Key features', (p) => <ul className="feature-list">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>],
    ['Covered', (p) => <ul className="feature-list">{p.inclusions.map((c) => <li key={c.title}>{c.title}</li>)}</ul>],
    ['Not covered', (p) => <ul className="feature-list x-list">{p.exclusions.map((c) => <li key={c.title}>{c.title}</li>)}</ul>],
  ];

  return (
    <div className="container section">
      <h1 className="page-title">Compare plans</h1>
      <p className="muted mt-1">Pick 2 to 4 plans from the same category.</p>
      <div className="card card-pad mt-3">
        <div className="chips">
          {catalog.categories().map((c) => (
            <button key={c.code} className={`chip ${category === c.code ? 'active' : ''}`} onClick={() => { setCategory(c.code); setParams({}); }}>
              {c.name}
            </button>
          ))}
        </div>
        <div className="grid cols-4 mt-2">
          {products.map((p) => (
            <label key={p.id} className="check info-box"><input type="checkbox" checked={ids.includes(p.id)} onChange={() => toggle(p.id)} /> {p.name}</label>
          ))}
        </div>
      </div>
      <div className="mt-3"><Alert>{error}</Alert></div>
      {result && (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Plan</th>{result.map((p) => <th key={p.id} style={{ color: '#0f172a' }}>{p.name}</th>)}</tr></thead>
            <tbody>
              {rows.map(([label, fn]) => (
                <tr key={label}><td className="bold muted">{label}</td>{result.map((p) => <td key={p.id}>{fn(p)}</td>)}</tr>
              ))}
              <tr><td />{result.map((p) => <td key={p.id}><Link to={`/dashboard/buy/${p.id}`} className="btn btn-primary btn-sm">Buy this plan</Link></td>)}</tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
