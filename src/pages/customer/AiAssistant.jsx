import { Fragment, useEffect, useRef, useState } from 'react';
import { claims, policies } from '../../data/api';
import { aiHealth, customerContext, streamChat } from '../../data/aiClient';
import { useAuth } from '../../context/AuthContext';
import { PageHeader } from '../../components/ui';

const SUGGESTIONS = [
  'Which documents are still missing for my claim?',
  'When can I renew my policy, and is there a grace period?',
  'What is the waiting period for pre-existing diseases in the family floater plan?',
  'What do I get back if I cancel my policy?',
];

/** Very small formatter: **bold**, bullet lines and [n] citation chips. */
function Formatted({ text, sources }) {
  const inline = (line, key) => line.split(/(\*\*[^*]+\*\*|\[\d+\])/g).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={`${key}-${i}`}>{part.slice(2, -2)}</strong>;
    const m = part.match(/^\[(\d+)\]$/);
    if (m) {
      const s = sources?.find((x) => x.n === Number(m[1]));
      return <sup key={`${key}-${i}`} className="ai-cite" title={s ? `${s.title} - ${s.section}` : ''}>{m[1]}</sup>;
    }
    return <Fragment key={`${key}-${i}`}>{part}</Fragment>;
  });

  const blocks = [];
  let list = [];
  text.split('\n').forEach((line, i) => {
    const bullet = line.match(/^\s*[-*•]\s+(.*)/) || line.match(/^\s*\d+\.\s+(.*)/);
    if (bullet) { list.push(<li key={i}>{inline(bullet[1], i)}</li>); return; }
    if (list.length) { blocks.push(<ul key={`u${i}`}>{list}</ul>); list = []; }
    if (line.trim()) blocks.push(<p key={i}>{inline(line.replace(/^#+\s*/, ''), i)}</p>);
  });
  if (list.length) blocks.push(<ul key="last">{list}</ul>);
  return <>{blocks}</>;
}

export default function AiAssistant() {
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [server, setServer] = useState(null);
  const abortRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => { aiHealth().then(setServer); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages]);

  const update = (fn) => setMessages((list) => {
    const copy = [...list];
    copy[copy.length - 1] = fn(copy[copy.length - 1]);
    return copy;
  });

  const ask = async (text) => {
    const question = text.trim();
    if (!question || busy) return;
    const history = messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
    setMessages((list) => [...list, { role: 'user', content: question }, { role: 'assistant', content: '', sources: [], pending: true }]);
    setInput('');
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const customer = customerContext(user, policies.my(), claims.my());
      const result = await streamChat({ question, history, customer, signal: controller.signal }, {
        onSources: (sources) => update((m) => ({ ...m, sources })),
        onDelta: (piece) => update((m) => ({ ...m, content: m.content + piece, pending: false })),
        onReplace: (text) => update((m) => ({ ...m, content: text, pending: false })),
        onGuardrail: (g) => update((m) => ({ ...m, guardrails: [...(m.guardrails || []), g.message] })),
      });
      update((m) => ({ ...m, pending: false, ms: result.ms, cached: result.cached }));
    } catch (e) {
      if (e.name === 'AbortError') update((m) => ({ ...m, pending: false, content: m.content || 'Stopped.' }));
      else update((m) => ({ ...m, pending: false, error: true, content: e.message }));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const offline = server && (!server.ok || !server.configured || !server.indexed_chunks);

  return (
    <>
      <PageHeader title="AI Policy Assistant" subtitle="Ask about plans, your policies and claims. Answers come from SecureLife policy documents, with sources." />

      {offline && (
        <div className="alert alert-warning">
          {!server.ok && 'The AI server is not running. In a second terminal: cd ai-server, activate the virtual environment, then run python -m uvicorn app.main:app --port 8000'}
          {server.ok && !server.configured && 'The AI server is running but not configured. Fill in ai-server/.env and restart it.'}
          {server.ok && server.configured && !server.indexed_chunks && 'The knowledge index is empty. Run python ingest.py in the ai-server folder, then restart the server.'}
        </div>
      )}

      <div className="card ai-chat">
        <div className="ai-messages">
          {messages.length === 0 && (
            <div className="ai-empty">
              <div className="ai-avatar big">AI</div>
              <h3>How can I help, {user.fullName.split(' ')[0]}?</h3>
              <p className="muted">I can read your policies and claims, and answer from SecureLife plan documents.</p>
              <div className="ai-suggestions">
                {SUGGESTIONS.map((s) => <button key={s} className="ai-chip" onClick={() => ask(s)} disabled={busy}>{s}</button>)}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <div key={i} className={`ai-row ${m.role}`}>
              {m.role === 'assistant' && <div className="ai-avatar">AI</div>}
              <div className={`ai-bubble ${m.error ? 'error' : ''}`}>
                {m.pending && !m.content ? <span className="ai-typing"><i /><i /><i /></span>
                  : m.role === 'assistant' && !m.error ? <Formatted text={m.content} sources={m.sources} /> : <p>{m.content}</p>}
                {m.guardrails?.map((g) => <p key={g} className="tiny muted mt-1">🛡️ {g}</p>)}
                {m.role === 'assistant' && !m.pending && !m.error && m.sources?.length > 0 && (
                  <details className="ai-sources">
                    <summary>Sources ({m.sources.length}){m.ms !== undefined && <span className="muted"> · {m.cached ? 'cached' : `${(m.ms / 1000).toFixed(1)} s`}</span>}</summary>
                    <ol>{m.sources.map((s) => <li key={s.n}><strong>{s.title}</strong> — {s.section}</li>)}</ol>
                  </details>
                )}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <form className="ai-input" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
          <textarea className="input" rows={1} value={input} placeholder="Ask a question about your insurance..."
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(input); } }} />
          {busy
            ? <button type="button" className="btn btn-secondary" onClick={() => abortRef.current?.abort()}>Stop</button>
            : <button className="btn btn-primary" disabled={!input.trim()}>Send</button>}
        </form>
      </div>
      <p className="small muted mt-1">The assistant can make mistakes. It cannot approve claims or change policies; a Claims Officer or Underwriter decides those.</p>
    </>
  );
}
