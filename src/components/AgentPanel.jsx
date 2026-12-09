import { useEffect, useRef, useState } from 'react';
import { agentRuns } from '../data/api';
import { AGENTS, DEFAULT_GOALS, decideProposal, runAgent } from '../data/agents';
import { Alert, Card, Empty, StatusBadge } from './ui';

const EFFECT_LABEL = { read: 'read', write: 'action', propose: 'proposal' };
const EFFECT_TONE = { read: 'tone-gray', write: 'tone-blue', propose: 'tone-amber' };
const RUN_TONE = { DONE: 'SUCCESS', RUNNING: 'PROCESSING', STOPPED: 'PENDING', FAILED: 'FAILED' };

/** The trace, report and proposals of one run. */
export function RunView({ run, onChange, customer = false }) {
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState('');
  const decide = async (p, approve) => {
    setBusy(p.id);
    setMsg({ type: '', text: '' });
    try {
      const updated = await decideProposal(run.id, p.id, approve);
      const done = updated.proposals.find((x) => x.id === p.id);
      setMsg({ type: 'success', text: approve ? done.result : 'Dismissed.' });
      onChange?.(updated);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setBusy('');
    }
  };
  const issues = run.validation?.issues || [];
  return (
    <div className="stack">
      <div className="row-between">
        <div className="small muted">
          {run.agentName} · {new Date(run.startedAt).toLocaleString()} · {run.steps.length} tool calls · {Math.round((run.tokensUsed || 0) / 100) / 10}k tokens
        </div>
        <StatusBadge status={RUN_TONE[run.status] ? run.status : 'PENDING'} />
      </div>
      <div className="info-box small"><b>Goal:</b> {run.goal}</div>

      {run.report && (
        <div>
          <h3 className="mb-1">{customer ? 'Answer' : 'Report'}</h3>
          <div className="pre" style={{ whiteSpace: 'pre-wrap' }}>{run.report}</div>
          {issues.length > 0 && (
            <Alert type={run.validation?.passed === false ? 'warning' : 'info'}>Checked by the guardrails: {issues.map((i) => i.message).join(' · ')}</Alert>
          )}
        </div>
      )}

      {run.proposals.length > 0 && (
        <div>
          <h3 className="mb-1">{customer ? 'Waiting for your OK' : 'Proposals: a person decides'}</h3>
          <Alert type={msg.type} onClose={() => setMsg({ type: '', text: '' })}>{msg.text}</Alert>
          <div className="stack">
            {run.proposals.map((p) => (
              <div key={p.id} className="card card-pad row-between">
                <div className="grow">
                  <div className="bold small">{p.label}</div>
                  {p.args?.message && <div className="tiny muted">Message: {p.args.message}</div>}
                  {p.args?.evidence && <div className="tiny muted">Evidence: {[].concat(p.args.evidence).join('; ')}</div>}
                  {p.status !== 'PENDING' && (
                    <div className="tiny muted">{p.status === 'APPROVED' ? 'Approved' : 'Dismissed'} by {p.decidedBy} · {p.result || ''}</div>
                  )}
                </div>
                {p.status === 'PENDING' ? (
                  <div className="row">
                    <button className="btn btn-success btn-sm" disabled={!!busy} onClick={() => decide(p, true)}>{busy === p.id ? 'Working...' : 'Approve'}</button>
                    <button className="btn btn-light btn-sm" disabled={!!busy} onClick={() => decide(p, false)}>Dismiss</button>
                  </div>
                ) : <StatusBadge status={p.status === 'APPROVED' ? 'APPROVED' : 'CANCELLED'} />}
              </div>
            ))}
          </div>
        </div>
      )}

      {run.steps.length > 0 && (
        <details open={run.status === 'RUNNING'}>
          <summary className="small bold">Steps ({run.steps.length})</summary>
          <ol className="small mt-1" style={{ paddingLeft: 20 }}>
            {run.steps.map((s, i) => (
              // eslint-disable-next-line react/no-array-index-key -- steps are append-only
              <li key={i} className="mb-1">
                <span className={`badge ${EFFECT_TONE[s.effect] || 'tone-gray'}`}>{EFFECT_LABEL[s.effect] || s.effect}</span>{' '}
                <span className="mono">{s.tool}</span> {s.args && s.args !== '{}' && <span className="tiny muted mono">{s.args}</span>}
                <div className="tiny" style={{ color: s.ok ? '#64748b' : '#dc2626' }}>{s.ok ? '→ ' : '✕ '}{s.summary}</div>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

/** Pick an agent, give it a goal, watch it work, decide its proposals, see earlier runs. */
export default function AgentPanel({ agentIds, customer = false }) {
  const list = AGENTS.filter((a) => agentIds.includes(a.id));
  const [selected, setSelected] = useState(list[0]?.id);
  const [goal, setGoal] = useState('');
  const [run, setRun] = useState(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);
  const abort = useRef(null);
  const agent = list.find((a) => a.id === selected);

  const loadHistory = () => setHistory(agentRuns.list().filter((r) => agentIds.includes(r.agent)).slice(0, 15));
  useEffect(loadHistory, []); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    setError('');
    setRunning(true);
    abort.current = new AbortController();
    try {
      const finished = await runAgent(selected, goal, { onUpdate: setRun, signal: abort.current.signal });
      setRun(finished);
      if (customer) setGoal('');
    } catch (e) {
      setError(e.message);
    } finally {
      setRunning(false);
      loadHistory();
    }
  };

  return (
    <div className="stack">
      <div className="grid cols-3">
        {list.map((a) => (
          <button key={a.id} type="button" className={`card card-pad card-link ${a.id === selected ? 'active' : ''}`}
            style={{ textAlign: 'left', cursor: 'pointer', border: a.id === selected ? '2px solid var(--brand)' : undefined }}
            onClick={() => { setSelected(a.id); setRun(null); setGoal(''); }} disabled={running}>
            <div className="bold">{a.icon} {a.name}</div>
            <div className="tiny muted mt-1">{a.summary}</div>
          </button>
        ))}
      </div>

      {agent && (
        <Card title={`${agent.icon} ${agent.name}`}>
          <label className="field">
            <span className="label">{customer ? 'What do you need?' : 'Goal'}</span>
            <textarea className="input" rows={2} maxLength={2000} value={goal} onChange={(e) => setGoal(e.target.value)}
              placeholder={DEFAULT_GOALS[agent.id] || (agent.id === 'product_advisor'
                ? 'e.g. I am 34, non-smoker, family of 4, looking for health cover around 10 lakh'
                : 'e.g. Where is my claim? / What is my claim limit? / Renew my car policy')} />
            {!customer && <span className="hint">Leave empty to use the default goal shown.</span>}
          </label>
          <div className="row mt-1">
            <button className="btn btn-primary" disabled={running || (customer && !goal.trim())} onClick={start}>{running ? 'Working...' : 'Run agent'}</button>
            {running && <button className="btn btn-light" onClick={() => abort.current?.abort()}>Stop</button>}
          </div>
          <p className="tiny muted mt-1">
            {customer
              ? 'The assistant only sees your own records. Anything that changes your policy waits for you to confirm.'
              : 'Reads and low-risk actions (reminders, triage notes, document checks) run straight away and are logged. Anything that changes a claim or policy is only proposed; a person approves it. The agent never approves or rejects claims.'}
          </p>
          <Alert onClose={() => setError('')}>{error}</Alert>
          {run && <div className="mt-2"><RunView run={run} customer={customer} onChange={(r) => { setRun(r); loadHistory(); }} /></div>}
        </Card>
      )}

      <Card title="Earlier runs">
        {history.length === 0 ? <Empty title="No runs yet" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When</th><th>Agent</th>{!customer && <th>Started by</th>}<th>Goal</th><th>Status</th><th>Pending</th><th /></tr></thead>
              <tbody>
                {history.map((r) => (
                  <tr key={r.id}>
                    <td className="nowrap small">{new Date(r.startedAt).toLocaleString()}</td>
                    <td className="small">{r.agentName}</td>
                    {!customer && <td className="small">{r.startedBy}</td>}
                    <td className="small">{r.goal.length > 70 ? `${r.goal.slice(0, 67)}...` : r.goal}</td>
                    <td><StatusBadge status={RUN_TONE[r.status] || 'PENDING'} /></td>
                    <td>{(r.proposals || []).filter((p) => p.status === 'PENDING').length || '-'}</td>
                    <td><button className="link-btn" onClick={() => { setSelected(r.agent); setRun(r); window.scrollTo(0, 0); }}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
