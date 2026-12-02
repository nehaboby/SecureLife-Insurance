import { useEffect, useState } from 'react';

// Customer and claim documents go to Azure Blob Storage through the Python AI server (ai-server/).
// If the server is not running or Blob Storage is not configured, files stay in localStorage as before.

let statusPromise = null;
let lastStatus = { blob: false, maxMb: 1.5 };

/** Asks the AI server once whether Blob Storage is ready. Re-checks after 30 s if it was not. */
export function storageStatus() {
  if (!statusPromise) {
    statusPromise = fetch('/api/health')
      .then((r) => (r.ok ? r.json() : {}))
      .then((h) => {
        const s = h.storage || {};
        lastStatus = s.configured && s.ok ? { blob: true, maxMb: s.max_upload_mb || 10, account: s.account } : { blob: false, maxMb: 1.5 };
        return lastStatus;
      })
      .catch(() => ({ blob: false, maxMb: 1.5 }))
      .then((status) => {
        if (!status.blob) setTimeout(() => { statusPromise = null; }, 30000);
        return status;
      });
  }
  return statusPromise;
}

async function readError(res, fallback) {
  const body = await res.json().catch(() => ({}));
  return new Error(body.detail || fallback);
}

export async function uploadToBlob(file, { ownerUserId, ownerType, documentType, referenceId }) {
  const form = new FormData();
  form.append('file', file);
  form.append('ownerUserId', ownerUserId);
  form.append('ownerType', ownerType);
  form.append('documentType', documentType || 'OTHER');
  if (referenceId != null) form.append('referenceId', String(referenceId));
  let res;
  try {
    res = await fetch('/api/files', { method: 'POST', body: form });
  } catch {
    throw new Error('Cannot reach the AI server to upload the file. Is it running on port 8000?');
  }
  if (!res.ok) throw await readError(res, `Upload failed (${res.status})`);
  return res.json();
}

/** Short-lived (10 minute) read-only link to a file in Blob Storage. */
export async function blobLink(blobName, fileName, mode) {
  const q = new URLSearchParams({ blob: blobName, fileName, mode });
  let res;
  try {
    res = await fetch(`/api/files/link?${q}`);
  } catch {
    throw new Error('Cannot reach the AI server to open the file. Is it running on port 8000?');
  }
  if (!res.ok) throw await readError(res, `Could not open the file (${res.status})`);
  return (await res.json()).url;
}

export function deleteBlob(blobName) {
  fetch(`/api/files?${new URLSearchParams({ blob: blobName })}`, { method: 'DELETE' }).catch(() => {});
}

/** React hook: { blob, maxMb } for upload hints. */
export function useStorageStatus() {
  const [status, setStatus] = useState(lastStatus);
  useEffect(() => {
    let live = true;
    storageStatus().then((s) => live && setStatus(s));
    return () => { live = false; };
  }, []);
  return status;
}

export const uploadHint = (s) => `PDF, JPG or PNG - max ${s.maxMb} MB${s.blob ? ' · saved to Azure Blob Storage' : ' · saved in this browser'}`;