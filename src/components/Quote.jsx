import { useState } from 'react';
import { catalog } from '../data/api';
import { Alert, Field } from './ui';
import { money } from '../utils/format';

export const FREQUENCIES = [
  ['ANNUAL', 'Annual'], ['HALF_YEARLY', 'Half-yearly'], ['QUARTERLY', 'Quarterly'], ['MONTHLY', 'Monthly'],
];
export const RIDERS = [
  ['ACCIDENTAL_DEATH', 'Accidental death benefit (+10%)'],
  ['CRITICAL_ILLNESS', 'Critical illness (+15%)'],
  ['WAIVER_OF_PREMIUM', 'Waiver of premium (+5%)'],
];

export function defaultQuoteInput(p) {
  const factor = p.categoryCode === 'LIFE' ? 4 : 2;
  const si = p.minSumInsured * factor <= p.maxSumInsured ? p.minSumInsured * factor : p.minSumInsured;
  return {
    sumInsured: si, termYears: p.minTermYears, age: Math.max(p.minEntryAge, 30), smoker: false, members: 1,
    vehicleAge: 1, tripDays: 7, paymentFrequency: 'ANNUAL', riders: [],
  };
}

export function toQuoteRequest(p, input) {
  const cat = p.categoryCode;
  return {
    sumInsured: Number(input.sumInsured),
    termYears: Number(input.termYears),
    age: ['LIFE', 'HEALTH', 'TRAVEL'].includes(cat) ? Number(input.age) : null,
    smoker: ['LIFE', 'HEALTH'].includes(cat) && !!input.smoker,
    members: Number(input.members || 1),
    vehicleAge: cat === 'VEHICLE' ? Number(input.vehicleAge || 0) : null,
    tripDays: cat === 'TRAVEL' ? Number(input.tripDays) : null,
    paymentFrequency: cat === 'TRAVEL' ? 'SINGLE' : input.paymentFrequency,
    riders: cat === 'LIFE' ? input.riders : [],
  };
}

/** The coverage inputs a product category needs. */
export function QuoteInputs({ product: p, input, onChange, hideAge = false }) {
  const cat = p.categoryCode;
  const set = (k, v) => onChange({ ...input, [k]: v });
  const multi = /FLOATER|GROUP|FAMILY/.test(p.code);
  return (
    <div className="form-grid">
      <Field label={cat === 'VEHICLE' ? 'Insured declared value (IDV) ₹' : cat === 'HOME' ? 'Property / contents value ₹' : 'Sum insured ₹'}
        hint={`Between ${money(p.minSumInsured)} and ${money(p.maxSumInsured)}`}>
        <input className="input" type="number" step="1000" value={input.sumInsured} onChange={(e) => set('sumInsured', e.target.value)} />
      </Field>
      {cat !== 'TRAVEL' && (
        <Field label="Policy term (years)" hint={`${p.minTermYears} - ${p.maxTermYears} years`}>
          <input className="input" type="number" value={input.termYears} onChange={(e) => set('termYears', e.target.value)} />
        </Field>
      )}
      {!hideAge && ['LIFE', 'HEALTH', 'TRAVEL'].includes(cat) && (
        <Field label="Age of insured (eldest member)" hint={`Entry age ${p.minEntryAge} - ${p.maxEntryAge}`}>
          <input className="input" type="number" value={input.age} onChange={(e) => set('age', e.target.value)} />
        </Field>
      )}
      {cat === 'TRAVEL' && (
        <Field label="Trip duration (days)">
          <input className="input" type="number" min="1" value={input.tripDays} onChange={(e) => set('tripDays', e.target.value)} />
        </Field>
      )}
      {cat === 'VEHICLE' && (
        <Field label="Vehicle age (years)">
          <input className="input" type="number" min="0" max="25" value={input.vehicleAge} onChange={(e) => set('vehicleAge', e.target.value)} />
        </Field>
      )}
      {multi && (
        <Field label="Members covered">
          <input className="input" type="number" min="1" max="10" value={input.members} onChange={(e) => set('members', e.target.value)} />
        </Field>
      )}
      {cat !== 'TRAVEL' && (
        <Field label="Premium payment frequency">
          <select className="input" value={input.paymentFrequency} onChange={(e) => set('paymentFrequency', e.target.value)}>
            {FREQUENCIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
      )}
      {['LIFE', 'HEALTH'].includes(cat) && (
        <label className="check">
          <input type="checkbox" checked={!!input.smoker} onChange={(e) => set('smoker', e.target.checked)} /> Insured uses tobacco
        </label>
      )}
      {cat === 'LIFE' && !p.code.includes('GROUP') && (
        <div className="span-all">
          <span className="label">Optional riders</span>
          <div className="row">
            {RIDERS.map(([v, l]) => (
              <label key={v} className="check">
                <input type="checkbox" checked={input.riders.includes(v)}
                  onChange={(e) => set('riders', e.target.checked ? [...input.riders, v] : input.riders.filter((x) => x !== v))} />
                {l}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function QuoteBreakdown({ quote }) {
  if (!quote) return null;
  const single = quote.paymentFrequency === 'SINGLE';
  return (
    <div className="quote-box">
      <div className="row-between">
        <div>
          <div className="small muted">{single ? 'Single premium' : `${quote.paymentFrequency.replace('_', '-').toLowerCase()} premium`} (incl. GST)</div>
          <div className="quote-amount">{money(quote.installmentPremium)}</div>
        </div>
        {!single && <div className="small muted">Annual: <b>{money(quote.totalAnnualPremium)}</b></div>}
      </div>
      <table>
        <tbody>
          {quote.breakdown.map((b) => (
            <tr key={b.label}><td>{b.label}</td><td className="right bold">{money(b.amount)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Stand-alone calculator used on the public product pages. */
export default function QuoteCalculator({ product }) {
  const [input, setInput] = useState(() => defaultQuoteInput(product));
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const calculate = () => {
    try {
      setError('');
      setQuote(catalog.quote(product.id, toQuoteRequest(product, input)));
    } catch (e) {
      setQuote(null);
      setError(e.message);
    }
  };
  return (
    <div className="stack">
      <QuoteInputs product={product} input={input} onChange={(v) => { setInput(v); setQuote(null); }} />
      <Alert>{error}</Alert>
      <button className="btn btn-primary" onClick={calculate}>Calculate premium</button>
      <QuoteBreakdown quote={quote} />
    </div>
  );
}
