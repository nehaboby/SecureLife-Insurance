import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { catalog } from '../../data/api';
import { Empty } from '../../components/ui';
import { compactInr, icon } from '../../utils/format';

export default function Products() {
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState([]);
  const navigate = useNavigate();
  const categories = catalog.categories();
  const products = catalog.products({ category, search });

  const toggle = (p) => setSelected((s) => {
    if (s.some((x) => x.id === p.id)) return s.filter((x) => x.id !== p.id);
    if (s.length && s[0].categoryCode !== p.categoryCode) return [p];
    return s.length >= 4 ? s : [...s, p];
  });

  return (
    <div className="container section">
      <h1 className="page-title">Insurance products</h1>
      <p className="muted mt-1">Browse every plan, check coverage and select up to 4 plans of the same category to compare.</p>
      <div className="row mt-3">
        <input className="input grow" style={{ maxWidth: 360 }} placeholder="Search plans..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="chips">
          <button className={`chip ${!category ? 'active' : ''}`} onClick={() => setCategory('')}>All</button>
          {categories.map((c) => (
            <button key={c.code} className={`chip ${category === c.code ? 'active' : ''}`} onClick={() => setCategory(c.code)}>
              {icon(c.code)} {c.name.replace(' Insurance', '')}
            </button>
          ))}
        </div>
      </div>
      {products.length === 0 && <div className="mt-3"><Empty title="No plans match your search" /></div>}
      <div className="grid cols-3 mt-3">
        {products.map((p) => {
          const isSel = selected.some((s) => s.id === p.id);
          return (
            <div key={p.id} className={`card card-pad ${isSel ? 'selected' : ''}`}>
              <div className="row-between">
                <span className={`badge cat-${p.categoryCode}`}>{icon(p.categoryCode)} {p.categoryCode}</span>
                {p.popular && <span className="tiny bold" style={{ color: '#d97706' }}>★ Popular</span>}
              </div>
              <h3 className="mt-2">{p.name}</h3>
              <p className="small muted">{p.tagline}</p>
              <p className="small mt-1">{p.description}</p>
              <p className="tiny muted mt-1">Cover {compactInr(p.minSumInsured)} - {compactInr(p.maxSumInsured)} · Entry age {p.minEntryAge}-{p.maxEntryAge}</p>
              <div className="row mt-2">
                <Link to={`/products/${p.categoryCode}#product-${p.id}`} className="btn btn-secondary grow">Details</Link>
                <Link to={`/dashboard/buy/${p.id}`} className="btn btn-primary grow">Buy now</Link>
              </div>
              <label className="check mt-1 small"><input type="checkbox" checked={isSel} onChange={() => toggle(p)} /> Add to compare</label>
            </div>
          );
        })}
      </div>
      {selected.length > 0 && (
        <div className="compare-bar">
          <div className="container row-between">
            <span className="small"><b>{selected.length}</b> selected: {selected.map((s) => s.name).join(', ')}</span>
            <div className="row">
              <button className="btn btn-secondary" onClick={() => setSelected([])}>Clear</button>
              <button className="btn btn-primary" disabled={selected.length < 2}
                onClick={() => navigate(`/compare?ids=${selected.map((s) => s.id).join(',')}`)}>Compare</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
