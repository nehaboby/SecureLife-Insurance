import { useState } from 'react';
import { uploadHint, useStorageStatus } from '../data/fileStore';
import { claims, documents } from '../data/api';
import { Alert, Field } from './ui';
import { humanize } from '../utils/format';

const STEPS = [['SUBMITTED', 'Submitted'], ['UNDER_REVIEW', 'Under review'], ['APPROVED', 'Approved'], ['PROCESSING', 'Processing'], ['SETTLED', 'Settled']];
const ORDER = { SUBMITTED: 0, UNDER_REVIEW: 1, DOCUMENTS_REQUIRED: 1, DOCUMENTS_SUBMITTED: 1, REJECTED: 1, APPROVED: 2, PROCESSING: 3, SETTLED: 4, CLOSED: 4 };

/** Horizontal tracker of the claim journey. */
export function ClaimProgress({ status }) {
  const current = ORDER[status] ?? 0;
  const finished = ['SETTLED', 'CLOSED'].includes(status);
  return (
    <div className="progress">
      {STEPS.map(([key, label], i) => {
        const done = i < current || (i === current && finished);
        const cls = status === 'REJECTED' && i === current ? 'rejected' : done ? 'done' : i === current ? 'current' : '';
        const text = status === 'REJECTED' && i === current ? 'Rejected' : i === current && status.startsWith('DOCUMENTS') ? 'Documents' : label;
        return [
          <div className="progress-step" key={key}>
            <div className={`progress-dot ${cls}`}>{done ? '✓' : i + 1}</div>
            <div className="progress-label">{text}</div>
          </div>,
          i < STEPS.length - 1 && <div key={`${key}-line`} className={`progress-line ${i < current ? 'done' : ''}`} />,
        ];
      })}
    </div>
  );
}

/** Upload a file and attach it to the claim. */
export function ClaimUploader({ claim, onUploaded }) {
  const types = [...new Set([...claim.missingDocuments, ...claim.requiredDocuments, ...claim.additionalDocumentsRequested, 'OTHER'])];
  const [docType, setDocType] = useState(types[0]);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const store = useStorageStatus();

  const upload = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError('');
    try {
      const doc = await documents.upload(file, { ownerType: 'CLAIM', referenceId: claim.id, documentType: docType });
      const updated = claims.attachDocument(claim.id, doc);
      setFile(null);
      form.reset();
      const nextMissing = updated.missingDocuments[0];
      if (nextMissing) setDocType(nextMissing);
      onUploaded(updated);
      // Document validation: read the document and compare it with the claim (a few seconds; never refuses it).
      setChecking(true);
      onUploaded(await claims.validateDocument(claim.id, doc.id));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setChecking(false);
    }
  };

  return (
    <form onSubmit={upload} className="stack">
      <Alert>{error}</Alert>
      <div className="form-grid">
        <Field label="Document type">
          <select className="input" value={docType} onChange={(e) => setDocType(e.target.value)}>
            {types.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
          </select>
        </Field>
        <Field label="File" hint={uploadHint(store)}>
          <input className="input" type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </Field>
      </div>
      <div><button className="btn btn-primary" disabled={busy || !file}>{checking ? '🔎 Checking the document...' : busy ? 'Uploading...' : '📤 Upload document'}</button></div>
    </form>
  );
}