import { useParams, useSearchParams } from 'react-router-dom';
import { claims, documents } from '../../data/api';
import { Alert, Card, Details, PageHeader, StatusBadge, Timeline, useAction, useLoad } from '../../components/ui';
import { ClaimProgress, ClaimUploader } from '../../components/ClaimParts';
import { date, dateTime, humanize, money } from '../../utils/format';
import { DocumentCheck, PolicyValidation } from '../../components/Validation';

export default function ClaimDetails() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const claim = useLoad(() => claims.get(id), [id]);
  const { msg, setMsg, clear, run } = useAction();

  if (claim.error) return <Alert>{claim.error}</Alert>;
  if (!claim.data) return null;
  const c = claim.data;
  const open = !['SETTLED', 'REJECTED', 'CLOSED'].includes(c.status);
  const banner = msg.text || (params.get('new') ? 'Claim submitted. Please upload the required documents below.' : '');

  return (
    <>
      <PageHeader title={`Claim ${c.claimNumber}`} subtitle={`${c.claimTypeLabel} · ${c.productName} (${c.policyNumber})`} actions={<StatusBadge status={c.status} />} />
      <Alert type={msg.type || 'success'} onClose={clear}>{banner}</Alert>
      <div className="card card-pad mb-3"><ClaimProgress status={c.status} /></div>

      {c.status === 'DOCUMENTS_REQUIRED' && (
        <div className="notice mb-3">
          <p className="bold">Additional documents requested</p>
          <p className="small mt-1">{c.adminRemarks}</p>
          <p className="small">Requested: {c.additionalDocumentsRequested.map(humanize).join(', ')}</p>
          <button className="btn btn-primary btn-sm mt-1"
            onClick={async () => { const u = await run(() => claims.submitDocuments(c.id), 'Thank you - our claims team has been notified.'); if (u) claim.setData(u); }}>
            I have uploaded the documents
          </button>
        </div>
      )}
      {c.status === 'REJECTED' && <Alert>Reason for rejection: {c.rejectionReason}</Alert>}

      <div className="layout-main">
        <div className="stack">
          <Card title="Claim information">
            <Details items={[
              { label: 'Incident date', value: date(c.incidentDate) },
              { label: 'Location', value: c.incidentLocation },
              { label: 'Claimed amount', value: money(c.claimedAmount) },
              { label: 'Approved amount', value: c.approvedAmount ? money(c.approvedAmount) : 'Pending' },
              { label: 'Settled amount', value: c.settledAmount ? money(c.settledAmount) : '-' },
              { label: 'Sum insured', value: money(c.sumInsured) },
              c.hospitalName && { label: 'Hospital', value: c.hospitalName },
              { label: 'Filed on', value: dateTime(c.createdAt) },
            ]} />
            <p className="info-box small mt-2 pre">{c.description}</p>
          </Card>
          {c.quotation && (
            <Card title="Claim quotation (estimate at filing)">
              <table className="table small quote-table">
                <tbody>
                  <tr><td>Amount claimed</td><td className="right">{money(c.claimedAmount)}</td></tr>
                  {c.quotation.deductions.map((d) => <tr key={d.label}><td>{d.label}</td><td className="right text-red">{money(d.amount)}</td></tr>)}
                  <tr className="bold"><td>Estimated payable</td><td className="right">{money(c.quotation.estimatedPayable)}</td></tr>
                </tbody>
              </table>
              {c.quotation.warnings.map((w) => <div key={w} className="alert alert-warning small mt-1">{w}</div>)}
              <p className="tiny muted mt-1">An estimate only: the final amount is decided from your documents.</p>
            </Card>
          )}
          {c.policyValidation && (
            <Card title="Policy checks at filing">
              <PolicyValidation v={c.policyValidation} intro="Rules that need a person do not stop your claim." />
            </Card>
          )}
          <Card title="Documents">
            {c.missingDocuments.length > 0 && <Alert type="warning">Still needed: {c.missingDocuments.map(humanize).join(', ')}</Alert>}
            {c.documents.length > 0 && (
              <ul className="list-plain mb-2">
                {c.documents.map((d) => (
                  <li key={d.documentId} className="row-between small">
                    <span><b>{humanize(d.documentType)}</b> - {d.fileName} <span className="muted tiny">({dateTime(d.uploadedAt)})</span>
                      <div className="mt-1"><DocumentCheck d={d} /></div></span>
                    <button className="btn btn-secondary btn-sm" onClick={() => run(() => documents.open(d.documentId))}>Download</button>
                  </li>
                ))}
              </ul>
            )}
            {open ? <ClaimUploader claim={c} onUploaded={(u) => { claim.setData(u); setMsg({ type: 'success', text: 'Document uploaded' }); }} />
              : <p className="small muted">This claim is closed for new documents.</p>}
          </Card>
          {c.settlement && (
            <Card title="Settlement">
              <Details items={[
                { label: 'Amount paid', value: money(c.settlement.amount) },
                { label: 'Payment reference', value: c.settlement.paymentRef },
                { label: 'Paid on', value: dateTime(c.settlement.settledAt) },
              ]} />
            </Card>
          )}
        </div>
        <Card title="Claim timeline"><Timeline items={c.history.map((h) => ({ ...h, when: dateTime(h.at) }))} /></Card>
      </div>
    </>
  );
}
