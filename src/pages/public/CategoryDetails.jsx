import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { catalog } from '../../data/api';
import { Alert, Modal } from '../../components/ui';
import QuoteCalculator from '../../components/Quote';
import { compactInr, humanize, icon } from '../../utils/format';

export default function CategoryDetails() {
  const { code } = useParams();
  const [quoteFor, setQuoteFor] = useState(null);
  let detail;
  try {
    detail = catalog.category(code);
  } catch (e) {
    return <div className="container section"><Alert>{e.message}</Alert></div>;
  }
  const { category, products, claimTypes } = detail;

  return (
    <>
      <section className="page-banner">
        <div className="container">
          <div className={`icon-box cat-${category.code}`}>{icon(category.code)}</div>
          <h1 className="mt-2">{category.name}</h1>
          <p className="muted mt-1" style={{ maxWidth: 640 }}>{category.description}</p>
        </div>
      </section>
      <div className="container section stack">
        {products.map((p) => (
          <article key={p.id} id={`product-${p.id}`} className="card card-pad">
            <div className="row-between">
              <div>
                <h2>{p.name}</h2>
                <p className="muted">{p.tagline}</p>
              </div>
              <div className="row">
                <button className="btn btn-secondary" onClick={() => setQuoteFor(p)}>Quick quote</button>
                <Link className="btn btn-primary" to={`/dashboard/buy/${p.id}`}>Buy this plan</Link>
              </div>
            </div>
            <p className="mt-2">{p.description}</p>
            <div className="grid cols-4 mt-2">
              <div className="info-box"><div className="k">Sum insured</div><div className="v">{compactInr(p.minSumInsured)} - {compactInr(p.maxSumInsured)}</div></div>
              <div className="info-box"><div className="k">Policy term</div><div className="v">{p.categoryCode === 'TRAVEL' ? 'Per trip' : `${p.minTermYears} - ${p.maxTermYears} years`}</div></div>
              <div className="info-box"><div className="k">Entry age</div><div className="v">{p.minEntryAge} - {p.maxEntryAge} years</div></div>
              <div className="info-box"><div className="k">Waiting period</div><div className="v">{p.waitingPeriodDays ? `${p.waitingPeriodDays} days` : 'None'}</div></div>
            </div>
            <div className="grid cols-3 mt-2">
              <div><h4 className="mb-1">Key features</h4><ul className="feature-list">{p.features.map((f) => <li key={f}>{f}</li>)}</ul></div>
              <div><h4 className="mb-1 text-green">What is covered</h4>
                <ul className="feature-list">{p.inclusions.map((c) => <li key={c.title}><b>{c.title}</b> - {c.description}</li>)}</ul></div>
              <div><h4 className="mb-1 text-red">Exclusions</h4>
                <ul className="feature-list x-list">{p.exclusions.map((c) => <li key={c.title}><b>{c.title}</b> - {c.description}</li>)}</ul></div>
            </div>
          </article>
        ))}
        <section className="card card-pad">
          <h2>Claims you can file under {category.name}</h2>
          <div className="grid cols-2 mt-2">
            {claimTypes.map((t) => (
              <div key={t.code} className="info-box">
                <div className="v">📝 {t.label}</div>
                <div className="tiny muted mt-1">Documents: {t.docs.map(humanize).join(', ')}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
      <Modal open={!!quoteFor} title={`Quick quote - ${quoteFor?.name}`} onClose={() => setQuoteFor(null)} wide>
        {quoteFor && <QuoteCalculator product={quoteFor} />}
      </Modal>
    </>
  );
}
