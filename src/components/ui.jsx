import { useCallback, useEffect, useState } from 'react';
import { humanize } from '../utils/format';

/** Runs a loader (sync or async) and keeps { data, loading, error }. Re-runs when deps change. */
export function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const run = useCallback(loader, deps);
  const reload = useCallback(async () => {
    try {
      const data = await run();
      setState({ data, loading: false, error: '' });
    } catch (e) {
      setState({ data: null, loading: false, error: e.message || 'Something went wrong' });
    }
  }, [run]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { ...state, reload, setData: (data) => setState((s) => ({ ...s, data })) };
}

/** Wraps an action: shows success / error messages and a busy flag. */
export function useAction() {
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);
  const run = async (fn, success) => {
    setBusy(true);
    setMsg({ type: '', text: '' });
    try {
      const result = await fn();
      if (success) setMsg({ type: 'success', text: typeof success === 'function' ? success(result) : success });
      return result;
    } catch (e) {
      setMsg({ type: 'error', text: e.message || 'Something went wrong' });
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { msg, setMsg, busy, run, clear: () => setMsg({ type: '', text: '' }) };
}

export const Spinner = ({ label = 'Loading...' }) => <div className="spinner">{label}</div>;

export function Alert({ type = 'error', children, onClose }) {
  if (!children) return null;
  return (
    <div className={`alert alert-${type || 'error'}`} role="alert">
      <div className="grow">{children}</div>
      {onClose && <button type="button" className="alert-close" onClick={onClose} aria-label="Dismiss">×</button>}
    </div>
  );
}

const TONES = {
  ACTIVE: 'green', SUCCESS: 'green', APPROVED: 'green', SETTLED: 'green', VERIFIED: 'green',
  PAYMENT_PENDING: 'amber', UNDER_REVIEW: 'amber', DOCUMENTS_REQUIRED: 'amber', PENDING: 'amber',
  CANCELLED: 'red', REJECTED: 'red', FAILED: 'red', SUSPENDED: 'red', INACTIVE: 'red', LOCKED: 'red', DENIED: 'red',
  RENEWAL_PENDING: 'indigo', PROCESSING: 'indigo', DOCUMENTS_SUBMITTED: 'indigo',
  SUBMITTED: 'blue', APPLICATION_SUBMITTED: 'blue',
};
export const StatusBadge = ({ status }) => (
  <span className={`badge tone-${TONES[status] || 'gray'}`}>{humanize(status)}</span>
);

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-header">
          {title && <h2>{title}</h2>}
          {actions}
        </div>
      )}
      <div className="card-body">{children}</div>
    </section>
  );
}

export function Stat({ label, value, icon, hint, tone = 'blue' }) {
  return (
    <div className="card stat">
      {icon && <div className={`icon-box tone-${tone}`}>{icon}</div>}
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {hint && <div className="tiny muted">{hint}</div>}
      </div>
    </div>
  );
}

export function Empty({ title, message, action }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {message && <p>{message}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      {label && <span className="label">{label}</span>}
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function Details({ items }) {
  return (
    <dl className="details">
      {items.filter(Boolean).map((i) => (
        <div key={i.label}>
          <dt>{i.label}</dt>
          <dd>{i.value ?? '-'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Modal({ open, title, onClose, children, footer, wide = false }) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-header">
          <h3>{title}</h3>
          <button type="button" className="alert-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function Timeline({ items }) {
  return (
    <ul className="timeline">
      {items.map((h, i) => (
        <li key={i}>
          <StatusBadge status={h.to} />
          <span className="when">{h.when}</span>
          {h.remarks && <p className="small muted mt-1">{h.remarks}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Simple grouped bar chart made with CSS. series: [{ key, label, className }] */
export function BarChart({ data, xKey, series, format = (v) => v }) {
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0)));
  return (
    <div>
      <div className="bar-chart">
        {data.map((d) => (
          <div className="bar-group" key={d[xKey]}>
            <div className="bar-set">
              {series.map((s) => (
                <div key={s.key} className={`bar ${s.className}`} data-label={`${s.label}: ${format(d[s.key])}`}
                  style={{ height: `${((Number(d[s.key]) || 0) / max) * 100}%` }} />
              ))}
            </div>
            <div className="bar-x">{d[xKey]}</div>
          </div>
        ))}
      </div>
      <div className="legend">
        {series.map((s) => <span key={s.key}><i className={s.className} />{s.label}</span>)}
      </div>
    </div>
  );
}

/** Horizontal bars: rows [{ label, value }] */
export function HBars({ rows, format = (v) => v, className = 'c1' }) {
  const max = Math.max(1, ...rows.map((r) => Number(r.value) || 0));
  return (
    <div>
      {rows.map((r) => (
        <div className="hbar-row" key={r.label}>
          <span>{r.label}</span>
          <div className="hbar-track"><div className={`hbar-fill ${className}`} style={{ width: `${(Number(r.value) / max) * 100}%` }} /></div>
          <span className="right bold">{format(r.value)}</span>
        </div>
      ))}
    </div>
  );
}
