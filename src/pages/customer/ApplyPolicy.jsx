import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { catalog, policies, quotes } from '../../data/api';
import { ageOn, today } from '../../data/dates';
import { useAuth } from '../../context/AuthContext';
import { Alert, Card, Field, PageHeader } from '../../components/ui';
import { QuoteBreakdown, QuoteInputs, defaultQuoteInput, toQuoteRequest } from '../../components/Quote';
import { PolicyValidation } from '../../components/Validation';
import { date } from '../../utils/format';

const RELATIONS = ['SELF', 'SPOUSE', 'CHILD', 'PARENT', 'EMPLOYEE', 'OTHER'];
const NOMINEE_RELATIONS = ['SPOUSE', 'SON', 'DAUGHTER', 'FATHER', 'MOTHER', 'BROTHER', 'SISTER', 'OTHER'];

function initialRisk(p) {
  if (p.categoryCode === 'VEHICLE') return { registrationNumber: '', make: '', model: '', fuelType: p.code.includes('ELECTRIC') ? 'ELECTRIC' : 'PETROL' };
  if (p.categoryCode === 'HOME') return { propertyAddress: '', propertyType: 'APARTMENT', builtUpAreaSqft: '' };
  if (p.categoryCode === 'TRAVEL') return { destination: '', tripStartDate: today(), passportNumber: '' };
  if (p.categoryCode === 'HEALTH') return { preExistingConditions: '' };
  return {};
}

/** Purchase steps 5-7: coverage & premium, application form, nominees, submit. */
export default function ApplyPolicy() {
  const { productId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const product = (() => { try { return catalog.product(productId); } catch { return null; } })();
  const saved = (() => { try { return params.get('quote') ? quotes.get(params.get('quote')) : null; } catch { return null; } })();
  const fromQuote = saved && saved.productId === product?.id && saved.status === 'OPEN' ? saved : null;
  const [input, setInput] = useState(() => {
    if (!product) return null;
    return fromQuote ? { ...defaultQuoteInput(product), ...fromQuote.request, riders: fromQuote.request.riders || [] } : defaultQuoteInput(product);
  });
  const [insured, setInsured] = useState({ insuredName: user.fullName, insuredDob: user.dateOfBirth || '', insuredGender: user.gender || 'MALE', insuredRelation: 'SELF' });
  const [risk, setRisk] = useState(() => (product ? initialRisk(product) : {}));
  const [nominees, setNominees] = useState(() => (product?.categoryCode === 'LIFE' ? [{ fullName: '', relationship: 'SPOUSE', dateOfBirth: '', sharePercent: 100 }] : []));
  const [quote, setQuote] = useState(null);
  const [check, setCheck] = useState(null);
  const [error, setError] = useState('');

  if (!product) return <Alert>Insurance product not found</Alert>;
  const cat = product.categoryCode;
  const age = insured.insuredDob ? ageOn(insured.insuredDob) : null;
  const request = () => toQuoteRequest(product, { ...input, age });

  const calculate = () => {
    try {
      setError('');
      if (age === null) throw new Error("Enter the insured person's date of birth first");
      const q = request();
      setQuote(catalog.quote(product.id, q));
      setCheck(policies.precheck({
        productId: product.id, sumInsured: q.sumInsured, termYears: q.termYears, paymentFrequency: q.paymentFrequency,
        ...insured, smoker: q.smoker, members: q.members, riders: q.riders, vehicleAge: q.vehicleAge, tripDays: q.tripDays,
        riskDetails: Object.fromEntries(Object.entries(risk).filter(([, v]) => v !== '' && v !== null)), beneficiaries: nominees,
      }));
    } catch (e) {
      setQuote(null);
      setError(e.message);
    }
  };

  const submit = (saveAsDraft) => {
    try {
      setError('');
      const q = request();
      const policy = policies.apply({
        productId: product.id, sumInsured: q.sumInsured, termYears: q.termYears, paymentFrequency: q.paymentFrequency,
        ...insured, smoker: q.smoker, members: q.members, riders: q.riders, vehicleAge: q.vehicleAge, tripDays: q.tripDays,
        riskDetails: Object.fromEntries(Object.entries(risk).filter(([, v]) => v !== '' && v !== null)),
        beneficiaries: nominees, saveAsDraft, quoteId: fromQuote?.id,
      });
      navigate(policy.status === 'PAYMENT_PENDING' ? `/dashboard/payments?policyId=${policy.id}` : `/dashboard/policies/${policy.id}`);
    } catch (e) {
      setError(e.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const setR = (k) => (e) => setRisk({ ...risk, [k]: e.target.value });
  const setN = (i, k, v) => setNominees(nominees.map((n, idx) => (idx === i ? { ...n, [k]: v } : n)));

  return (
    <>
      <PageHeader title={`Apply for ${product.name}`} subtitle={product.tagline} />
      <Alert onClose={() => setError('')}>{error}</Alert>
      {fromQuote && (
        <Alert type="info">Applying with quote <b>{fromQuote.quoteNumber}</b>: its premium is held until {date(fromQuote.validUntil)} as long as the
          cover details and the insured person's age stay the same.</Alert>
      )}
      <div className="layout-main">
        <div className="stack">
          <Card title="1. Person to be insured">
            <div className="form-grid">
              <Field label="Full name"><input className="input" value={insured.insuredName} onChange={(e) => setInsured({ ...insured, insuredName: e.target.value })} /></Field>
              <Field label="Date of birth" hint={age !== null ? `Age ${age}` : ''}>
                <input className="input" type="date" max={today()} value={insured.insuredDob} onChange={(e) => { setInsured({ ...insured, insuredDob: e.target.value }); setQuote(null); }} />
              </Field>
              <Field label="Gender">
                <select className="input" value={insured.insuredGender} onChange={(e) => setInsured({ ...insured, insuredGender: e.target.value })}>
                  <option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option>
                </select>
              </Field>
              <Field label="Relationship to you">
                <select className="input" value={insured.insuredRelation} onChange={(e) => setInsured({ ...insured, insuredRelation: e.target.value })}>
                  {RELATIONS.map((r) => <option key={r}>{r}</option>)}
                </select>
              </Field>
            </div>
          </Card>

          <Card title="2. Coverage">
            <QuoteInputs product={product} input={input} onChange={(v) => { setInput(v); setQuote(null); }} hideAge />
            <button className="btn btn-secondary mt-2" onClick={calculate}>Calculate premium</button>
          </Card>

          {cat === 'VEHICLE' && (
            <Card title="3. Vehicle details">
              <div className="form-grid">
                <Field label="Registration number" hint="e.g. MH12AB1234"><input className="input" value={risk.registrationNumber} onChange={setR('registrationNumber')} /></Field>
                <Field label="Make"><input className="input" placeholder="Maruti / Honda / Tata" value={risk.make} onChange={setR('make')} /></Field>
                <Field label="Model"><input className="input" value={risk.model} onChange={setR('model')} /></Field>
                <Field label="Fuel type">
                  <select className="input" value={risk.fuelType} onChange={setR('fuelType')}>
                    {['PETROL', 'DIESEL', 'CNG', 'ELECTRIC', 'HYBRID'].map((f) => <option key={f}>{f}</option>)}
                  </select>
                </Field>
              </div>
            </Card>
          )}
          {cat === 'HOME' && (
            <Card title="3. Property details">
              <div className="form-grid">
                <Field label="Property address" className="span-all"><input className="input" value={risk.propertyAddress} onChange={setR('propertyAddress')} /></Field>
                <Field label="Property type">
                  <select className="input" value={risk.propertyType} onChange={setR('propertyType')}>
                    {['APARTMENT', 'INDEPENDENT_HOUSE', 'VILLA', 'ROW_HOUSE'].map((f) => <option key={f}>{f}</option>)}
                  </select>
                </Field>
                <Field label="Built-up area (sq ft)"><input className="input" type="number" value={risk.builtUpAreaSqft} onChange={setR('builtUpAreaSqft')} /></Field>
              </div>
            </Card>
          )}
          {cat === 'TRAVEL' && (
            <Card title="3. Trip details">
              <div className="form-grid">
                <Field label="Destination"><input className="input" placeholder="e.g. Singapore, Goa" value={risk.destination} onChange={setR('destination')} /></Field>
                <Field label="Trip start date"><input className="input" type="date" min={today()} value={risk.tripStartDate} onChange={setR('tripStartDate')} /></Field>
                <Field label="Passport number (international)"><input className="input" value={risk.passportNumber} onChange={setR('passportNumber')} /></Field>
              </div>
            </Card>
          )}
          {cat === 'HEALTH' && (
            <Card title="3. Health declaration">
              <Field label="Pre-existing conditions (if any)" hint="Disclose all conditions - non-disclosure can lead to claim rejection">
                <input className="input" placeholder="None" value={risk.preExistingConditions} onChange={setR('preExistingConditions')} />
              </Field>
            </Card>
          )}

          {['LIFE', 'HEALTH', 'TRAVEL'].includes(cat) && (
            <Card title={cat === 'LIFE' ? '4. Nominees (required)' : '4. Nominees (optional)'}
              actions={<button className="btn btn-secondary btn-sm" onClick={() => setNominees([...nominees, { fullName: '', relationship: 'SPOUSE', dateOfBirth: '', sharePercent: 0 }])}>+ Add nominee</button>}>
              {nominees.length === 0 && <p className="small muted">No nominees added.</p>}
              {nominees.map((n, i) => (
                <div key={i} className="info-box mb-2">
                  <div className="form-grid">
                    <Field label="Name"><input className="input" value={n.fullName} onChange={(e) => setN(i, 'fullName', e.target.value)} /></Field>
                    <Field label="Relationship">
                      <select className="input" value={n.relationship} onChange={(e) => setN(i, 'relationship', e.target.value)}>
                        {NOMINEE_RELATIONS.map((r) => <option key={r}>{r}</option>)}
                      </select>
                    </Field>
                    <Field label="Date of birth"><input className="input" type="date" value={n.dateOfBirth} onChange={(e) => setN(i, 'dateOfBirth', e.target.value)} /></Field>
                    <Field label="Share %"><input className="input" type="number" min="1" max="100" value={n.sharePercent} onChange={(e) => setN(i, 'sharePercent', e.target.value)} /></Field>
                  </div>
                  <button className="link-btn small mt-1 text-red" onClick={() => setNominees(nominees.filter((_, idx) => idx !== i))}>Remove</button>
                </div>
              ))}
            </Card>
          )}
        </div>

        <div className="stack" style={{ position: 'sticky', top: 84 }}>
          {check && (
            <Card title="Policy validation">
              <PolicyValidation v={check} intro="Checked when you calculate" />
            </Card>
          )}
          {quote ? <QuoteBreakdown quote={quote} /> : (
            <div className="card card-pad small muted">Fill in the details and click <b>Calculate premium</b> to see your price.</div>
          )}
          <div className="card card-pad stack">
            <p className="tiny muted">
              By submitting you confirm the information is true and complete. The premium is recalculated at submission.
              High-value or high-risk applications are referred to an underwriter before payment.
            </p>
            <button className="btn btn-primary btn-block" disabled={!quote || check?.result === 'FAIL'} onClick={() => submit(false)}>Submit application & pay</button>
            <button className="btn btn-secondary btn-block" onClick={() => submit(true)}>Save as draft</button>
          </div>
        </div>
      </div>
    </>
  );
}
