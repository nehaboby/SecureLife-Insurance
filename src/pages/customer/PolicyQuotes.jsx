import { useState } from 'react';
import { Link } from 'react-router-dom';
import { catalog, quotes } from '../../data/api';
import { useAuth } from '../../context/AuthContext';
import { ageOn } from '../../data/dates';
import { Alert, Card, Empty, PageHeader, StatusBadge, useAction } from '../../components/ui';
import { QuoteBreakdown, QuoteInputs, defaultQuoteInput, toQuoteRequest } from '../../components/Quote';
import { ChecksTable } from '../../components/Validation';
import { date, money } from '../../utils/format';

/** Insurance policy quotes: compare every plan in a category for the same cover, save a quote, apply at the quoted price. */
export default function PolicyQuotes() {
  const { user } = useAuth();
  const categories = catalog.categories();
  const [category, setCategory] = useState('HEALTH');
  const plans = catalog.products({ category });
  const [productId, setProductId] = useState(plans[0]?.id);
  const product = plans.find((p) => p.id === productId) || plans[0];
  const [input, setInput] = useState(() => ({ ...defaultQuoteInput(product), age: user.dateOfBirth ? ageOn(user.dateOfBirth) : 30 }));
  const [compared, setCompared] = useState(null);
  const [selected, setSelected] = useState(null);
  const [list, setList] = useState(() => quotes.my());
  const { msg, clear, run } = useAction();

  const pickCategory = (code) => {
    const first = catalog.products({ category: code })[0];
    setCategory(code);
    setProductId(first?.id);
    setInput({ ...defaultQuoteInput(first), age: input.age });
    setCompared(null);
    setSelected(null);
  };
  const compare = () => run(() => {
    const rows = quotes.compare(category, toQuoteRequest(product, input));
    setCompared(rows);
    setSelected(rows.find((r) => !r.error) || null);
    return rows;
  });
  const save = (row) => run(() => {
    const q = quotes.create(row.product.id, toQuoteRequest(row.product, { ...input, termYears: row.request.termYears }));
    setList(quotes.my());
    return q;
  }, (q) => `Quote ${q.quoteNumber} saved. The price is held until ${date(q.validUntil)}.`);

  return (
    <>
      <PageHeader title="Get an insurance quote" subtitle={`Compare plans for the same cover, then save a quote: its price is held for ${quotes.validDays} days.`} />
      <Alert type={msg.type} onClose={clear}>{msg.text}</Alert>
      <div className="row mb-3">
        {categories.map((c) => (
          <button key={c.code} className={`btn btn-sm ${category === c.code ? 'btn-primary' : 'btn-secondary'}`} onClick={() => pickCategory(c.code)}>{c.name.replace(' Insurance', '')}</button>
        ))}
      </div>
      <div className="layout-main">
        <div className="stack">
          <Card title="1. Your cover">
            <p className="small muted mb-2">Limits shown are for <b>{product?.name}</b>; other plans are priced with the nearest term they allow.</p>
            {product && <QuoteInputs product={product} input={input} onChange={(v) => { setInput(v); setCompared(null); }} />}
            <button className="btn btn-primary mt-2" onClick={compare}>Compare {plans.length} plans</button>
          </Card>
          {compared && (
            <Card title="2. Plans for this cover (cheapest first)">
              <table className="table">
                <thead><tr><th>Plan</th><th className="right">Premium / year</th><th /></tr></thead>
                <tbody>
                  {compared.map((r) => (
                    <tr key={r.product.id} className={selected?.product.id === r.product.id ? 'selected' : ''}>
                      <td><b>{r.product.name}</b><span className="sub">{r.error || r.product.tagline}</span></td>
                      <td className="right">{r.error ? <span className="tiny muted">not available</span> : <b>{money(r.premium.totalAnnualPremium)}</b>}</td>
                      <td className="nowrap right">
                        {!r.error && <button className="btn btn-secondary btn-sm" onClick={() => setSelected(r)}>Details</button>}{' '}
                        {!r.error && <button className="btn btn-primary btn-sm" onClick={() => save(r)}>Save quote</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
          <Card title="My saved quotes">
            {list.length === 0 ? <Empty title="No quotes yet" message="Compare plans above and save the one you like." /> : (
              <table className="table">
                <thead><tr><th>Quote</th><th>Plan</th><th className="right">Premium</th><th>Valid until</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {list.map((q) => (
                    <tr key={q.id}>
                      <td className="bold">{q.quoteNumber}<span className="sub">{date(q.createdAt)}</span></td>
                      <td>{q.productName}<span className="sub">cover {money(q.premium.sumInsured)}</span></td>
                      <td className="right">{money(q.premium.installmentPremium)}<span className="sub">{q.premium.paymentFrequency.replace('_', '-').toLowerCase()}</span></td>
                      <td>{date(q.validUntil)}</td>
                      <td><StatusBadge status={q.status === 'OPEN' ? 'ACTIVE' : q.status === 'EXPIRED' ? 'INACTIVE' : 'APPROVED'} />{' '}
                        <span className="tiny muted">{q.status.toLowerCase()}</span>
                        {q.eligibility?.result === 'REVIEW' && <div className="tiny check-warn">{q.eligibility.warnings[0]}</div>}</td>
                      <td className="nowrap">
                        {q.status === 'OPEN' && <Link className="btn btn-primary btn-sm" to={`/dashboard/buy/${q.productId}?quote=${q.id}`}>Apply</Link>}{' '}
                        {q.status !== 'CONVERTED' && <button className="btn btn-secondary btn-sm" onClick={() => { quotes.remove(q.id); setList(quotes.my()); }}>Delete</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
        <div className="stack" style={{ position: 'sticky', top: 84 }}>
          {selected ? (
            <>
              <div className="bold">{selected.product.name}</div>
              <QuoteBreakdown quote={selected.premium} />
              <button className="btn btn-primary btn-block" onClick={() => save(selected)}>Save this quote</button>
            </>
          ) : <div className="card card-pad small muted">Enter your cover and click <b>Compare</b> to see every plan's price.</div>}
          <div className="card card-pad tiny muted">
            A quote is an offer to sell at this premium for {quotes.validDays} days if the cover details stay the same. The application
            still goes through policy validation; cover above Rs 10 lakh needs verified KYC.
          </div>
          {list[0]?.eligibility && list[0].status === 'OPEN' && (
            <Card title={`Checks on ${list[0].quoteNumber}`}><ChecksTable checks={list[0].eligibility.checks} /></Card>
          )}
        </div>
      </div>
    </>
  );
}
