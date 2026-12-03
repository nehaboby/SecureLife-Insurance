import { humanize } from '../utils/format';

const MARK = { PASS: ['✔', 'check-pass'], WARN: ['!', 'check-warn'], FAIL: ['✖', 'check-fail'], NOT_APPLICABLE: ['–', 'muted'] };
const TONE = { PASS: 'green', VALID: 'green', REVIEW: 'amber', FAIL: 'red' };
const TEXT = { PASS: 'All checks passed', VALID: 'Valid', REVIEW: 'Needs review', FAIL: 'Failed' };

export const ResultBadge = ({ result, label }) => (
  <span className={`badge tone-${TONE[result] || 'gray'}`}>{label || TEXT[result] || humanize(result || 'NOT_CHECKED')}</span>
);

/** Rows of PASS / WARN / FAIL checks: policy validation ({code,label}) and AI document/KYC checks ({check}). */
export function ChecksTable({ checks, hidePassed = false }) {
  const rows = (checks || []).filter((c) => !hidePassed || c.result !== 'PASS');
  if (!rows.length) return null;
  return (
    <table className="table small">
      <tbody>
        {rows.map((c, i) => (
          <tr key={`${c.code || c.check}-${i}`}>
            <td className={`bold nowrap ${MARK[c.result]?.[1] || ''}`}>{MARK[c.result]?.[0]} {c.label || humanize(c.code || c.check)}</td>
            <td>{c.detail}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Policy validation result (application or claim). */
export function PolicyValidation({ v, intro }) {
  if (!v) return <p className="small muted">Not validated yet.</p>;
  const attention = v.checks.filter((c) => c.result !== 'PASS').length;
  return (
    <div className="stack">
      <div className="row-between">
        <ResultBadge result={v.result} label={v.result === 'PASS' ? 'All rules passed' : v.result === 'FAIL' ? `${v.failures.length} rule(s) failed` : `${attention} rule(s) need a person`} />
        {intro && <span className="tiny muted">{intro}</span>}
      </div>
      <ChecksTable checks={v.checks} />
    </div>
  );
}

/** One claim document's validation, compact. */
export function DocumentCheck({ d }) {
  if (d.duplicateOf && !d.validation) return <span className="badge tone-red">Same file as {d.duplicateOf}</span>;
  if (!d.validation) return <span className="tiny muted">Not checked</span>;
  const v = d.validation;
  return (
    <details>
      <summary className="small"><ResultBadge result={v.unavailable ? 'NOT_CHECKED' : v.result} label={v.unavailable ? 'Check unavailable' : undefined} />{' '}
        <span className="tiny muted">{v.summary}</span></summary>
      {v.extracted && (
        <p className="tiny muted mt-1">Read: {v.extracted.description || humanize(v.extracted.documentCategory)} · {v.extracted.personName || 'no name'} ·
          {' '}{v.extracted.documentDate || 'no date'}{v.extracted.totalAmount ? ` · Rs ${Number(v.extracted.totalAmount).toLocaleString('en-IN')}` : ''}</p>
      )}
      <ChecksTable checks={v.checks} />
    </details>
  );
}
