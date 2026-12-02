import { useState } from 'react';
import { Link } from 'react-router-dom';
import { catalog } from '../../data/api';
import { PageHeader } from '../../components/ui';
import { compactInr, icon } from '../../utils/format';

/** Purchase steps 2-4: explore categories, compare and pick a plan. */
export default function BuyInsurance() {
  const [category, setCategory] = useState('HEALTH');
  const categories = catalog.categories();
  const products = catalog.products({ category });
  return (
    <>
      <PageHeader title="Buy insurance" subtitle="Choose a category and a plan. You will see the exact premium before paying."
        actions={<Link to={`/compare`} className="btn btn-secondary">Compare plans</Link>} />
      <div className="grid cols-5 mb-3">
        {categories.map((c) => (
          <button key={c.code} onClick={() => setCategory(c.code)} className={`card card-pad row ${category === c.code ? 'selected' : ''}`} style={{ cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
            <div className={`icon-box cat-${c.code}`}>{icon(c.code)}</div>
            <div><div className="bold">{c.name.replace(' Insurance', '')}</div><div className="tiny muted">{c.productCount} plans</div></div>
          </button>
        ))}
      </div>
      <div className="grid cols-2">
        {products.map((p) => (
          <div key={p.id} className="card card-pad">
            <div className="row-between">
              <div><h3>{p.name}</h3><p className="small muted">{p.tagline}</p></div>
              {p.popular && <span className="badge tone-amber">Popular</span>}
            </div>
            <ul className="feature-list mt-2">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
            <div className="row-between mt-2">
              <span className="tiny muted">Cover {compactInr(p.minSumInsured)} - {compactInr(p.maxSumInsured)}</span>
              <div className="row">
                <Link to={`/products/${p.categoryCode}#product-${p.id}`} className="btn btn-secondary btn-sm">Coverage</Link>
                <Link to={`/dashboard/buy/${p.id}`} className="btn btn-primary btn-sm">Select plan</Link>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
