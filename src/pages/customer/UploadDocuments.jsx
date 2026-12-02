import { useState } from 'react';
import { documents } from '../../data/api';
import { storageUsageKb } from '../../data/storage';
import { uploadHint, useStorageStatus } from '../../data/fileStore';
import { Alert, Card, Empty, Field, PageHeader, useAction } from '../../components/ui';
import { dateTime, humanize } from '../../utils/format';

const TYPES = ['ID_PROOF', 'ADDRESS_PROOF', 'PAN_CARD', 'PHOTOGRAPH', 'INCOME_PROOF', 'MEDICAL_REPORT', 'OTHER'];

export default function UploadDocuments() {
  const [type, setType] = useState(TYPES[0]);
  const [file, setFile] = useState(null);
  const [, refresh] = useState(0);
  const { msg, clear, busy, run } = useAction();
  const list = documents.my();
  const store = useStorageStatus();

  const upload = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const doc = await run(() => documents.upload(file, { ownerType: 'CUSTOMER', documentType: type }), 'Document uploaded');
    if (doc) {
      setFile(null);
      form.reset();
      refresh((x) => x + 1);
    }
  };

  const remove = async (d) => {
    if (!window.confirm(`Delete ${d.fileName}?`)) return;
    await run(() => documents.remove(d.id), 'Document deleted');
    refresh((x) => x + 1);
  };

  return (
    <>
      <PageHeader title="Upload documents" subtitle={`KYC and supporting documents. Claim documents are uploaded from the claim page. Storage used: ${storageUsageKb()} KB of ~5 MB.`} />
      <Alert type={msg.type} onClose={clear}>{msg.text}</Alert>
      <Card title="New upload" className="mb-3">
        <form onSubmit={upload} className="form-grid">
          <Field label="Document type">
            <select className="input" value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}</select>
          </Field>
          <Field label="File" hint={uploadHint(store)}>
            <input className="input" type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </Field>
          <div><button className="btn btn-primary" disabled={!file || busy}>{busy ? 'Uploading...' : '📤 Upload'}</button></div>
        </form>
      </Card>
      {list.length === 0 ? <Empty title="No documents uploaded" /> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Type</th><th>File</th><th>Linked to</th><th>Size</th><th>Stored in</th><th>Uploaded</th><th /></tr></thead>
            <tbody>
              {list.map((d) => (
                <tr key={d.id}>
                  <td>{humanize(d.documentType)}</td>
                  <td>{d.fileName}</td>
                  <td>{humanize(d.ownerType)}</td>
                  <td>{Math.ceil(d.size / 1024)} KB</td>
                  <td>{d.blobName ? <span className="badge tone-blue">Azure Blob</span> : <span className="badge tone-gray">Browser</span>}</td>
                  <td>{dateTime(d.uploadedAt)}</td>
                  <td className="nowrap">
                    <button className="btn btn-secondary btn-sm" onClick={() => run(() => documents.open(d.id))}>Download</button>{' '}
                    {d.ownerType !== 'CLAIM' && <button className="btn btn-danger btn-sm" onClick={() => remove(d)}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}