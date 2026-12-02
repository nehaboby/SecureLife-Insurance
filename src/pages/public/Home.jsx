import { Link } from 'react-router-dom';
import { catalog } from '../../data/api';
import { compactInr, icon } from '../../utils/format';

export default function Home() {
  const categories = catalog.categories();
  const popular = catalog.products().filter((p) => p.popular).slice(0, 6);

  return (
    <>
      <section className="hero">
        <div className="container hero-inner">
          <div>
            <span className="pill">Trusted by 2 million+ families</span>
            <h1 className="mt-2">Insurance that is there when life happens.</h1>
            <p className="lead">Compare plans, buy cover in minutes and file claims online - for your life, health, vehicle, home and travel.</p>
            <div className="row mt-3">
              <Link to="/products" className="btn btn-light">Explore plans →</Link>
              <Link to="/register" className="btn btn-outline-light">Create free account</Link>
            </div>
          </div>
          <div className="grid cols-2">
            {[['98.6%', 'Claim settlement ratio'], ['7,500+', 'Cashless hospitals'], ['< 15 min', 'Online policy issuance'], ['24x7', 'Claims assistance']].map(([k, v]) => (
              <div key={v} className="hero-stat"><b>{k}</b><span>{v}</span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="section container">
        <h2 className="center page-title">Choose your cover</h2>
        <p className="center muted mt-1">Five categories, {catalog.products().length} plans, one simple portal.</p>
        <div className="grid cols-5 mt-3">
          {categories.map((c) => (
            <Link key={c.code} to={`/products/${c.code}`} className="card card-link card-pad">
              <div className={`icon-box cat-${c.code}`}>{icon(c.code)}</div>
              <h3 className="mt-2">{c.name}</h3>
              <p className="small muted mt-1">{c.description}</p>
              <p className="small bold text-brand mt-1">{c.productCount} plans →</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="section section-white">
        <div className="container">
          <h2 className="page-title">Popular plans</h2>
          <div className="grid cols-3 mt-3">
            {popular.map((p) => (
              <div key={p.id} className="card card-pad">
                <div className="small muted">{icon(p.categoryCode)} {p.categoryCode}</div>
                <h3 className="mt-1">{p.name}</h3>
                <p className="small muted">{p.tagline}</p>
                <ul className="feature-list mt-2">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
                <p className="small muted mt-2">Cover {compactInr(p.minSumInsured)} - {compactInr(p.maxSumInsured)}</p>
                <Link to={`/dashboard/buy/${p.id}`} className="btn btn-primary btn-block mt-2">Get a quote</Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section container">
        <h2 className="center page-title">Why SecureLife</h2>
        <div className="grid cols-3 mt-3">
          {[
            ['📱', 'Fully digital', 'Buy, renew, pay and claim online without paperwork.'],
            ['⚡', 'Fast claims', 'Track every claim stage in real time with instant notifications.'],
            ['🔍', 'Transparent pricing', 'See the full premium breakdown, loadings and taxes before you pay.'],
            ['📄', 'Instant documents', 'Download your policy schedule and insurance certificate anytime.'],
            ['🤝', 'Human support', 'Our advisors and agents are available when you need them.'],
            ['✅', 'Regulated', 'Products designed in line with IRDAI guidelines (demo).'],
          ].map(([i, t, d]) => (
            <div key={t} className="card card-pad">
              <div className="icon-box tone-blue">{i}</div>
              <h3 className="mt-2">{t}</h3>
              <p className="small muted mt-1">{d}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
