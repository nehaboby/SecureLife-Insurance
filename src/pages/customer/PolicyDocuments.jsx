import { documents, policies } from '../../data/api';
import { Alert, Empty, PageHeader, StatusBadge, useAction } from '../../components/ui';
import { date } from '../../utils/format';

export default function PolicyDocuments() {
  const issued = policies.my().filter((p) => p.policyNumber);
  const { msg, clear, run } = useAction();
  return (
    <>
      <PageHeader title="Policy documents" subtitle="Open your policy schedule or certificate, then use Print → Save as PDF to download it." />
      <Alert type={msg.type} onClose={clear}>{msg.text}</Alert>
      {issued.length === 0 && <Empty title="No issued policies yet" message="Documents become available once your first premium is paid." />}
      <div className="grid cols-2">
        {issued.map((p) => (
          <div key={p.id} className="card card-pad">
            <div className="row-between">
              <div>
                <div className="bold">📄 {p.productName}</div>
                <div className="tiny muted">{p.policyNumber} · {date(p.startDate)} - {date(p.endDate)}</div>
              </div>
              <StatusBadge status={p.status} />
            </div>
            <div className="row mt-2">
              <button className="btn btn-secondary" onClick={() => run(() => documents.printPolicy(p.id, 'schedule'))}>Policy schedule</button>
              <button className="btn btn-secondary" onClick={() => run(() => documents.printPolicy(p.id, 'certificate'))}>Insurance certificate</button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
