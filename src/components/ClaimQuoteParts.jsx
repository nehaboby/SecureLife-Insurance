import { money } from '../utils/format';

/** Bar showing paid out / held for open claims / still claimable. */
export function CoverMeter({ q }) {
  const limit = q.annualLimit || 1;
  const pct = (v) => `${Math.min(100, (v * 100) / limit)}%`;
  return (
    <div>
      <div className="cover-meter" title={`${money(q.available)} of ${money(limit)} claimable`}>
        <span className="paid" style={{ width: pct(q.paidOut) }} />
        <span className="held" style={{ width: pct(q.reserved) }} />
      </div>
      <div className="row-between tiny muted mt-1">
        <span><i className="dot paid" /> Paid {money(q.paidOut)}</span>
        <span><i className="dot held" /> Open claims {money(q.reserved)}</span>
        <span><i className="dot free" /> Claimable {money(q.available)}</span>
      </div>
    </div>
  );
}

/** Line-by-line estimate: claimed amount, deductions, estimated payout. */
export function QuoteBreakdown({ q }) {
  return (
    <div className="stack">
      <table className="table small quote-table">
        <tbody>
          <tr><td>Amount claimed</td><td className="right">{money(q.claimedAmount)}</td></tr>
          {q.deductions.map((d) => <tr key={d.label}><td>{d.label}</td><td className="right text-red">{money(d.amount)}</td></tr>)}
          <tr className="bold"><td>Estimated payable</td><td className="right">{money(q.estimatedPayable)}</td></tr>
        </tbody>
      </table>
      <p className="tiny muted">Most this claim type can pay: {money(q.maxPayable)} ({q.capLabel.toLowerCase()}).</p>
      {q.warnings.map((w) => <div key={w} className="alert alert-warning small">{w}</div>)}
      {q.notes.length > 0 && <ul className="tiny muted list-plain">{q.notes.map((n) => <li key={n}>ℹ️ {n}</li>)}</ul>}
      <p className="tiny muted">This is an estimate. The final amount is decided from your documents by a Claims Officer.</p>
    </div>
  );
}
